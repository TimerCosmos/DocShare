# DocShare submission

**Live app:** https://docshare-605829200818.asia-south1.run.app

**Source:** https://github.com/TimerCosmos/DocShare

**Walkthrough video:** the link is in `VIDEO_URL.txt`

**Google Drive:** this folder holds everything listed below. The source code is in `DocShare-source.zip`.

## Demo accounts

All three use the password `DemoPass123`. On the sign-in page, click a name to fill in the form.

| Account | Email | What to look at |
| --- | --- | --- |
| Alice | `alice@demo.test` | Owns **Launch plan** and **Team budget** |
| Bob | `bob@demo.test` | Can comment on **Launch plan** and edit **Team budget** |
| Carol | `carol@demo.test` | Can only view **Launch plan** |

The first request after a quiet period can take several seconds while the server starts.

## Five-minute review

Use Alice in a normal window and Bob in a private one.

1. As Alice, open **Launch plan**. Rest the pointer on Bob's picture to read his comment, then click it to open the thread.
2. Accept Bob's suggestion. The text changes and keeps its formatting.
3. Open **History** in the side panel and click the newest version to see what changed. Restore an older one.
4. Open **Writing guide** in both windows and type as Bob. Alice sees his name where he is typing, and his text within a second or two.
5. As Carol, open the same document. She can read it and keep private notes, but not edit.
6. As Alice, open **Team budget**, change a number and watch the totals.
7. On the home page, use **Import a file** with a `.docx`, `.md`, `.txt` or `.csv` file.

## What is included

| Item | Where |
| --- | --- |
| Source code | `DocShare-source.zip`, or `backend/` and `frontend/` on GitHub |
| Setup and run instructions | `README.md` |
| Architecture note, with diagrams | `ARCHITECTURE.md`, `ARCHITECTURE.pdf` |
| AI workflow note | `AI_WORKFLOW.md`, `AI_WORKFLOW.pdf` |
| Walkthrough video link | `VIDEO_URL.txt` |
| Screenshots | `screenshots/` |
| Tests and deployment pipeline | `backend/tests/`, `frontend/e2e/`, `.github/workflows/ci-cd.yml` |

## Status

**Working:** accounts, creating, renaming, editing and autosaving documents, text formatting and uploaded fonts, file import, five access levels, comments, suggestions, private notes, live notifications, seeing who is in a file and where, receiving their changes, version history with comparison and restore, sheets with formulas, Markdown, CSV and PDF export, light and dark themes.

**Partial:**

- Two people can work in one file and receive each other's saves. If both have unsaved edits at the same moment, the second save is stopped with a warning. Nothing is overwritten, but the edits are not merged.
- Sheets have five functions, no cell formatting, and at most 500 rows.
- Images inside imported `.docx` files are skipped.

**Next, with another 2 to 4 hours:** merge simultaneous edits with Yjs, add password reset by email, and replace the startup schema changes with Alembic migrations.
