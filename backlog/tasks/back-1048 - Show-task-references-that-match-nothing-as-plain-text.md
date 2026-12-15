---
id: BACK-1048
title: Show task references that match nothing as plain text
status: To Do
assignee: []
created_date: '2026-12-15T22:23:42Z'
labels: []
dependencies: []
references:
  - src/core/groma-references.ts
  - src/server/project.ts
type: bug
ordinal: 627000
workflow_history:
  - at: '2026-12-15T22:23:43Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task's References can hold context such as a title, a group ID or an unknown ID. In the browser, every such value becomes a file link, and opening it reports that the file is not in this checkout. Readers follow links that can never work, and the interfaces each decide on their own what a reference is. One shared rule should decide what a reference is: a URL, a record, a file, a Groma element, or text.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A reference that is not a URL, record ID, Groma element or path reads as plain text in the browser, with no link and no Open in editor button.
- [ ] #2 URLs, document and decision IDs, Groma element IDs and paths keep their current links, including renamed and missing files in the file viewer.
- [ ] #3 An extensionless file that exists at the project root still opens as a file.
- [ ] #4 The browser, the terminal UI and the browser server take the kind of each reference from one shared rule.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
