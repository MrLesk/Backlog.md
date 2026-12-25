---
type: C4 Component
title: Milestones page
status: stable
groma:
  id: milestones-page
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/MilestonesPage.tsx
    - scanner: typescript
      file: src/web/components/MilestonesPage.tsx
      symbol: MilestonesPage
    - scanner: react
      file: src/web/components/MilestoneTaskRow.tsx
    - scanner: typescript
      file: src/web/components/MilestoneTaskRow.tsx
      symbol: MilestoneTaskRow
    - scanner: typescript
      file: src/web/utils/milestones.ts
    - scanner: react
      file: src/web/components/MilestoneDialog.tsx
    - scanner: typescript
      file: src/web/components/MilestoneDialog.tsx
    - scanner: react
      file: src/web/components/MilestoneGroups.tsx
    - scanner: typescript
      file: src/web/components/MilestoneGroups.tsx
    - scanner: react
      file: src/web/hooks/useMilestoneActions.tsx
    - scanner: typescript
      file: src/web/hooks/useMilestoneActions.tsx
description: Plan milestones and move tasks between them
---

Lists active, completed and archived milestones with their due date, progress and tasks. People create, edit, archive, restore and remove milestones here and drag tasks from one milestone to another. Each milestone links to its tasks on the Tasks page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Manages milestones | In-process call |
| [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Requests a data refresh | React props |
| [src/web/components/MilestoneTaskRow.tsx](../../../../../../src/web/components/MilestoneTaskRow.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/web/components/MilestoneDialog.tsx](../../../../../../src/web/components/MilestoneDialog.tsx) | [src/web/components/Modal.tsx](../../../../../../src/web/components/Modal.tsx) | Opens the milestone form | In-process call |
| [src/web/utils/milestones.ts](../../../../../../src/web/utils/milestones.ts) | [src/core/milestone-lifecycle.ts](../../../../../../src/core/milestone-lifecycle.ts) | Groups tasks by milestone | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/MilestoneDialog.tsx](../../../../../../src/web/components/MilestoneDialog.tsx) | [src/web/hooks/useMilestoneActions.tsx](../../../../../../src/web/hooks/useMilestoneActions.tsx) | Invokes supplied callback: onSave | react |
| [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
