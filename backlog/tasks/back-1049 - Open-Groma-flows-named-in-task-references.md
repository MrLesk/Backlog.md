---
id: BACK-1049
title: Open Groma flows named in task references
status: To Do
assignee: []
created_date: '2026-12-15T22:23:43Z'
labels: []
dependencies:
  - BACK-1048
references:
  - src/core/groma-references.ts
  - src/types/groma.ts
type: feature
ordinal: 628000
workflow_history:
  - at: '2026-12-15T22:23:45Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can name a Groma flow, such as the end-to-end checkout, as the work's scope. Backlog only recognises elements, so the flow ID is a dead link in the browser and the terminal reader says nothing matches. People planning cross-project work should get from the task to the flow walkthrough. Help and guides say references are URLs, paths or element IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the browser, a reference to a saved Groma flow opens the architecture map with that flow's walkthrough, for a root task and for a task in a child project.
- [ ] #2 The terminal Architecture reader shows a referenced flow with its title, ID and steps.
- [ ] #3 Tasks that already reference a flow ID open it without any change to the task.
- [ ] #4 task create and task edit help, and the shipped task creation and authoring guides, say a reference can be a Groma flow ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
