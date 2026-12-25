## Task Creation Guide

Read this guide before creating, scoping, or splitting Backlog tasks.

### 1. Search First

Look for existing tasks, relevant docs and project decisions before defining scope. Check off-board history for earlier work.

- `backlog search "desktop app"` (active tasks, docs, and decisions; supports `-a`, `-l`, `--task-type`, `--modified-file`)
- `backlog task list --exclude-status "{{STATUS_FINAL}}"`
- `backlog task list --type {{TASK_TYPE:1}} --search "desktop app" --labels frontend,bug --limit 20`
- `backlog task list --completed --search "desktop app"` (or `--archived` for parked unfinished tasks)
- `backlog task view {{TASK_ID:123}}`

Filter large backlogs with `--status`, `--exclude-status` (repeatable or comma-separated), `--type` (repeatable or comma-separated), `--assignee`, `--unassigned`, `--parent`, `--priority`, `--labels`, `--search`, `--ready`, `--needs-feedback`, `--completed`, `--archived`, or `--limit`, or check totals first with `--count`.

### 2. Scope and Structure

Keep each task small enough for one focused, reviewable pull request:

- **Single task:** One coherent change in one reviewable unit.
- **Subtasks (`-p`):** Shared goal inside one subsystem. Pass an existing parent task ID (`backlog task create -p {{TASK_ID:10}} "Wire IPC"`). Do not pass milestone IDs such as `m-0` to `--parent`; assign milestones with `--milestone` (`-m`).
- **Dependencies (`--dep`):** Work that waits for another task in the same project (`backlog task create "Add bulk update UI" --dep {{TASK_ID:21}}`).

### 3. Write Self-Contained Tasks

Write every task so a future human or agent can act on it without prior chat history:

- **Title:** Specific outcome-oriented summary.
- **Description (`-d`):** Capture *why* the task exists: the problem, trigger, or user need behind it, plus context not obvious from the code. Acceptance criteria state what will be true when finished; do not restate them in `-d`.
- **Acceptance criteria (`--ac`):** Specific, testable, single-line outcomes (repeat `--ac` for each item; embedded line breaks are rejected).
- **Assignee (`-a`):** Known owner; omitting `-a` applies configured `defaultAssignee` when set, while `-a ""` leaves the task unassigned.
- **Links** — Link relevant guidance with `--doc` (ID, URL or path). Use `--decision` only for an existing project decision that governs this work. For example, `--doc doc-1 --decision decision-1` links both records.
  - For a Groma project, link planned work with a local element ID (`--ref cartdrawer`), a local flow ID for work across a whole scenario (`--ref complete-a-purchase`) or exact project-relative source path (`--ref src/App.tsx`). A combined map adds a `project::` prefix only for display. Omit it from the task.
- **Definition of Done** — Project defaults apply automatically. Add `--dod` only for task-specific checks. Each item must be one line. Repeat `--dod` for separate items.
- **Questions and Answers** — Keep task-specific choices here. After creating the task, ask `backlog task ask {{TASK_ID:123}} "Which columns should this export include?" --author @your-name`. Record the answer with `backlog task answer`. Find pending questions with `backlog task list --needs-feedback`.
- **No premature plans:** For future work, do **not** add `--plan` or speculative implementation steps at creation time. The worker researches the codebase and records `--plan` when activating the task. The narrow exception is already-started work created directly in a configured active status (such as `{{STATUS_ACTIVE}}`).

Example:

```bash
backlog task create "Add project search" \
  -d "Finding anything means running three separate commands, and matches in the ones you skip are missed silently. One search command covers tasks, docs, and decisions." \
  --ac "Search returns matching tasks by title and description" \
  --ac "Search supports --json output" \
  --ac "Tests cover task, document, and decision results"
```

Too thin: `-d "Users can search tasks, docs, and decisions from one CLI command."` states the change without the need, so a future worker cannot weigh scope or tradeoffs.

### Shell Quoting for Literal Backticks

Unescaped backticks inside double-quoted shell arguments trigger command substitution before Backlog.md receives the text (`Backlog.md cannot recover the original text after the shell has already executed it`). Single-quote arguments that contain Markdown code spans:

```bash
backlog task create 'Document `backlog init` setup' \
  --ac 'Instructions mention `backlog init --defaults` literally'
```

### Handoff

Report created task IDs, titles, and acceptance criteria to the user. If you continue from task creation into implementation in the same session, stop and read `backlog agent-instructions task-execution` before viewing, claiming, planning, editing, or implementing a task.
