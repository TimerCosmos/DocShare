# DocShare

A lightweight collaborative document editor inspired by Google Docs, built with **FastAPI**, **SQLAlchemy 2**, **React**, **TypeScript**, **Tailwind CSS**, and **Tiptap 3**.

## Features

- **Secure authentication**: Email + password **Sign Up**, **Sign In**, and **Sign Out** with memory-hard `scrypt` password hashing, password strength validation, `HttpOnly` + `SameSite=Lax` signed session cookies, server-side session revocation (`user_sessions` table), and session-bound `X-CSRF-Token` CSRF protection on all state-changing requests.
- **Document management**: Separate **My files** and **Shared with me** sections (newest first), filtered by documents or sheets, document creation, inline click-to-rename, and owner-only deletion.
- **Workspace**: Full-width home with search, templates, and cards that show a live preview and your access level. Light, dark, and system themes.
- **Export**: Markdown download, or PDF through the browser's print window (always dark text on white).
- **Sheets**: Editable grid (26 columns, up to 500 rows) with formulas (`+ - * / ^`, `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`), undo, paste from Excel, and CSV import and export.
- **Text formatting**: Fonts, sizes, text and highlight colors, list styles, and up to five uploaded fonts per document that every reader sees.
- **Rich text editor**: Page-like Tiptap 3 editor with an outline of headings, document details, and reactive toolbar controls (Bold, Italic, Underline, H1, H2, H3, Bulleted list, Numbered list, Undo, Redo).
- **Autosave & conflict safety**: Single-flight autosave 1 second after typing stops, or every 1.5 seconds while someone else has the file open, leave-page flush + tab-close warning, a prompt before leaving when a save fails, atomic SQL version checks (`409 Conflict` stops saving and offers **Reload** and **Copy my version**).
- **Sharing & access control**: Single shared access helper across all document endpoints (`404` for no access, `403` for non-owner share/delete actions), viewer, commenter, editor, and manager roles, and live share notifications.
- **Comments, suggestions and notes**: Select text or a cell to comment, propose a replacement, or keep a note only you can see. Everyone with access sees comments live; the author's picture sits at the end of the commented paragraph. Editors accept or reject suggestions. The pictures are drawn over the text and never saved into it.
- **Live presence**: See who has a file open and where they are working. Their saved changes appear without a reload while you have nothing unsaved.
- **Version history**: One version per person per 10 minutes of editing (the last 50 are kept). Compare any two versions, or restore one. A restore is itself a new version, so it can be undone.
- **File import**: Import `.txt`, `.md`, `.docx`, and `.csv` files up to 2 MB, sanitized through `nh3` on every save and import. Images inside `.docx` files are not imported.

---

## Demo Accounts

Three accounts and a set of sample files are created at startup if they are missing. All use the password `DemoPass123` (change it with `DEMO_USER_PASSWORD` before the first start). You can also create your own account on the sign-in page.

| Name | Email | Launch plan | Team budget | Writing guide | Customer interviews |
| --- | --- | --- | --- | --- | --- |
| Alice | `alice@demo.test` | Owner | Owner | Manager | Viewer |
| Bob | `bob@demo.test` | Commenter | Editor | Owner | |
| Carol | `carol@demo.test` | Viewer | | | Owner |

**Launch plan** comes with a comment, a suggestion and an earlier version to compare. The sample files are shared by everyone who tries the demo. A sample that has been deleted comes back when the server restarts.

See `SUBMISSION.md` for a five-minute tour and `ARCHITECTURE.md` for the design decisions.

--- | --- | --- |
| Alice | `alice@demo.test` | Owns **Welcome to DocShare** |
| Bob | `bob@demo.test` | Editor on **Welcome to DocShare** (shared by Alice) |
| Carol | `carol@demo.test` | None |

---

## Security Architecture

- **Password storage**: Unique 16-byte random salt + memory-hard `hashlib.scrypt` (`n=16384, r=8, p=1`), verified in constant time with `hmac.compare_digest`. Unknown login emails still execute a dummy `scrypt` verification and return the same generic `401 Invalid email or password.` response to prevent timing and account-enumeration leaks.
- **Password strength**: New accounts require 8–128 characters including at least one uppercase letter, one lowercase letter, and one digit.
- **Session cookies & revocation**: Sessions are stored in `user_sessions` and referenced by a signed JWT (`jti`) inside an `HttpOnly`, `SameSite=Lax` cookie (`docshare_session`). Nothing is stored in `localStorage`. Clicking **Sign out** calls `POST /api/logout`, marks the session revoked in the database, and clears auth cookies so replaying a captured cookie returns `401`.
- **Password guessing**: After 10 failed sign-ins in 15 minutes from one address for one email, further attempts get `429`. Nobody else is locked out.
- **Browser protections**: Every response carries a content policy that blocks inline scripts, and headers against framing and type guessing. The API explorer (`/docs`) is off in production.
- **Uploads**: Limited by type, size and unpacked size. HTML is cleaned on the server with an allow-list.
- **CSRF protection**: Every authenticated `POST`, `PUT`, `PATCH`, and `DELETE` request (including `/api/logout`) requires an `X-CSRF-Token` header matching both the `docshare_csrf` cookie and the server-side `user_sessions.csrf_token` value.

---

## Local Setup

### Prerequisites

- Python 3.12+
- Node.js 20+ and npm

### 1. Configure environment (optional)

Copy `.env.example` to `.env` if you want to customize settings locally. With no `.env`, the backend defaults to a local SQLite database (`backend/docshare.db`) and accepts CORS requests from `http://localhost:5173`.

```bash
cp .env.example .env
```

### 2. Run the backend

```bash
cd backend
python -m venv .venv

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

The API will be available at `http://localhost:8000/api/health`.

### 3. Run the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://localhost:8000`.

### Single-server production preview (without Docker)

Build the frontend once and let FastAPI serve it directly with SPA fallback:

```bash
cd frontend
npm run build

cd ../backend
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open `http://localhost:8000`.

---

## Docker

A multi-stage `Dockerfile` builds the React frontend and bundles it into a Python runtime image where FastAPI serves both `/api/*` and the SPA `index.html` fallback on `$PORT`.

### Build

```bash
docker build -t docshare .
```

### Run with SQLite (quick test)

```bash
docker run --rm -p 8000:8000 \
  -e PORT=8000 \
  -e COOKIE_SECURE=false \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  docshare
```

### Run with PostgreSQL (HTTPS production)

```bash
docker run --rm -p 8000:8000 \
  -e PORT=8000 \
  -e DATABASE_URL="postgresql://user:password@host:5432/docshare" \
  -e JWT_SECRET="your-fixed-random-value-of-32-or-more-characters" \
  docshare
```

`postgresql://` (and `postgres://`) URLs are automatically rewritten to `postgresql+psycopg://` for psycopg 3, with `pool_pre_ping=True`.

---

## Google Cloud Run & GitHub Actions CI/CD

- **GCP Project**: `PersonalProjects` (`personalprojects-yk`, region `asia-south1`)
- **Cloud Run Service**: `docshare` (`https://docshare-605829200818.asia-south1.run.app`)
- **CI/CD Workflow**: `.github/workflows/ci-cd.yml`
  - Pull requests targeting `main` run backend `pytest` and frontend `tsc -b && vite build`.
  - Pushes to `main` (and manual `workflow_dispatch` runs) run CI, authenticate to Google Cloud via keyless Workload Identity Federation (OIDC), push the Docker image to Artifact Registry, deploy to Cloud Run, and smoke-test `/api/health`.

### Connecting Neon PostgreSQL via Secret Manager

Store your Neon connection string in Secret Manager and attach it to Cloud Run (future GitHub Actions deploys use `--update-secrets` so `DATABASE_URL` is preserved automatically):

```powershell
# 1. Create secret and add your Neon connection string (no trailing newline)
gcloud secrets create DOCSHARE_DATABASE_URL --replication-policy=automatic --project=personalprojects-yk
[System.IO.File]::WriteAllText("$env:TEMP\neon_url.txt", "postgresql://neondb_owner:YOUR_PASSWORD@YOUR_NEON_HOST/neondb?sslmode=require&channel_binding=require")
gcloud secrets versions add DOCSHARE_DATABASE_URL --data-file="$env:TEMP\neon_url.txt" --project=personalprojects-yk
Remove-Item "$env:TEMP\neon_url.txt" -Force

# 2. Grant the Cloud Run runtime service account access
gcloud secrets add-iam-policy-binding DOCSHARE_DATABASE_URL `
  --member="serviceAccount:docshare-run@personalprojects-yk.iam.gserviceaccount.com" `
  --role="roles/secretmanager.secretAccessor" `
  --project=personalprojects-yk

# 3. Attach secret to Cloud Run
gcloud run services update docshare `
  --region=asia-south1 `
  --project=personalprojects-yk `
  --update-secrets="DATABASE_URL=DOCSHARE_DATABASE_URL:latest"
```

---

## Tests

Backend integration tests run via `pytest` against an isolated temporary SQLite database per test:

```bash
cd backend
pytest -v
```

Frontend type-checking and production build verification:

```bash
cd frontend
npm run build
```

Browser tests (Playwright) drive that build through a real FastAPI server and a throwaway database. Run them from a shell where the backend virtual environment is active:

```bash
cd frontend
npx playwright install chromium
npm run build && npm run test:e2e
```

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./docshare.db` | SQLAlchemy database URL. `postgresql://` is automatically rewritten to `postgresql+psycopg://`. |
| `APP_ENV` | `development` | The Docker image sets `production`, which makes a strong `JWT_SECRET` mandatory and turns on `Secure` cookies by default. |
| `JWT_SECRET` | `dev-only-insecure-secret-change-me` | HMAC secret for signing session JWTs. In production the app refuses to start unless this is a value of at least 32 characters. |
| `JWT_EXPIRE_HOURS` | `24` | Session lifetime in hours. |
| `COOKIE_SECURE` | `false`, or `true` in production | Set `true` behind HTTPS so session and CSRF cookies carry the `Secure` attribute. |
| `DEMO_USER_PASSWORD` | `DemoPass123` | Password hashed for the three seeded demo accounts. |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated list of allowed CORS origins for local dev. |
| `STATIC_DIR` | Auto-detects `frontend/dist` | Directory containing built frontend assets served by FastAPI (set to `/app/static` in Docker). |
| `PORT` | `8000` | Port Uvicorn listens on inside the Docker container. |

---

## Project Structure

```text
backend/app/
  routes/       Thin HTTP handlers
  services/     The rules: access, saving, sharing, comments, history, import, demo data
  models.py     Database tables
  schemas.py    Request and response shapes
backend/tests/  API tests
frontend/src/
  api/          One typed API client
  pages/        Sign in, home, editor
  components/   Screens and controls
  hooks/        Autosave, comments, fonts
  lib/          Formulas, Markdown export, comment positions, version comparison
frontend/e2e/   Browser tests
```
