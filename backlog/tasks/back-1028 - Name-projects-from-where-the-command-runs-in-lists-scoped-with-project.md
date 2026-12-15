---
id: BACK-1028
title: Name projects from where the command runs in lists scoped with --project
status: To Do
assignee: []
created_date: '2026-12-15T22:23:08Z'
labels: []
dependencies:
  - BACK-1026
  - BACK-1009
references:
  - src/cli.ts
  - src/commands/subproject-read.ts
type: bug
ordinal: 607000
workflow_history:
  - at: '2026-12-15T22:23:10Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog --project commerce task list --plain tags commerce's own task [root], and its JSON says project '.'. In deeper workspaces the child tags are relative to the selected project, so --project refuses a tag the list itself printed. Search, document and decision lists, task flow and the 'exists in multiple projects' message have the same defect. A row should name its project the same way whether or not the list was scoped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With --project <parent>, plain task list, draft list, doc list, decision list and search tag the parent's own records with the parent's key.
- [ ] #2 Rows of nested projects carry the same tag the unscoped list prints for them.
- [ ] #3 Every tag a scoped list prints is accepted by --project from the folder where the list ran.
- [ ] #4 JSON from the same commands and from task flow reports the same project values as the plain output.
- [ ] #5 The 'exists in multiple projects' message names projects by selectors that work from where the command ran.
- [ ] #6 Unscoped lists, and lists run inside the parent's own folder, are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
