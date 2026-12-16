<p align="center">
  <img src="./.github/backlog-logo.png" alt="Backlog.md logo" width="120">
</p>

<h1 align="center">Backlog.md</h1>
<p align="center"><strong>Markdown‑native Task Manager &amp; Kanban visualizer for any Git repository</strong></p>
<p align="center">AI agents write the code. You review the tasks: before, during, and after.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/backlog.md"><img src="https://img.shields.io/npm/v/backlog.md?color=brightgreen" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/backlog.md"><img src="https://img.shields.io/npm/dm/backlog.md" alt="npm downloads"></a>
  <a href="https://github.com/MrLesk/Backlog.md/blob/main/LICENSE"><img src="https://img.shields.io/github/license/MrLesk/Backlog.md" alt="MIT license"></a>
  <a href="https://github.com/MrLesk/Backlog.md"><img src="https://img.shields.io/github/stars/MrLesk/Backlog.md?style=social" alt="GitHub stars"></a>
</p>

<p align="center">
<code>npm i -g backlog.md</code>
</p>

![Backlog demo GIF using: backlog board](./.github/backlog-v1.40.gif)


---

> **Backlog.md** turns any folder into a **self‑contained project board**
> powered by plain Markdown files and a zero‑config CLI.

## Why Backlog.md in the AI era

AI agents can now produce more plausible code in an hour than you can carefully read in a day.
The bottleneck is no longer writing code. It's your attention. You can't meaningfully review
15,000 generated lines in one sitting, but you can read a screenful of task specs with acceptance
criteria before any code exists, and push back while a misunderstanding is still one sentence,
not a rebuilt feature.

Backlog.md structures agent work around **three review checkpoints**:

1. **Review the spec:** the agent decomposes your idea into tasks with descriptions, acceptance
   criteria, and milestones before implementation starts.
2. **Review the plan:** the agent researches your codebase and writes its implementation plan
   into the task. Approve it or steer before any code is written.
3. **Review the code:** one task = one context window = one PR. Diffs stay a size a human can
   actually read.

Afterwards, the completed tasks remain in Git as a permanent record of what was attempted and why,
legible to you, your team, and the next agent.

**Dogfooded:** nearly all of Backlog.md's own code is written by AI agents working through
Backlog.md itself. The full task ledger lives in this repo's [backlog folder](backlog/tasks).

📺 **See it in action:** [Devoxx Belgium 2025](https://www.youtube.com/watch?v=LSoDQU_9MMA) · [AI Engineer Code Summit 2025](https://www.youtube.com/watch?v=zMXKhhwiCIc)

## Features

* 🤖 **AI-ready** -- works out of the box with Claude Code, Codex, Kiro, Cursor, Gemini CLI, Copilot & any CLI-capable AI coding agent

* 📝 **Markdown-native tasks** -- every task is a plain `.md` file in your repo

* ✅ **Acceptance criteria & Definition of Done** -- verifiable scope per task, plus a reusable DoD checklist for every new task

* 🎯 **Milestones & dependencies** -- structure bigger efforts and make execution order reviewable, with task detail showing what a task waits on and what waits on it

* 📊 **Terminal Kanban** -- `backlog board` paints a live board in your shell; `backlog board export` creates shareable markdown reports

* 🌐 **Web UI** -- `backlog browser` opens your project with List and Board layouts, a Ready filter, Docs, and Decisions

* 🔍 **Search** -- fuzzy search across tasks, docs & decisions with `backlog search`

* 🔒 **Local-first** -- no server, no account, no telemetry; tasks are plain files in your repo, and remote Git operations are optional

* 💻 Cross-platform (macOS, Linux, Windows) · 🆓 MIT-licensed & open-source


---

## <img src="./.github/5-minute-tour-256.png" alt="Getting started" width="28" height="28" align="center"> Getting started

```bash
# Install
npm i -g backlog.md
# or: bun add -g backlog.md
# or: brew install backlog-md
# or: nix run github:MrLesk/Backlog.md

# Initialize in any Git repo from the CLI
backlog init "My Awesome Project"

# Or launch the Web UI directly in an uninitialized folder to set up visually
backlog browser

# Or initialize without Git for local/non-code projects
backlog init "Personal Planning" --no-git
```

> [!TIP]
> **Trying it without installing?** Use the full package name: `npx backlog.md init "My Project"`, `npx backlog.md board`.

### Run with Nix

Run Backlog.md directly from the repository flake:

```bash
nix run github:MrLesk/Backlog.md -- --version
```

Or install the named package into your Nix profile:

```bash
nix profile install github:MrLesk/Backlog.md#backlog-md
```

The Nix flake supports `x86_64-linux`, `aarch64-linux`, and
`aarch64-darwin`. The x86_64 Linux package uses
[Bun's unified x64 runtime](https://bun.com/docs/installation#cpu-requirements),
with an SSE4.2 minimum and automatic CPU-specific paths. Pre-AVX2 compatibility
is checked under Ivy Bridge emulation. Intel macOS users can use the npm, Bun,
or Homebrew installation instead.

`backlog init` writes a short managed workflow block into `AGENTS.md` and updates `CLAUDE.md` if it exists. It also updates a block that Backlog.md 1.x wrote into `GEMINI.md` or `.github/copilot-instructions.md`, but never adds one there. Opening the terminal UI (`backlog`, `backlog board`, `backlog overview`) or `backlog browser` refreshes older or unversioned Backlog blocks in these files, in the project or workspace root it starts in, and names the files it updated. An agent client still set up for the removed 1.x MCP server does the same when it starts `backlog mcp`. The instructions have their own version, so unrelated releases leave your files unchanged. Remove the block to opt out until the next `backlog init` (for good in `GEMINI.md` and the Copilot file).

Agents run `backlog agent-instructions` when working with Backlog tasks, plans, docs, or decisions, while humans can run `backlog instructions` anytime to open the shipped human guides.

Everything is stored as human-readable Markdown in a project-local backlog folder such as `backlog/`, `.backlog/`, or a custom project-relative path configured through `backlog.config.yml` (e.g. `backlog_directory: my-backlog`). Task IDs use a configurable prefix (`backlog init --task-prefix`): the default produces `TASK-1`-style IDs, while this repository uses `back`, so examples below show `BACK-1`-style IDs. Git is optional: `backlog init --no-git` creates a filesystem-only project.

Backlog.md reads record metadata as YAML between `---` lines at the top of each Markdown file. If an existing file declares a different header format, convert its metadata to YAML before opening it with Backlog.md.

> [!TIP]
> **Want an architecture diagram of your repo, kept up to date automatically?** See the [Backlog.md + Groma.md integration](#groma-md) below.

---

## Working with AI agents

This is the recommended flow for Claude Code, Codex, Gemini CLI, Kiro and similar tools, following the **spec‑driven AI development** approach.
After running `backlog init`, agents should start by running `backlog agent-instructions`. Work in this loop:

**Step 1: Describe your idea.** Tell the agent what you want to build and ask it to split the work into small tasks with clear descriptions and acceptance criteria.

**🤖 Ask your AI Agent:**
> I want to add a search feature to the web view that searches tasks, docs, and decisions. Please decompose this into small Backlog.md tasks.

> [!NOTE]
> **Review checkpoint #1:** read the task descriptions and acceptance criteria.

**Step 2: One task at a time.** Work on a single task per agent session, one PR per task. Good task splitting means each session can work independently without conflicts. Make sure each task is small enough to complete in a single conversation. You want to avoid running out of context window.

**Step 3: Plan before coding.** Ask the agent to research and write an implementation plan in the task. Do this right before implementation so the plan reflects the current state of the codebase.

**🤖 Ask your AI Agent:**
> Work on BACK-10 only. Research the codebase and write an implementation plan in the task. Wait for my approval before coding.

> [!NOTE]
> **Review checkpoint #2:** read the plan. Does the approach make sense? Approve it or ask the agent to revise.

**Step 4: Implement and verify.** Let the agent implement the task.

> [!NOTE]
> **Review checkpoint #3:** review the code, run tests, check linting, and verify the results match your expectations.

Mark verified work Done (or the configured final status). During periodic cleanup, `backlog task archive` moves it off the board; the same command takes canceled, duplicate, or invalid work off the board at any time. An archived task keeps its ID, record, and dependency links, stays readable with `backlog task view`, and is read-only. `backlog task restore` brings an archived task back to the board with the same ID. To remove a task for good, archive it and then run `backlog task delete`, which releases its ID once no other branch or worktree still holds the task.

If the output is not good enough: clear the plan/notes/final summary, refine the task description and acceptance criteria, and run the task again in a fresh session.

---

## Working without AI agents

Use Backlog.md as a standalone task manager from the terminal or browser.

```bash
# Create and refine tasks
backlog task create "Render markdown as kanban"
backlog task edit BACK-1 -d "Detailed context" --ac "Clear acceptance criteria"

# Track work
backlog task list -s "To Do"
backlog task flow
backlog task flow -m m-1
backlog task list --json | jq '.tasks[] | .id'
backlog task edit BACK-1 --comment "Can we split the UI work into a separate PR?" --comment-author @sara
backlog search "kanban"
backlog board

# Work visually in the browser
backlog browser
```

You can switch between AI-assisted and manual workflows at any time; both operate on the same Markdown task files. Just prefer Backlog.md commands (CLI/TUI/Web) over hand-editing task files, so field types and metadata stay consistent.

Read commands support stable, versioned JSON for scripts and integrations. Use `--json` with `task list`, `task flow`, `task view`, the `task <id>` shorthand, `draft list`, `decision list`, and `search`. JSON mode is noninteractive and keeps successful stdout machine-readable. Add `--watch` to `task list --json` for an initial full list followed by changed full replacements, using the exact same JSON format. Read successive complete JSON values; each response replaces the previous list.

**Learn more:** [CLI reference](CLI-INSTRUCTIONS.md) | [Advanced configuration](ADVANCED-CONFIG.md)

---

<a id="groma-md"></a>

## 🗺️ Backlog.md + Groma.md

Backlog.md keeps the spec, the plan and the code reviewable. [Groma.md](https://groma.md) adds the
architecture: it scans your repository into a C4 map that you or your coding agent curate, stored next
to your code as an [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md)
bundle. It reads your Backlog.md tasks, so the two work well together:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/groma-map-dark.webp">
  <img src="./.github/groma-map-light.webp" alt="Backlog.md's own architecture in Groma.md: Backlog.md tasks pinned to the components they touch, with one task selected and its acceptance criteria open" width="100%">
</picture>

* 📍 **Tasks on the map** -- every task is pinned to the components it touches, so you see where the work lands in your system, not only in a list

* 👀 **Who is doing what** -- with several agents at work, the map shows where each one is busy

* 🔍 **Review a task by its architecture** -- select a task to highlight the components it touches and inspect its changes without leaving the map

* 📦 **Open Knowledge Format 0.2** -- one Markdown document per element, so the map stays portable and readable without Groma.md

* 📝 **Still plain files** -- both run locally, need no account, and keep everything as Markdown in your repo

To link a task to a planned or existing element, add its exact Groma ID under **References** or run
`backlog task edit TASK-1 --add-ref checkout-form`. In the live Backlog browser, click the ID to open
the element on the map. Click the task pin to return to the task. File paths still open in the file viewer.

Groma.md is a separate install, and Backlog.md works fine without it. To add the map to a repo that
already uses Backlog.md:

```bash
npm i -g groma.md
groma web
```

Backlog.md uses it on itself: every push to main updates its map, and every pull request gets a comment
showing what it changes in the architecture.

👉 **[Get started at groma.md](https://groma.md)**

🗺️ **[Explore Backlog.md's own architecture, live](https://mrlesk.github.io/Backlog.md/architecture/auto/)**

---

## <img src="./.github/web-interface-256.png" alt="Web Interface" width="28" height="28" align="center"> Web Interface

Launch a web interface for visual task management on the local machine. By default, the server listens on `127.0.0.1` and is not
reachable from other devices on the LAN or VPN:

```bash
# Start the web server (opens browser automatically)
backlog browser

# Custom port
backlog browser --port 8080

# Don't open browser automatically
backlog browser --no-open

# Open a superproject directory or config path
backlog browser --file ~/work/platform
```

Running `backlog browser` in an uninitialized folder opens the Backlog 2.0 Web initialization screen so you can configure the project name and optional settings in one step while Backlog automatically updates `AGENTS.md` (and `CLAUDE.md` when present).

### Multi-repo Workspaces

List relative repository paths under `projects` in `backlog.config.yml` (or `backlog/config.yml`), or run `backlog workspace add ./services/api ./apps/web`, to turn a directory into a **workspace**:

```yaml
project_name: "Platform"
projects:
  - ./services/api
  - ./apps/web
  - ./packages
```

When `backlog browser` opens a workspace, it discovers nested projects recursively and serves:
- **Workspace Overview**: cross-repository **Waiting for you** inbox (agent questions + proposed architecture decisions), active tasks across repos, and hierarchical project roll-ups.
- **All Tasks**: unified filterable task list across every project with repository lineage badges.
- **Per-project scope**: switch into any project from the sidebar switcher without restarting the server.

From the workspace root, `backlog board` opens Overview. Press **Tab** or a number key to move through the nine tabs. Overview and Statistics show the whole workspace; the other tabs first ask which project to open. Use **R** from Kanban or Tasks to switch projects. In task details, press **Ctrl+G** to inspect linked architecture and **Esc** to return.

Run `backlog workspace list` to find project keys. Use `backlog --project api board` to open a child's board or `backlog --project api task list` to list its tasks. Keep `--project api` on each command for that child. Use `--project .` for the workspace's own tasks.

`backlog task flow --json` returns a separate plan per project. Use `backlog --project api task flow` to focus on one project. Step zero includes ready tasks and work already in progress. Each later step waits for all its prerequisites. A task with no reachable step has `step: null`. A milestone filter includes outside prerequisites and marks them with `outsideScope`. Flow compares ready tasks by configured priority, then by how many tasks each unlocks immediately, then by total dependent tasks. When the leaders tie, `recommendedId` is `null` and tasks keep their normal list order within each step.

Use `backlog doc` and `backlog decision` at the workspace root to manage shared records. For example, `backlog decision promote decision-1 --project api` moves the child's decision into the workspace. Use `backlog decision demote <workspace-decision-id>` to move it back.

**Web UI Highlights**

- **Waiting for you inbox**: dedicated sidebar view collecting open agent questions (`backlog task ask`) and proposed decisions so human review never gets buried.
- **Kanban Board & List**: tonal status columns with drag-and-drop, multi-card batch moves, column sorting (priority, due date, creation date), milestone swimlanes, and inline `+ Add task` creation inside any column.
- **Flow** shows open tasks by dependency step. Start from **Tasks → Flow** or open **Flow** on a milestone. Select a task to see what blocks it and what it unlocks. In **All tasks → Flow**, independent tasks open directly from their rows. In the terminal, press `V` in Tasks or Kanban, then `Enter` for task details.
- **Ready filter**: toggle **Ready** in List or Board, or choose **Filter → Ready** in Flow, to show unstarted tasks whose dependencies are complete (`backlog task list --ready`).
- **Embedded Groma Architecture tab**: when a project contains a `groma/` architecture bundle (and `groma` is installed), the Web UI embeds the live C4 architecture map directly in the sidebar.
- **9 built-in UI languages**: switch between English, Español, Français, Deutsch, Português (Brasil), Italiano, 日本語, 简体中文, and 한국어 from the sidebar footer, Settings, or Initialization screen (stored per browser in `localStorage`; CLI output stays canonical English).
- **Docs & Decisions**: read and edit ordinary Markdown files in the Docs folder, review proposed decisions with one-click **Accept** / **Reject**, and inspect live Mermaid diagrams.

Click a task to open it in a side panel. Share the address bar URL to open the same task and filters, for example
`/board?label=bug&task=TASK-42`. Choose **Expand** to see the full task page, or middle-click a task link to open that page in a new tab.

![The Tasks list with Ready selected, showing work whose dependencies are complete](./.github/web.jpeg)

To keep the Web UI running as an auto-starting local service, see [Running Backlog.md as a Service](backlog/docs/doc-003%20-%20Running-Backlog-Browser-as-a-Service.md).

### Publish a read-only snapshot

```bash
backlog browser export public/backlog
backlog browser export public/backlog --tasks --docs
backlog browser export public/backlog --tasks --decisions
backlog browser export public/backlog --decisions
```

Publish the generated directory with a static host such as GitHub Pages or GitLab Pages. With no flags, the export includes
tasks, documents and decisions from the configured branches and worktrees, plus milestones from the current checkout.
Pass any combination of `--tasks`, `--docs`,
`--decisions`, and `--milestones` to publish only those sections. The board, task list, and statistics are part of
`--tasks`. Sections you leave out are absent from the saved data, sidebar, and search.

The export includes project assets linked from the published records. It skips drafts and archived records. When a
published task depends on an archived task, the export keeps that dependency’s ID and status.

Anyone with access to the site can read the published records, including task plans, notes, and comments.
Review the output before sharing it. It can include unpublished work from a linked checkout.
To update the snapshot, run the command again and publish the new files.

---

## <img src="./.github/cli-reference-256.png" alt="CLI Reference" width="28" height="28" align="center"> CLI reference

Full command reference covering task management, search, board, docs, decisions, and more: **[CLI-INSTRUCTIONS.md](CLI-INSTRUCTIONS.md)**

Quick examples: `backlog`, `backlog instructions`, `backlog agent-instructions`, `backlog task create`, `backlog task list`, `backlog task edit`, `backlog milestone add`, `backlog milestone rename`, `backlog milestone remove`, `backlog search`, `backlog board`, `backlog browser`.

Full help: `backlog --help`

---

## <img src="./.github/configuration-256.png" alt="Configuration" width="28" height="28" align="center"> Configuration

Backlog.md works with zero configuration. Settings merge from CLI flags, then the project config file (`backlog.config.yml` when present, otherwise `backlog/config.yml` or `.backlog/config.yml`), then built‑in defaults.

Run `backlog config` with no arguments to launch the interactive wizard (the same experience triggered from `backlog init` advanced setup). It walks through cross-branch accuracy (`checkActiveBranches`, `remoteOperations`, `activeBranchDays`), Git workflow (`autoCommit`, `bypassGitHooks`), ID formatting (`zeroPaddedIds`), editor integration (`defaultEditor`), Definition of Done defaults, and Web UI defaults (`defaultPort`, `autoOpenBrowser`). Skipping the wizard applies the safe built-in defaults, and rerunning `backlog init` or `backlog config` pre-populates prompts with your current values.

For filesystem-only projects (`backlog init --no-git`), the saved config forces `checkActiveBranches=false`, `remoteOperations=false`, and `autoCommit=false` so CLI, TUI, and Web local-file workflows do not depend on a Git repository.

### Working across branches

The CLI, terminal and browser show the same project records. In a workspace, use `--project` to select the owner when two projects use the same ID. Each project keeps its own settings.

| Setting | Default | Effect |
| --- | --- | --- |
| `checkActiveBranches` | `true` | Show local branches and uncommitted changes from each linked Git worktree. A worktree is another checkout of this repository. Set this to `false` for a view of the current checkout. |
| `activeBranchDays` | `0` | Include all branches. A positive value limits the age of branch tips. Open worktrees stay visible. |
| `remoteOperations` | `true` | Include branches fetched from `origin` when branch checks are on. Set this to `false` to keep local branches and skip remote reads and fetches. |

For example, `backlog config set activeBranchDays 30` limits the view to recent branches. Older configured limits still apply.
Use `backlog config set activeBranchDays 0` to see all branches again.

Backlog tracks changes to status, labels and assignment separately. If a feature branch starts work and someone later adds a label on main, you see both the active status and the new label. You can reopen a finished task. Only the checkout where you run the edit changes.

A task can be visible before its file is available here. Open the branch containing the task to edit its text. If someone already has the assignment, review the name before confirming a takeover. See [branch visibility and concurrent edits](CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits) for the exact commands and limits.

### Document and decision IDs

Keep any Markdown filename you like. Backlog reads the ID from the YAML header, also called frontmatter. New records use a title-based filename, and editing a title leaves the filename unchanged.

In new projects the terminal and browser assign IDs to eligible Markdown files in the docs folder when the project is open for editing. For an existing collection run `backlog doc adopt --all` to preview the files. Confirm the preview to assign IDs in place and enable future automatic IDs. To stop automatic changes, run `backlog config set autoAssignDocumentIds false`.

### Definition of Done defaults

Set project-wide DoD items with `backlog config` (or during `backlog init` advanced setup), in the Web UI (Settings → Definition of Done Defaults), or by editing the project config file directly:

```yaml
definition_of_done:
  - Tests pass
  - Documentation updated
  - No regressions introduced
```

When a project uses root config discovery, edit `backlog.config.yml` instead of `backlog/config.yml`.

These items are added to every new task by default. You can add more on create with `--dod`, or disable defaults per task with `--no-dod-defaults`.

For the full configuration reference (all options, default values, commands, and detailed notes), see **[ADVANCED-CONFIG.md](ADVANCED-CONFIG.md)**.

---

## Troubleshooting

### Apple Silicon (macOS)

On M-series Macs, `backlog` can fail with `illegal hardware instruction` or `Binary package not installed for darwin-...` when Node, Bun, or Homebrew run under Rosetta (x64 emulation) and install the Intel binary instead of the arm64 one — or the other way around. The launcher runs whichever darwin variant (arm64 or x64) is actually installed, but a clean native-arch install is the reliable fix.

Check what your tools report:

```bash
uname -m                            # arm64 = Apple Silicon hardware; x86_64 = Intel or a Rosetta shell
node -p process.arch                # architecture of your Node/Bun runtime
sysctl -in sysctl.proc_translated   # 1 = current shell runs under Rosetta
which brew                          # /opt/homebrew = arm64 brew, /usr/local = Intel brew
```

If the architectures disagree, reinstall with the native one:

```bash
# Homebrew: make sure `which brew` prints /opt/homebrew, then
brew reinstall backlog-md

# npm
arch -arm64 npm i -g backlog.md

# Bun
arch -arm64 bun add -g backlog.md
```

Running an x64 Node under Rosetta on purpose also works: `backlog` falls back to whichever `backlog.md-darwin-*` package is present.

---

## 📺 Talks & Community

Watch Backlog.md in action:

- **Devoxx Belgium 2025**: [the spec-driven agent workflow behind Backlog.md, live on stage](https://www.youtube.com/watch?v=LSoDQU_9MMA)
- **AI Engineer Code Summit 2025**: [Backlog.md: task management for AI agents](https://www.youtube.com/watch?v=zMXKhhwiCIc)
- Slides from these and more talks: [mrlesk.com/talks](https://mrlesk.com/talks)

### Community tools

- **[vscode-backlog-md](https://marketplace.visualstudio.com/items?itemName=ysamlan.vscode-backlog-md)** - VS Code extension with issues panel, kanban view, and editing. ([ysamlan/vscode-backlog-md](https://github.com/ysamlan/vscode-backlog-md))

---

## License

Backlog.md is released under the **MIT License**: do anything, just give credit. See [LICENSE](LICENSE).
