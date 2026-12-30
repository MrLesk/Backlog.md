---
id: BACK-38
title: 'CLI: Improved Agent Selection for Init'
status: Done
assignee:
  - '@AI'
created_date: '2025-06-10'
updated_date: '2025-06-10'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement interactive checkbox-style selection for agents during 'backlog init'. Users should select one or multiple agents using space or enter, similar to modern CLI tools.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Interactive checkbox UI replaces current agent selection
- [x] #2 Users can select one or multiple agents using space and confirm with enter
- [x] #3 Works consistently across Node and Bun runtimes
- [x] #4 Task committed to repository
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Added `prompts` dependency for interactive CLI prompts.
- Replaced numeric input with `multiselect` checkbox prompt in `src/cli.ts`.
- Supports selecting multiple agent instruction files with space/enter.
<!-- SECTION:NOTES:END -->
