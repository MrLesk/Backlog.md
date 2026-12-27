## Task Execution Guide

Read this guide before planning, claiming, updating, or implementing an existing Backlog task.

### Planning Workflow

Follow this order before writing code for non-trivial work:

1. **Read the task:** `backlog task view {{TASK_ID:123}}`
2. **Review its current status, description, acceptance criteria, questions, dependencies, references, and documentation:** Confirm eligibility and scope. Check `Questions and Answers` for unanswered questions before coding and resolve open blockers first. In `Dependency Graph`, `Depends on` shows upstream blockers and `Dependents` shows downstream waiters; `unknown task ID` and `ambiguous task ID` are unresolved identities (run `backlog doctor` rather than treating them as satisfied).
   - To see which tasks can start together, run `backlog task flow --json`. Step zero includes ready and started work. A null step means a blocker needs attention. Add `-m m-1` to focus on a milestone and keep outside prerequisites visible.
3. **Claim and activate:** `backlog task edit {{TASK_ID:123}} -s "{{STATUS_ACTIVE}}" -a @your-name` (inspect configured statuses via `backlog task edit --help`).
   - Lists can include work on other branches and in linked checkouts. Edit only the selected project's file here. If the task is read-only, follow the branch named by Backlog.
   - If the task already has an assignee, the first edit stops without changing it. Review the holder, even when the name matches yours. Only when taking over intentionally, repeat the single-task edit with the printed `--take-over` revision. A different holder needs a fresh review.
4. **Research the current system.** Read linked docs and project decisions. Search for related guidance with `backlog search "exports" --type document,decision` or in the system the team uses. Check which decisions are current and approved. Inspect relevant code, tests, conventions and recent changes.
   - If the project uses Groma, follow `groma agent-instructions backlog`. Use `groma view src/components/CartDrawer.tsx --plain` to find the owning component. Add a planned link with `backlog task edit {{TASK_ID:123}} --add-ref cartdrawer` to keep existing references.
5. **Record the current plan in the task before coding:**
   - `backlog task edit {{TASK_ID:123}} --plan $'1. First step\n2. Second step'`
   - Extend an existing plan with repeatable `--append-plan`, or combine `--plan` and `--append-plan` to replace first and append in CLI order (`backlog task edit {{TASK_ID:123}} --plan "1. Revised approach" --append-plan "2. Verify it"`).
   - When you replace text that you read earlier, add `--revision` so that you do not overwrite newer changes. See `backlog agent-instructions records`.
6. **Review checkpoint:** If the plan contains a material product, architecture, or workflow decision, or the project or user requires plan review, present it and wait for explicit approval before implementation.

### Execution Workflow

Work in short verified loops:

1. Implement a focused slice and run relevant checks/tests.
2. Record meaningful progress, file links, and collaboration comments:
   - `backlog task edit {{TASK_ID:123}} --append-notes "Implemented parser and added unit tests."` (execution progress)
   - Record each changed file with `backlog task edit {{TASK_ID:123}} --add-modified-file src/parser.ts`; paths recorded earlier stay in place. `--modified-file` replaces the complete list. Groma links these project-relative paths to their saved owners.
   - `backlog task edit {{TASK_ID:123}} --comment "Confirmed schema edge case with API team." --author @your-name` (append-only discussion) Use `--author` to label comments and workflow changes with your own name. This is self-reported and leaves the assignee unchanged.
3. Keep choices about this task in its **Questions and Answers**.
   - `backlog task ask {{TASK_ID:123}} "Which columns should this export include?" --author @your-name`
   - Find open questions with `backlog task list --needs-feedback`. Read question numbers with `backlog task view {{TASK_ID:123}}` and record the answer with `backlog task answer {{TASK_ID:123}} 1 "Order ID and total." --author @your-name`.
   - Each `task answer` appends a reply. The first reply clears the question from `--needs-feedback`. Leave all replies on the task. Use `backlog task promote-answer` only if an answer sets a rule for future work across the project.
4. Keep scope aligned:
   - If new work falls outside acceptance criteria, stop and ask whether to expand the task or create follow-up work.
   - Each Definition of Done item must be one line. Repeat `--dod` for separate items.
   - `--ac` appends a single-line criterion; `--acceptance-criteria` replaces the full list while preserving check state on matching trimmed lines. Edit check states separately via `--check-ac` / `--uncheck-ac`.
   - Editing `--title` renames the Markdown file while preserving the task ID.
   - For subtasks, complete one subtask at a time with its own plan, notes, checked criteria, and summary; if assigned a single subtask, ask before starting the next.

When the work produces reusable guidance, update the relevant doc or create one. You can propose a project decision when a choice affects future tasks. Link relevant records with `backlog task edit {{TASK_ID:123}} --add-doc doc-1 --add-decision decision-1`. If the team keeps either elsewhere, link the original URL or path with `--add-doc`.

Run `backlog task edit --help` before changing unfamiliar fields. Read `backlog agent-instructions records` for docs, project decisions and drafts.

### Handoff to Finalization

Do not check acceptance criteria, write `--final-summary`, or move the task to a terminal status from this guide alone. When implementation appears complete, read `backlog agent-instructions task-finalization` and verify every criterion with objective evidence first.
