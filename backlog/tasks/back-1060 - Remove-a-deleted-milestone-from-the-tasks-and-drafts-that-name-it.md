---
id: BACK-1060
title: Remove a deleted milestone from the tasks and drafts that name it
status: To Do
assignee: []
created_date: '2026-12-15T22:38:31Z'
labels: []
dependencies:
  - BACK-1059
references:
  - src/core/backlog.ts
  - src/core/milestones.ts
type: bug
ordinal: 639000
workflow_history:
  - at: '2026-12-15T22:38:34Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting an archived milestone frees its ID while tasks and drafts still name it. The next milestone created gets the same ID, and those tasks silently join it: in a test project, a new milestone "Delta" took m-1 and listed a task that had belonged to the deleted "Beta". People reviewing a milestone then see work that was never planned for it. A delete should leave no task or draft pointing at a milestone that no longer exists, and say which ones it changed. The maintainer asked on 2026-12-15 that deletes clean up such references automatically.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After backlog milestone delete, no task on the board, no completed or archived task and no draft, active or archived, still names the deleted milestone, by ID or by title.
- [ ] #2 The command prints the tasks and drafts it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records.
- [ ] #3 A milestone created afterwards in this checkout that receives the same ID has no tasks.
- [ ] #4 With auto_commit on, the deletion and the changed tasks and drafts are one commit.
- [ ] #5 Milestone delete help and the shipped records guide say that delete removes the milestone from the tasks and drafts that name it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
