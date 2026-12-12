# Authoring

Write tasks so a teammate or future agent can understand why the work matters and verify when it is done without prior conversation context.

- **Task purpose vs implementation:** Put *why* the work exists and its scope in `--description` (`-d`). Put single-line testable outcomes in `--ac` (repeatable). Record `--plan` right before implementation so it matches the current codebase, `--append-notes` during execution, and `--final-summary` when finishing.
- **Create and update tasks:**
  - `backlog task create "Title" -d "Why this matters" --ac "First outcome" --ac "Second outcome" -l backend --priority high`
  - `backlog task view {{TASK_ID:123}} --plain` (or `--json` for structured output; piped commands default to plain text automatically)
  - `backlog task edit {{TASK_ID:123}} -s "{{STATUS_ACTIVE}}" -a @alex`
  - `backlog task edit {{TASK_ID:123}} --check-ac 1 --check-dod 1`
  - `backlog task edit {{TASK_ID:123}} --comment "Reviewed edge cases" --comment-author @alex`
- **Link work to architecture with Groma**
  - Look up the component that owns a file with `groma view src/components/CartDrawer.tsx --plain`. Use the local ID it returns or the exact project-relative file path.
  - For a component called `cartdrawer`, use `backlog task create "Show the cart total" --ref cartdrawer` or `backlog task edit {{TASK_ID:123}} --add-ref cartdrawer` on an existing task.
  - Record the files you changed with `backlog task edit {{TASK_ID:123}} --modified-file src/App.tsx --modified-file src/components/CartDrawer.tsx`. This replaces the whole list, so include earlier files too.
  - In a workspace, match paths in `backlog workspace list` and `groma project list`. Use `backlog --project <backlog-key>` and `groma --in <groma-key>` for that child. Save the local ID without the map's `project::` prefix.
- **Questions and decisions:**
  - Ask and answer open questions on a task: `backlog task ask {{TASK_ID:123}} "Question?"` and `backlog task answer {{TASK_ID:123}} 1 "Answer"`. Find tasks waiting on answers with `backlog task list --needs-feedback --plain`.
  - Promote an answer to a project decision with `backlog task promote-answer {{TASK_ID:123}} 1 --title "Decision title"`, or author decisions directly with `backlog decision create "Title" --context "Why" --decision "Choice" --consequences "Tradeoffs"`.
- **Subtasks and dependencies:**
  - Create a subtask under an existing parent task ID with `backlog task create -p {{TASK_ID:10}} "Subtask title"`.
  - Express execution order with `--dep {{TASK_ID:1}},{{TASK_ID:2}}`. Find unblocked tasks ready to start with `backlog task list --ready --plain`.
  - Open Flow on Tasks or a milestone, or run `backlog task flow -m m-1`. Each step waits for all its prerequisites, including those outside the milestone. Try `backlog task flow --preview-done {{TASK_ID:1}}` without changing task files. In Tasks or Kanban in the terminal, press `V` for Flow, `Space` to preview and `U` to undo.
- **Paging and scripting:**
  - Plain lists and searches print 50 items per page by default; use `--max-count <n>`, `--skip <n>`, or `--count` to adjust paging, or `--json` for full structured payloads.
  - Stream live task changes with `backlog task list --plain --watch` or `backlog task list --json --watch`.
- **Drafts, documents, and milestones:**
  - Capture early ideas with `backlog draft create "Idea"`, list with `backlog draft list` (`--archived` for archived drafts), and promote with `backlog draft promote DRAFT-1` (or demote a task with `backlog task demote {{TASK_ID:123}}`).
  - Manage documents under `backlog/docs/` with `backlog doc create "Title" -p guides`, `backlog doc list`, `backlog doc search "query"`, and `backlog doc view doc-1`.
  - Group work into milestones with `backlog milestone add "Release 2.0"`, inspect with `backlog milestone list` (`--archived` for archived milestones), and assign tasks via `-m "Release 2.0"`.
- **Lifecycle (archive, restore, delete):**
  - `backlog task archive {{TASK_ID:123}}` moves finished work to `backlog/completed/` (`backlog task list --completed`) and unfinished work to `backlog/archive/tasks/` (`backlog task list --archived`), keeping its ID reserved and read-only.
  - `backlog task restore {{TASK_ID:123}}` returns a completed or archived task to the board before any further edits.
  - `backlog task delete {{TASK_ID:123}}` permanently deletes an off-board task (requiring `--force` for completed records in `backlog/completed/`) and releases its ID once no branch or worktree holds it (`doc`, `decision`, `milestone`, and `draft` follow the same `archive -> restore / delete` lifecycle).
- **Workspaces:**
  - Mount child projects with `backlog workspace add ./apps/web ./services/api`, inspect with `backlog workspace list --plain`, and target one project with `--project <project>` (or `--project .` for workspace-root records).

## More instructions

Run `backlog instructions overview` for the high-level workflow. Run `backlog agent-instructions` for the AI agent workflow guides (`task-creation`, `task-execution`, `task-finalization`, and `records`).
