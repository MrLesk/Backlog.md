---
id: BACK-219
title: Refactor server component to fix separation of concerns violations
status: Done
assignee: []
created_date: '2025-07-31'
labels:
  - refactoring
  - architecture
  - server
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refactor the server layer to eliminate business logic violations and become a proper thin API layer. The server currently duplicates core functionality and contains business logic that belongs in the Core class.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Server delegates all ID generation to Core class generateNextId method instead of using duplicate logic
- [x] #2 Server removes duplicate shouldAutoCommit method and uses Core.shouldAutoCommit method
- [x] #3 Server removes duplicate extractSection method and uses appropriate Core methods where available
- [x] #4 Server removes direct git operations and delegates to Core git methods
- [x] #5 Server removes manual task creation logic and uses Core.createTask exclusively
- [x] #6 Server removes hardcoded date generation logic and delegates to Core methods
- [x] #7 All existing server API endpoints continue to work without breaking changes
- [x] #8 All tests pass after refactoring
- [x] #9 Server layer contains only HTTP concerns (routing parsing responses)
- [x] #10 Business logic is properly encapsulated in Core class
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Refactored server component to eliminate separation of concerns violations by moving all business logic to Core class. The server previously duplicated ID generation, auto-commit logic, markdown parsing, and direct git operations.

Key changes:
- Moved sophisticated `generateNextId` from CLI to Core, removing server's simplified duplicate version
- Created `core.createTaskFromData()` to handle task construction instead of manual object building in server
- Added `core.updateDecisionFromContent()` and `core.updateDocument()` for proper business logic encapsulation
- Replaced direct git operations with `core.updateTasksBulk()` for consistent transactional handling
- Made Core's `shouldAutoCommit` public to eliminate server duplicate

Server handlers are now significantly simplified (e.g., `handleCreateTask` reduced from 25 lines to 3) and focus purely on HTTP concerns. All 448 tests pass with zero breaking changes to existing API endpoints.
<!-- SECTION:NOTES:END -->
