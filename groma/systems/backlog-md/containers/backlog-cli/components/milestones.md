---
type: C4 Component
title: Milestones
status: stable
groma:
  id: milestones
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/milestones.ts
    - scanner: typescript
      file: src/utils/milestone-filter.ts
    - scanner: typescript
      file: src/utils/milestone-storage.ts
      symbol: resolveMilestoneInputForStorage
    - scanner: typescript
      file: src/core/milestone-lifecycle.ts
description: Milestone records, and grouping tasks by milestone
---

The CLI, terminal and web server use the same operations to add, rename, archive, restore, remove and delete milestones. These operations can update, clear or reassign links from tasks. The grouping helpers resolve names, IDs and aliases for milestone lanes and filters.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Renames and archives milestones | In-process call |
