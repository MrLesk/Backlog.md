---
id: BACK-839
title: View and edit a milestone's description after creation
status: Done
assignee: []
created_date: '2026-11-26T22:40:41Z'
updated_date: '2026-12-08T08:24:02Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1265
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A milestone description can only be set when the milestone is created. The web Milestones page never shows it, and no surface can change it afterwards, so the only option is editing the milestone file by hand. Requested in https://github.com/MrLesk/Backlog.md/issues/1265.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Milestone groups on the web Milestones page do not show the description
- [x] #2 A milestone's Details button opens a details dialog that shows its due date and description as Markdown, treating the default 'Milestone: <title>' text as no description
- [x] #3 The web Edit milestone dialog, opened from the actions menu or the details dialog, edits the description in the same Markdown editor the task view uses
- [x] #4 PUT /api/milestones/:id accepts an optional description string and rejects other types with 400
- [x] #5 backlog milestone rename and MCP milestone_rename accept a description that replaces the Description section and keeps other sections
- [x] #6 A change to the description alone is saved, not reported as a no-op
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Let FileSystem.renameMilestone replace the Description section body, keeping the default-title rewrite when no description is given.
2. Thread description through Core.renameMilestone and MilestoneHandlers.renameMilestone, including rollbacks.
3. Accept description in PUT /api/milestones/:id, the CLI rename command and the MCP rename schema.
4. Add a Details button to each milestone group that opens a details dialog with the rendered description and an Edit action.
5. Widen the Edit milestone dialog (MilestoneDialog) and edit the description with the shared MarkdownEditor.
6. Cover the shared handler, the HTTP contract and the page dialogs with tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rebased onto the web redesign: the milestone name now opens and closes its group, so the details dialog opens from a Details button next to List and Board instead. The edit form moved to MilestoneDialog, and the server handler moved to src/server/project.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Milestone descriptions can be read in a details dialog opened from each milestone's Details button on the web Milestones page, and edited in a wider Edit milestone dialog with the shared Markdown editor. Groups stay compact and do not show the description. PUT /api/milestones/:id, backlog milestone rename --description and MCP milestone_rename accept a description; only the Description section is rewritten.
<!-- SECTION:FINAL_SUMMARY:END -->
