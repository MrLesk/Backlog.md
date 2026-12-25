---
type: C4 Component
title: Commands
status: stable
groma:
  id: commands
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/cli.ts
    - scanner: typescript
      file: src/commands/help-schema.ts
    - scanner: typescript
      file: src/utils/list-window.ts
    - scanner: typescript
      file: src/utils/read-output-mode.ts
    - scanner: typescript
      file: src/ui/root-entry.ts
    - scanner: typescript
      file: src/commands/task-wizard.ts
    - scanner: typescript
      file: src/commands/completion.ts
    - scanner: typescript
      file: src/completions/helper.ts
    - scanner: typescript
      file: src/completions/command-structure.ts
    - scanner: typescript
      file: src/completions/data-providers.ts
    - scanner: typescript
      file: src/commands/report-refusal.ts
      symbol: reportRefusal
    - scanner: typescript
      file: src/utils/cli-parent.ts
  technology: Commander, @clack/prompts
description: Parses backlog commands and runs them against the core
---

`src/cli.ts` registers the commands for tasks, drafts, docs, decisions, milestones, the board, search, config, doctor, cleanup, the browser, statistics and instructions. It finds the project or workspace, checks the flags and calls the core. In a terminal it opens the terminal app; with `--plain` or `--json`, or in a pipe, it prints text. It also handles structured help, paging, the interactive create and edit wizards, the landing text and shell completion.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Runs task operations | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/server/index.ts](../../../../../../src/server/index.ts) | Starts the web server | backlog browser |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/unified-view.ts](../../../../../../src/ui/unified-view.ts) | Opens the terminal UI | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/formatters/json-output.ts](../../../../../../src/formatters/json-output.ts) | Prints versioned JSON | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/formatters/task-plain-text.ts](../../../../../../src/formatters/task-plain-text.ts) | Prints plain task text | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/init.ts](../../../../../../src/core/init.ts) | Initializes projects | backlog init |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Builds task details | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/statistics.ts](../../../../../../src/commands/statistics.ts) | Shows project statistics | backlog statistics |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/project-list-queries.ts](../../../../../../src/core/project-list-queries.ts) | Searches tasks and docs | backlog search |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/agent-instructions.ts](../../../../../../src/agent-instructions.ts) | Installs agent instructions | backlog init |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/config-schema.ts](../../../../../../src/core/config-schema.ts) | Checks setting changes | backlog config |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/instructions.ts](../../../../../../src/commands/instructions.ts) | Prints workflow guides | backlog agent-instructions |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/duplicate-task-repair.ts](../../../../../../src/core/duplicate-task-repair.ts) | Finds duplicate task IDs | backlog doctor |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | Manages milestones | backlog milestone |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/task-flow.ts](../../../../../../src/commands/task-flow.ts) | Prints dependency steps | backlog task flow |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/workspace.ts](../../../../../../src/commands/workspace.ts) | Manages workspace projects | backlog workspace |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/subproject-read.ts](../../../../../../src/commands/subproject-read.ts) | Lists workspace records | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | Moves records between projects | backlog doc promote |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/server/browser-export.ts](../../../../../../src/server/browser-export.ts) | Exports a static site | backlog browser export |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/board.ts](../../../../../../src/board.ts) | Exports the board | backlog board export |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/markdown-document.ts](../../../../../../src/ui/markdown-document.ts) | Opens a Markdown file | backlog doc view |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | Opens one task | backlog task view |
