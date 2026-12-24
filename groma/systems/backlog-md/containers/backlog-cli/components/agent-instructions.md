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
    - scanner: typescript
      file: src/guidelines/human-instructions/index.ts
    - scanner: typescript
      file: src/ui/startup.ts
description: Workflow guides for agents and people, built into the executable
---

`backlog agent-instructions` lists the features and guides that ship in the executable, and agents use `backlog agent-instructions <guide>` for the current step. `backlog instructions` opens the guides written for people. Project setup can add a short pointer to these guides in the selected instruction files. Opening the terminal app or the browser refreshes older managed blocks when the embedded instructions change. An agent client set up for the 1.x MCP server still starts `backlog mcp`, which runs the same refresh so the old MCP block becomes the current block.
