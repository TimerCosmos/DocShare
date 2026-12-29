# AI workflow note

## Tools

- **Gemini** built the first version from a detailed prompt: the FastAPI backend, login, sharing roles, notifications, the first screens and the Cloud Run pipeline.
- **Claude** reviewed that code, fixed the problems it found, and built the redesign, sheets, text formatting, comments, suggestions, private notes, version history and live presence.

I set the scope, chose the features, tested each build in the browser, set up Neon and Google Cloud, and decided what to change.

## Where AI sped up the work

- A working full stack skeleton, with tests, from one specification.
- Finding faults by running the app rather than only reading it.
- Repetitive work: the theme, both color modes, and tests for every access level.
- Diagnosing the deployment. Cloud Run would not start because the database secret had been added as plain text.

## What was changed or rejected

| AI output | What was wrong | What happened |
| --- | --- | --- |
| Autosave in the first version | Leaving after a failed save lost the edit, documents over 64 KB lost their last edit, and staying after a tab-close warning raised a false conflict | Rewritten as one hook, with a browser test for each case |
| Notification stream | Each open tab kept a database connection, so 15 tabs froze the server | Fixed, with a test that counts connections |
| Default signing secret | Anyone could forge a login if the secret was not set | Production now refuses to start without a strong secret |
| Up to three Cloud Run instances | Live notifications only work within one instance | Limited to one |
| First version of Suggest | The button stayed disabled with no explanation, which I found while testing | Clear labels, and a message that says what to do |
| Highlighting and underlining all commented text | Too noisy to read | Only the author's picture is shown, with the comment on hover |
| Security basics | No limit on login attempts, no browser security headers, a container running as root, and no guard against a small file that unpacks to gigabytes | Found in a security review and fixed |
| Headings and lists | They changed every line of a paragraph made with Shift+Enter | They now apply only to the selected lines |

## How the result was checked

- **Correctness:** automated backend and browser tests. The autosave faults were first reproduced by failing tests and then fixed. The backend tests were also run against PostgreSQL, not only SQLite.
- **User experience:** I tested the builds myself, with a second account, and sent back screenshots of what felt wrong. Several features changed because of this.
- **Reliability:** the pipeline runs all tests before a deployment, and checks the live health endpoint after it.

AI wrote most of the code. It also made mistakes with confidence, including wrong first guesses about the cause of a bug. What caught them was running the software and not accepting an explanation until a test agreed with it.
