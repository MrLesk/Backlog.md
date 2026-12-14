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
description: Plain text and versioned JSON output for people, scripts and agents
---

Formats tasks, search results and dependency graphs as `--plain` text or versioned `--json` for scripts and agents. `backlog task list --json --watch` emits a complete replacement list whenever tasks change. It also formats stored UTC timestamps for display.
