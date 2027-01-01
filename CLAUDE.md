# CLAUDE.md

## Language

- Communicate with the user in Ukrainian.
- Write all reports, explanations, questions, and code review summaries in Ukrainian.
- Write source code, code comments, documentation, specifications, tickets, and commit messages in English.

## Agent skills

### Issue tracker

Issues and specs live as local Markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary, recorded on the `Status:` line of each issue file: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

These rules override any skill that says otherwise, including the commit step in `implement` and the parallel tickets in `implement-spec`.

### Exception: initial project skeleton

This exception applies only to the initial project skeleton. All later business features follow the general ticket rules below.

- Specification and ticket files are not required. Do not create files in `.scratch/` for the skeleton.
- Implementation follows the requirements agreed upon during the current grilling session.
- Automated checks, code review, and manual approval are still required: follow the "Implement" steps below, except for the parts that refer to a ticket file.
- After manual approval ("Рев'ю пройдено"), commit and push all skeleton changes using Conventional Commits without a ticket number, for example `feat: add project skeleton`. There is no ticket status to update.

### Implement

1. Implement only one ticket at a time.
2. When the implementation is complete, run the tests, lint, and typecheck without being asked.
3. Run `/code-review` without being asked, unless it has already run for the current implementation. The ticket's changes are still uncommitted at this point, so review the working tree against `HEAD`, including untracked files, not `<fixed-point>...HEAD`.
4. If the review finds valid problems, fix them and run the tests, lint, and typecheck again. Then re-check the fixed code to confirm that the problems are gone and that no new ones appeared.
5. Report:
   - the test, lint, and typecheck results
   - the code review report
   - the list of changed files
   - examples of real API requests and the responses received, run against the running app, with passwords and tokens masked
6. Stop and wait for the user's review. Do not commit, push, or change the ticket status yet.

### Complete

Mark a ticket as done only after the user says "Рев'ю пройдено". Then:

1. Commit all uncommitted changes that belong to the ticket.
2. Set `Status:` to `done` in the ticket's Markdown file and commit that change separately. `done` is a completion status, not a triage label.
3. Push the commits.
4. Stop. Do not start the next ticket until the user asks for it.

### Commit messages

Write commit messages in English, in Conventional Commits format. In ticket commits, use the ticket number and name as the scope:

- `feat(01-register): add user registration endpoint`
- `docs(01-register): mark ticket as done`

## Completed features

Completed feature specifications and tickets are retained in `.scratch/` for mentor review and historical reference. Do not read completed specifications or tickets by default when working on new features. Read them only when explicitly requested or when necessary to resolve a dependency.
