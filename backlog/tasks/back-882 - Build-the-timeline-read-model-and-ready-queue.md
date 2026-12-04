---
id: BACK-882
title: Build the timeline read model and ready queue
status: To Do
assignee: []
created_date: '2026-12-04T10:08:00Z'
updated_date: '2026-12-04T10:33:00Z'
labels: []
dependencies:
  - BACK-881
type: feature
ordinal: 410000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Give humans and agents one view of what happened, what is still running, and what can be picked up next. The timeline is factual to the left of Now and a queue, not a forecast, to the right. Reuse shared project readiness rather than introducing a second scheduler.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The timeline read model and CLI return ordered phase intervals for completed and active tasks in the selected window; archived completions with recorded activity remain visible.
- [ ] #2 Report elapsed time per recorded phase and total observed cycle time without counting unobserved spans as measured work or substituting Git timestamps.
- [ ] #3 A date window clips visible intervals without changing their real timestamps; ongoing phases are open-ended, and unknown history differs from zero duration.
- [ ] #4 The ready queue includes only non-archived tasks in the initial work status: To Do in the default workflow, or the first configured status other than Draft and the final status in a custom workflow. If no such status exists, the queue is empty. In Progress and later work statuses do not qualify just because their dependencies are clear.
- [ ] #5 Among tasks in the initial work status, reuse the existing dependency readiness check and project task ordering. A blocked To Do task joins when its last dependency reaches the configured final status; an unknown dependency keeps it out. Existing CLI --ready behavior does not change.
- [ ] #6 Queue entries show no invented start time or duration.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Exercise overlapping tasks, custom statuses, reopen cycles, unknown history, archives, and dependency resolution in a focused fixture.
<!-- DOD:END -->
