---
type: C4 Component
title: Output formats
status: stable
groma:
  id: output-formats
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/formatters/json-output.ts
    - scanner: typescript
      file: src/formatters/task-plain-text.ts
    - scanner: typescript
      file: src/formatters/dependency-graph-text.ts
    - scanner: typescript
      file: src/commands/watch-json.ts
    - scanner: typescript
      file: src/utils/utc-date-display.ts
    - scanner: typescript
      file: src/formatters/decision-plain-text.ts
      symbol: formatDecisionPlainText
    - scanner: typescript
      file: src/formatters/list-row-plain-text.ts
description: Plain text and versioned JSON output for people, scripts and agents
---

Formats tasks, search results, decisions and dependency graphs as `--plain` text or versioned `--json` for scripts and agents. `backlog task list --json --watch` prints a complete new list whenever tasks change. It also formats stored UTC timestamps for display.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/commands/watch-json.ts](../../../../../../src/commands/watch-json.ts) | [src/git/branch-watch.ts](../../../../../../src/git/branch-watch.ts) | Watches for branch changes | In-process call |
