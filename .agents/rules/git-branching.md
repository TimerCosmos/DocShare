---
trigger: always_on
description: Enforce Git branching strategy in DocShare — never commit directly to main.
---

# DocShare Git & Branching Strategy

- **Never commit directly to `main`.** Always create and switch to a dedicated branch before committing (`feat/<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`, `refactor/<topic>`, `test/<topic>`).
- If this workspace does not have Git initialized yet, ask the user whether to initialize Git before making commits; when confirmed, initialize with `main` as the default branch and do all feature/fix work on topic branches.
- Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`) and verify tests/build before merging into `main` on user request.
