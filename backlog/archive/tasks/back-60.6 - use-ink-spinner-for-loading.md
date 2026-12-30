---
id: BACK-60.6
title: Use Ink spinner for loading
status: To Do
assignee: []
created_date: '2025-06-14'
labels:
  - cli
dependencies: []
parent_task_id: task-60
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Simplify loading.ts by replacing blessed screens with an Ink <Spinner> component. Provide fallback to console output when not TTY.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Loading screens use Ink spinner
- [ ] #2 Works when Ink unavailable (non-TTY)
<!-- AC:END -->
