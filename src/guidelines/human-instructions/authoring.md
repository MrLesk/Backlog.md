# Authoring

Write tasks so a teammate or future agent can understand why the work matters and verify when it is done without prior conversation context.

- **Task purpose vs implementation:** Put *why* the work exists and its scope in `--description` (`-d`). Put single-line testable outcomes in `--ac` (repeatable). Use one line per Definition of Done item and repeat `--dod` for each item. Record `--plan` right before implementation so it matches the current codebase, `--append-notes` during execution, and `--final-summary` when finishing.
- **Create and update tasks:**
  - `backlog task create "Title" -d "Why this matters" --ac "First outcome" --ac "Second outcome" -l backend --priority high`
  - `backlog task view {{TASK_ID:123}} --plain` (or `--json` for structured output; piped commands default to plain text automatically)
  - `backlog task edit {{TASK_ID:123}} -s "{{STATUS_ACTIVE}}" -a @alex`
  - `backlog task edit {{TASK_ID:123}} --check-ac 1 --check-dod 1`
  - `backlog task edit {{TASK_ID:123}} --comment "Reviewed edge cases" --author @alex` Use `--author` to label comments and workflow changes with your own name. This is self-reported and leaves the assignee unchanged.
- **Comments** are appended to the task. The author is optional. In the terminal Tasks tab, press `C`, use `Tab` to switch fields and press `Ctrl+S` to post. In the browser, **Add comment** posts immediately. **Save** includes a pending comment with your task edits. A line containing only `---` separates comments in the Markdown file.
- **Work across branches**
  - Lists include changes from linked Git worktrees, which are other checkouts of this repository. Work in a separate clone appears after a push and a fetch. Run `backlog config set checkActiveBranches false` for a view of this checkout alone.
  - Edits save here. Follow the branch named by Backlog to edit a read-only record. A label change preserves the latest status, including a deliberate reopen.
  - If a task is assigned, check the holder. To take it over, repeat the single-task assignment with `--take-over` and the printed revision. If the holder changes, check again.
  - Keep your document and decision filenames. IDs live in the YAML header. Use `backlog doc adopt --all` to review existing Markdown files. Confirm the preview to assign IDs and enable automatic IDs for future files in writable sessions.
- **Link work to architecture with Groma**
  - Look up the component that owns a file with `groma view src/components/CartDrawer.tsx --plain`. Use the local ID it returns or the exact project-relative file path.
  - For a component called `cartdrawer`, use `backlog task create "Show the cart total" --ref cartdrawer` or `backlog task edit {{TASK_ID:123}} --add-ref cartdrawer` on an existing task.
  - For work across a whole scenario, reference its saved flow by its local ID, such as `--ref complete-a-purchase`. In the browser it opens the flow's walkthrough on the map of the project that owns the task.
  - Record each file you change with `backlog task edit {{TASK_ID:123}} --add-modified-file src/components/CartDrawer.tsx`. Files recorded earlier stay in the list.
  - In a workspace, match paths in `backlog workspace list` and `groma project list`. Use `backlog --project <backlog-key>` and `groma --in <groma-key>` for that child. Save the local ID without the map's `project::` prefix.
- **Task Questions and Answers**
  - Keep choices about one task here. For example, `backlog task ask {{TASK_ID:123}} "Which columns should this export include?"` and `backlog task answer {{TASK_ID:123}} 1 "Order ID and total."`. Repeat `task answer` to add another reply. Only the first answer closes the question. Find tasks waiting on answers with `backlog task list --needs-feedback --plain`.
- **Docs and project decisions**
  - Search first with `backlog search "exports" --type document,decision`. If your team keeps docs or decisions elsewhere, link the original URL or path with `--add-doc`.
  - Use a doc for reusable instructions. Try `backlog doc create "How to add an export" -p guides`, `backlog doc list`, `backlog doc search "export"` and `backlog doc view doc-1`.
  - To keep a Markdown file out of Docs, search and automatic ID assignment, run `backlog doc exclude ./README.md`. This sets `exclude-from-backlog: true` in the YAML header. Add `--undo` to show the file again.
  - Reserve decisions for choices that guide future work. For example, `backlog decision create "Use UTC for all exports" --context "Teams compare files across time zones" --decision "Write every export timestamp in UTC"`. Use `--consequences` to explain tradeoffs.
  - If a task answer already sets this project rule, you can promote it directly. For example, if question 2 covers all exports, `backlog task promote-answer {{TASK_ID:123}} 2 --title "Use UTC for all exports"` links the proposal to the answer. When there are several answers, choose one with `--answer 2` for A2. You can promote one answer per question. Mark decisions accepted only after approval.
  - Link relevant records to the task with `backlog task edit {{TASK_ID:123}} --add-doc doc-1 --add-decision decision-1`.
- **Subtasks and dependencies:**
  - Create a subtask under an existing parent task ID with `backlog task create -p {{TASK_ID:10}} "Subtask title"`.
  - Express execution order with `--dep {{TASK_ID:1}},{{TASK_ID:2}}` on `task create`. On an existing task, `backlog task edit {{TASK_ID:123}} --add-dep {{TASK_ID:3}}` keeps the other dependencies, while `--dep` replaces them all. Find unblocked tasks ready to start with `backlog task list --ready --plain`.
  - Open Flow on Tasks or a milestone, or run `backlog task flow -m m-1`. Each step waits for all its prerequisites, including those outside the milestone. In the terminal, press `V` in Tasks or Kanban to open Flow, then `Enter` for task details.
- **Paging and scripting:**
  - Plain lists and searches print 50 items per page by default; use `--max-count <n>`, `--skip <n>`, or `--count` to adjust paging, or `--json` for full structured payloads.
  - Stream live task changes with `backlog task list --plain --watch` or `backlog task list --json --watch`.
- **Drafts and milestones**
  - Capture early ideas with `backlog draft create "Idea"`, list with `backlog draft list` (`--archived` for archived drafts), and promote with `backlog draft promote DRAFT-1` (or demote a task with `backlog task demote {{TASK_ID:123}}`).
  - Group work into milestones with `backlog milestone add "Release 2.0"`, inspect with `backlog milestone list` (`--json` for scripts, `--show-completed` to include completed milestones, `--archived` for archived milestones), and assign tasks via `-m "Release 2.0"`.
- **Lifecycle (archive, restore, delete):**
  - `backlog task archive {{TASK_ID:123}}` moves finished work to `backlog/completed/` (`backlog task list --completed`) and unfinished work to `backlog/archive/tasks/` (`backlog task list --archived`), keeping its ID reserved and read-only.
  - `backlog task restore {{TASK_ID:123}}` returns a completed or archived task to the board before any further edits.
  - `backlog task delete {{TASK_ID:123}}` permanently deletes an off-board task (requiring `--force` for completed records in `backlog/completed/`) and releases its ID once no branch or worktree holds it (`doc`, `decision`, `milestone`, and `draft` follow the same `archive -> restore / delete` lifecycle).
- **Workspaces:**
  - Mount child projects with `backlog workspace add ./apps/web ./services/api`, inspect with `backlog workspace list --plain`, and target one project with `--project <project>` (or `--project .` for workspace-root records).
  - Share a milestone with `backlog milestone add "Release 2.0" --link web,api` in the workspace. `backlog milestone list` shows the progress of all linked projects together.

## More instructions

Run `backlog instructions overview` for the high-level workflow. Run `backlog agent-instructions` for the AI agent workflow guides (`task-creation`, `task-execution`, `task-finalization`, and `records`).
