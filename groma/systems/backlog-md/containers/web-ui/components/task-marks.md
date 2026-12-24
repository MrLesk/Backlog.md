---
type: C4 Component
title: Task marks
status: stable
groma:
  id: task-marks
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/PriorityBars.tsx
    - scanner: typescript
      file: src/web/components/PriorityBars.tsx
      symbol: PriorityBars
    - scanner: react
      file: src/web/components/StatusMark.tsx
    - scanner: typescript
      file: src/web/components/StatusMark.tsx
      symbol: StatusMark
    - scanner: react
      file: src/web/components/TaskTags.tsx
    - scanner: typescript
      file: src/web/components/TaskTags.tsx
      symbol: TaskTags
    - scanner: react
      file: src/web/components/TaskBranch.tsx
    - scanner: typescript
      file: src/web/components/TaskBranch.tsx
      symbol: TaskBranch
    - scanner: react
      file: src/web/components/TaskLastChange.tsx
    - scanner: typescript
      file: src/web/components/TaskLastChange.tsx
      symbol: TaskLastChange
    - scanner: react
      file: src/web/components/OpenQuestionsMark.tsx
    - scanner: typescript
      file: src/web/components/OpenQuestionsMark.tsx
    - scanner: react
      file: src/web/components/ProjectMark.tsx
    - scanner: typescript
      file: src/web/components/ProjectMark.tsx
    - scanner: react
      file: src/web/components/MilestoneProgress.tsx
    - scanner: typescript
      file: src/web/components/MilestoneProgress.tsx
      symbol: MilestoneProgress
    - scanner: react
      file: src/web/components/StoredDate.tsx
    - scanner: typescript
      file: src/web/components/StoredDate.tsx
      symbol: StoredDate
    - scanner: typescript
      file: src/web/utils/date-display.ts
    - scanner: react
      file: src/web/components/AcceptanceCriteriaProgress.tsx
    - scanner: typescript
      file: src/web/components/AcceptanceCriteriaProgress.tsx
description: Small marks for status, priority, progress, dates and projects
---

Lists, cards, panels and search results show a task's status, priority, labels, branch, open questions, checklist progress and last change with the same small marks. It also has the coloured project mark and task prefix, the milestone progress bar and dates in the project's date format.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/AcceptanceCriteriaProgress.tsx](../../../../../../src/web/components/AcceptanceCriteriaProgress.tsx) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Counts checked criteria | Shared code |
