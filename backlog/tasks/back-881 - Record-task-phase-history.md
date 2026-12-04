---
id: BACK-881
title: Record task phase history
status: To Do
assignee: []
created_date: '2026-12-04T10:07:00Z'
updated_date: '2026-12-04T10:08:00Z'
labels: []
dependencies: []
type: feature
ordinal: 409000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A timeline should explain how a task actually moved through work, including revisits. A current status and last-updated date cannot tell that story. Keep activity local, human-readable and usable from the canonical CLI; this is task-level workflow history, not time tracking, agent telemetry, or Git commit reconstruction.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Changing a task’s workflow status records the prior status, new status, and transition timestamp; a no-op status change or unrelated edit creates no event.
- [ ] #2 The history retains custom status names and every repeated visit, including Done → In Progress → Done, after reload and archival.
- [ ] #3 Existing tasks without recorded history still open and edit normally; past transitions are not guessed or backfilled.
- [ ] #4 A human can inspect history from the CLI, and equivalent CLI and browser status changes produce equivalent history.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Cover CLI and browser writes, no-op edits, reopen, archival, and legacy Markdown with focused tests.
<!-- DOD:END -->
