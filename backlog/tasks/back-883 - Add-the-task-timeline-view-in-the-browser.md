---
id: BACK-883
title: Add the task timeline view in the browser
status: To Do
assignee: []
created_date: '2026-12-04T10:08:00Z'
updated_date: '2026-12-04T10:08:00Z'
labels: []
dependencies:
  - BACK-882
type: feature
ordinal: 411000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a desktop-first view alongside the redesigned board. The visual reference is a horizontal swimlane chart with parallel rows, segmented bars, and a vertical Now marker. Adapt that pattern to task rows and their recorded phases, not agent lanes or token usage. A concrete example: two tasks run in parallel, one has been reopened, and a third becomes ready; the first two show their real phase segments and the third joins the queue.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each task has one row with a segmented bar for its observed phases, including repeat segments; parallel tasks align on the same time axis.
- [ ] #2 The Now marker separates elapsed history from a clearly labeled ready queue; queued tasks have no scheduled start or implied duration.
- [ ] #3 Phase labels and durations are accessible without relying on color alone, and each row opens the existing task detail by keyboard or pointer.
- [ ] #4 The view distinguishes active tasks, archived completions, and tasks with missing history; an empty history does not hide a nonempty ready queue.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Verify in the browser with parallel tasks, a reopen, a blocked task, and a newly ready task; check keyboard and narrow-window behavior.
<!-- DOD:END -->
