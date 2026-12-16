---
id: BACK-1015
title: Ask before leaving a document or decision with unsaved edits
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T21:52:31Z'
updated_date: '2026-12-16T08:08:02Z'
field_updated_at:
  status: '2026-12-16T08:08:02.542Z'
  assignee: '2026-12-16T08:03:58.316Z'
  content: '2026-12-16T08:08:02.542Z'
labels: []
dependencies: []
references:
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/WorkspaceNavigation.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/hooks/useLinkExitGuard.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/MarkdownEditor.tsx
type: bug
ordinal: 594000
workflow_history:
  - at: '2026-12-15T21:52:32Z'
    status: To Do
  - at: '2026-12-16T08:03:58Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:08:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person edits a document or a decision in the browser and then clicks a page in the sidebar, the breadcrumb, the close control or a search result. The page changes and the edits are gone without a question. The same happens on Cancel, and on Escape in a decision. Only a reload or tab close warns, and only when body text changed. Tasks already ask before every way out of an edit. Documents and decisions should behave the same, through one shared guard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With unsaved edits in a document or decision, clicking any link that leaves the page (sidebar, breadcrumb, close, search result) asks before discarding, and declining keeps the editor and its text.
- [x] #2 A change to the title, folder or status alone counts as an unsaved edit.
- [x] #3 Cancel in a document or decision, and Escape in a decision, ask the same question when there are unsaved edits.
- [x] #4 With no unsaved edits, links and Cancel work without a question.
- [x] #5 The task page and the workspace All docs and All decisions links keep asking exactly once.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse the task link guard across record editors. Use the same change set for save and discard, guard Cancel and decision Escape, and remove the workspace-only prompt.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified the reported title-only decision edit lost its text without prompting. Shared guarded links now ask once. Document metadata, body and labels, decision fields, Cancel and Escape all use the same change test. An edit reverted to the original closes silently. Passed 101 editor and navigation tests, types, Biome, hygiene and independent review.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified the reported title-only decision edit lost its text without prompting. Shared guarded links now ask once. Document metadata, body and labels, decision fields, Cancel and Escape all use the same change test. An edit reverted to the original closes silently. Passed 101 editor and navigation tests, types, Biome, hygiene and independent review.
<!-- SECTION:FINAL_SUMMARY:END -->
