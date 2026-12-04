---
id: BACK-882
title: Build the timeline read model and ready queue
status: To Do
assignee: []
created_date: '2026-12-04T10:08:00Z'
updated_date: '2026-12-04T10:08:00Z'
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
- [ ] #4 Queue membership and ordering match existing ready-task semantics for the same project. An unmet or unknown dependency keeps a task out; satisfying it admits the task if otherwise eligible.
- [ ] #5 Queue entries carry no invented start or duration, and work currently in progress or done does not appear in the queue.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Exercise overlapping tasks, custom statuses, reopen cycles, unknown history, archives, and dependency resolution in a focused fixture.
<!-- DOD:END -->
