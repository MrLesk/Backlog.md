---
type: C4 Component
title: Terminal drafts
status: stable
groma:
  id: terminal-drafts
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/views/drafts-view.ts
      symbol: mountDraftsTab
  technology: neo-neo-bblessed
description: Drafts tab of the terminal app
---

Lists active and archived drafts beside a preview, with a search. People can create, edit, archive, restore and delete a draft, or promote it to a task. Promoting asks first when the task would start in the final status with unchecked acceptance criteria.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/views/drafts-view.ts](../../../../../../src/ui/views/drafts-view.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Edits and promotes drafts | In-process call |
| [src/ui/views/drafts-view.ts](../../../../../../src/ui/views/drafts-view.ts) | [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | Opens the draft form | In-process call |
