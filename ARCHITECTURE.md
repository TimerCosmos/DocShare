# Architecture note

DocShare is a small collaborative editor for documents and sheets. This note explains how it is built, what was prioritized, and what was left out on purpose.

## Shape of the system

```text
Browser: React, TypeScript, Tiptap
   |  JSON over HTTPS, and one event stream per tab
FastAPI: routes -> services -> SQLAlchemy models
   |
PostgreSQL on Neon in production, SQLite locally and in tests
```

One container serves both the API and the built frontend, so there is one URL, no cross-origin setup in production, and one thing to deploy. Routes only translate HTTP. The rules live in `backend/app/services`.

## What was prioritized

1. **Never losing someone's writing.** Autosave is the part users trust without looking at it, so it got the most care.
2. **Access rules enforced in one place.** Sharing is only useful if it cannot be bypassed.
3. **A review flow people recognize.** Comment, suggest, accept, and go back to an earlier version.

## Key decisions

**Saving uses version numbers.** Every save sends the version it started from. One SQL `UPDATE` checks that version and raises it, so two people cannot silently overwrite each other. The second person sees "changed elsewhere" and can copy their text before reloading. Only one save runs at a time, and leaving the page waits for the save or asks first.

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

**Live updates use server-sent events.** They are one-way and reconnect by themselves, which is enough for notifications and comments. Subscribers are kept in memory, so Cloud Run is limited to one instance. More instances would need a shared channel such as Postgres `LISTEN/NOTIFY` or Redis.

## Deliberately left out

- **Simultaneous typing in one document.** It needs a conflict-free data type such as Yjs and a different storage model. Version checks protect people from overwriting each other in the meantime.
- **Email invitations, password reset and login rate limiting.** Needed for real users, not for a review with demo accounts.
- **Migrations with Alembic.** Tables are created at startup, and a small function adds the columns introduced later. This should be replaced before the schema grows.
- **Images in documents,** including images inside imported `.docx` files.

## Testing

Backend tests cover access rules, version conflicts, HTML cleaning, imports, comments, history and sheets. Browser tests run the production build and cover what only shows up there: failed saves, large documents, tab-close warnings, two people commenting at once, and restoring a version. Both run in GitHub Actions before each deployment.
