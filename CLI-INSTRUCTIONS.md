# CLI Reference

Full command reference for Backlog.md. For getting started, see [README.md](README.md).

All examples use the `backlog` command, available after installing the `backlog.md` package globally (`npm i -g backlog.md`) or as a project dependency. For one-off runs without installing, use the full package name — `npx backlog.md <command>`, e.g. `npx backlog.md board`; without an install, `npx backlog` resolves to an unrelated third-party npm package, not this tool.

## Project Setup

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Initialize project | `backlog init [project-name]` (creates backlog structure with a minimal interactive flow) |
| Re-initialize | `backlog init` (preserves existing config, allows updates) |
| Advanced settings wizard | `backlog config` (no args) — launches the full interactive configuration flow |

`backlog init` keeps first-run setup focused on the essentials:
- **Project name** – identifier for your backlog (defaults to the folder name on a first run and to the existing project name when init runs again).
- **Backlog folder** – choose `backlog/`, `.backlog/`, or a custom project-relative path.
- **Config location** – for built-in folders, choose folder-local `config.yml` or root `backlog.config.yml`; custom paths use root `backlog.config.yml`.
- **Advanced settings** – choose whether to run the [advanced wizard](ADVANCED-CONFIG.md).
- **Agent instructions** – choose whether to add missing Backlog sections to `AGENTS.md` and an existing `CLAUDE.md`. Backlog preserves your other text.

The advanced wizard includes interactive Definition of Done defaults editing (add/remove/reorder/clear), so project checklist defaults can be managed without manual YAML edits.

You can rerun the wizard anytime with `backlog config`. Scripted setups can pass `--defaults`, `--no-git`, `--task-prefix <prefix>`, `--backlog-dir <path>`, and `--config-location <folder|root>`.

Scripted runs install instructions by default. Use `backlog init "Shop" --defaults --no-agent-instructions` to skip new sections. Only `backlog init` can add them. Existing outdated sections are refreshed on init, during a data upgrade and when you open the terminal or web interface.

**Upgrading from 1.x?** Read the [2.0 upgrade guide](MIGRATING-TO-2.0.md) first. The first project command automatically upgrades task categories, document tags and completed archives. Then run `backlog init` to install any missing agent instructions.

Humans can run `backlog instructions` (or `backlog instructions authoring`) to read the shipped human guides, and AI agents run `backlog agent-instructions` to read the agent workflow guides.

## Work with several projects

List child project paths under `projects` in `backlog/config.yml` (or `backlog.config.yml`) or run `backlog workspace add ./services/api ./apps/web` in the folder you open as your workspace. Every project in the workspace tree must have a unique project name. Run `backlog workspace list --plain` (or `--json`) to see the project IDs, relative paths, prefixes, and task counts. Pass `--project <project>` before or after any command to run inside that project (for example, `backlog task view TASK-1 --project api --plain` or `backlog board --project api`). Pass `--project .` to target records stored directly in the workspace root.

| Action | Example |
|--------|---------|
| List workspace projects | `backlog workspace list --plain` (or `--json`) |
| Add projects to workspace | `backlog workspace add ./services/api ./apps/web` |
| Remove project from workspace | `backlog workspace remove api` |
| Target one project | `backlog --project api task list --plain` |
| Target workspace root records | `backlog --project . doc list --plain` |

Run `backlog init` in the workspace folder to install or refresh the startup instruction in `AGENTS.md` (and `CLAUDE.md` when present). The instruction runs `backlog agent-instructions` in the current folder. A person or agent starting inside a child project uses the usual project commands and sees only its own records.

## Branch visibility and concurrent edits

Task lists, search, boards, statistics and exports use the configured branches of each selected project. Documents and decisions use the same scope. Drafts stay in the current checkout. In a workspace, use `backlog --project api task view 7 --plain` to choose a project if several have task 7.

- `backlog config set checkActiveBranches false` limits the view to this checkout. With checks on, Backlog includes local branches and the files currently checked out in linked Git worktrees, including uncommitted and new files.
- With checks off, a task edit uses the text in this checkout, even if another branch has different text. To protect work elsewhere, Backlog still reads other local branches and linked worktrees, but never remote branches, when you:
  - assign a task. It reads only the copies of that task and stops if someone holds it.
  - add a dependency, also with `task create --dep`, or move a task with dependencies to drafts or back. It reads all tasks there and stops if they would form a cycle.
  - replace a decision with an existing one, with `decision supersede --with` or `decision edit --superseded-by`. It reads all decisions there and stops if they would form a cycle, or if another branch has a newer version of the decision you edit.
  - create a task, milestone, document or decision, promote a draft, or adopt a document. It reads only linked worktrees to pick a free ID. A branch without a worktree can already use that ID.
- `backlog config set activeBranchDays 0` includes all branch tips by default. A positive limit applies to historical branches. The age limit never frees an occupied ID or hides an assignment during a claim.
- `backlog config set remoteOperations false` excludes remote branches and stops fetching. With remote operations and branch checks enabled, Backlog refreshes `origin` on reads when due and about once a minute in live views. Work in a separate clone becomes visible after a push and a fetch. Run `git fetch --prune origin` for an immediate Git refresh.
- A failed fetch leaves the last fetched branches readable. Before allocating an ID or changing a task assignment, Backlog requests a fresh check when `origin` is enabled. If it fails, retry when connected or explicitly choose local operation. Independent clones cannot guarantee exclusive ownership before they exchange changes.

Each task keeps one displayed version. Changes to status, assignees and labels have independent times in `field_updated_at`. Other task content comes from one version. A label added at 10:05 does not undo a status set at 10:00. An explicit change back to an earlier status can win. For older files and hand edits, Backlog compares Git history and uses the file time for uncommitted changes when needed. Clock differences can affect the order.

Edits always target a file in the selected checkout. Follow the branch named in a refusal to edit a task, document or decision that comes from elsewhere. Local task readiness checks the prerequisites available here. A dependency finished elsewhere can still block local work.

To claim a task, use `backlog task edit 7 -a @sam`. If someone is assigned, even under the same name, the first attempt stops before applying the edit. Review the current holder. To confirm, repeat the same single-task command with the `--take-over` value printed in the refusal. If the assignment changes, review the new holder before trying again. Clearing an assignment with `--clear-assignees` also requires confirmation.

Backlog processes coordinate saves and ID allocation through short local locks. A busy record can be retried after the other edit finishes. If an editor reports that the file changed, review the latest record before replacing text. External editors and other clones do not share these locks. A successful file save can outlive a failed Git commit. Check the saved file and `git status` before repeating the command.

### Do not overwrite newer text

By default, an edit replaces the stored text, even if someone changed it after you read it. To prevent this, pass `--revision` with the revision that you read:

```bash
backlog task view 7 --plain    # prints "Revision: 3f9a1c4b2d5e"
backlog task edit 7 --plan "New plan" --revision 3f9a1c4b2d5e
```

If the task has changed in the meantime, Backlog refuses the edit, saves nothing and exits with code 1. Read the task again, add your change to the new text and repeat the edit with the new revision. `draft edit`, `doc edit` and `decision edit` have the same flag.

Use the flag when an edit replaces text that you read earlier: a description, plan, notes, final summary, document body or decision section. `--append-notes` and `--comment` keep the other text and do not need it.

- `task view`, `draft view` and `decision view` print the revision with the other metadata. `doc view --plain` prints it to stderr, because stdout is the exact file. In `--json` output, it is the `revision` field.
- A successful edit prints the new revision, so the next edit needs no new read.
- The revision of a task covers its text, status, assignees and labels as you see them, including changes from other branches, and their per-field change markers (`field_updated_at`). Its position on the board does not count. Intervening edits to protected fields invalidate earlier revisions even when a later edit restores the previous value; genuine no-op edits preserve the revision.
- The edit forms in the browser use the same check. They show a notice when a newer version exists.

## Documentation

Use the document ID for a managed record or the exact path under the configured docs folder for an ordinary Markdown file, including nested README files. Prefix the path with `./` to select that file even when a managed document has the same ID. Change its title or body with `doc edit`, adopt it into a managed ID with `doc adopt`, or press `e` in the interactive document reader. The first edit to a file without front matter saves its displayed title in a new header. Other metadata and the filename stay intact. Lifecycle commands such as archive, promote, and demote require a managed ID. Backlog.md skips files and folders whose name starts with a dot, such as `.trash/`, in the docs and decisions folders.

- Document IDs are global across all subdirectories under `backlog/docs`. You can organize files in nested folders (e.g., `backlog/docs/guides/`), and `backlog doc list` and `backlog doc view <id>` work across the entire tree. At a workspace root, `doc list`, `doc search`, `decision list`, and `decision search` aggregate across the workspace subtree, while `doc view` and `decision view` resolve unique IDs automatically.
- Use `backlog doc create "New Guide" -p guides` to create a document in a docs subdirectory. The command prints the saved project-relative path, such as `backlog/docs/guides/New-Guide.md`.
- Use `backlog doc edit doc-1 --content "Updated markdown"` to replace document content. Blank replacements are refused. To erase the whole body, use `backlog doc edit doc-1 --clear-content` without `--content`. Add `--title`, `-l/--label`, `--add-label`, `--remove-label`, `--clear-labels`, or `-p/--path` to update metadata or move the document while preserving omitted fields.
- Documents and decisions use the `id` in their YAML header. Filenames may include an old ID or no ID at all. You can rename a file while keeping its ID. Changing its title in Backlog keeps the existing filename.
- Run `backlog doc exclude ./README.md` or `backlog doc exclude doc-1` to set `exclude-from-backlog: true` in the YAML header. This hides the file from Docs and search and skips automatic ID assignment. Existing IDs stay reserved. Add `--undo` to remove the flag. Any filename works.
- Use `backlog doc adopt ./guides/README.md` to assign a `doc-N` ID in place. To review a collection, run `backlog doc adopt --all` and repeat it with `--confirm` and the printed revision. A change to the selection or file contents requires a fresh preview.
- Confirmation enables `autoAssignDocumentIds`. New projects without existing unnumbered documents start with it on. The interactive terminal and browser assign IDs in the open project after a file settles. Lists, search, `--watch` and exports leave pending files unchanged. An invalid ID or damaged header needs manual review. Use `backlog config set autoAssignDocumentIds false` to disable automatic assignment.
- Use `backlog doc search "query"` to search documents. Open a result with its ID (`backlog doc view doc-1`) or file selector (`backlog doc view ./guides/README.md`). Use `--limit <number>` to cap results, or `--json` for structured output. In `backlog search "query" --type document --json`, an ordinary Markdown file has `kind: "file"`, a null `id`, a project-relative `path`, and a `selector` you can pass to `doc view` or `doc edit`.
- Use `backlog doc archive doc-1` to archive a document you no longer need. Its file moves unchanged to the same relative path under `backlog/archive/docs/`, and its ID stays reserved, so no new document receives it. An archived document leaves `backlog doc list` (use `--archived` to list archived docs) and search, stays viewable with `backlog doc view <docId>`, and is read-only: `backlog doc edit` on it fails until it is restored. Archiving changes no task. The command prints the tasks and drafts whose documentation list names the moved file, so you can update them.
- Use `backlog doc restore doc-1` to bring an archived document back. Its file moves unchanged to the same relative path under `backlog/docs/`, and it keeps its ID and can be edited again. A file already at that path is never replaced.
- Removing a document takes two steps: `backlog doc archive doc-1`, then `backlog doc delete doc-1`. Delete works only on an archived document and asks no question. It removes the file from `backlog/archive/docs/` (a file that is a symbolic link is removed as a link) and releases the ID once no other file and no committed file on any branch uses the number. Delete also removes the document from the `documentation` and `references` of the tasks and drafts that name it, by its ID or by its archive path or the path it had before it was archived, and prints them. In a workspace it does the same in the other projects, for entries that name it with its project (`api::doc-1`). Links written in task bodies stay as they are.
- Document paths are always relative to the docs directory. Absolute paths, hidden folders and traversal segments such as `..` are rejected.

## Task Management

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create task | `backlog task create "Add OAuth System"`                    |
| Create with description | `backlog task create "Feature" -d "Add authentication system"` |
| Create with assignee | `backlog task create "Feature" -a @sara`           |
| Create with status | `backlog task create "Feature" -s "In Progress"`    |
| Create with labels | `backlog task create "Feature" -l auth,backend`     |
| Create with priority | `backlog task create "Feature" --priority high`     |
| Create with type | `backlog task create "Feature" --type bug` |
| Create with due date | `backlog task create "Feature" --due-date 2026-08-10` |
| Create with ordinal | `backlog task create "Feature" --ordinal 100` |
| Create with plan | `backlog task create "Feature" --plan "1. Research\n2. Implement"`     |
| Create with AC | `backlog task create "Feature" --ac "Must work" --ac "Must be tested"` |
| Add DoD items on create | `backlog task create "Feature" --dod "Run tests"` |
| Create without DoD defaults | `backlog task create "Feature" --no-dod-defaults` |
| Create with notes | `backlog task create "Feature" --notes "Started initial research"` |
| Create with final summary | `backlog task create "Feature" --final-summary "Completion summary"` |
| Create with deps | `backlog task create "Feature" --dep task-1,task-2` |
| Create with refs | `backlog task create "Feature" --ref https://docs.example.com --ref src/api.ts` |
| Create with docs | `backlog task create "Feature" --doc doc-1 --doc docs/spec.md` |
| Create with decisions | `backlog task create "Feature" --decision decision-1` |
| Create sub task | `backlog task create -p 14 "Add Login with Google"`|
| Create (all options) | `backlog task create "Feature" -d "Description" -a @sara -s "To Do" -l auth --priority high --ac "Must work" --notes "Initial setup done" --dep task-1 --ref src/api.ts --doc docs/spec.md -p 14` |
| List tasks  | `backlog task list [-s <status>] [-a <assignee>] [-p <parent>] [--labels <labels>] [--search <query>] [--limit <n>]` |
| List filtered | `backlog task list --labels frontend,bug --search "login" --limit 10 --plain` |
| List in windows | `backlog task list --max-count 20 --skip 20 --plain` |
| Count tasks | `backlog task list --status "To Do" --count` |
| List as JSON | `backlog task list --status "To Do" --json` |
| Watch as plain text or JSON | `backlog task list --plain --watch` / `backlog task list --json --watch` |
| List by parent | `backlog task list --parent 42` or `backlog task list -p task-42` |
| List completed | `backlog task list --completed --plain` |
| List archived | `backlog task list --archived --plain` |
| View detail | `backlog task 7` (interactive UI, press 'E' to edit in editor) |
| View (AI mode) | `backlog task 7 --plain`                           |
| View as JSON | `backlog task 7 --json` |
| Replace assignees and labels | `backlog task edit 7 -a @sara -l auth,backend` |
| Clear assignees | `backlog task edit 7 --clear-assignees` |
| Replace documentation | `backlog task edit 7 --doc docs/spec.md --doc docs/api.md` |
| Add documentation | `backlog task edit 7 --add-doc docs/spec.md --add-doc docs/api.md` |
| Remove documentation | `backlog task edit 7 --remove-doc docs/spec.md` |
| Clear documentation | `backlog task edit 7 --clear-docs` |
| Replace, add, remove or clear decisions | `backlog task edit 7 --decision decision-1` / `--add-decision decision-2` / `--remove-decision decision-1` / `--clear-decisions` |
| Edit references | `backlog task edit 7 --add-ref src/api.ts` / `--remove-ref src/old.ts` / `--clear-refs` |
| Add a modified file | `backlog task edit 7 --add-modified-file src/api.ts` |
| Replace modified files | `backlog task edit 7 --modified-file src/api.ts --modified-file src/cli.ts` |
| Replace plan | `backlog task edit 7 --plan "Implementation approach"`    |
| Replace plan only if the task has not changed | `backlog task edit 7 --plan "Implementation approach" --revision 3f9a1c4b2d5e` |
| Append plan | `backlog task edit 7 --append-plan "Verify on staging"` |
| Add AC      | `backlog task edit 7 --ac "New criterion" --ac "Another one"` |
| Add DoD     | `backlog task edit 7 --dod "Ship notes"` |
| Remove AC   | `backlog task edit 7 --remove-ac 2` (removes AC #2)      |
| Remove multiple ACs | `backlog task edit 7 --remove-ac 2 --remove-ac 4` (removes AC #2 and #4) |
| Check AC    | `backlog task edit 7 --check-ac 1` (marks AC #1 as done) |
| Check DoD   | `backlog task edit 7 --check-dod 1` (marks DoD #1 as done) |
| Check multiple ACs | `backlog task edit 7 --check-ac 1,3` or `backlog task edit 7 --check-ac 1 --check-ac 3` |
| Check multiple DoD items | `backlog task edit 7 --check-dod 1,3` or `backlog task edit 7 --check-dod 1 --check-dod 3` |
| Uncheck AC  | `backlog task edit 7 --uncheck-ac 3` (marks AC #3 as not done) |
| Uncheck DoD | `backlog task edit 7 --uncheck-dod 3` (marks DoD #3 as not done) |
| Mixed AC operations | `backlog task edit 7 --check-ac 1 --uncheck-ac 2 --remove-ac 4` |
| Mixed DoD operations | `backlog task edit 7 --check-dod 1 --uncheck-dod 2 --remove-dod 4` |
| Replace notes | `backlog task edit 7 --notes "Completed X, working on Y"` |
| Append notes | `backlog task edit 7 --append-notes "New findings"` |
| Add comment | `backlog task edit 7 --comment "Reviewed the export sample" --author @sara` |
| Ask about this task | `backlog task ask 7 "Which columns should this export include?" --author @sam` |
| Keep the choice in Questions and Answers | `backlog task answer 7 1 "Order ID and total." --author @sara` |
| Find tasks needing feedback | `backlog task list --needs-feedback --plain` |
| Replace final summary | `backlog task edit 7 --final-summary "Completion summary"` |
| Append final summary | `backlog task edit 7 --append-final-summary "More details"` |
| Clear final summary | `backlog task edit 7 --clear-final-summary` |
| Add deps    | `backlog task edit 7 --add-dep task-3`     |
| Replace deps | `backlog task edit 7 --dep task-1 --dep task-2` |
| Set due date | `backlog task edit 7 --due-date 2026-08-10` |
| Clear due date | `backlog task edit 7 --clear-due-date` |
| Archive     | `backlog task archive 7` (move finished tasks to `backlog/completed/` and unfinished tasks to `backlog/archive/tasks/`) |
| Restore     | `backlog task restore 7` (move a completed or archived task back to the board) |
| Delete      | `backlog task delete 7 [--force]` (permanently remove an archived task, requiring `--force` for `backlog/completed/`, and release its ID once no other branch or worktree still holds the task) |

On `task edit`, `draft edit` and `doc edit`, a plain flag (`--label`, `--dep`, `--ref`, `--doc`, `--decision`, `--modified-file`) replaces the whole list. Supply comma-separated values or repeat the flag. Use `--add-*` and `--remove-*` for individual entries, or `--clear-*` to empty a list. A blank list flag rejects the entire edit, even across multiple tasks. You can add and remove entries together. Keep those changes separate from replacing or clearing the same list. On `task create`, `draft create`, `doc create` and `doc adopt`, the plain flag sets the list.

For assignees, `-a` replaces the whole list and `--clear-assignees` removes everyone. On task or draft creation, `-a ""` overrides the configured default and leaves the record unassigned. For checklists, `--ac` and `--dod` append items, which you can edit by number. `--acceptance-criteria` replaces all criteria and `--clear-ac` removes them. Comments are an append-only log written with `--comment`.

`backlog task edit 7 --title "New title"` updates the Markdown title and renames the file to match. Its ID and creation time stay the same, so dependencies and links by ID keep working. Use `backlog task view 7 --plain` to see the path, or read `.task.path` from `backlog task view 7 --json`.

Copies of a task, document or decision on different branches count as one record when they share Git history, or when they have the same ID and the same creation time to the second. A squash merge or an amended commit that also edits the file therefore keeps one record. Two separate creations or two files claiming one ID in one checkout can make a lookup ambiguous. Use `backlog doctor` to locate the files. Check each branch before choosing what to repair.

The last configured status marks a task as finished. Backlog checks acceptance criteria and Definition of Done items after applying the other changes in the same command. For example, `backlog task edit 7 --check-ac 1,3 --check-dod 2 -s Done` succeeds if those are the last open items and Done is the final status. A refused edit leaves that task unchanged. A batch still applies to eligible tasks.

To finish deliberately with open items, add `--force` to `task edit`, `task create`, or `draft promote`. The open items stay unchecked. Interactive editors, forms and boards ask for confirmation. A task created in the final status starts with the project's Definition of Done defaults unchecked, so `task create` needs `--force` too unless you pass `--no-dod-defaults`.

During periodic cleanup, Archive moves finished tasks to `backlog/completed/` (`backlog task list --completed`); Archive also moves unfinished canceled, parked, or invalid work to `backlog/archive/tasks/` (`backlog task list --archived`) at any time. Both keep the task ID, its record, and every dependency and reference to it. Off-board tasks stay readable with `backlog task view`, where the status line ends in `(archived)`, and they are read-only. A dependency on an off-board task counts as satisfied only when that task is in the final status.

`backlog task restore` moves a task from `backlog/completed/` or `backlog/archive/tasks/` back to the board with the same ID and the status it had. Off-board tasks cannot be edited: `backlog task edit` on one fails and names the restore command, so restore the task first.

Deleting a task takes two steps: move it off the board with `backlog task archive`, then run `backlog task delete`. Unfinished tasks in `backlog/archive/tasks/` delete without a prompt, while completed records in `backlog/completed/` require `--force` so completed project history is not erased accidentally. Delete permanently removes the file and releases its ID once no other branch or worktree still holds the task, so a later task can receive it. It removes the dependencies and references other tasks and drafts hold to the deleted task and prints the tasks and drafts it changed. A task that is still on the board is not deleted, and neither is a task whose subtasks still exist, as tasks or as drafts.

If two records claim one task ID, `backlog doctor` reports the pair and `--fix` gives one of them a new ID; a task on the board keeps its ID over a completed or archived one.

A task file can become unreadable, for example when a Git merge leaves conflict markers in its header. `task list` and `search` still show the other tasks and name the file in a warning on stderr. `task view` and `task edit` with its ID say why the file cannot be read. `backlog doctor` lists every unreadable task file with the reason. Repair these files by hand. Until then, `backlog doctor --fix` does not rename duplicate tasks, because an unreadable file may already use the new ID.

### Workflow history

Each task file records how its status and checkboxes changed in the `workflow_history` frontmatter list, oldest first. Every Backlog command that creates the task, promotes a draft, changes the status, checks or unchecks items, or demotes the task to a draft adds one entry, whether it runs from the CLI, the terminal UI and its editor, or the browser. An entry has the time `at` (UTC, to the second), `from` and `status` for a status change, and `checked` and `unchecked` with the numbers of acceptance criteria (`ac`) and Definition of Done items (`dod`). A created task or a promoted draft starts with an entry that has a `status` and no `from`. Changes made to a draft are not recorded, including boxes checked by the command that promotes it; they are part of the starting state. A demotion records `status: Draft`.

Use `--author <name>` with `task create`, `task edit`, `task demote`, `draft edit` or `draft promote` to label a workflow entry or comment. For example, `backlog task edit 7 -s "In Progress" --comment "Reopened after review" --author @reviewer` labels both. Names are self-reported. Backlog never infers a name from the assignee, Git or the machine account. Omitting the flag leaves the entry unlabeled. A command that changes nothing adds no entry. Changes to other fields, added, removed or reworded checklist items, and archiving, restoring or deleting a task are not recorded. Hand edits to the file are not recorded either; the `from` of the next status entry shows the gap. A history is complete since the task entered the board when its first entry has a `status` and no `from`. A task created before Backlog recorded history has no such first entry, and Backlog does not reconstruct what is missing.

A checklist number is the item's number in the list as that command saved it. A later removal renumbers the list, so an older number can point at a different item.

`backlog task view 7 --plain` lists the entries under `Workflow History`, and `backlog task view 7 --json` returns them as `workflowHistory`. When a task has copies on several branches, task view shows the entries of every copy once, ordered by time. An edit adds its entry only to the file in the selected checkout.

### Task list order

By default, `backlog task list` orders tasks by ordinal, then priority, then ID. Tasks with an ordinal come first, lowest ordinal first. Priorities follow the configured order. Use `--sort priority`, `--sort id` or `--sort ordinal` to choose a single field. Use `--sort newest` for the latest creation time first or `--sort due-date` for the earliest due date first. Missing dates come last. Ties are broken by ID.

Plain output groups the ordered tasks by status in the configured order. Only `--sort priority` prints one flat list. In JSON, the `tasks` array is always flat.

In the terminal, press `Z` in Tasks or Kanban to choose **Default order**, **Newest first** or **Due date, earliest first**. The browser has the same **Sort by** menu. Each interface saves the choice locally for that view and project or workspace. Sorting the view leaves task files unchanged. An explicit `--sort` takes precedence for that task list session. Saved choices never affect `--plain` or `--json`.

### Paging long lists

In plain text, `task list`, `search`, `draft list`, `milestone list`, `doc list`, `doc search`, `decision list`, and `decision search` print 50 items per page by default; `--json` returns all matching items unless `--max-count <n>` or `--skip <n>` is passed. `--max-count <n>` prints at most `n` items and `--skip <n>` leaves out the first `n`, as in `git log`. Both apply after filtering, sorting, and `--limit`. `task list` takes the window from the sorted list, so `--plain` and `--json` select the same tasks; plain output then groups only those tasks by status, as it does for `--limit`, unless `--sort priority` prints one flat list. The other lists take the window in the order their output prints: plain `search` prints tasks, then documents, then decisions, and `milestone list` prints active milestones before completed ones. Each list has a stable order: tasks, drafts, and decisions break ties by ID, documents sort by title and then path, search results by score and then corpus order, and milestones follow their files and then the tasks that name them. So consecutive windows of an unchanged backlog neither overlap nor leave items out. With `--json`, `search` windows its results in relevance order, so read all windows of a search in one output mode. The options print text instead of opening an interactive view.

Output cut by a window ends with the shown range, the total, and the command that prints the following items:

```text
Showing 21-40 of 57 items. Next: backlog task list --status 'To Do' --max-count 20 --skip 40
```

The last window has no `Next:` part, and a `--skip` past the end prints only `Showing 0 of 57 items.` Output that is not cut has no footer. `--count` prints only the number of items the same command would list, as `grep --count` does; it cannot be combined with `--json`. There are no short forms because `-m` already means `--milestone`. `--limit` keeps its behavior: it silently shortens the list before any window applies.

Task comments are append-only discussion entries with optional author labels. Use comments for collaboration notes, implementation notes for execution progress, and the final summary for PR-ready completion notes. Comment bodies may contain Markdown, but standalone `---` lines are reserved as comment delimiters.

Task and milestone due dates are calendar days stored as `YYYY-MM-DD`. Use a plain date such as `2026-08-10`; a due date carries no time and no timezone.

### Stable JSON output

Use `--json` when a script or integration needs structured output:

```bash
backlog task list --status "To Do" --json | jq '.tasks[] | .id'
backlog task view BACK-7 --json | jq '.task.acceptanceCriteria'
backlog task BACK-7 --json
backlog search "authentication" --json | jq '.results[] | [.type, .data.id]'
```

Use `backlog task list --json --watch` to receive the full matching list immediately, then a full replacement whenever its JSON result changes. Every response uses exactly the same fields, envelope, indentation, and trailing newline as `task list --json`. Read successive complete JSON values, not individual lines or the whole stream as one document. For example:

```bash
backlog task list --json --watch | jq --unbuffered -c '.tasks'
```

Each response replaces the previous list, including an empty `tasks` array. The watch uses the same branch scope, filters, sorting and limits as the initial command. It follows file changes, branch switches and changes to workspace membership. Changes to dependencies and configuration can affect the result. Unchanged results are suppressed and rapid updates may be combined. Restart the command for a new full list.

`--watch` requires `--plain` or `--json`. Stop it with Ctrl+C or terminate the process; closing the output pipe also stops it. It also ends when the process that started it ends. A failure after earlier responses writes a diagnostic to stderr and exits nonzero without emitting a replacement for that failed read.

Each successful JSON response is one pretty-printed JSON document followed by a newline. The top-level contract is versioned and identifies the command result:

| Command | Envelope |
|---------|----------|
| `task list --json` | `{ "schemaVersion": 3, "kind": "task-list", "tasks": [...] }` |
| `task view <id> --json` and `task <id> --json` | `{ "schemaVersion": 3, "kind": "task-view", "task": {...} }` |
| `task flow --json` | `{ "schemaVersion": 3, "kind": "task-flow", "projects": [...] }` |
| `draft list --json` | `{ "schemaVersion": 3, "kind": "draft-list", "drafts": [...] }` |
| `milestone list --json` | `{ "schemaVersion": 3, "kind": "milestone-list", "milestones": [...] }` |
| `doc list --json` | `{ "schemaVersion": 3, "kind": "document-list", "documents": [...] }` |
| `doc view <id> --json` | `{ "schemaVersion": 3, "kind": "document-view", "document": {...} }` |
| `doc search <query> --json` | `{ "schemaVersion": 3, "kind": "document-search", "results": [...] }` |
| `decision list --json` | `{ "schemaVersion": 3, "kind": "decision-list", "decisions": [...] }` |
| `decision view <id> --json` | `{ "schemaVersion": 3, "kind": "decision-view", "decision": {...} }` |
| `decision search <query> --json` | `{ "schemaVersion": 3, "kind": "decision-search", "results": [...] }` |
| `search [query] --json` | `{ "schemaVersion": 3, "kind": "search", "results": [...] }` |
| `statistics --json` | `{ "schemaVersion": 3, "kind": "statistics", ... }` |
| `workspace list --json` | `{ "schemaVersion": 3, "kind": "workspace-list", "projects": [...] }` |
| `config get <key> --json` | `{ "schemaVersion": 3, "kind": "config-value", "key": "...", "value": ... }` |
| `config list --json` | `{ "schemaVersion": 3, "kind": "config-list", "config": {...} }` |

`config get <key> --json` and `config list --json` preserve native JSON types (arrays, numbers, booleans, and `null` when unset) and expose only CLI-visible settings (omitting `browserHostname` and `onStatusChange`). For an unset `defaultEditor`, `config get defaultEditor --json` exits 0 with `"value": null`, while plain text continues to print `defaultEditor is not set` and exit 1.

Milestone lists include `id`, `title`, and `dueDate` (`YYYY-MM-DD` or `null`). Current milestones also include `total`, `doneCount`, `progress`, and `isCompleted`. The last configured status counts as done. Progress is the percentage of tasks done, rounded to the nearest integer. A milestone with no tasks has zero progress. A milestone is complete only when it has at least one task and all its tasks are done.

By default, `milestone list --json` lists active milestones. Add `--show-completed` to include completed milestones after them. Use `--archived` to list only archived milestones with just `id`, `title`, and `dueDate`.

A workspace milestone that is linked to milestones of projects also has `linkedMilestones`, and its counts include their tasks. Each linked milestone has `project`, `treePath`, `projectName`, the fields of a current milestone, `archived`, and its own `linkedMilestones` if it has links. A link that cannot be followed has only the project fields, `id`, and `error` with the reason. When the workspace cannot find the project, `project` and `projectName` show the tree path in the link. A workspace milestone with such a link is not complete.

Task lists and task search results include `id`, `title`, `status`, `archived`, `type`, `priority`, `assignees`, `reporter`, `labels`, `milestone`, `parentTaskId`, `acceptanceCriteriaCompleted`, `acceptanceCriteriaCount`, `dependencies`, `references`, `modifiedFiles`, `ordinal`, `createdAt`, `updatedAt`, `dueDate`, `isReady` and `isBlocked`. `archived` is `true` for a task in the archive, which is read-only, and `false` for a task on the board. `acceptanceCriteriaCompleted` counts checked acceptance criteria and `acceptanceCriteriaCount` counts all criteria. Both are `0` when the task has no acceptance criteria. `dependencies` contains the stored direct dependency IDs, or `[]` when none are recorded.

Task list, search and view compute two flags from all visible tasks, including dependencies hidden by filters. Draft lists omit both flags.

- `isReady` matches `task list --ready`. It is `true` for a task on the board with an unambiguous ID, in the first configured status, whose dependencies are all complete.
- `isBlocked` is `true` for an unfinished task on the board with an unfinished, missing or ambiguous dependency. A task in progress with no blockers has both flags set to `false`. Finished and archived tasks also have both flags set to `false`.

Task list, search and view include `openQuestionCount`, the number of unanswered questions on each task. The count is `0` when no questions are open. `needsFeedback` is `true` exactly when the count is greater than zero. Draft list entries omit both fields. Questions live in the task body and have no effect on status, assignee, or readiness.

Task view includes the same progress counts and `archived` alongside the full checklist and adds `revision`, `path`, `description`, `dependencyGraph`, `readiness`, `references`, `documentation`, `modifiedFiles`, `subtasks`, `acceptanceCriteria`, `definitionOfDone`, `implementationPlan`, `implementationNotes`, `questions`, `comments`, `finalSummary`, and `workflowHistory`. `revision` is the value for `--revision` (see "Do not overwrite newer text"). `doc view` and `decision view` have it too. `path` is relative to the project root. Checklist entries contain `index`, `text`, and `checked`. Comment and question entries contain `index`, `body`, `createdAt`, and `author`. Each question has an `answers` array in reply order. Each answer has a one-based `index`, `body`, `createdAt`, and `author`. An empty array means the question is open. A linked decision includes `decisionId` and `decisionAnswer`, the answer number. Workflow history entries contain `at`, `author` (self-reported, or `null`), `from`, `status`, `checked`, and `unchecked`; `checked` and `unchecked` each contain the `ac` and `dod` item numbers. See "Workflow history" for what each entry records.

Task view also carries `dependencyGraph`, a property of the task detail that is derived from the whole visible corpus at read time and never stored in the Markdown file. `task.dependencies` stays the task's own list of direct dependency IDs, unchanged. `task.dependencyGraph` contains `root` (the selected task's ID), `nodes`, and `edges`. Each edge is `{ "from": ..., "to": ... }` and always points from the task that declares the dependency to the task it depends on, so `to` blocks `from`. Each node contains `id`, `title`, `status`, `state`, `completed`, `dependencyDepth`, and `dependentDepth`. The two depths are the shortest hop counts from the root: `0` is the root itself, `1` is a direct relationship, anything higher is transitive, and `null` means the node is not reachable in that direction. Nodes are listed root first and then by task ID, edges by `from` and then `to`. See "Dependency Management" for what the graph covers and how it reports identities it cannot resolve.

In task view, `readiness` explains the top-level `isReady` and `isBlocked` fields. It contains `isReady`, `isBlocked`, `blockingDependencies` (dependencies that resolved to unfinished tasks), and `missingDependencies` (dependency IDs no single visible task claims). Both lists fail closed: an unknown or ambiguous dependency blocks instead of being treated as satisfied.

Search keeps relevance order and discriminates every result with `type` and `data`. Task data uses the compact task fields. Document data contains `id`, `title`, `path`, `labels`, `createdAt`, and `updatedAt`. Decision data contains `id`, `title`, `status`, and `date`. Search scores are not part of the version 2 public contract.

`task list`, `draft list`, `milestone list`, `search`, `doc list`, `doc search`, `decision list`, and `decision search` print the envelope from the table above, in a project and at a workspace root alike. At a workspace root, each entry is the entry the same command prints in the record's project, with `project`, `treePath`, and `projectName` added in front to name that project. Only a command run across a workspace adds these fields, so they mark a workspace result.

When `--max-count` or `--skip` cuts the result of any of these commands, the envelope also contains `total`, the number of items before the window, and `nextSkip`, the `--skip` value for the following items or `null` when none follow. Output that is not cut has neither field.

Absent scalar fields are `null`, and absent collections are `[]`. Date-only values remain `YYYY-MM-DD`; UTC date-times use RFC 3339. Internal fields, absolute paths, raw Markdown source objects, branch metadata, and search implementation details are not exposed.

`--json` and `--plain` are mutually exclusive. Explicit JSON mode is always noninteractive, including in a terminal. Without `--json`, existing interactive, explicit plain, and automatic non-TTY plain behavior is unchanged. One-shot errors leave stdout empty, write a concise message to stderr, and exit nonzero. Version 3 may gain backward-compatible fields, but removing, renaming, retyping, or changing documented field semantics requires a new `schemaVersion`.

### JSON changes in version 3

All JSON commands report `schemaVersion: 3`. In task view, read `questions[].answers` in place of `questions[].answer`. Test for an empty list to find open questions. To get the first reply, read `answers[0]`.

### JSON changes in version 2

Backlog.md 1.x printed `schemaVersion: 1` from `task list`, `task view`, `task <id>`, `draft list`, `decision list`, `decision view`, and `search`. In version 2 these commands change as follows:

- Tasks and drafts no longer carry `project`, which reported the task's `project:` frontmatter.
- `isReady`, on task entries and in `readiness`, is `true` only for a task in the first configured status. In version 1, a started task whose dependencies were completed was also ready.
- Document data in `search` carries `labels`, read from the document's `labels:` frontmatter, instead of `type` and `tags`.
- An ordinary Markdown file in `search` has `kind: "file"`, a `null` `id`, and a `selector`, and no `type`, `tags`, `createdAt`, or `updatedAt`. Version 1 printed it with an empty `id`.
- At a workspace root, which version 1 did not have, `project` names the workspace project of a list entry or of the viewed record.
- New fields: `needsFeedback` and `openQuestionCount` on task entries; `questions`, `workflowHistory`, `decisions`, `resolvedDecisions`, `decisionNotices`, and `resolvedDocuments` in `task view`; `capabilities`, `lineage`, `referencedBy`, and `sourceQuestion` in `decision view`; and, where they apply, `archived`, `sourceProject`, `sourceDecisionId`, and `sourceDocumentId` on decision and document entries.

Their envelopes and all other fields are unchanged.

### Section markers and unmarked headings

Task and draft structured sections (`Description`, `Implementation Plan`, `Implementation Notes`, `Final Summary`) and checklists (`Acceptance Criteria`, `Definition of Done`) are managed only when wrapped in their explicit `BEGIN`/`END` markers. Unmarked headings anywhere in a task body, including inside code fences, are treated as ordinary Markdown and left untouched by edits.

Upgrading to data version `v2.2.0` wraps unambiguous unmarked task and draft sections automatically. Use `backlog doctor` to spot any remaining unmarked sections; `backlog doctor --fix` wraps unambiguous ones and reports ambiguous ones (such as an unmarked section followed by an unrecognized `##` heading) for manual review. For example, to mark notes while preserving a separate Verification section:

```markdown
## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Old notes
<!-- SECTION:NOTES:END -->

## Verification

Evidence to keep
```

Put the end marker after any headings that belong to the notes, or before a heading that starts a separate section.
Keep all existing content while adding the markers. The other marker IDs are `DESCRIPTION`, `PLAN`, `FINAL_SUMMARY`, `AC`, and `DOD`.

### Multi-line input (description/plan/notes/comments/final summary)

The CLI preserves input literally — `\n` sequences are not auto-converted. Use one of the following forms (recommended order for AI agents):

**1. Repeat `--append-*` for each line (works in every shell, including Claude Code / Codex / agent sandboxes):**

```bash
backlog task edit 7 --notes "First line"
backlog task edit 7 --append-notes "Second line"
backlog task edit 7 --append-notes "Third line"
```

**2. Real newlines inside double quotes (single command):**

```bash
backlog task create "Feature" --desc "Line1
Line2

Final paragraph"
```

The same shape works for `--plan`, `--notes`, `--comment`, `--final-summary`, and the `--append-*` variants.

**3. Shell-specific shorthand (interactive shells only — rejected by tree-sitter-based agent sandboxes, see [#595](https://github.com/MrLesk/Backlog.md/issues/595)):**

- **Bash/Zsh (ANSI-C quoting)**

  ```bash
  backlog task edit 7 --notes $'Line1\nLine2'
  ```

- **POSIX sh (printf substitution)**

  ```bash
  backlog task create "Feature" --desc "$(printf 'Line1\nLine2\n\nFinal paragraph')"
  ```

- **PowerShell (backtick-n)**

  ```powershell
  backlog task create "Feature" --desc "Line1`nLine2`n`nFinal paragraph"
  ```

### Literal backticks in task text

When task text includes Markdown code spans, quote it so the shell passes the backticks literally. Unescaped backticks in double-quoted or unquoted arguments are command substitution in many shells, and Backlog.md cannot recover the original text after the shell has already executed it.

Use single-quoted CLI arguments for values that contain literal backticks:

```bash
backlog task create 'Document `backlog init` setup' \
  --ac 'Instructions mention `backlog init --defaults` literally'
```

If single quotes are not practical in your shell, escape each literal backtick before running the command. Do not rely on Backlog.md to sanitize accidental command output after substitution.

## Milestone Management

Milestones are managed through milestone files. Use CLI commands instead of editing milestone markdown directly so IDs, filenames, task references, and archive state stay consistent.

| Action | Example |
|--------|---------|
| List milestones | `backlog milestone list --plain` |
| Read milestone progress as JSON | `backlog milestone list --show-completed --json` |
| List completed milestones too | `backlog milestone list --show-completed --plain` |
| List archived milestones | `backlog milestone list --archived --plain` |
| Add milestone | `backlog milestone add "Release 1.0"` |
| Add with description | `backlog milestone add "Beta" --description "Beta scope"` |
| Add with due date | `backlog milestone add "Beta" --due-date 2026-08-10` |
| Rename and update tasks | `backlog milestone rename "Release 1.0" "Release 2.0"` |
| Set due date without renaming | `backlog milestone rename "Release 1.0" "Release 1.0" --due-date 2026-08-10` |
| Clear due date | `backlog milestone rename "Release 1.0" "Release 1.0" --clear-due-date` |
| Rename without task updates | `backlog milestone rename m-1 "Release 2.0" --no-update-tasks` |
| Archive and clear it from board tasks | `backlog milestone remove "Release 1.0"` |
| Archive and keep task values | `backlog milestone remove "Release 1.0" --task-handling keep` |
| Archive and reassign board tasks | `backlog milestone remove "Release 1.0" --task-handling reassign --reassign-to "Release 2.0"` |
| Archive; tasks keep the milestone | `backlog milestone archive m-1` |
| Restore archived milestone | `backlog milestone restore m-1` |
| Permanently delete archived milestone | `backlog milestone delete m-1` |
| Share a new milestone with projects | `backlog milestone add "Release 1.0" --link web,api` |
| Add projects to a workspace milestone | `backlog milestone link "Release 1.0" web api` |
| Remove projects from a workspace milestone | `backlog milestone unlink "Release 1.0" api` |

- `milestone archive` moves the milestone file to the archive. Tasks keep the milestone.
- `milestone remove` archives the same way and changes tasks on the board only. Completed and archived tasks and drafts keep the milestone. Task handling modes are `clear` (default), `keep`, and `reassign`. `--reassign-to` is required with `reassign` and must name an active milestone.
- `milestone restore` brings an archived milestone back. It does not undo task changes made by `remove`.
- `milestone delete` permanently deletes an archived milestone; it cannot be restored. It removes the milestone from the tasks and drafts that name it, by ID or title, and prints them.

### Milestones of a workspace

At a workspace root, `milestone list` reads every project. The other milestone commands work on the workspace's own milestones. Pass `--project <project>` to work on a project's milestones.

A workspace milestone can be linked to one milestone in each project. `milestone link` and `milestone add --link` use the project's active milestone with the same title or create one with the same title and due date. Tasks always use the milestone of their own project.

```text
Active milestones (2):
  [.] m-0: Release 1.0 (5/12 done, due 2027-01-15)
    [web] m-1: Release 1.0 (3/5 done, due 2027-01-15)
    [api] m-0: Release 1.0 (2/7 done, due 2027-01-20)
  [docs-site] m-0: Redesign (0/4 done)
```

- The progress of a workspace milestone counts its own tasks and those of its linked milestones, each task once. A linked milestone still counts after its project archives it.
- A link that cannot be followed, for example because the project folder is missing, stays in the list with the reason. The workspace milestone is not complete until the link works again or is removed. `milestone unlink` also removes the link to a project that left the workspace. Use the name that `backlog milestone list` shows in the folder of the workspace that has the milestone. When a project gets another place in the workspace, unlink its old name and link the project again.
- `milestone rename` on a workspace milestone also changes its linked milestones that still have the old title or the old due date. A title or date that a project changed itself stays. Archived linked milestones do not change.
- `milestone unlink` and archiving, restoring or deleting a workspace milestone change nothing in the projects.
- In each project, `task list -m` and `task flow -m` prefer the active milestone when a title is reused. Use the archived milestone's ID to select it. The same ID can occur in several projects.
- In a workspace, `task list -m` and `task flow -m` also read the tasks of the milestones that are linked to the one they find. They use the closest title only when no project has a milestone with exactly this ID or title.
- In the statistics of a workspace, the row of a milestone counts the tasks of its linked milestones too. Its forecast uses the pace of the projects these tasks are in.
- The links are stored only in the workspace milestone, as `project_milestones`. Each entry has the project's `treePath` in this workspace, as in `backlog workspace list --json`, and the milestone ID: `web::m-1` for the project in `./apps/web`, or `shop/web::m-1` for the project `web` of the nested workspace `shop`. New milestones have a `creation_key`. Links to them include that key after the number, as in `web::m-1#<creation_key>`. Older milestones and their links keep working without a key. Deleting a milestone releases its number. A new milestone with that number stays separate. Use `milestone unlink` and `milestone link` to choose a replacement.
- The Milestones tab of a workspace in the terminal UI shows the same list, and there you can also change the workspace's own milestones and their links. The Kanban of a workspace in the terminal UI (`backlog board`) and the page All tasks in the browser can filter and group tasks by these milestones. The board of one project counts only the tasks of that project. A rename in the browser or the terminal UI also changes linked milestones.

## Search

Find tasks, documents, and decisions across your entire backlog with fuzzy search:

| Action             | Example                                              |
|--------------------|------------------------------------------------------|
| Search all records | `backlog search "auth"`                        |
| Limit record types | `backlog search "auth" --type task,document` |
| Filter by status   | `backlog search "api" --status "In Progress"`   |
| Filter by priority | `backlog search "bug" --priority high`        |
| Filter by task type | `backlog search "crash" --task-type bug` |
| Filter by assignee | `backlog search "oauth" -a @sara` |
| Filter by labels   | `backlog search "auth" -l backend,security` |
| Combine filters    | `backlog search "web" --status "To Do" --priority medium -l frontend` |
| Plain text output  | `backlog search "feature" --plain` (for scripts/AI) |
| JSON output        | `backlog search "feature" --json` (for structured integrations) |
| Find by modified file | `backlog search --modified-file src/path.ts --plain` |
| Page results       | `backlog search "api" --max-count 20 --skip 20 --plain` |

**Search features:**
- **Fuzzy matching** -- finds "authentication" when searching for "auth"
- **Modified-file lookup** -- tasks can record project-root-relative modified files; find them later with `--modified-file`
- **Interactive filters** -- refine your search in real-time with the TUI
- **Live filtering** -- see results update as you type (no Enter needed)

## Draft Workflow

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create draft | `backlog draft create "Spike GraphQL" -d "Explore schema caching"` (or `backlog task create "Feature" --draft`) |
| List drafts | `backlog draft list` (add `--archived`, `--sort id`, `--plain`, or `--json`) |
| View draft  | `backlog draft view DRAFT-1 --plain` |
| Edit draft  | `backlog draft edit DRAFT-1 -t "Renamed draft" --ac "First check"` |
| Promote to task | `backlog draft promote DRAFT-1` |
| Demote task to draft | `backlog task demote <id>` |
| Archive draft | `backlog draft archive DRAFT-1` |
| Restore archived draft | `backlog draft restore DRAFT-1` |
| Delete archived draft | `backlog draft delete DRAFT-1` (removes the dependencies and references other tasks and drafts hold to it, and prints them) |

## Dependency Management

Manage task dependencies to express execution order:

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Add dependencies | `backlog task edit 7 --add-dep task-1 --add-dep task-2` |
| Remove a dependency | `backlog task edit 7 --remove-dep task-1` |
| Replace dependencies | `backlog task edit 7 --dep task-1,task-5,task-9` |
| Clear dependencies | `backlog task edit 7 --clear-deps` |
| Create with deps | `backlog task create "Feature" --dep task-1,task-2` |
| View dependencies | `backlog task 7` (shows dependencies in task view)  |
| Validate dependencies | Use task commands to automatically validate dependencies |

**Dependency Features:**
- **Automatic validation**: verifies that referenced dependency tasks exist
- **Flexible formats**: Use `task-1`, `1`, or comma-separated lists like `1,2,3`
- **Completion tracking**: See which dependencies are blocking task progress

### Dependency graph in task detail

Task detail shows the whole dependency context around the selected task, under `Dependency Graph`, directly above the description. It is derived and read-only, and it replaces the raw `Dependencies:` ID list in plain output: the graph names the same direct dependencies and resolves their titles, status, and everything behind them.

`backlog task view --plain` renders this layout, while `task create` and `task edit` print compact confirmations. `--json` is unaffected: `task.dependencies` remains the editable direct list alongside `task.dependencyGraph`.

```text
## Dependency Graph
Depends on (1 direct, 2 total):
└─ BACK-2 - Parser rewrite [In Progress]
   └─ BACK-1 - Token schema [completed]

Dependents (2 direct, 2 total):
├─ BACK-8 - Migration guide [To Do]
└─ BACK-9 - Release checklist [To Do]
```

- **Edge direction.** A dependency edge points from the task that declares it to the task it depends on, so the task it points at blocks the task it comes from.
- **Direct versus transitive.** `Depends on` lists everything the selected task transitively depends on; `Dependents` lists everything that transitively depends on it. Nesting shows the distance: the outermost entries are direct relationships and everything indented below them is transitive. The heading counts both, as `N direct, M total`.
- **Dependents.** "Dependents" means the tasks this one blocks. It is the reverse of the task's own dependency list, and nothing on it is editable from here; change it on the task that declares it.
- **Visibility.** A local task resolves its dependencies in this checkout, including the archive. For a task whose text comes from another branch, detail uses the commit or worktree that supplied that text. A dependency in the archive counts as complete only in the final status.
- **Cycles and repeats.** Every task appears once. A relationship that points back into the branch above it is marked `(cycle)`, and a task already shown elsewhere in the same section is marked `(shown above)` rather than being expanded again.
- **Unresolved identities.** `unknown task ID` means no visible task claims that ID. `ambiguous task ID` means more than one record claims it, so nothing is chosen. Neither is ever treated as satisfied, and the graph never traverses past one, so anything behind it is left out rather than reported as resolved. Diagnose and repair duplicate IDs with `backlog doctor` before trusting a graph that reports one.

## Board Operations

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Kanban board / 9-tab TUI | `backlog board` (interactive 9-tab terminal UI, press 'E' to edit in editor) |
| Export board | `backlog board export [file]` (exports Kanban board to markdown) |
| Export with version | `backlog board export --export-version "v1.0.0"` (includes version in export) |

## Statistics & Overview

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Project / workspace overview | `backlog overview` (opens the Overview tab in the interactive TUI) |
| Interactive statistics | `backlog statistics` (opens the Statistics tab in the interactive TUI) |
| Plain or JSON statistics | `backlog statistics --plain` / `backlog statistics --json` |
| Rolling day window | `backlog statistics --days 30 --plain` (1-3650 days or `all`) |
| Focused section & top N | `backlog statistics --section actions --max-count 5 --json` (`summary`, `actions`, `flow`, `portfolio`) |

## Web Interface

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Web interface | `backlog browser` (opens the web UI on `127.0.0.1:6420` by default) |
| Web custom port | `backlog browser --port 8080 --no-open` (`--port 0` uses any free port) |
| Static site export | `backlog browser export public/backlog` (or filter sections with `--tasks`, `--docs`, `--decisions`, `--milestones`) |

With default settings, the Web UI listens only on `127.0.0.1`; it is not reachable from other devices on the LAN or VPN.

To keep the Web UI running in the background with auto-start on boot, see [Running Backlog.md as a Service](backlog/docs/doc-003%20-%20Running-Backlog-Browser-as-a-Service.md).

## Documentation

Use docs for guidance people can reuse across tasks, such as how to add an export. If your team keeps documentation elsewhere, link the original with `backlog task edit 7 --add-doc docs/exports.md`.

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create doc | `backlog doc create "API Guidelines"` |
| Create with path | `backlog doc create "Setup Guide" -p guides/setup` |
| Create with labels | `backlog doc create "Architecture" -l guide,architecture` |
| Replace content | `backlog doc edit doc-1 --content "Updated markdown"` |
| Erase the entire body | `backlog doc edit doc-1 --clear-content` |
| Set title, replace labels and move | `backlog doc edit doc-1 --title "Setup Handbook" -l setup,runbook -p guides` |
| Adopt Markdown file | `backlog doc adopt "./guides/Team Handbook.md"` |
| Hide a document or show it again | `backlog doc exclude ./README.md` or `backlog doc exclude ./README.md --undo` |
| List docs | `backlog doc list` (add `--labels <labels>` to filter, `--archived` for archived docs, `--json` for structured output) |
| Search docs | `backlog doc search "architecture" --limit 5` |
| View doc | `backlog doc view doc-1` (add `--json` for structured output including backlinks) |
| View a Markdown file | `backlog doc view "./guides/Team Handbook.md" --plain` |
| Change its title | `backlog doc edit "./guides/Team Handbook.md" --title "Team operations"` |
| Promote / demote doc | `backlog doc promote doc-1 --project shop-fe` / `backlog doc demote doc-1` |
| Archive doc | `backlog doc archive doc-1` (move the document to `backlog/archive/docs/`; its ID stays reserved and it becomes read-only) |
| Restore doc | `backlog doc restore doc-1` (move an archived document back to `backlog/docs/` with the same ID) |
| Delete doc | `backlog doc delete doc-1` (archived documents only; no prompt; removes the file, releases the ID, and removes the document from the tasks and drafts that name it, printing them) |

Document and decision updates automatically keep unknown top-level YAML frontmatter keys, including their written values and comments. No configuration is needed. If preserving a YAML reference would break it or prevent applying a change to a Backlog-owned field, the save fails with a clear error and leaves the file and path unchanged. For example, `owner: *name` refers to the value marked with `&name`; edit that reference or its anchor in the file before trying again.

## Decisions

Reserve decision records for project choices that guide future work. Keep choices about one task in its Questions and Answers. Only promote an answer that sets a broader rule. For example, if the answer to question 2 covers every export, `backlog task promote-answer 7 2 --title "Use UTC for all exports"` links the proposed decision to that answer. Each `task answer` appends a reply. The first reply clears the question from `--needs-feedback`. When several answers exist, choose the one to promote, for example `backlog task promote-answer 7 2 --answer 2` for Q2, A2. A question links to one decision. Later replies keep that link.

Mark decisions accepted only after approval. If your team already keeps project decisions elsewhere, link those records with `--add-doc`. Use `--add-decision` for Backlog decision IDs.

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create decision | `backlog decision create "Use PostgreSQL for primary database"` |
| Create with content | `backlog decision create "Use PostgreSQL" --context "Need transactions" --decision "Use PostgreSQL" --consequences "Run backups" --alternatives "SQLite"` |
| Create with status | `backlog decision create "Migrate to TypeScript" -s proposed` |
| View decision | `backlog decision view decision-1 --plain` (also reads archived decisions); use `--json` for versioned JSON |
| Replace sections or title | `backlog decision edit decision-1 -t "Revised choice" --context "New context" --alternatives ""` |
| Change status | `backlog decision accept decision-1` / `backlog decision reject decision-1` / `backlog decision edit decision-1 -s superseded` |
| Supersede decision | `backlog decision supersede decision-1 "New approach" --decision "Use SQLite"` or `backlog decision supersede decision-1 --with decision-2` |
| Search decisions | `backlog decision search "postgres" --limit 5` |
| Set replacement | `backlog decision edit decision-1 --superseded-by decision-2` (does not change status; combine with `-s superseded` if needed) |
| Clear replacement | `backlog decision edit decision-1 --superseded-by ""` |
| Archive decision | `backlog decision archive decision-1` (move the decision to `backlog/archive/decisions/`; its ID stays reserved and it becomes read-only) |
| Restore decision | `backlog decision restore decision-1` (move an archived decision back to `backlog/decisions/` with the same ID) |
| Delete decision | `backlog decision delete decision-1` (archived decisions only; no prompt; removes the file, releases the ID, and removes the decision from the tasks, drafts and decisions that name it, printing them) |

The four section flags replace content; an empty value clears that section and omitted flags keep existing content. Multi-line values need real newlines; in bash/zsh, use `--context $'First line\nSecond line'`. A literal `\n` stays literal. Decision saves preserve text outside Context, Decision, Consequences and Alternatives, including unknown sections. Changes set `updated_date`; an unchanged save keeps it. `superseded_by` names one existing decision and cannot refer to itself. Omitted links survive later edits; `decision list --plain` and `--json` show the replacement. The first save wraps existing sections in marker comments without moving them. Duplicate known headings are refused because the target section is unclear. Keep reserved section marker lines out of section input. When auto-commit is enabled, a decision stored outside the Git repository is refused before writing; disable auto-commit to edit that file.

- Use `backlog decision archive decision-1` to archive a decision that is no longer wanted. Its file moves unchanged, under the same name, to `backlog/archive/decisions/`, and its ID stays reserved, so no new decision receives it. An archived decision leaves `backlog decision list` and search and is read-only until it is restored. Read it with `backlog decision view decision-1 --plain` or `--json`; restore it before editing. Archiving changes no task: the command prints the tasks and drafts whose documentation list names the moved file.
- Use `backlog decision restore decision-1` to bring an archived decision back to `backlog/decisions/` with the same ID. A file of that name already there is never replaced.
- Removing a decision takes two steps: `backlog decision archive decision-1`, then `backlog decision delete decision-1`. Delete works only on an archived decision and asks no question. It removes the file from `backlog/archive/decisions/` (a file that is a symbolic link is removed as a link) and releases the ID once no other file and no committed file on any branch uses the number. Delete also removes the decision from the `decisions`, `documentation` and `references` of the tasks and drafts that name it, by its ID or by its archive path or the path it had before it was archived, and from the `superseded_by` of decisions it replaced, which keep their status; it prints them. In a workspace it does the same in the other projects, for entries that name it with its project (`api::decision-1`). Links written in bodies and the `Decision:` line of an answered question stay as they are.

## Instructions & Agent Guides

| Action                                          | Example                                              |
|-------------------------------------------------|------------------------------------------------------|
| Open the local CLI documentation entry point | `backlog` |
| Open or print shipped human guides | `backlog instructions` / `backlog instructions authoring --plain` |
| Print the context-aware agent router and guide table | `backlog agent-instructions` |
| Read a named agent workflow guide | `backlog agent-instructions task-execution` (`task-creation`, `task-finalization`, `records`) |
| Refresh `AGENTS.md` (and `CLAUDE.md` when present) | `backlog init` |

## Maintenance

| Action      | Example                                                                                      |
|-------------|----------------------------------------------------------------------------------------------|
| Diagnose duplicate IDs & defects | `backlog doctor` (includes completed and archived records; add `--fix` to repair duplicate IDs and unmarked task/draft sections) |
| Cleanup done tasks | `backlog cleanup` (move old finished tasks to Completed, `backlog/completed/`; asks for an age, so its input and its output must both be an interactive terminal) |

Full help: `backlog --help`

---

## Sharing & Export

### Board Export

Export your Kanban board to a clean, shareable markdown file:

```bash
# Export to default Backlog.md file
backlog board export

# Export to custom file
backlog board export project-status.md

# Force overwrite existing file
backlog board export --force

# Export to README.md with board markers
backlog board export --readme

# Include a custom version string in the export
backlog board export --export-version "v1.2.3"
backlog board export --readme --export-version "Release 2024.12.1-beta"
```

Perfect for sharing project status, creating reports, or storing snapshots in version control.

### Browser Static Export

Export a read-only static web bundle of your active tasks, documents, decisions, and milestones (drafts and archived records are excluded):

```bash
# Export all four sections
backlog browser export public/backlog

# Export only selected sections
backlog browser export public/backlog --tasks --milestones
```

---

## Shell Tab Completion

Backlog.md can install tab completion for bash, zsh, fish, and PowerShell.

**Quick Installation:**
```bash
# Auto-detect and install for your current shell
backlog completion install

# Or specify shell explicitly
backlog completion install --shell bash
backlog completion install --shell zsh
backlog completion install --shell fish
backlog completion install --shell pwsh
```

**What you get:**
- Command completion: `backlog <TAB>` → shows all commands
- Dynamic task IDs: `backlog task edit <TAB>` → shows actual task IDs from your backlog
- Smart flags: `--status <TAB>` → shows configured status values
- Context-aware suggestions for priorities, labels, and assignees

Full documentation: See [completions/README.md](completions/README.md) for detailed installation instructions, troubleshooting, and examples.
