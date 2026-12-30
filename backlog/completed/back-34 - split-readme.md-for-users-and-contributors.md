---
id: BACK-34
title: Split README.md for users and contributors
status: Done
assignee:
  - "@codex"
created_date: '2025-06-09'
labels:
  - docs
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split the current README.md into two separate files: one focused on how to use the Backlog.md CLI, and another covering how to run the project locally for contributors.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 README for users explains how to install and use Backlog.md CLI
- [x] #2 Separate documentation describes how to run the project locally for contributors
- [x] #3 Both docs link to each other from the repository root
- [x] #4 Task committed to repository
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Created `DEVELOPMENT.md` with instructions for running and testing the project locally.
- Removed development sections from `README.md` and added a link to the new document.
- Added reciprocal link back to `README.md` from `DEVELOPMENT.md`.
<!-- SECTION:NOTES:END -->
