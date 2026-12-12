## Task Execution Guide

Read this guide before planning, claiming, updating, or implementing an existing Backlog task.

### Planning Workflow

Follow this order before writing code for non-trivial work:

1. **Read the task:** `backlog task view {{TASK_ID:123}}`
2. **Review its current status, description, acceptance criteria, questions, dependencies, references, and documentation:** Confirm eligibility and scope. Check `Questions and Answers` for unanswered questions before coding and resolve open blockers first. In `Dependency Graph`, `Depends on` shows upstream blockers and `Dependents` shows downstream waiters; `unknown task ID` and `ambiguous task ID` are unresolved identities (run `backlog doctor` rather than treating them as satisfied).
   - To compare execution orders, run `backlog task flow --json`. Step zero includes ready and started work. A null step means a blocker needs attention. Add `-m m-1` to focus on a milestone and keep outside prerequisites visible. Repeat `--preview-done {{TASK_ID:1}}` with successive unblocked IDs to simulate completion. A preview never changes records or authorizes work on another task.
3. **Claim and activate:** `backlog task edit {{TASK_ID:123}} -s "{{STATUS_ACTIVE}}" -a @your-name` (inspect configured statuses via `backlog task edit --help`).
4. **Research the current system:** Inspect relevant code, tests, conventions, and recent changes rather than relying on assumptions from creation time.
   - If the project uses Groma, follow `groma agent-instructions backlog`. Use `groma view src/components/CartDrawer.tsx --plain` to find the owning component. Add a planned link with `backlog task edit {{TASK_ID:123}} --add-ref cartdrawer` to keep existing references.
5. **Record the current plan in the task before coding:**
   - `backlog task edit {{TASK_ID:123}} --plan $'1. First step\n2. Second step'`
   - Extend an existing plan with repeatable `--append-plan`, or combine `--plan` and `--append-plan` to replace first and append in CLI order (`backlog task edit {{TASK_ID:123}} --plan "1. Revised approach" --append-plan "2. Verify it"`).
6. **Review checkpoint:** If the plan contains a material product, architecture, or workflow decision, or the project or user requires plan review, present it and wait for explicit approval before implementation.

### Execution Workflow

Work in short verified loops:

1. Implement a focused slice and run relevant checks/tests.
2. Record meaningful progress, file links, and collaboration comments:
   - `backlog task edit {{TASK_ID:123}} --append-notes "Implemented parser and added unit tests."` (execution progress)
   - `--modified-file` replaces the complete list. Read the task first, keep existing paths and repeat the flag for each changed file, e.g. `backlog task edit {{TASK_ID:123}} --modified-file src/parser.ts --modified-file src/parser.test.ts`. Groma links these project-relative paths to their saved owners.
   - `backlog task edit {{TASK_ID:123}} --comment "Confirmed schema edge case with API team." --comment-author @your-name` (append-only discussion)
3. Record open questions on the task when blocked on a decision or handing off asynchronously:
   - `backlog task ask {{TASK_ID:123}} "Which time zone should exports use?" --author @your-name`
   - List open questions with `backlog task list --needs-feedback`, read question numbers with `backlog task view {{TASK_ID:123}}`, and answer with `backlog task answer {{TASK_ID:123}} 1 "Use UTC." --author @your-name`.
   - When an answered question sets a lasting project rule, promote it to a decision with `backlog task promote-answer {{TASK_ID:123}} 1 --title "Use UTC for exports"`.
4. Keep scope aligned:
   - If new work falls outside acceptance criteria, stop and ask whether to expand the task or create follow-up work.
   - `--ac` appends a single-line criterion; `--acceptance-criteria` replaces the full list while preserving check state on matching trimmed lines. Edit check states separately via `--check-ac` / `--uncheck-ac`.
   - Editing `--title` renames the Markdown file while preserving the task ID.
   - For subtasks, complete one subtask at a time with its own plan, notes, checked criteria, and summary; if assigned a single subtask, ask before starting the next.

Run `backlog task edit --help` before changing unfamiliar fields, and read `backlog agent-instructions records` when creating, linking, promoting, or archiving docs, decisions, or drafts.

### Handoff to Finalization

Do not check acceptance criteria, write `--final-summary`, or move the task to a terminal status from this guide alone. When implementation appears complete, read `backlog agent-instructions task-finalization` and verify every criterion with objective evidence first.
