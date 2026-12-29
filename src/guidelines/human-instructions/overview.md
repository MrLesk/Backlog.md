# Overview

Backlog.md is a Markdown-native task manager for people and AI coding agents. It keeps scope, plans, acceptance criteria, notes, decisions, and outcomes in plain-text Markdown files inside your repository so work is readable before implementation, visible while it happens, and preserved as project history afterwards.

## Core loop

```text
capture intent -> review scope -> plan -> review -> execute -> verify -> preserve the record
```

## Workflow

1. `backlog init` asks before installing missing Backlog instructions in `AGENTS.md` and an existing `CLAUDE.md`. Scripted runs install by default. Add `--no-agent-instructions` to skip new sections.
   - Backlog refreshes outdated sections during data upgrades, on init and when you open the terminal or web interface.
   - On first use of a 1.x project, Backlog converts task categories and document tags to labels and moves finished archives to `completed/`. Then run `backlog init` to install any missing instructions.
   - If you used MCP, remove the old `backlog mcp` entry from your agent’s MCP settings. Ask your agent to run `backlog agent-instructions`.
2. `backlog browser` opens the local web interface (`127.0.0.1:6420` by default) for Kanban boards, task lists, documents, decisions, milestones, statistics, and multi-repo workspace overviews (`backlog browser export <dir>` exports a read-only static site).
3. `backlog board` (or `backlog overview`) opens the interactive 9-tab terminal UI, and `backlog statistics` summarizes flow, velocity, and bottlenecks (`--plain` for text, `--json` for scripts, `--days 30` for rolling windows, `--section summary|actions|flow|portfolio` for focused sections).
4. `backlog search <query>` finds tasks, documents, and decisions across the project or workspace (`-a`, `-l`, `--type`, `--modified-file`; `--plain` for text in a terminal, `--json` for scripts; plain lists page 50 items by default and accept `--max-count`, `--skip`, and `--count`).
5. Change records through the `backlog` CLI, terminal UI, or web UI rather than editing Backlog-managed Markdown files directly:
   - `backlog task` creates, lists, views, edits, archives, restores, and deletes tasks.
   - `backlog task ask` and `backlog task answer` keep task-specific choices in the task's Questions and Answers.
   - `backlog draft` captures exploratory ideas and promotes them into tasks when ready.
   - `backlog doc` holds reusable guidance such as setup instructions and specifications.
   - `backlog decision` records choices that guide future work across the project and explains why.
   - `backlog milestone` groups tasks into release or delivery milestones.
   - `backlog workspace` mounts child repositories in `backlog/config.yml` (`projects:`) so one workspace aggregates tasks, search, statistics, and boards; pass `--project <project>` to target a specific project.
6. `backlog cleanup` moves finished tasks off the board to Completed (`backlog task list --completed`) while preserving their IDs and links, and `backlog doctor` diagnoses and repairs duplicate IDs and unmarked task/draft sections, or reports dependency defects.

## Architecture with Groma

Open **Architecture** in `backlog browser` to see the map. Choose **Install Groma** if Groma is missing or **Upgrade Groma** if it lacks `--no-scan`. This option lets Backlog open a saved map without scanning the project.

After a manual install or upgrade, confirm that `groma web --help` lists `--no-scan`, then choose **Check again**. If the project has no map, choose **Set up architecture map**.

Select an element and open **Tasks** to see related work. From a task, follow a linked element or flow back to the map. In terminal task details, press **Ctrl+G** or click **Architecture** to read saved links even without the Groma executable. **Esc** returns to the task.

When Git confirms a file rename, Architecture follows the move to the current component. In the browser, opening the file shows the recorded path → current path. **Copy path** and **Open in editor** use the current file. The task keeps its original references and modified files. Search with the recorded path.

## Rules of engagement

- Do not edit Backlog task, draft, document, decision, or milestone files by hand; CLI commands keep IDs, filenames, frontmatter, and relationships consistent.
- Every command explains its arguments, options, and examples with `backlog <command> --help`.
- Tasks stay local-first in Markdown; Git is optional and provides reviewable history when present.

## More instructions

Run `backlog instructions authoring` for command patterns and authoring details. Run `backlog agent-instructions` for the AI agent workflow router and focused guides.
