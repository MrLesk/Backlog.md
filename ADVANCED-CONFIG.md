# Advanced Configuration

For getting started and the interactive wizard overview, see [README.md](README.md#-configuration).

## Configuration Commands

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| View all configs | `backlog config list` |
| Get specific config | `backlog config get defaultEditor` |
| Set config value | `backlog config set defaultEditor "code --wait"` |
| Enable auto-commit | `backlog config set autoCommit true` |
| Bypass git hooks | `backlog config set bypassGitHooks true` |
| Enable cross-branch check | `backlog config set checkActiveBranches true` |
| Set active branch days | `backlog config set activeBranchDays 30` |
| Set default assignees | `backlog config set defaultAssignee "@alice,@bob"` |

Running `backlog config` with no arguments launches the interactive advanced wizard, including guided Definition of Done defaults editing (add/remove/reorder/clear).

## Available Configuration Options

| Key               | Purpose            | Default                       |
|-------------------|--------------------|-------------------------------|
| `defaultAssignee` | Assignees for new tasks created without `-a` | `[]`             |
| `defaultStatus`   | First column       | `To Do`                       |
| `definition_of_done` | Default DoD checklist items for new tasks | `(not set)` |
| `statuses`        | Board columns      | `[To Do, In Progress, Done]`  |
| `decision_statuses` | Allowed decision statuses, in project order | `[proposed, accepted, rejected, superseded]` |
| `priorities`      | Ordered task priority labels | `[High, Medium, Low]` |
| `projects`        | Relative directory paths of child Backlog.md projects or nested workspaces | `(not set)` |
| `dateFormat`      | Display-only date format | `yyyy-mm-dd`            |
| `includeDatetimeInDates` | Add time to new dates | `true`              |
| `defaultEditor`   | Editor for the TUI's 'E' key and the browser's Open in editor; `EDITOR` takes precedence | Platform default (nano/notepad) |
| `defaultPort`     | Web UI port        | `6420`                        |
| `autoOpenBrowser` | Open browser automatically | `true`            |
| `scrollBoardColumns` | Scroll each column of the browser board on its own; milestone lanes and narrow screens still scroll together | `false` |
| `remoteOperations`| Enable remote git operations | `true`           |
| `autoCommit`      | Automatically commit task changes | `false`       |
| `bypassGitHooks`  | Skip git hooks when committing (uses --no-verify) | `false`       |
| `zeroPaddedIds`   | Pad all IDs (tasks, docs, etc.) with leading zeros | `(disabled)`  |
| `checkActiveBranches` | Check task states across active branches for accuracy | `true` |
| `activeBranchDays` | How many days a branch is considered active | `30` |
| `onStatusChange`  | Shell command to run on status change | `(disabled)` |
| `backlog_directory` | Project-relative backlog folder, chosen at `backlog init` and read from `backlog.config.yml` in the project root | `backlog` |

## Detailed Notes

> Editor setup guide: See [Configuring VIM and Neovim as Default Editor](backlog/docs/doc-002%20-%20Configuring-VIM-and-Neovim-as-Default-Editor.md) for configuration tips and troubleshooting interactive editors.

> **Editor**: The TUI's 'E' key and the browser's Open in editor use the same editor: the `EDITOR` environment variable when it is set, otherwise `defaultEditor`, otherwise the platform default (nano, or notepad on Windows). When you use Rider, the TUI adds `--wait` automatically so it can read your changes after you close the file. The browser can only start an editor that opens its own window, such as `code --wait`. For an editor that runs in a terminal, such as vim or nano, it shows the file's path to copy instead. Set the editor with `backlog config set defaultEditor "code --wait"`; the browser's settings and first-run setup do not offer it.

> **Note**: Set `remoteOperations: false` to work offline. This disables git fetch operations and loads tasks from local branches only, useful when working without network connectivity.

> **Git Control**: By default, `autoCommit` is set to `false`, giving you full control over your git history. Task operations will modify files but won't automatically commit changes. Set `autoCommit: true` if you prefer automatic commits for each task operation.

> **Git Hooks**: If you have pre-commit hooks (like conventional commits or linters) that interfere with backlog.md's automated commits, set `bypassGitHooks: true` to skip them using the `--no-verify` flag.

> **Performance**: Cross-branch checking ensures accurate task tracking across all active branches but may impact performance on large repositories. You can disable it by setting `checkActiveBranches: false` for maximum speed, or adjust `activeBranchDays` to control how far back to look for branch activity (lower values = better performance).

> **Status Change Callbacks**: Set `onStatusChange` to run a shell command whenever a task's status changes. Available variables: `$TASK_ID`, `$OLD_STATUS`, `$NEW_STATUS`, `$TASK_TITLE`. Per-task override via `onStatusChange` in task frontmatter. Example: `'if [ "$NEW_STATUS" = "In Progress" ]; then claude "Task $TASK_ID ($TASK_TITLE) has been assigned to you. Please implement it." & fi'`

> **Default Assignee**: `defaultAssignee` is a list, so `backlog config set defaultAssignee "@alice,@bob"` stores both names. Every create surface (CLI `task create` and `draft create`, the creation wizard, TUI, and Web) applies it when no assignee is supplied. An explicit assignee replaces the default entirely instead of merging with it, and setting the value to an empty string clears the default so new tasks start unassigned. To keep a single task unassigned while the default stays configured, pass an explicit empty assignee: `backlog task create "Title" -a ""`. To remove all assignees from an existing task, use `backlog task edit BACK-1 --clear-assignees` and follow the confirmation prompt. When editing `config.yml` by hand, quote the names (`default_assignee: ["@alice"]`) because `@` starts a reserved YAML character; invalid YAML in `config.yml` fails fast with an actionable error.

A new decision without a status uses the configured spelling of `proposed` if present, otherwise the first `decision_statuses` entry. Removing a status leaves existing decisions readable. Editing another field preserves their stored status. Explicitly setting an unlisted status is refused.

> **Priority Values**: Set `priorities` to an ordered list of labels such as `["Very High", "High", "Medium", "Low", "Very Low"]`. The first value sorts highest. CLI and Web inputs accept configured values case-insensitively and store normalized lowercase values in task frontmatter.

> **Stored dates and times.** Tasks, drafts, documents, and decisions store new creation and update timestamps in UTC to the second, for example `2026-10-19T11:48:37Z`. Comments and board exports use the same format. Backlog reads older timestamps such as `2026-10-19 11:48` as UTC. On the next edit, it saves that time as `2026-10-19T11:48:00Z`. Timestamps with an explicit offset are converted to the same UTC second. For hand-written timestamps, include `Z` or an explicit offset. Date-only values, including due dates, use `YYYY-MM-DD`.

> **Date Display Format**: `dateFormat` only changes how dates are *displayed* in the web UI and TUI; it does not change stored timestamps or date-only values. The format string is split at the first whitespace into a date part and an optional time part. Date part tokens (case-insensitive, each exactly once): `yyyy`, `mm` (month), `dd`; any other characters are kept literally. Time part tokens: `hh` and `mm` (minutes) — `mm` means month in the date part and minutes in the time part. If a stored value includes a time it is always shown: through the format's time part when present, otherwise appended as ` hh:mm`. Date-only values never invent a time. Invalid formats fall back to the canonical display. Agent-facing output (`--plain` and `--json` CLI output) always stays canonical regardless of this setting. Example: `dateFormat: dd/mm/yyyy` renders `2026-07-04 21:54` as `04/07/2026 21:54`.

> **Custom Backlog Folder**: `backlog_directory` is chosen when the project is initialized - select "Custom project-relative path" in the wizard or run `backlog init --backlog-dir my-backlog --config-location root` - and init refuses to move the folder afterwards. Unlike every other key here it is read only from `backlog.config.yml` in the project root: the same key inside `backlog/config.yml` is ignored, and `backlog config` cannot set, get, or list it. The path is only checked lexically: absolute values and paths that normalize to outside the project are ignored, while a relative path that symlinks outside the repository is accepted. When the value is ignored Backlog.md uses `backlog/` or `.backlog/` if one exists, and otherwise reports that no project was found.

> **Multi-repo Workspaces (`projects`)**: Add `projects: ["./services/api", "./apps/web"]` to `backlog.config.yml` or `backlog/config.yml` (or run `backlog workspace add ./services/api ./apps/web`) to aggregate multiple repositories into one workspace. Child projects can themselves declare `projects` recursively; every project in the tree must have a unique name, and Backlog.md rolls up task counts, open questions, and proposed decisions across the tree in `backlog board`, `backlog overview`, and `backlog browser`.

> **Web UI Language**: The browser interface supports 9 languages (English, Español, Français, Deutsch, Português (Brasil), Italiano, 日本語, 简体中文, 한국어) plus automatic browser-locale detection. The selected language is stored only in browser `localStorage` (`backlog-locale`), never in `config.yml`, and CLI output always remains canonical English.
