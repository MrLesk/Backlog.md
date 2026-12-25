---
type: C4 Component
title: Terminal milestones
status: stable
groma:
  id: terminal-milestones
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/views/milestones-view.ts
      symbol: mountMilestonesTab
    - scanner: typescript
      file: src/ui/views/milestone-actions.ts
    - scanner: typescript
      file: src/ui/views/milestone-panes.ts
    - scanner: typescript
      file: src/ui/views/workspace-milestones-view.ts
      symbol: mountWorkspaceMilestonesTab
  technology: neo-neo-bblessed
description: Milestones tab of the terminal app
---

Shows active, completed and archived milestones with their due date, progress and tasks. People can create, edit, archive, restore and remove a milestone and move a task to another one. It can open the board or the task list filtered to the selected milestone.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/views/milestones-view.ts](../../../../../../src/ui/views/milestones-view.ts) | [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | Changes and groups milestones | In-process call |
