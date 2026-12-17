<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/lockup-light.svg">
    <img src=".github/assets/lockup-light.svg" alt="Backlog.md 2.0" width="340">
  </picture>
</p>

<p align="center">
  <strong>Markdown-native Task Manager &amp; Project Studio for any Git repository.</strong><br>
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
    <img src=".github/assets/web-light.gif" alt="Backlog.md 2.0 Web Studio walking through a multi-repo workspace: Waiting for you inbox, inline agent Q&A side panel, All tasks List and dependency Flow, Kanban Board, embedded Groma C4 architecture map, and Statistics Studio 2.0" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://mrlesk.github.io/Backlog.md/backlog/"><img src=".github/assets/explore-live-backlog.svg" alt="Explore Backlog 2.0 live" width="268" height="48"></a>
</p>

<p align="center">
  <a href="https://mrlesk.github.io/Backlog.md/architecture/auto/">Live Groma architecture map</a> &middot;
  <a href="MIGRATING-TO-2.0.md">Upgrading from 1.x? Read the 2.0 migration guide</a>
</p>

Backlog.md turns any repository or multi-repo workspace into a **self-contained project board, review inbox, and dependency studio** backed by plain Markdown files in Git. Every task, implementation plan, architectural decision, and document lives alongside your code and stays legible to humans, teams, and every coding agent.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/workflow-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/workflow-light.png">
    <img src=".github/assets/workflow-light.png" alt="Backlog.md 2.0 four-step core loop: 01 Spec (Review #1), 02 Plan and Waiting for you Q&A (Review #2), 03 Execute in dependency Flow (Review #3), 04 Durable Git Markdown ledger across CLI, 9-Tab TUI, and Web Studio 2.0" width="100%">
  </picture>
</p>

> [!NOTE]
> Backlog.md is free, MIT-licensed, and runs 100% locally with no server, account, or telemetry. Remote Git operations are optional, and **you can use Backlog.md entirely without AI**.

## Why Backlog.md in the AI era

AI agents can now produce more plausible code in an hour than you can carefully read in a day. The bottleneck is no longer writing code; it is your attention. You cannot meaningfully review 15,000 generated lines in one sitting, but you can read a screenful of task specs with acceptance criteria before any code exists, and steer while a misunderstanding is still one sentence instead of a rebuilt feature.

Backlog.md structures agent work around **three review checkpoints**:

1. **Review the spec:** decompose an idea into small tasks with descriptions, acceptance criteria, and milestones before implementation starts.
2. **Review the plan:** the agent researches your codebase, writes an implementation plan into the task, and asks clarifying questions in **Waiting for you** before touching code.
3. **Review the code:** one task = one context window = one PR. Diffs stay a size a human can actually read.

Afterwards, completed tasks remain in Git as a permanent record of what was built and why. Nearly all of Backlog.md's own code is built by AI agents working through Backlog.md itself; its full task ledger lives in this repository's [backlog folder](backlog/tasks).

**Watch it in action:** [Devoxx Belgium 2025](https://www.youtube.com/watch?v=LSoDQU_9MMA) &middot; [AI Engineer Code Summit 2025](https://www.youtube.com/watch?v=zMXKhhwiCIc)

---

## What's new in 2.0

Backlog.md 2.0 is the biggest rewrite since launch: a rebuilt Web Studio, a 9-tab Terminal UI, multi-repo workspaces, dependency Flow, and a canonical CLI-first workflow for humans and agents alike.

- <img src=".github/assets/features/inbox.svg" width="20" height="20" alt=""> **Waiting for you inbox.** Open agent questions (`backlog task ask`), proposed architectural decisions, and pending drafts surface in one prioritized review queue so human decisions never get buried in chat logs. Promote any answered question straight into an ADR with `backlog task promote-answer`.
- <img src=".github/assets/features/flow.svg" width="20" height="20" alt=""> **Dependency Flow & Ready filter.** View open work ordered by dependency steps across the Web UI (**Tasks &rarr; Flow**), 9-tab TUI (`V`), and CLI (`backlog task flow`). See what is ready right now, what blocks a task, and what completing it unlocks.
- <img src=".github/assets/features/workspaces.svg" width="20" height="20" alt=""> **Multi-repo Workspaces.** Point `backlog.config.yml` at child repositories (or run `backlog workspace add`) to get a unified **Workspace Overview**, cross-repo **All tasks**, repository lineage badges, and `--project` scoping without restarting the server.
- <img src=".github/assets/features/architecture.svg" width="20" height="20" alt=""> **Embedded Groma C4 Architecture.** When a project has a `groma/` architecture bundle, Backlog.md embeds the interactive isometric C4 map directly inside the Web UI sidebar with live task pins and one-click jumping between components and tasks.
- <img src=".github/assets/features/tui.svg" width="20" height="20" alt=""> **9-tab Terminal UI.** Run `backlog` or `backlog board` for a full-screen workspace console covering Overview, Kanban, Tasks, Milestones, Drafts, Docs, ADRs, Statistics, and Settings, with keyboard-first switching (`Tab`, `1`-`9`, `R`, `V`, `Ctrl+G`).
- <img src=".github/assets/features/statistics.svg" width="20" height="20" alt=""> **Statistics Studio 2.0 & 9 UI languages.** Inspect portfolio health, velocity bars, bottlenecks, and open-task treemaps in Light or Dark mode, localized across English, Español, Français, Deutsch, Português (Brasil), Italiano, 日本語, 简体中文, and 한국어.
- <img src=".github/assets/features/markdown.svg" width="20" height="20" alt=""> **Canonical CLI & versioned JSON v2.** Agents and scripts share one zero-overhead CLI with `schemaVersion: 2` JSON envelopes (`--json`), live `--watch` streaming, open-AC completion guards (`--force`), and separated `backlog/completed/` vs. `backlog/archive/` lifecycles.
- <img src=".github/assets/features/local.svg" width="20" height="20" alt=""> **Static HTML export & zero lock-in.** Export a standalone, read-only Backlog web app for GitHub Pages or GitLab Pages with `backlog browser export`, keeping every record as portable YAML-frontmatter Markdown in Git (or filesystem-only with `--no-git`).

---

## Three surfaces, one Markdown ledger

### Web Studio 2.0

Launch `backlog browser` for the full visual studio: **Waiting for you** inbox, tonal Kanban columns with drag-and-drop and milestone swimlanes, interactive **Flow** dependency steps, slide-over task side panels with shareable URLs (`/board?label=bug&task=TASK-42`), Docs & ADRs with Mermaid diagrams, and live Light/Dark mode.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/flow-light.webp">
    <img src=".github/assets/flow-light.webp" alt="Backlog.md 2.0 All tasks Flow view showing dependency steps and ready independent tasks across multiple repositories" width="100%">
  </picture>
</p>

<details>
<summary>Preview Statistics Studio 2.0 (Portfolio health, velocity bars, and open-task treemap)</summary>
<br>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/stats-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/stats-light.webp">
    <img src=".github/assets/stats-light.webp" alt="Backlog.md 2.0 Statistics Studio showing multi-repo portfolio health, velocity sparklines, and open tasks treemap" width="100%">
  </picture>
</p>
</details>

### Terminal Kanban & 9-tab TUI

Stay in your shell with `backlog board` (or `backlog`). Paint a live Kanban board with filters, keyboard navigation (`←→/↑↓`, `M` to move, `E` to edit, `V` for Flow), move across all nine tabs with `Tab` or `1`-`9`, press `R` to switch workspace projects, and press `Ctrl+G` inside any task to inspect linked architecture.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/tui-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/tui-light.webp">
    <img src=".github/assets/tui-light.webp" alt="Backlog.md 2.0 Terminal Kanban board inside the 9-tab TUI showing To Do, In Progress, and Done columns with live filters and acceptance-criteria progress" width="100%">
  </picture>
</p>

### Canonical CLI & JSON v2

Every interactive workflow maps 1:1 to deterministic CLI commands with non-interactive, versioned JSON output for agents and scripts:

```bash
# Create, refine, and ask clarifying questions
backlog task create "Add coupon preview" -p high --ac "Validates code live" --ac "Shows discount breakdown"
backlog task ask BACK-42 "Should invalid promo codes clear when cart quantity changes?"
backlog task answer BACK-42 1 "Keep code visible with an inline warning."
backlog task promote-answer BACK-42 1

# Inspect execution order and stream structured JSON v2
backlog task flow
backlog task list --ready --json | jq '.tasks[].id'
backlog task list --json --watch
```

Use `--json` with `task list`, `task flow`, `task view` (and `task <id>`), `draft list`, `decision list`, `doc search`, `search`, and `workspace list`. Adding `--watch` to `task list --json` emits the initial full list followed by complete JSON replacements whenever records change.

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

# Or open the Web UI in an uninitialized folder to configure visually
backlog browser

# Or create a filesystem-only project without Git
backlog init "Personal Planning" --no-git
```

`backlog init` writes a short managed workflow block into `AGENTS.md` (and updates `CLAUDE.md` when present) pointing agents to `backlog agent-instructions`. Humans can run `backlog instructions` anytime to read the built-in guides.

Everything lives as plain YAML-frontmatter Markdown in `backlog/`, `.backlog/`, or any custom project-relative path configured in `backlog.config.yml`. Task IDs use a configurable prefix (`backlog init --task-prefix`): the default is `TASK-1`, while this repository uses `BACK-1`.

### 3. Launch Web Studio or TUI

```bash
backlog browser             # Starts local Web Studio on 127.0.0.1 (auto-opens browser)
backlog browser --port 8080 # Custom port (--no-open keeps browser closed)
backlog                     # Opens the 9-tab Terminal UI
```

To keep the Web UI running as an auto-starting local service, see [Running Backlog.md as a Service](backlog/docs/doc-003%20-%20Running-Backlog-Browser-as-a-Service.md).

---

## Working with AI agents

Backlog.md works out of the box with Claude Code, Codex, Cursor, Kiro, Gemini CLI, GitHub Copilot, and any CLI-capable coding agent using **spec-driven AI development**.

1. **Decompose the idea (Review checkpoint #1):** ask your agent to split the feature into small tasks with clear descriptions and acceptance criteria, then review them before any code is written.
   > *"Add a search feature across tasks, docs, and decisions. Decompose this into small Backlog.md tasks."*
2. **Plan one task at a time (Review checkpoint #2):** keep one task per agent session and one PR per task so context stays sharp.
   > *"Work on BACK-10 only. Research the codebase, ask any clarifying questions with `backlog task ask`, and write an implementation plan in the task. Wait for my approval before coding."*
3. **Implement and verify (Review checkpoint #3):** once approved, let the agent implement, verify acceptance criteria, and report its final summary.

Moving a task to Done while acceptance criteria or Definition of Done items remain unchecked requires `--force`, preventing silent sign-offs. During cleanup, `backlog task archive` (or `backlog cleanup`) moves finished tasks to `backlog/completed/` (`backlog task list --completed`) and canceled or duplicate tasks to `backlog/archive/tasks/`. Both preserve IDs and dependency links, stay readable with `backlog task view`, and can be returned with `backlog task restore`. `backlog task delete` removes an archived unfinished task directly and requires `--force` for completed records.

> [!TIP]
> **Upgrading from Backlog.md 1.x?** The 1.x `backlog mcp` server was retired in favor of the canonical CLI (`backlog agent-instructions`). Opening `backlog` or `backlog browser` automatically refreshes older managed blocks in `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, and `.github/copilot-instructions.md`. See [MIGRATING-TO-2.0.md](MIGRATING-TO-2.0.md) for the full checklist.

---

## Multi-repo Workspaces

List relative repository paths under `projects` in `backlog.config.yml` (or `backlog/config.yml`), or run `backlog workspace add ./services/api ./apps/web`, to turn any parent folder into a **workspace**:

```yaml
project_name: "Orbit Cloud"
projects:
  - ./commerce
  - ./platform
  - ./analytics-pipeline
```

Opening the workspace discovers nested repositories recursively and gives you:

- **Workspace Overview:** one cross-repo **Waiting for you** inbox for all agent questions, proposed decisions, and drafts, plus hierarchical project roll-ups.
- **All tasks & Flow:** unified filtering and per-project dependency plans across every repository (`backlog task flow --json` returns an ordered plan per project).
- **Zero-restart scoping:** switch into any project from the Web sidebar, press `R` in the TUI, or target a specific child from the CLI with `--project <key>` (`backlog workspace list` prints every project key; `--project .` targets workspace-root records).
- **Shared Docs & ADRs:** promote a repository decision up to workspace scope with `backlog decision promote decision-1 --project api` or move it back with `backlog decision demote <id>`.

---

<a id="groma-md"></a>

## Backlog.md + Groma.md

Backlog.md keeps the spec, the plan, and the code reviewable. [Groma.md](https://groma.md) adds the architecture: it scans your repository into a live C4 map stored next to your code as an [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md) bundle and reads your Backlog.md tasks directly.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/groma-map-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset=".github/groma-map-light.webp">
    <img src=".github/groma-map-light.webp" alt="Backlog.md's own architecture in Groma.md with Backlog.md tasks pinned to the components they touch and one task selected" width="100%">
  </picture>
</p>

- **Tasks pinned to components:** link any task to a planned or existing element with `backlog task edit TASK-1 --add-ref checkout-form` to see where work lands in your system.
- **Bidirectional navigation inside Web Studio:** click a Groma reference in a task to jump straight to that component in the embedded **Architecture** tab, and click any task pin on the map to open its task side panel.
- **Multi-agent situational awareness:** when several agents work in parallel, the map shows exactly which subsystem each task touches.
- **Still plain Markdown:** both tools run locally, require no account, and keep everything versioned in Git.

Groma.md is optional and installs separately:

```bash
npm i -g groma.md
groma web
```

Backlog.md uses Groma.md on itself: every push to `main` updates its architecture map and every pull request comments with what changed.

**[Get started at groma.md](https://groma.md)** &middot; **[Explore Backlog.md's own architecture live](https://mrlesk.github.io/Backlog.md/architecture/auto/)**

---

## Publish a read-only snapshot

Export a self-contained static web bundle for GitHub Pages, GitLab Pages, or any static host:

```bash
backlog browser export public/backlog
backlog browser export public/backlog --tasks --docs
backlog browser export public/backlog --tasks --decisions
backlog browser export public/backlog --decisions
```

With no flags, the export includes tasks, documents, and decisions from configured branches and worktrees plus milestones from the current checkout. Pass any combination of `--tasks`, `--docs`, `--decisions`, and `--milestones` to limit what is published (board, list, Flow, and statistics belong to `--tasks`). Drafts and archived records are skipped automatically, while dependencies on archived tasks preserve their ID and status.

Anyone with access to the published site can read every exported record, including plans, notes, and comments, so review the snapshot before sharing it publicly.

---

<a id="-configuration"></a>

## Configuration

Backlog.md works out of the box with zero configuration. Settings merge from CLI flags, then the project config (`backlog.config.yml`, `backlog/config.yml`, or `.backlog/config.yml`), then built-in defaults. Run `backlog config` with no arguments to launch the interactive settings wizard.

### Working across branches

The CLI, TUI, and Web Studio read the same project records across branches and linked Git worktrees:

| Setting | Default | Effect |
| --- | --- | --- |
| `checkActiveBranches` | `true` | Include local branches and uncommitted changes from linked Git worktrees. Set to `false` to read only the current checkout. |
| `activeBranchDays` | `0` | Include all branch tips. A positive number limits historical branch age while keeping open worktrees visible. |
| `remoteOperations` | `true` | Include fetched `origin` branches when branch checks are enabled. Set to `false` for strictly local operation. |

Status, assignees, and labels track independent update timestamps so concurrent branch edits merge cleanly. See [branch visibility and concurrent edits](CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits) for takeover confirmations (`--take-over`) and locking rules.

### Definition of Done defaults

Set reusable project-wide DoD items via `backlog config`, Web Studio (**Settings &rarr; Definition of Done Defaults**), or `backlog.config.yml`:

```yaml
definition_of_done:
  - Tests pass
  - Documentation updated
  - No regressions introduced
```

Every new task inherits these checks by default (extend with `--dod` or opt out per task with `--no-dod-defaults`).

### Documentation & guides

| Guide | What it covers |
| --- | --- |
| **[CLI-INSTRUCTIONS.md](CLI-INSTRUCTIONS.md)** | Full CLI command reference, JSON schemas, document adoption, and cross-branch rules |
| **[ADVANCED-CONFIG.md](ADVANCED-CONFIG.md)** | Every configuration key, defaults, custom folders, and workflow tuning |
| **[MIGRATING-TO-2.0.md](MIGRATING-TO-2.0.md)** | Upgrading from 1.x, MCP retirement, completed vs. archived tasks, Nix, and Apple Silicon tips |
| **[MANIFESTO.md](MANIFESTO.md)** | The philosophy behind Markdown-native, local-first task management |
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
