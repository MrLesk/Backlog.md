# Upgrading Backlog.md from 1.x to 2.0

Keep your existing project folder. Use your usual package manager to update Backlog.md to 2.0.

## First use

**The first project command can change files**, including a read such as `backlog task list`. Save your work in Git or make a copy first if you want to compare the result. Backlog upgrades the project automatically without a separate command or confirmation.

```bash
backlog task list
backlog task list --completed
backlog task list --archived
backlog doctor
```

The same upgrade runs with a folder config such as `backlog/config.yml` or a root `backlog.config.yml` that points to `.backlog/`.

Backlog.md 2.0 lets you group several projects into a **workspace**. If you do, run `backlog task list` in each 1.x project you want to upgrade. Running it at the workspace root leaves the other projects' instruction files alone.

| Data in 1.x | What happens in 2.0 |
| --- | --- |
| Task or draft category such as `project: Storefront` | Backlog adds `Storefront` to the record's labels. Use `backlog task list --labels Storefront` to find that work. |
| Configured category names in `projects` | Backlog moves recognized categories to the configured labels. In 2.0, `projects` holds workspace paths and `--project` selects a project. |
| Document `tags` | Backlog merges tags into the document's labels, keeping existing labels and removing duplicates. Use `backlog doc list --labels receipt`. |
| Finished tasks under `archive/tasks/` | Tasks in the project's last configured status move to `completed/` with their IDs and links intact. Deleting a completed task requires `--force`. |
| Unfinished tasks under `archive/tasks/` | They stay archived. Review them with `backlog task list --archived` before deleting anything. |

Backlog keeps explicit paths and existing directories as workspace entries. If it cannot identify a list of names as old categories, it keeps those entries. If you see an unexpected workspace, check `backlog workspace list` and inspect the `projects` setting. You can read the root's own tasks with `backlog --project . task list`.

### If the upgrade cannot finish

Run `backlog doctor` to inspect the project without starting the upgrade. If the old categories make Backlog ask for a project, use `backlog --project . doctor`.

If two records claim the ID of a task due to move, Backlog stops and names both files. Keep them until you have identified which work each represents. Review the repair preview before using `backlog doctor --fix` in the same project. If the filename and the ID inside a task disagree, check which ID belongs to that task and correct the mismatch. The upgrade never replaces another completed record.

An unreadable document stays in place. You can still open other documents. Fix the file or its permissions, then run the original command again. Backlog retries the upgrade automatically.

## Groma (optional)

If you already use Groma 0.8 to map your code, follow the [Groma 1.0 upgrade guide](https://github.com/MrLesk/groma.md/blob/main/MIGRATING-TO-1.0.md).

Backlog.md 2.0 adds an **Architecture** view to the browser. It shows your Groma map with tasks pinned to the components they affect.

## Agent instructions and MCP

Backlog uses the managed block in `AGENTS.md` to record the upgrade. A 1.x block, an unversioned block or a missing block starts the check. Backlog preserves other instructions and writes the new block after upgrading the data. Restoring the old block or removing it runs the check again. Already converted records stay as they are.

Existing Backlog blocks in `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` are refreshed too. The instructions have their own version, so unrelated releases leave them alone.

Backlog 2.0 retires the MCP server. Remove the old `backlog mcp` entry from your agent's MCP settings. Backlog does not change your client configuration. Make sure `backlog` is on the agent's `PATH` and run `backlog agent-instructions` to see the available guides.

## Updating scripts

### Documents and lists

Use `backlog doc edit` in place of `backlog doc update`. On edit, a plain list flag replaces the full list, as it already did in 1.57.4. Use the add or remove form to keep unrelated values.

```bash
backlog doc edit doc-1 --add-label receipt,finance
backlog task edit BACK-42 --remove-label urgent
backlog task edit BACK-42 --label receipt,finance
backlog task edit BACK-42 --clear-labels
```

An empty plain flag such as `--label ""` also clears the list. Keep replacement or clearing separate from adding or removing entries for the same field. See the [CLI guide](CLI-INSTRUCTIONS.md) for dependencies, references and other list fields.

### Finished work

Set the final status with `task edit`. Backlog 1.57.4 already rejected `task complete`. Check acceptance criteria and Definition of Done items before finishing. In 2.0, leaving any unchecked requires an explicit `--force`.

```bash
backlog task edit BACK-42 -s Done
backlog task archive BACK-42
```

Replace `Done` with the last status in your project. You can also use `backlog cleanup` for older finished work. Both completed and archived tasks remain readable with `backlog task view BACK-42` and can return to the board with `backlog task restore BACK-42`.

### JSON output

Read the `schemaVersion` and `kind` fields before consuming a result. In schema 2, `backlog task list --json` returns an object with a `tasks` array. Read `labels` on tasks and documents. With `backlog task list --json --watch`, each update replaces the full result. Upgrade messages go to standard error so programs can parse standard output directly.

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
