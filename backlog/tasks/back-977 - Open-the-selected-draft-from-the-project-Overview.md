---
id: BACK-977
title: Open the selected draft from the project Overview
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T23:05:42Z'
updated_date: '2026-12-13T23:08:52Z'
field_updated_at:
  status: '2026-12-13T23:08:52.654Z'
  content: '2026-12-13T23:08:52.654Z'
labels: []
dependencies: []
references:
  - src/web/components/ProjectOverview.tsx
  - src/web/components/TaskLink.tsx
modified_files:
  - src/test/web-project-overview.test.tsx
  - src/web/components/ProjectOverview.tsx
type: bug
ordinal: 556000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Clicking Open on DRAFT-14 in Waiting for you opens the entire Drafts list. A person choosing an individual draft should see that draft and be able to return to the same Overview.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The chosen row on a standalone or selected project Overview opens its own draft. Opening the link separately also identifies that draft.
- [x] #2 Closing the draft returns to the same Overview. Preserve the project-wide link for the grouped drafts count in the workspace.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the lost identifier on the Backlog project, then check whether the existing task reader handles draft IDs from Overview.
2. Extend the existing project Overview flow with the two current draft rows. The current checks cover their titles and collapse state but miss the destinations. Check navigation before and after the change.
3. Reuse the normal draft row behavior. Check the workspace collection link, selected project, standalone and close paths in the browser, then run types, Biome and relevant tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The project row always linked to the collection. The existing Overview flow failed to find a draft ID in the link before the change. It now verifies the copied address and a plain click. In Chrome, opened Backlog's DRAFT-14 from Overview and by following its own URL, then Storefront Web's DRAFT-2 from its project. Closing each panel returned to the correct Overview. Orbit's grouped count still opens the project's draft list.
18 tests passed across the two Overview suites and draft editing. Bun type checking, tsc, Biome, diff and Code Health checks passed on the isolated checkout. No data or public API changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Individual draft rows now use the same task link as the Drafts list. A click opens the selected draft over Overview and a separate tab opens its full page. Workspace counts still open the collection.
<!-- SECTION:FINAL_SUMMARY:END -->
