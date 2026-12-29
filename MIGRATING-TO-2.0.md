# Upgrading Backlog.md from 1.x to 2.0

**Commit your Backlog changes first.** If you don’t use Git, back up your project folder.

Then install Backlog.md 2.0.2 or later with your usual package manager. Leave your configuration file where it is. Backlog finds it automatically.

## First use

Run these commands in your existing project folder. The first one, `backlog task list`, upgrades your files automatically without asking for confirmation.

```bash
backlog task list
backlog task list --completed
backlog task list --archived
backlog doctor
```

**After the upgrade, run `backlog init` in the same folder.** Keep the current project name and skip advanced settings. If you don’t use Git, choose **Continue without Git** when prompted. Backlog will ask before adding missing agent instructions. You can say no.

Backlog records the last data upgrade as `backlog_data_version: v2.2.0` in your project configuration. This value changes only when the data needs another upgrade. Editing or removing agent instructions won’t repeat the migration.

Upgrading to `v2.2.0` also wraps unambiguous unmarked task and draft sections (`Description`, `Implementation Plan`, `Implementation Notes`, `Final Summary`, `Acceptance Criteria`, `Definition of Done`) in explicit `BEGIN`/`END` markers. Ambiguous sections (for example, an unmarked section followed by an unrecognized `##` heading) stay untouched and are reported by `backlog doctor`. Unmarked headings outside markers are treated as ordinary Markdown, not managed sections.

## Breaking change for MCP users

**Backlog.md 2.0 removes the Model Context Protocol (MCP) server.** We deprecated it a few months ago. The old `backlog mcp start` command now prints a removal notice and exits.

Agents now use the improved command-line interface (CLI). Its built-in instructions give agents the same workflow guidance they used to get through MCP, from finding work to checking a finished task. In our tests, working with agents was much smoother than with either the 1.x CLI or MCP.

### Switch your agent to the CLI

1. Remove the Backlog server entry from your agent’s MCP settings. Backlog leaves those settings alone.
2. Make sure your agent can run `backlog` in your project folder. If it can’t find the command, add the folder containing the executable to the agent’s `PATH`.
3. Ask your agent to run `backlog agent-instructions`. It should see an overview and a list of guides for each step.

### Agent instructions

The data upgrade, `backlog init` and opening the terminal or web interface refresh outdated Backlog sections in `AGENTS.md` and `CLAUDE.md`. This includes old MCP instructions. Backlog preserves your other text.

Only `backlog init` can add a missing section. If you accept, it creates `AGENTS.md` if needed and includes `CLAUDE.md` only when that file already exists. Scripted runs such as `backlog init "Shop" --defaults` install by default. Add `--no-agent-instructions` to skip new sections. Existing outdated sections still get refreshed.

**Already upgraded with 2.0.0 or 2.0.1?** Some builds wrote HTML in place of Markdown. Backlog 2.0.2 corrects the original generated HTML and keeps any edits you made to it. If you manage your own instructions, remove the entire Backlog section, including its start and end markers. It stays removed until you choose to install it again.

If your agent reads a different file, replace any old Backlog MCP instructions there with a reminder to run `backlog agent-instructions`.

## Native multi-project support

In 1.x, `project: Storefront` grouped tasks within one backlog. In 2.0, each project has its own folder, configuration and tasks. A **workspace** lets you see tasks from several projects together or work in just one.

### What happens to 1.x project fields

**Your tasks and drafts stay in their original project.** The upgrade turns the old `project` value into a label. For example, a task with `project: Storefront` and the label `urgent` keeps `urgent` and gains `Storefront`.

In your configuration, Backlog moves names it recognizes as 1.x categories from `projects` to `labels`. In 2.0, `projects` lists the folders that belong to your workspace.

If you used `backlog task list --project Storefront` in 1.x, use this command in 2.0.

```bash
backlog task list --labels Storefront
```

### Set up a separate project

Suppose your Storefront code lives in `./apps/storefront`. Start in that folder.

- If it already uses Backlog 1.x, run `backlog task list` to upgrade its data. Then run `backlog init` there to install any missing agent instructions.
- If it has no backlog yet, run `backlog init Storefront --defaults`. Add `--no-git` if you don’t use Git.

Return to your original project folder and add Storefront to the workspace.

```bash
backlog workspace add ./apps/storefront
backlog workspace list
```

This adds `./apps/storefront` to `projects` in your configuration. Use the ID shown by `backlog workspace list` to select a project.

```bash
backlog task list                       # All projects together
backlog --project storefront task list  # Storefront only
backlog --project . task list           # Original project only
```

To create a task in the new Storefront project, use its ID.

```bash
backlog --project storefront task create "Add product filters"
```

## Documents and archived tasks

- **Document tags** become labels. Backlog keeps existing labels and removes duplicates. Find tagged documents with `backlog doc list --labels receipt`.
- **Finished tasks** in `archive/tasks/` move to `completed/` with their IDs and links intact. Backlog uses the last status in your configuration to identify finished work. Deleting a completed task requires `--force`.
- **Unfinished tasks** stay in `archive/tasks/`. Review them with `backlog task list --archived` before deleting anything.

## If the upgrade cannot finish

If Backlog shows a workspace you didn’t expect, run `backlog workspace list` and check `projects` in your configuration. Backlog keeps explicit paths, existing directories and entries it cannot confidently identify as old categories.

Run `backlog doctor` to inspect the project without starting the upgrade. If the old categories make Backlog ask for a project, use `backlog --project . doctor`.

If a finished task in `archive/tasks/` has the same ID as another task, it stays there. Backlog upgrades all other records and your configuration, and shows a warning with the ID until you repair it. Commands for other tasks and for documents keep working, but `backlog task list` and `backlog search` end with an error. Keep both files until you have identified which work each represents. If both are the same task, delete the extra copy. Otherwise, review the repair preview from `backlog doctor` before using `backlog doctor --fix` in the same project. The next command in that project then moves the task and finishes the upgrade.

If the filename and the ID inside a task disagree, or the filename is already taken in `completed/`, the warning also names the files. Check which ID belongs to each task and correct the filename or the ID. The upgrade never replaces another record.

An unreadable document stays in place. You can still open other documents. Fix the file or its permissions, then run the original command again. Backlog retries the upgrade automatically.

## Groma (optional)

If you already use Groma 0.8 to map your code, follow the [Groma 1.0 upgrade guide](https://github.com/MrLesk/groma.md/blob/main/MIGRATING-TO-1.0.md).

Backlog.md 2.0 adds an **Architecture** view to the browser. It shows your Groma map with tasks pinned to the components they affect.

## Updating scripts

### Documents and lists

- For documents, change `backlog doc update` to `backlog doc edit` and `--tags` to `--label`.
- For `task create` and `draft create`, use `--label`. The old `--labels` spelling still works. Keep using `--labels` to filter `task list`.

**An empty list flag now stops the entire edit.** If a script passes `--label ""`, Backlog leaves every selected record unchanged and suggests `--clear-labels`. Omit the flag to keep existing values.

On edit, `--label` replaces the whole list. Use `--add-label` or `--remove-label` to keep the other labels. Use an explicit clear flag to remove all entries.

```bash
backlog doc edit doc-1 --add-label receipt,finance
backlog task edit BACK-42 --remove-label urgent
backlog task edit BACK-42 --label receipt,finance
backlog task edit BACK-42 --clear-labels
```

If you used empty values to clear lists, switch to the matching flag, such as `--clear-deps`, `--clear-refs`, `--clear-docs` or `--clear-ac`. The [CLI guide](CLI-INSTRUCTIONS.md) covers the other fields.

To unassign everyone on an existing task or draft, replace `-a ""` with `--clear-assignees`. For an assigned task, review the current holder and repeat the command with the `--take-over` value Backlog prints. On **create**, `-a ""` still leaves the new task or draft unassigned even if your project has a default assignee.

### Finished work

Set the final status with `task edit`. Backlog 1.57.4 already rejected `task complete`. Check acceptance criteria and Definition of Done items before finishing. In 2.0, leaving any unchecked requires an explicit `--force`.

```bash
backlog task edit BACK-42 -s Done
backlog task archive BACK-42
```

Replace `Done` with the last status in your project. You can also use `backlog cleanup` for older finished work. Both completed and archived tasks remain readable with `backlog task view BACK-42` and can return to the board with `backlog task restore BACK-42`.

### JSON output

Read the `schemaVersion` and `kind` fields before consuming a result. In schemas 2 and 3, `backlog task list --json` returns an object with a `tasks` array. Read `labels` on tasks and documents. With `backlog task list --json --watch`, each update replaces the full result. Upgrade messages go to standard error so programs can parse standard output directly.

In schema 3, `backlog task view BACK-42 --json` returns `task.questions[].answers` in place of `task.questions[].answer`. Each question has an array of replies in order. An empty array means the question is open.

### YAML headers

Backlog reads record metadata as YAML between `---` lines at the start of the Markdown file. If an upgrade reports a malformed file, correct the header and run the command again.

## Platform and installation notes

### Running with Nix

For a profile installed from this repository's flake, check the installed name and upgrade that entry.

```bash
nix profile list
nix profile upgrade backlog-md
backlog --version
```

Use the name shown by `nix profile list` if yours differs. If your own flake pins Backlog, update that input and rebuild your environment. For example, run `nix flake update backlog` for an input named `backlog`. The first run in the project performs the same data upgrade.

To run directly from the flake or add a new profile entry, use one of these commands.

```bash
nix run github:MrLesk/Backlog.md#backlog-md -- --version
nix profile add github:MrLesk/Backlog.md#backlog-md
```

The Nix flake supports `x86_64-linux`, `aarch64-linux`, and `aarch64-darwin`. The `x86_64-linux` package uses [Bun's unified x64 runtime](https://bun.com/docs/installation#cpu-requirements) with an SSE4.2 minimum and automatic CPU-specific paths (pre-AVX2 compatibility is verified under Ivy Bridge emulation). Intel macOS users should install via npm, Bun, or Homebrew instead.

### Apple Silicon (macOS) troubleshooting

On M-series Macs, `backlog` can fail with `illegal hardware instruction` or `Binary package not installed for darwin-...` when Node, Bun, or Homebrew run under Rosetta (x64 emulation) and install the Intel binary instead of the arm64 one, or vice versa. The launcher runs whichever darwin variant (`arm64` or `x64`) is installed, but a clean native-architecture install is the most reliable fix.

Check what your current shell and tools report:

```bash
uname -m                            # arm64 = Apple Silicon hardware; x86_64 = Intel or a Rosetta shell
node -p process.arch                # architecture of your Node/Bun runtime
sysctl -in sysctl.proc_translated   # 1 = current shell runs under Rosetta
which brew                          # /opt/homebrew = arm64 brew, /usr/local = Intel brew
```

If the architectures disagree, reinstall with the native binary:

```bash
# Homebrew: make sure `which brew` prints /opt/homebrew, then:
brew reinstall backlog-md

# npm
arch -arm64 npm i -g backlog.md

# Bun
arch -arm64 bun add -g backlog.md
```

Running an x64 Node runtime under Rosetta intentionally is also supported: `backlog` falls back to whichever `backlog.md-darwin-*` package is present.
