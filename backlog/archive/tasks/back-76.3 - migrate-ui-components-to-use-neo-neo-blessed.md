---
id: BACK-76.3
title: Migrate UI components to use neo-neo-blessed
status: Won't Do
assignee: []
created_date: '2025-06-16'
labels:
  - refactoring
  - ui
  - migration
dependencies: []
parent_task_id: task-76
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Migrate all UI components from blessed to neo-neo-blessed, updating import statements and adapting to any API changes identified in the assessment phase.

Key areas to migrate:
- Board view (`/src/ui/board.ts`)
- Task viewer (`/src/ui/task-viewer.ts`)
- Generic list component (`/src/ui/components/generic-list.ts`)
- TUI main file (`/src/ui/tui.ts`)
- All other UI components using blessed

This involves:
- Updating all import statements from CommonJS to ESM syntax
- Adapting code to handle any API differences
- Ensuring event handlers work correctly
- Maintaining existing functionality and behavior
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Update all blessed imports to neo-neo-blessed using ESM syntax
- [ ] #2 Migrate board view component to neo-neo-blessed
- [ ] #3 Migrate task viewer component to neo-neo-blessed
- [ ] #4 Migrate generic list component to neo-neo-blessed
- [ ] #5 Update TUI main file to use neo-neo-blessed
- [ ] #6 Fix any API incompatibilities identified during migration
- [ ] #7 Ensure all event handlers (keyboard, mouse) work correctly
- [ ] #8 Verify screen rendering and layout remain consistent
- [ ] #9 Update any custom blessed extensions or patches
- [ ] #10 Remove any CJS-specific import workarounds
<!-- AC:END -->

## Migration Cancellation Note

This task has been cancelled. After assessment (task 76.1), it was determined that neo-neo-blessed does not support ESM modules, which contradicts its main selling point. The migration to neo-neo-blessed has been abandoned in favor of continuing with the current blessed implementation.
