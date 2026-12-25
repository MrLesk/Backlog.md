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
      file: src/core/milestone-lifecycle.ts
    - scanner: typescript
      file: src/core/milestone-links.ts
    - scanner: typescript
      file: src/commands/milestone-list.ts
      symbol: runMilestoneList
    - scanner: typescript
      file: src/core/milestone-progress.ts
    - scanner: typescript
      file: src/core/workspace-milestone-filter.ts
    - scanner: typescript
      file: src/utils/milestone-projects.ts
    - scanner: typescript
      file: src/core/workspace-milestone-lanes.ts
description: Milestone records, and grouping tasks by milestone
---

The CLI, terminal and web server use the same operations to add, rename, archive, restore, remove and delete milestones. These operations can update, clear or reassign links from tasks. The grouping helpers resolve names, IDs and aliases for milestone lanes and filters.

A workspace milestone can be linked to one milestone in each project. The links are stored only at the workspace, so a project does not know about them. `backlog milestone list`, the `-m` filter of `task list` and `task flow`, and the statistics of a workspace count the tasks of a milestone together with those of its linked milestones.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Renames and archives milestones | In-process call |
| [src/core/milestone-links.ts](../../../../../../src/core/milestone-links.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds linked projects | In-process call |
| [src/core/milestone-progress.ts](../../../../../../src/core/milestone-progress.ts) | [src/core/superproject-queries.ts](../../../../../../src/core/superproject-queries.ts) | Reads every project's records | In-process call |
