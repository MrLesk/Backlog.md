---
type: C4 Component
title: Agent instructions
status: stable
groma:
  id: agent-instructions
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/agent-instructions.ts
    - scanner: typescript
      file: src/commands/instructions.ts
    - scanner: typescript
      file: src/guidelines/cli-instructions/index.ts
    - scanner: typescript
      file: src/guidelines/index.ts
description: Workflow guides that teach agents how to use Backlog.md
---

`backlog agent-instructions` lists the features and guides that ship in the executable. Agents use `backlog agent-instructions <guide>` for the current step. Project setup can add a short pointer to these guides in the selected instruction files. Opening the terminal UI or the browser refreshes older managed blocks when the embedded instructions change. An agent client set up for the 1.x MCP server still starts `backlog mcp`, which runs the same refresh so the old MCP block becomes the current block.
