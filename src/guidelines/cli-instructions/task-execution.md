## Task Execution Guide

Use this guide when you are working on an existing Backlog task.

### Planning Workflow

Before writing code for non-trivial work:

1. Read the task before mutating it:
   - `backlog task view {{TASK_ID:123}} --plain`
2. Review its current status, description, acceptance criteria, dependencies, references, and documentation. Confirm the
   task is eligible to start and remains within the requested scope.
   - The `Dependency Graph` section reads the whole context: `Depends on` is what this task transitively waits on,
     `Dependents` is what transitively waits on it. Outermost entries are direct, indented entries are transitive.
   - `unknown task ID` and `ambiguous task ID` are unresolved identities, never satisfied dependencies. The graph stops
     at one instead of guessing, so treat that branch as unknown and run `backlog doctor` before relying on it.
3. Mark it in progress and assign yourself:
   - Inspect accepted statuses if needed: `backlog task edit {{TASK_ID:123}} --help`
   - `backlog task edit {{TASK_ID:123}} -s "<active status>" -a @your-name`
4. Research the current system, including relevant code, tests, conventions, and recent changes. Do not rely on an
   implementation approach proposed when the task was created.
5. Draft an implementation plan.
6. Record the current plan in the task before implementation:
   - `backlog task edit {{TASK_ID:123}} --plan "1. ..."`
7. If the plan contains a material product, architecture, or workflow decision, or the project or user requires plan
   review, present it and wait for explicit approval before implementation. Routine plans need not block when no review
   was requested and they stay within confirmed scope.

Keep the Backlog task as the plan of record. If the approach changes, replace it with `--plan` or extend it with one
or more repeatable `--append-plan` values. When both options are provided, `--plan` replaces the existing plan first,
then each `--append-plan` value is appended in CLI order:

- `backlog task edit {{TASK_ID:123}} --append-plan "5. Verify the revised approach"`
- `backlog task edit {{TASK_ID:123}} --plan "1. Revised approach" --append-plan "2. Verify it"`

### Execution Workflow

Work in short loops:

1. Implement a focused slice.
2. Run relevant tests or checks.
3. Record useful progress:
   - `backlog task edit {{TASK_ID:123}} --append-notes "Implemented parser and added tests."`
4. If you need an answer, ask on the task:
   - `backlog task ask {{TASK_ID:123}} "Which time zone should exports use?" --author @your-name`
   - Find open questions with `backlog task list --needs-feedback --plain`, then read their numbers with `backlog task view {{TASK_ID:123}} --plain`.
   - Answer with `backlog task answer {{TASK_ID:123}} 1 "Use UTC." --author @your-name`. Asking and answering leave status, assignee, and readiness alone.

Use `backlog task edit {{TASK_ID:123}} --help` before changing unfamiliar fields.

A title edit renames the Markdown file. Keep using the task ID in dependencies and links. Across branches, files with different titles in their names belong to one task when their IDs and creation times match to the second. Use `backlog doctor` to inspect an ambiguous ID.

Replacing or clearing a legacy description, plan, notes, or final summary without section markers is refused if another
level-two heading makes its boundary ambiguous. The file stays unchanged. Stop and ask the user to add the BEGIN and
END markers named in the error around the intended section body without removing any content. Do not edit task or
draft files directly. The user should place the END marker before a separate section, or after headings that belong
to the body. Retry the CLI edit after the user repairs the boundary. Appends remain supported and keep ambiguous
sections unmarked, so later replacements remain protected.

Do not check acceptance criteria, write the final summary, or move the task to the terminal status from this guide alone. When implementation appears complete, read the finalization guide and verify each acceptance criterion with objective evidence before checking it.

### Scope Changes

If you discover work that is outside the task's acceptance criteria, stop and ask the user whether to add scope to the current task or create follow-up work. Do not silently expand the task.

### Replacing Acceptance Criteria

`--ac` adds a criterion; `--acceptance-criteria` replaces the full list. Each value must be a single line; actual line
breaks are rejected. Repeat the chosen flag for separate criteria. Matching trimmed text keeps its check state,
even after reordering. Duplicate text matches old entries in order, once per entry. New or reworded entries start
unchecked, and omitted entries are removed. Use `--check-ac` or `--uncheck-ac` in a separate edit to change check states.

### Working With Subtasks

If the user assigns a parent task and all subtasks, complete subtasks one at a time. Each subtask should have its own plan, notes, checked acceptance criteria, and final summary.

If the user assigns only one subtask, finish that subtask and ask before moving to the next one.

### Reading and Writing Backlog Data

Use CLI commands for Backlog changes:

- Read: `backlog task view {{TASK_ID:123}} --plain`
- Search: `backlog search "query" --plain`
- List with task filters: `backlog task list --status "<active status>" --assignee @your-name --labels backend --search "auth" --limit 20 --plain`
- Update: `backlog task edit {{TASK_ID:123}} ...`
- Create docs: `backlog doc create "Title"`
- Edit managed docs by ID: `backlog doc edit doc-1 --content "Markdown"`. For ordinary Markdown in the configured docs folder, use its exact relative path: `backlog doc view ./guides/README.md --plain`, `backlog doc edit ./guides/README.md --title "Guide"`, or `backlog doc adopt ./guides/README.md` to promote it into a managed `doc-N` record.
- Archive docs: `backlog doc archive doc-1` moves the file to `backlog/archive/docs/`. The ID stays reserved. The document stays viewable with `backlog doc view` and is read-only. Tasks and drafts whose documentation names the file are printed, not changed.
- Restore docs: `backlog doc restore doc-1` moves an archived document back to `backlog/docs/` with the same ID.
- Delete docs: archive first, then `backlog doc delete doc-1`. Delete asks no question, removes the file and releases the ID. Tasks and drafts whose documentation names the file are printed, not changed.
- Decisions follow the same steps: `backlog decision archive decision-1` moves the file to `backlog/archive/decisions/`, keeps the ID reserved and makes the decision read-only; `backlog decision restore decision-1` brings it back; `backlog decision delete decision-1` removes an archived decision without a question and releases the ID. Tasks and drafts whose documentation names the file are printed, not changed.

For documentation and governing decision links on tasks or drafts, `task edit` and `draft edit` use `--doc` / `--decision` to replace the full list. Use
`--add-doc` / `--remove-doc` or `--add-decision` / `--remove-decision` to change individual entries; all accept repeated flags or comma-separated values.
Use `--clear-docs` or `--clear-decisions` to remove all entries. Do not combine replacement or clear flags with add/remove flags.

If an answer establishes a project rule, run `backlog task promote-answer {{TASK_ID:123}} 1 --title "Use UTC for exports"`. The proposed decision uses the answer as its text unless you supply `--decision`. Task and decision each name the other. Repeating promotion returns the existing decision.

For programmatic reads, `task list`, `task view`, `task <id>`, `draft list`, `doc list`, `doc view`, `doc search`, `decision list`, `decision view`, `decision search`, and `search` accept `--json`. JSON mode is noninteractive, versioned, and cannot be combined with `--plain`.

Do not edit Backlog markdown files directly. The CLI preserves metadata, IDs, filenames, relationships, and structured sections.

### Finishing

When implementation is complete, continue with:

```bash
backlog agent-instructions task-finalization
```
