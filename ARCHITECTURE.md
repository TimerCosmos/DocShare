# Architecture note

DocShare is a small collaborative editor for documents and sheets. This note explains how it is built, what was prioritized, and what was left out on purpose.

## Shape of the system

```mermaid
flowchart LR
  B["Browser<br/>React, Tiptap"] -->|"JSON over HTTPS"| A
  A -->|"live events (SSE)"| B
  subgraph CR["Cloud Run: one container"]
    A["FastAPI"]
    S["Built frontend files"]
  end
  A --> D[("PostgreSQL on Neon")]
  K["Secret Manager"] -->|"database URL, signing key"| A
  G["GitHub Actions<br/>tests, then deploys"] --> CR
```

One container serves both the API and the built frontend, so there is one URL, no cross-origin setup in production, and one thing to deploy. Locally and in tests, SQLite replaces PostgreSQL.

## The path of a request

```mermaid
flowchart TD
  R["Request"] --> H["Routes<br/>read input, shape the response"]
  H --> V["Pydantic schemas<br/>check types, lengths, formats"]
  H --> U["get_current_user<br/>session cookie and CSRF token"]
  V --> X
  U --> X["Services<br/>all the rules"]
  X --> P["get_accessible_document<br/>may this person do this?"]
  P --> M["SQLAlchemy models"]
  M --> D[("Database")]
  X --> N["Live events<br/>to people with access"]
```

Routes only translate HTTP. The rules live in `backend/app/services` and do not know about cookies or JSON. Database sessions, settings and the signed-in user are passed in through FastAPI dependencies, so the tests run the same code against a temporary database.

## What was prioritized

1. **Never losing someone's writing.** Autosave is the part users trust without looking at it, so it got the most care.
2. **Access rules enforced in one place.** Sharing is only useful if it cannot be bypassed.
3. **A review flow people recognize.** Comment, suggest, accept, and go back to an earlier version.

## Key decisions

**Saving uses version numbers.** Every save sends the version it started from. One SQL `UPDATE` checks that version and raises it, so two people cannot silently overwrite each other. The second person sees "changed elsewhere" and can copy their text before reloading. Someone working alone is saved when they pause. While another person has the file open, saving happens every 1.5 seconds, so they can follow along without extra requests the rest of the time. Only one save runs at a time, and leaving the page waits for the save or asks first.

**One function decides access.** `get_accessible_document_with_role` is used by every document, sharing, comment, font and history route. No access returns 404, so the existence of a document is not revealed. Access without the needed permission returns 403.

| Role | Read, export | Private notes | Comment, suggest | Edit | Share | Delete |
| --- | --- | --- | --- | --- | --- | --- |
| Viewer | Yes | Yes | | | | |
| Commenter | Yes | Yes | Yes | | | |
| Editor | Yes | Yes | Yes | Yes | | |
| Manager | Yes | Yes | Yes | Yes | Yes | |
| Owner | Yes | Yes | Yes | Yes | Yes | Yes |

**Comments are stored beside the document, not inside it.** A comment keeps the quoted text and its position. The editor finds the place again and follows it through edits. Exports stay clean, and commenters never need write access to the content. The cost: if the quoted text is rewritten while the document is closed, the comment stays in the panel but loses its place in the text.

**History merges autosaves.** Saving every second would create thousands of versions. One person's edits within 10 minutes share a version, and the newest 50 are kept. Restoring writes a new version, so a restore can be undone.

**HTML is cleaned on the server** with an allow-list on every save and import. The client is never trusted for this.

**Sheets are plain data.** Only filled cells are stored, as typed. Formulas are parsed by a small evaluator in the browser and are never run as code. The grid is limited to 26 columns and 500 rows.

**Live updates use server-sent events.** They are one-way and reconnect by themselves, which is enough for notifications, comments, and showing who is in a file. The list of people comes from open connections, so a closed tab disappears without timers or database writes. Subscribers are kept in memory, so Cloud Run is limited to one instance. More instances would need a shared channel such as Postgres `LISTEN/NOTIFY` or Redis.

## Saving with two people in a file

```mermaid
sequenceDiagram
  participant A as Alice
  participant S as Server
  participant B as Bob
  A->>S: Save, based on version 4
  S->>S: Update only if the version is still 4
  S-->>A: Saved as version 5
  S-->>B: Event: version 5 is available
  alt Bob has nothing unsaved
    B->>S: Load version 5
    S-->>B: Only the changed part is replaced on screen
  else Bob is in the middle of an edit
    B->>S: Save, based on version 4
    S-->>B: 409, nothing overwritten
    B->>B: Copy my version, or reload
  end
```

## Signing in

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant D as Database
  B->>S: Email and password
  S->>S: Stop after 10 failures in 15 minutes
  S->>D: Find the user
  S->>S: Check the scrypt hash, also for unknown emails
  S->>D: Store a session
  S-->>B: Signed HttpOnly cookie and a CSRF token
  B->>S: Later change, with cookie and X-CSRF-Token header
  S->>D: Is the session still valid?
  S-->>B: Result, or 401 or 403
```

The cookie holds a signed JWT that only points to a session in the database. That costs one lookup per request, and in return signing out works immediately, even for a stolen cookie. Scripts cannot read the cookie.

## Data model

```mermaid
erDiagram
  USER ||--o{ SESSION : "signs in with"
  USER ||--o{ DOCUMENT : owns
  DOCUMENT ||--o{ SHARE : "is shared through"
  USER ||--o{ SHARE : "gets access from"
  DOCUMENT ||--o{ VERSION : keeps
  DOCUMENT ||--o{ COMMENT : has
  COMMENT ||--o{ COMMENT : "has replies"
  DOCUMENT ||--o{ FONT : uses
  USER ||--o{ NOTIFICATION : receives
```

A sheet is a document of another kind, so sharing, comments, history and saving are written once and work for both. Deleting a document removes everything that belongs to it.

## Security

| Risk | What stops it |
| --- | --- |
| Reading or changing someone else's document | One access check used by every document route, with tests for each role |
| Stolen database | Passwords stored as salted scrypt hashes |
| Guessing passwords | 10 failures per address and email, then a 15-minute wait |
| Harmful HTML in a document or upload | Allow-list cleaning on the server, and a content policy that blocks inline scripts |
| Requests forged by another site | A CSRF token checked against the session, and `SameSite` cookies |
| SQL injection | All queries go through SQLAlchemy with bound values |
| Harmful uploads | Limits on type, size and unpacked size. Fonts are recognized by their first bytes |
| Leaked secrets | Kept in Secret Manager and a git-ignored `.env`. Production refuses to start with a weak signing key |
| Takeover of the container | The app runs without root rights, and test tools are not installed |

Known gaps: email addresses are not verified, there is no password reset, and any signed-in user can find others by name or email in the sharing dialog. Demo passwords are public on purpose.

## Deliberately left out

- **Merging edits made in the same second.** People see each other and receive each save, but two unsaved edits are not merged. That needs a conflict-free data type such as Yjs and a different storage model. Version checks prevent overwriting in the meantime.
- **Email invitations and password reset.** Needed for real users, not for a review with demo accounts.
- **Migrations with Alembic.** Tables are created at startup, and a small function adds the columns introduced later. This should be replaced before the schema grows.
- **Images in documents,** including images inside imported `.docx` files.

## Testing

Backend tests cover access rules, version conflicts, HTML cleaning, imports, comments, history and sheets. Browser tests run the production build and cover what only shows up there: failed saves, large documents, tab-close warnings, two people editing and commenting at once, and restoring a version. Both run in GitHub Actions before each deployment.
