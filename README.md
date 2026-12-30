<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/lockup-light.svg">
    <img src=".github/assets/lockup-light.svg" alt="Backlog.md" width="300">
  </picture>
</p>

<p align="center">
  <strong>Markdown-native Task Manager &amp; Kanban board for any Git repository.</strong><br>
  AI agents write the code. You review the tasks: before, during, and after.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/backlog.md"><img src="https://img.shields.io/npm/v/backlog.md?color=008A93&label=npm" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/backlog.md"><img src="https://img.shields.io/npm/dm/backlog.md?color=008A93&label=downloads" alt="npm downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-008A93" alt="MIT license"></a>
  <a href="https://github.com/MrLesk/Backlog.md/stargazers"><img src="https://img.shields.io/github/stars/MrLesk/Backlog.md?color=008A93&label=stars" alt="GitHub stars"></a>
</p>

<p align="center">
  <code>npm i -g backlog.md</code>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" type="image/webp" srcset=".github/assets/web-dark.webp">
    <source media="(prefers-color-scheme: dark)" type="image/gif" srcset=".github/assets/web-dark.gif">
    <source media="(prefers-color-scheme: light)" type="image/webp" srcset=".github/assets/web-light.webp">
    <source media="(prefers-color-scheme: light)" type="image/gif" srcset=".github/assets/web-light.gif">
    <img src=".github/assets/web-light.gif" alt="Backlog.md Web UI walking through a multi-repo workspace: Overview and Waiting for you inbox, inline Q&A side panel, All tasks List and Flow, Kanban board, embedded Groma architecture map, and Statistics" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://mrlesk.github.io/Backlog.md/backlog/"><img src=".github/assets/explore-live-backlog.svg" alt="Explore the live board" width="244" height="48"></a>
</p>

<p align="center">
  <a href="https://mrlesk.github.io/Backlog.md/architecture/auto/">Live Groma architecture map</a> &middot;
  <a href="MIGRATING-TO-2.0.md">Upgrading from 1.x?</a>
</p>

Backlog.md turns any repo or multi-repo workspace into a **self-contained project board** backed by plain Markdown files in Git. Every task, plan, decision, and doc lives next to your code and stays easy to read for you, your team, and any coding agent.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/how-it-works-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/how-it-works-light.png">
    <img src=".github/assets/how-it-works-light.png" alt="Backlog.md four-step workflow: 01 Spec (Review #1), 02 Plan and Waiting for you Q&A (Review #2), 03 Execute in dependency order (Review #3), 04 Saved in Git as plain Markdown across CLI, Terminal Kanban, and Web UI" width="100%">
  </picture>
</p>

> [!NOTE]
> Backlog.md is free, MIT-licensed, and runs 100% locally with no server, account, or telemetry. Remote Git sync is optional, and **you can use Backlog.md completely without AI**.

## Why Backlog.md in the AI era

AI agents can write more code in an hour than you can carefully review in a day. The bottleneck is no longer writing code; it is your attention. You cannot properly review 15,000 generated lines at once, but you can read a short list of task specs with acceptance criteria before any code exists, and fix a misunderstanding while it is still one sentence instead of a rebuilt feature.

Backlog.md structures agent work around **three review checkpoints**:

1. **Review the spec:** break an idea into small tasks with clear descriptions, acceptance criteria, and milestones before any code is written.
2. **Review the plan:** the agent reads your codebase, writes an implementation plan in the task, and asks clarifying questions in **Waiting for you** before coding.
3. **Review the code:** one task = one context window = one PR. Diffs stay small enough for a human to review properly.

Afterwards, finished tasks stay in Git as a clear history of what was built and why. Nearly all of Backlog.md itself is built by AI agents using Backlog.md; you can read the full task history in this repo's [backlog folder](backlog/tasks).

**Watch it in action:** [Devoxx Belgium 2025](https://www.youtube.com/watch?v=LSoDQU_9MMA) &middot; [AI Engineer Code Summit 2025](https://www.youtube.com/watch?v=zMXKhhwiCIc)

---

## What you get

- <img src=".github/assets/features/inbox.svg" width="20" height="20" alt=""> **Waiting for you inbox.** Agent questions (`backlog task ask`), proposed decisions, and drafts show up in one review queue. Turn any answered question into an ADR with `backlog task promote-answer`.
- <img src=".github/assets/features/flow.svg" width="20" height="20" alt=""> **Dependency Flow & Ready filter.** View open tasks in dependency order in the Web UI (**Tasks &rarr; Flow**), TUI (`V`), or CLI (`backlog task flow`) to see what is ready now and what finishing a task unblocks.
- <img src=".github/assets/features/workspaces.svg" width="20" height="20" alt=""> **Multi-repo workspaces.** Add child repos in `backlog.config.yml` (or run `backlog workspace add`) for one combined Overview, cross-repo **All tasks**, and `--project` filtering.
- <img src=".github/assets/features/architecture.svg" width="20" height="20" alt=""> **Embedded Groma architecture map.** View a live C4 map directly inside the Web UI sidebar with two-way links between tasks and the code components they touch.
- <img src=".github/assets/features/tui.svg" width="20" height="20" alt=""> **Terminal Kanban & 9-tab TUI.** Run `backlog board` or `backlog` for a keyboard-first terminal interface with Overview, Kanban, Tasks, Milestones, Drafts, Docs, ADRs, Statistics, and Settings.
- <img src=".github/assets/features/statistics.svg" width="20" height="20" alt=""> **Statistics & 10 UI languages.** Track project health, bottlenecks, and open-task breakdowns in Light or Dark mode across EN, ES, FR, DE, PT-BR, IT, JA, ZH-CN, KO, and TR.
- <img src=".github/assets/features/markdown.svg" width="20" height="20" alt=""> **CLI & JSON output.** Humans, scripts, and agents share one CLI with `--json` output, live `--watch` updates, unchecked-item protection (`--force`), and separate `completed/` and `archive/` folders.
- <img src=".github/assets/features/local.svg" width="20" height="20" alt=""> **Static HTML export & zero lock-in.** Export a standalone read-only website with `backlog browser export`. Everything stays plain YAML-frontmatter Markdown in Git (or `--no-git`).

---

## One project, three ways to work

### Web UI

Run `backlog browser` for the full browser interface: **Waiting for you** inbox, Kanban board with drag-and-drop and milestone lanes, **Flow** view for task dependencies, task side panels with shareable links (`/board?label=bug&task=TASK-42`), Docs & ADRs with Mermaid diagrams, and Light/Dark mode.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/flow-light.webp">
    <img src=".github/assets/flow-light.webp" alt="Backlog.md All tasks Flow view showing dependency order and ready tasks across multiple repositories" width="100%">
  </picture>
</p>

<details>
<summary>Preview Statistics (project health, activity bars, and open-task breakdown)</summary>
<br>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/stats-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/stats-light.webp">
    <img src=".github/assets/stats-light.webp" alt="Backlog.md Statistics view showing multi-repo project health, activity trends, and open tasks by project" width="100%">
  </picture>
</p>
</details>

### Terminal Kanban & 9-tab TUI

Use **Sort by** in the browser or press `Z` in Tasks or Kanban to see the newest tasks or the earliest due dates first. The list and board each remember your choice per project or workspace. Choose **Default order** to see the original order again. These choices leave task files unchanged. For plain text, use `backlog task list --plain --sort newest` or `--sort due-date`.

Stay in your shell with `backlog board` (or `backlog`). Use the arrow keys to select a task, `Enter` to open its details, `M` to move it, and `E` to edit it. Press `P` to filter by priority, `G` for milestone lanes, or `V` for Flow. With milestone lanes on, `M` can also move a task to another milestone. Switch tabs with `Tab` or `1`-`9`, change workspace projects with `R`, and press `Ctrl+G` inside a task to view linked architecture. In a workspace, `backlog` starts on the Overview and `backlog board` shows the tasks of all projects on one read-only board, where `Enter` opens a task in its own project.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" type="image/gif" srcset=".github/assets/tui-dark.gif">
    <source media="(prefers-color-scheme: light)" type="image/gif" srcset=".github/assets/tui-light.gif">
    <img src=".github/assets/tui-light.gif" alt="Backlog.md terminal Kanban board showing how to open a task, review its acceptance criteria, move it to In Progress, and filter by high priority" width="100%">
  </picture>
</p>

### CLI & JSON

Every interactive action maps directly to simple CLI commands with clean `--json` output for scripts and agents:

```bash
# Create tasks and ask clarifying questions
backlog task create "Add coupon preview" --priority high --ac "Validates code live" --ac "Shows discount breakdown"
backlog task ask BACK-42 "Should invalid promo codes clear when cart quantity changes?"
backlog task answer BACK-42 1 "Keep code visible with an inline warning."
backlog task promote-answer BACK-42 1

# Check execution order and read structured JSON
backlog task flow
backlog task list --ready --json | jq '.tasks[].id'
backlog task list --json --watch
```

Use `--json` with `task list`, `task flow`, `task view` (and `task <id>`), `draft list`, `milestone list`, `decision list`, `doc search`, `search`, `workspace list`, `config get`, and `config list`. Adding `--watch` to `task list --json` prints the full list first, then sends updated JSON whenever files change.

---

## Get started

### 1. Install

```bash
npm i -g backlog.md
# or: bun add -g backlog.md
# or: brew install backlog-md
# or: nix run github:MrLesk/Backlog.md -- --version
```

> [!TIP]
> **Trying it without installing?** Use the full package name: `npx backlog.md init "My Project"` or `npx backlog.md browser`. For Nix profile installs and Apple Silicon / Rosetta troubleshooting, see [MIGRATING-TO-2.0.md](MIGRATING-TO-2.0.md#platform-and-installation-notes).

### 2. Initialize

```bash
# Interactive setup in any Git repository
backlog init "My Awesome Project"

# Or open the Web UI in a new folder to set it up visually
backlog browser

# Or create a local folder project without Git
backlog init "Personal Planning" --no-git
```

After [upgrading from 1.x](MIGRATING-TO-2.0.md), run `backlog init` to install any missing agent instructions. It asks before adding a Backlog section to `AGENTS.md` and an existing `CLAUDE.md`. Scripted runs install by default. Use `--no-agent-instructions` to skip new sections.

Backlog refreshes outdated sections during a data upgrade, when you open the terminal or web interface, and on `backlog init`. If you manage your own instructions, you can remove the section. Only `backlog init` can add it back. Humans can run `backlog instructions` to read the built-in guides.

Everything is stored as plain YAML-frontmatter Markdown in `backlog/`, `.backlog/`, or any custom folder set in `backlog.config.yml`. Task IDs use a configurable prefix (`backlog init --task-prefix`): the default is `TASK-1`, while this repo uses `BACK-1`.

### 3. Launch Web UI or Terminal Kanban

Run `backlog` in a terminal or `backlog browser` to open the project or workspace detected in the current folder. If Backlog finds none, you can initialize the folder or choose **Open last** to reopen the last project or workspace on this machine. The browser offers **Open last** only when the server is listening locally. Plain output and scripted commands keep using the current folder.

The browser remembers your last page, task layout, lanes and filters for each project or workspace in the same browser and port. Direct links keep their own page and filters. These preferences stay outside your project files.

```bash
backlog browser             # Starts local Web UI on 127.0.0.1 (auto-opens browser)
backlog browser --port 8080 # Custom port (--no-open keeps browser closed)
backlog board               # Opens the Terminal Kanban board
```

To keep the Web UI running automatically in the background, see [Running Backlog.md as a Service](backlog/docs/doc-003%20-%20Running-Backlog-Browser-as-a-Service.md).

---

## Working with AI agents

Backlog.md works out of the box with Claude Code, Codex, Cursor, Kiro, Gemini CLI, GitHub Copilot, and any CLI-capable coding agent using **spec-driven AI development**.

1. **Break down the idea (Review checkpoint #1):** ask your agent to split the feature into small tasks with clear descriptions and acceptance criteria, then review them before any code is written.
   > *"Add a search feature across tasks, docs, and decisions. Break this into small Backlog.md tasks."*
2. **Plan one task at a time (Review checkpoint #2):** keep one task per agent session and one PR per task so context stays focused.
   > *"Work on BACK-10 only. Read the codebase, ask any clarifying questions with `backlog task ask`, and write an implementation plan in the task. Wait for my approval before coding."*
3. **Implement and verify (Review checkpoint #3):** once approved, let the agent implement, check off acceptance criteria, and write a final summary.

Moving a task to Done with unchecked acceptance criteria or Definition of Done items requires `--force`, so tasks are not closed by mistake. During cleanup, `backlog task archive` (or `backlog cleanup`) moves finished tasks to `backlog/completed/` (`backlog task list --completed`) and canceled or duplicate tasks to `backlog/archive/tasks/`. Both keep their IDs and dependency links, stay readable with `backlog task view`, and can be restored with `backlog task restore`. `backlog task delete` removes an archived unfinished task directly and requires `--force` for completed tasks.

---

## Multi-repo workspaces

List relative repo paths under `projects` in `backlog.config.yml` (or `backlog/config.yml`), or run `backlog workspace add ./services/api ./apps/web`, to turn any folder into a **workspace**:

```yaml
project_name: "Orbit Cloud"
projects:
  - ./commerce
  - ./platform
  - ./analytics-pipeline
```

Opening the workspace finds nested repos automatically and gives you:

- **Workspace Overview:** one cross-repo **Waiting for you** inbox for all agent questions, proposed decisions, and drafts, plus per-project summaries.
- **All tasks:** every repo in one List, on one Board with merged status columns where you can drag a task to another status in its own project, or in a Flow that keeps each project's dependency order, all with shared filters (`backlog task flow --json` returns a plan for each project).
- **Shared milestones:** plan a release across repos with `backlog milestone add "Release 1.0" --link commerce,platform`. Each linked repo gets its own milestone, and the workspace shows the progress of the whole release and of each repo.
- **Switch projects anytime:** jump into any child repo from the Web sidebar, press `R` in the TUI, or target a repo from the CLI with `--project <key>` (`backlog workspace list` lists project keys; `--project .` targets workspace-root records).
- **Shared Docs & ADRs:** promote a repo decision to workspace scope with `backlog decision promote decision-1 --project api` or move it back with `backlog decision demote <id>`.

---

<a id="groma-md"></a>

## Backlog.md + Groma.md

Backlog.md keeps specs, plans, and code easy to review. [Groma.md](https://groma.md) adds the architecture: it scans your repo into a live C4 map saved next to your code as an [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md) bundle and reads your Backlog.md tasks directly.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/groma-map-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/groma-map-light.webp">
    <img src=".github/groma-map-light.webp" alt="Backlog.md's own architecture in Groma.md with Backlog.md tasks pinned to the components they touch and one task selected" width="100%">
  </picture>
</p>

- **Tasks pinned to components:** link any task to a planned or existing component with `backlog task edit TASK-1 --add-ref checkout-form` to see where the work lands.
- **Two-way navigation in the Web UI:** click a Groma reference in a task to jump to that component in the **Architecture** tab, and click any task pin on the map to open its task side panel.
- **See where each agent is working:** when several agents run in parallel, the map shows which part of the system each task touches.
- **Still plain Markdown:** both tools run locally, need no account, and save everything in Git.

Groma.md is optional and installs separately:

```bash
npm i -g groma.md
groma web
```

Backlog.md uses Groma.md on itself: every push to `main` updates its map and every pull request gets a comment showing what changed.

**[Get started at groma.md](https://groma.md)** &middot; **[Explore Backlog.md's own architecture live](https://mrlesk.github.io/Backlog.md/architecture/auto/)**

---

## Publish a read-only snapshot

Export a standalone static site for GitHub Pages, GitLab Pages, or any static host:

```bash
backlog browser export public/backlog
backlog browser export public/backlog --tasks --docs
backlog browser export public/backlog --tasks --decisions
backlog browser export public/backlog --decisions
```

With no flags, the export includes tasks, docs, and decisions from configured branches and worktrees plus milestones from the current checkout. Pass any mix of `--tasks`, `--docs`, `--decisions`, and `--milestones` to limit what is published (board, list, Flow, and statistics belong to `--tasks`). Drafts and archived items are skipped automatically, while dependencies on archived tasks keep their ID and status.

Anyone with access to the published site can read every exported record, including plans, notes, and comments, so check the output before sharing it publicly.

---

<a id="-configuration"></a>

## Configuration

Backlog.md works out of the box with zero configuration. Settings merge from CLI flags, then the project config (`backlog.config.yml`, `backlog/config.yml`, or `.backlog/config.yml`), then built-in defaults. Run `backlog config` with no arguments to launch the interactive settings wizard.

### Working across branches

The CLI, TUI, and Web UI read the same records across branches and linked Git worktrees:

| Setting | Default | Effect |
| --- | --- | --- |
| `checkActiveBranches` | `true` | Include local branches and uncommitted changes from linked Git worktrees. Set to `false` to show only the current checkout. A few edits [still check other local branches](CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits). |
| `activeBranchDays` | `0` | Include all branch tips. A positive number limits older branches while keeping open worktrees visible. |
| `remoteOperations` | `true` | Include fetched `origin` branches when branch checks are on. Set to `false` for strictly local operation. |

Status, assignees, and labels track their own update times so edits on different branches merge cleanly. See [branch visibility and concurrent edits](CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits) for takeover confirmations (`--take-over`) and locking rules.

### Definition of Done defaults

Set reusable project-wide DoD checks via `backlog config`, Web UI (**Settings &rarr; Definition of Done Defaults**), or `backlog.config.yml`:

```yaml
definition_of_done:
  - Tests pass
  - Documentation updated
  - No regressions introduced
```

Every new task inherits these checks by default (add more with `--dod` or skip defaults with `--no-dod-defaults`).

### Documentation & guides

| Guide | What it covers |
| --- | --- |
| **[CLI-INSTRUCTIONS.md](CLI-INSTRUCTIONS.md)** | Full CLI command reference, JSON output, document adoption, and cross-branch rules |
| **[ADVANCED-CONFIG.md](ADVANCED-CONFIG.md)** | All configuration keys, defaults, custom folders, and workflow options |
| **[MIGRATING-TO-2.0.md](MIGRATING-TO-2.0.md)** | Upgrading from 1.x, MCP removal, completed vs. archived tasks, Nix, and Apple Silicon tips |
| **[MANIFESTO.md](MANIFESTO.md)** | Why task management belongs in Git as plain Markdown |
| **[DEVELOPMENT.md](DEVELOPMENT.md)** | Building from source, running tests, and contributing to Backlog.md |
| **[Running as a Service](backlog/docs/doc-003%20-%20Running-Backlog-Browser-as-a-Service.md)** | Keeping `backlog browser` running automatically in the background |

---

## Talks & Community

- **Devoxx Belgium 2025:** [The spec-driven agent workflow behind Backlog.md, live on stage](https://www.youtube.com/watch?v=LSoDQU_9MMA)
- **AI Engineer Code Summit 2025:** [Backlog.md: task management for AI agents](https://www.youtube.com/watch?v=zMXKhhwiCIc)
- **Talk slides:** [mrlesk.com/talks](https://mrlesk.com/talks)
- **VS Code extension:** [vscode-backlog-md](https://marketplace.visualstudio.com/items?itemName=ysamlan.vscode-backlog-md) ([ysamlan/vscode-backlog-md](https://github.com/ysamlan/vscode-backlog-md))

## License

Backlog.md is released under the **MIT License**: do anything, just give credit. See [LICENSE](LICENSE).
