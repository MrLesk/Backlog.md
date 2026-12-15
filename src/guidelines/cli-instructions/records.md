## Records and Lifecycle Guide

Tasks, documents and decisions can come from other branches and open worktrees. A worktree is another checkout of this repository. Open the source branch to edit a read-only record. Drafts are local.

Document and decision IDs live in the YAML header. Filenames can be arbitrary. In a writable terminal or browser session, `autoAssignDocumentIds` assigns IDs to new Markdown files under docs. To enable it for an existing collection, review `backlog doc adopt --all` with the project owner before confirming the selection with `--confirm` and its printed revision. A list or search never assigns IDs.

Files with `exclude-from-backlog: true` in the YAML header stay out of Docs, search and ID assignment. Use `backlog doc exclude ./README.md` to set the flag and add `--undo` to remove it. Existing IDs stay reserved.

### Choose the right record

- **Task Questions and Answers** — Which columns belong in this export? Keep the question and its answer on that task with `backlog task ask` and `backlog task answer`.
- **Document** — How do contributors add an export? Write reusable instructions or update the existing guide.
- **Project decision** — Why do all exports use UTC? Record a choice that governs future work, its rationale and its consequences. A choice for a single task stays in Questions and Answers.

Search first with `backlog search "exports" --type document,decision`. If the user or project keeps docs or decisions elsewhere, use that system for those records and link the original URL or path with `--add-doc`. Avoid duplicate records.

### Project decisions (`backlog decision`)

You can propose a project choice for review. Mark it accepted only when the user or project maintainers have approved it.

- **Create and read:** `backlog decision create "Title" --context "Why" --decision "Choice"` (`--consequences`, `--alternatives`, `-s <status>`). Read or search with `backlog decision view decision-1` (also reads archived decisions), `backlog decision list` (`--archived`, `-s`, `--search`, `--json`), or `backlog decision search "query"`.
- **Edit sections and status:** `backlog decision edit decision-1 -t "New title" --context "Updated context"`. Multi-line section values require real newlines (`--context $'First line\nSecond line'`); an empty string `""` clears a section and omitted flags keep existing text. Run `backlog config get decisionStatuses` to inspect configured statuses.
- **Transitions and supersession:** Use `backlog decision accept decision-1`, `backlog decision reject decision-1`, or `backlog decision supersede decision-1 --with decision-2` (`backlog decision supersede decision-1 "Replacement title" --decision "New choice"` creates and links atomically). For low-level link updates, `backlog decision edit decision-1 --superseded-by decision-2` sets the link (`""` clears it; self-links and cycles are rejected).
- **Promote an answer only when it sets a project rule.** If the answer to question 2 explicitly applies to all exports, `backlog task promote-answer {{TASK_ID:123}} 2 --title "Use UTC for all exports"` creates a proposal and links it to the answer. Repeating the command returns the same record.

### Documents and Drafts (`backlog doc`, `backlog draft`)

- **Documents:** `backlog doc create "Title" -p guides -l guide -c "# Body"`, `backlog doc list` (`--archived`, `-l`, `--search`, `--json`), `backlog doc search "query"`. View or edit managed docs by ID (`backlog doc view doc-1`, `backlog doc edit doc-1 --content "Markdown"`, plus `-l/--label`, `--add-label`, `--remove-label`, `--clear-labels`) and ordinary files under `backlog/docs/` by `./`-prefixed relative path (`backlog doc view ./guides/README.md`, `backlog doc edit ./guides/README.md --title "Guide"`). Promote an ordinary file to a managed `doc-N` record with `backlog doc adopt ./guides/README.md`.
- **Drafts:** Capture exploratory ideas with `backlog draft create "Idea"`, list with `backlog draft list` (`--archived`, `--plain`, `--json`), update with `backlog draft edit DRAFT-1`, promote to an active task with `backlog draft promote DRAFT-1`, return a task to drafts with `backlog task demote {{TASK_ID:123}}`, or archive, restore, and delete drafts (`backlog draft archive DRAFT-1`, `backlog draft restore DRAFT-1`, `backlog draft delete DRAFT-1`).
- **List flags:** Every list on `task edit` and `draft edit` (labels, dependencies, references, documentation, decisions, modified files) and document labels on `doc edit` follow one rule. The plain flag (`--label`, `--dep`, `--ref`, `--doc`, `--decision`, `--modified-file`) replaces the whole list and `""` clears it; `--add-*` and `--remove-*` change single entries and keep the rest; `--clear-*` empties the list. Do not mix a replace or clear flag with add or remove flags for the same list. Exceptions: checklists append with `--ac` and `--dod` and address items by 1-based index (`--acceptance-criteria` replaces all criteria), `-a` replaces the whole assignee list, and comments are an append-only log written with `--comment`.
- **Workspace moves:** Move managed docs or decisions between a child project and workspace root with `backlog doc promote doc-1 --project <project>`, `backlog doc demote doc-1 [--project <project>]`, `backlog decision promote decision-1 --project <project>`, and `backlog decision demote decision-1 [--project <project>]`. Backlog updates links in the workspace checkouts. Review the changes in each affected project.
- **Reading moved links:** IDs without a project belong to the current project. From the workspace root, open `.::doc-2` with `backlog --project . doc view doc-2` and `api::decision-3` with `backlog --project api decision view decision-3`.

### Archive, Restore, and Two-Step Delete

Leave finished tasks on the board until periodic cleanup (`backlog cleanup`).

- **Archive (`backlog task archive {{TASK_ID:123}}`, `backlog doc archive doc-1`, `backlog decision archive decision-1`, `backlog milestone archive m-1`):** Moves finished tasks (in the final status during cleanup) to `backlog/completed/` and unfinished canceled, duplicate, or invalid work to `backlog/archive/tasks/`, while docs, decisions, and milestones move to `backlog/archive/docs/` (preserving relative path), `backlog/archive/decisions/`, or `backlog/archive/milestones/`. Use `backlog task list --completed` to browse completed history, `backlog task list --archived` to browse parked unfinished tasks, and `backlog milestone list --archived` to list archived milestones. The ID stays reserved, links remain intact, and each task, doc, or decision stays viewable via `view` as read-only. A dependency on an archived task counts as satisfied only when that task is in the final status. Tasks and drafts whose documentation names the moved file are printed, not changed.
- **Restore (`backlog task restore {{TASK_ID:123}}`, `backlog doc restore doc-1`, `backlog decision restore decision-1`, `backlog milestone restore m-1`):** Moves a completed or archived record back to `backlog/tasks/`, `backlog/docs/`, `backlog/decisions/`, or `backlog/milestones/` keeping its ID (and status, for tasks) so it can be edited again.
- **Delete (archive first, then `backlog task delete {{TASK_ID:123}}`, `backlog doc delete doc-1`, `backlog decision delete decision-1`, or `backlog milestone delete m-1`):** Permanently removes the off-board file and releases the ID once no other file, branch, or worktree still holds the record. Deleting an unfinished task in `backlog/archive/tasks/`, doc, decision, or milestone asks no question; completed records in `backlog/completed/` require `--force`. `task delete` removes dependencies and references other tasks and drafts hold to the task (printing changed records) and refuses when subtasks or draft subtasks exist. For `doc delete` and `decision delete`, tasks and drafts whose documentation names the file are printed, not changed.
