## Records and Lifecycle Guide

Read this guide when creating, editing, linking, moving, archiving, restoring, or deleting documents, decisions, drafts, or tasks.

### Decision Records (`backlog decision`)

- **Create and read:** `backlog decision create "Title" --context "Why" --decision "Choice"` (`--consequences`, `--alternatives`, `-s <status>`). Read with `backlog decision view decision-1` (also reads archived decisions) or `backlog decision list` (`--archived`, `-s`, `--search`, `--json`).
- **Edit sections and status:** `backlog decision edit decision-1 -t "New title" --context "Updated context"`. Multi-line section values require real newlines (`--context $'First line\nSecond line'`); an empty string `""` clears a section and omitted flags keep existing text. Run `backlog config get decisionStatuses` to inspect configured statuses.
- **Transitions and supersession:** Use `backlog decision accept decision-1`, `backlog decision reject decision-1`, or `backlog decision supersede decision-1 --with decision-2` (`backlog decision supersede decision-1 "Replacement title" --decision "New choice"` creates and links atomically). For low-level link updates, `backlog decision edit decision-1 --superseded-by decision-2` sets the link (`""` clears it; self-links and cycles are rejected).
- **Promote a task answer:** `backlog task promote-answer {{TASK_ID:123}} 1 --title "Use UTC for exports"` creates a proposed decision from an answered task question and cross-links both records (idempotent on repeat calls).

### Documents and Drafts (`backlog doc`, `backlog draft`)

- **Documents:** `backlog doc create "Title" -p guides -c "# Body"`, `backlog doc list` (`--archived`, `-t`, `--search`, `--json`), `backlog doc search "query"`. View or edit managed docs by ID (`backlog doc view doc-1`, `backlog doc edit doc-1 --content "Markdown"`) and ordinary files under `backlog/docs/` by `./`-prefixed relative path (`backlog doc view ./guides/README.md`, `backlog doc edit ./guides/README.md --title "Guide"`). Promote an ordinary file to a managed `doc-N` record with `backlog doc adopt ./guides/README.md`.
- **Drafts:** Capture exploratory ideas with `backlog draft create "Idea"`, update with `backlog draft edit DRAFT-1`, promote to an active task with `backlog draft promote DRAFT-1`, or return a task to drafts with `backlog task demote {{TASK_ID:123}}`.
- **Task and draft links:** On `task edit` and `draft edit`, `--doc` and `--decision` replace the full list (or `""` clears it); `--add-doc`/`--remove-doc` and `--add-decision`/`--remove-decision` edit incrementally; `--clear-docs` and `--clear-decisions` clear all entries. Do not mix replace/clear flags with add/remove flags.
- **Workspace moves:** Move managed docs or decisions between a child project and workspace root with `backlog doc promote doc-1 --project <project>`, `backlog doc demote doc-1 [--project <project>]`, `backlog decision promote decision-1 --project <project>`, and `backlog decision demote decision-1 [--project <project>]`.

### Archive, Restore, and Two-Step Delete

Leave finished tasks on the board until periodic cleanup (`backlog cleanup`).

- **Archive (`backlog task archive {{TASK_ID:123}}`, `backlog doc archive doc-1`, `backlog decision archive decision-1`):** Moves the file to `backlog/archive/tasks/`, `backlog/archive/docs/` (preserving relative path), or `backlog/archive/decisions/`. Use for finished tasks during cleanup, or canceled, duplicate, or invalid work at any time. The ID stays reserved, links remain intact, and the record stays viewable via `view` as read-only. A dependency on an archived task counts as satisfied only when that task is in the final status. Tasks and drafts whose documentation names the moved file are printed, not changed.
- **Restore (`backlog task restore {{TASK_ID:123}}`, `backlog doc restore doc-1`, `backlog decision restore decision-1`):** Moves an archived record back to `backlog/tasks/`, `backlog/docs/`, or `backlog/decisions/` keeping its ID (and status, for tasks) so it can be edited again.
- **Delete (archive first, then `backlog task delete {{TASK_ID:123}}`, `backlog doc delete doc-1`, or `backlog decision delete decision-1`):** It asks no question, permanently removes the archived file, and releases the ID once no other file, branch, or worktree still holds the record. `task delete` removes dependencies and references other tasks and drafts hold to the task (printing changed records) and refuses when subtasks or draft subtasks exist. For `doc delete` and `decision delete`, tasks and drafts whose documentation names the file are printed, not changed.
