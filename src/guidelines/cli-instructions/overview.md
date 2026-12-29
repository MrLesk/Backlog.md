## Backlog.md Agent Overview

### Where to record work

Search first. Create a task for work that needs planning, decisions or handoff notes. Skip task creation for pure questions, read-only exploration and trivial mechanical edits.

- Keep scope, plans and progress on the **task**. Record choices specific to that task in its **Questions and Answers** (`backlog task ask`, `backlog task answer`).
- Use a **doc** for knowledge others can reuse, such as a guide to adding an export.
- Use a **project decision** only for a choice that guides future work, such as using UTC for all exports. Record why it matters.
- Use a **draft** for an idea still under consideration.

Use your judgment to create or update docs and propose project decisions when useful. If the user or project has chosen another system for either, use it for that purpose and link to the original.

### Find and Read Work

- `backlog search "query"` (`--type task,document,decision`, `-a @name`, `-l label`, `--modified-file src/path.ts`)
- `backlog statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`)
- `backlog task list --ready` (or `--needs-feedback` for open questions, `--completed` for finished history, `--archived` for parked work)
- `backlog task flow --json` shows ready work, blockers and dependency steps. Add `-m m-1` for a milestone.
- `backlog task list --status "{{STATUS_ACTIVE}}" --search "login"`
- `backlog task view {{TASK_ID:123}}`
- If the project uses Groma, run `groma agent-instructions backlog` for architecture links. Use `groma view <id-or-path> --plain` to read a saved element or find a file's owner without scanning.

### CLI Rules

- **Output modes:** Non-TTY commands print plain text automatically. For programmatic reads, `statistics`, `search`, `task list`, `task flow`, `task view`, `task <id>`, `draft list`, `milestone list`, `doc list`, `doc view`, `doc search`, `decision list`, `decision view`, `decision search`, `config get`, and `config list` accept `--json` (`task list --json --watch` emits complete replacement snapshots).
- **Paging:** Plain list and search commands print 50 items per page by default and end with the `Next:` command when cut. Use `--max-count <n>`, `--skip <n>`, or `--count` to control paging.
- **Mutations:** Never edit task, draft, document, decision, or milestone Markdown files directly; use the `backlog` CLI so metadata, relationships, and history stay consistent. `task create` and `task edit` print a compact confirmation; run `backlog task view <id>` only if you need to read the full record back.
