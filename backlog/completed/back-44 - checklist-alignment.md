---
id: BACK-44
title: Checklist alignment
status: Done
assignee: []
created_date: '2025-06-11'
updated_date: '2025-06-13'
labels:
  - ui
  - enhancement
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Goal: Make checkbox lists flush-left and tidy.

Detailed work:
- During markdown-to-UI transform, replace "- [x] " / "- [ ] " with " [x] " / " [ ] " (or another padding scheme you prefer)
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All checklist lines start at the same column (snapshot diff)
- [x] #2 Regex unit test passes for both checked and unchecked cases
<!-- AC:END -->
