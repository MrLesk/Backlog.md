## Backlog.md Agent Overview

Backlog.md tracks committed repository work: tasks, plans, documents, decisions, and milestones.

### When to Track Work

Search for existing work first. Create a task when work requires planning, decisions, or handoff notes; skip task creation for pure questions, read-only exploration, and trivial mechanical edits.

### Find and Read Work

- `backlog search "query"` (`--type task,document,decision`, `-a @name`, `-l label`, `--modified-file src/path.ts`)
- `backlog statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`)
- `backlog task list --ready` (or `--needs-feedback` for open questions, `--completed` for finished history, `--archived` for parked work)
- `backlog task list --status "{{STATUS_ACTIVE}}" --search "login"`
- `backlog task view {{TASK_ID:123}}`
- If the project uses Groma, run `groma agent-instructions backlog` for architecture links. Use `groma view <id-or-path> --plain` to read a saved element or find a file's owner without scanning.

### CLI Rules

- **Output modes:** Non-TTY commands print plain text automatically. For programmatic reads, `statistics`, `search`, `task list`, `task view`, `task <id>`, `draft list`, `doc list`, `doc view`, `doc search`, `decision list`, `decision view`, and `decision search` accept `--json` (`task list --json --watch` emits complete replacement snapshots).
- **Branch scope:** `task list`, `task view`, and `task <id>` read the working copy only, unless the project config sets `cli_reads_active_branches: true`; then they report a task's status as the board does, across active branches.
- **Paging:** Plain list and search commands print 50 items per page by default and end with the `Next:` command when cut. Use `--max-count <n>`, `--skip <n>`, or `--count` to control paging.
- **Mutations:** Never edit task, draft, document, decision, or milestone Markdown files directly; use the `backlog` CLI so metadata, relationships, and history stay consistent. `task create` and `task edit` print a compact confirmation; run `backlog task view <id>` only if you need to read the full record back.
