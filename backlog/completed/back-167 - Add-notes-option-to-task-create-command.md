---
id: BACK-167
title: Add --notes option to task create command
status: Done
assignee:
  - '@claude'
created_date: '2025-07-08'
updated_date: '2025-07-08'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The task create command was missing the --notes option, which is available in task edit. Users expect to be able to add implementation notes when creating tasks, similar to how they can add --plan, --ac, etc. This creates inconsistency in the CLI interface.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI option --notes is added to task create command
- [x] #2 --notes option appears in task create help text
- [x] #3 --notes option works when creating tasks (creates Implementation Notes section)
- [x] #4 Implementation is consistent with existing --plan option
- [x] #5 All existing tests continue to pass
- [x] #6 Unit tests cover --notes option functionality
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add --notes option to CLI parser in src/cli.ts (line ~374) after --plan option
2. Add notes handling logic in task create action (line ~425) similar to existing --plan handling
3. Import updateTaskImplementationNotes function from markdown/serializer.ts
4. Test the implementation works correctly
5. Verify all acceptance criteria are met
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Approach Taken

Implemented --notes option by following the existing pattern used by --plan option. Added the CLI option parser and the handling logic in the task creation flow.

## Features Implemented

- Added --notes option to task create command CLI parser
- Added notes handling logic that calls updateTaskImplementationNotes from markdown/serializer.ts
- Implementation follows same pattern as existing --plan option for consistency

## Technical Decisions

- Placed --notes option after --plan option in CLI parser for logical grouping
- Used same async import pattern as --plan to avoid circular dependencies
- Reused existing updateTaskImplementationNotes function from markdown serializer

## Modified Files

- src/cli.ts: Added --notes option and handling logic (lines 374, 425-429)
- src/test/implementation-notes.test.ts: Added comprehensive tests for --notes option in task create command
<!-- SECTION:NOTES:END -->
