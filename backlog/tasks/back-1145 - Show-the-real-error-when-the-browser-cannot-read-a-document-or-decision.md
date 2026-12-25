---
id: BACK-1145
title: Show the real error when the browser cannot read a document or decision
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T19:00:37Z'
updated_date: '2026-12-25T19:46:58Z'
field_updated_at:
  status: '2026-12-25T19:46:58.851Z'
  assignee: '2026-12-25T19:06:40.039Z'
  content: '2026-12-25T19:46:58.851Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1417
  - src/server/record-routes.ts
modified_files:
  - src/server/record-routes.ts
  - src/test/server-documents-endpoint.test.ts
  - src/test/web-records-2-0.test.tsx
priority: medium
type: bug
ordinal: 696000
workflow_history:
  - at: '2026-12-25T19:00:40Z'
    status: To Do
  - at: '2026-12-25T19:06:40Z'
    from: To Do
    status: In Progress
  - at: '2026-12-25T19:23:06Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-25T19:46:58Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser server answers "not found" for every failed read of a document or decision, also when the record exists. The lists of archived documents and decisions answer with an empty list. A read can fail for a simple reason: Git holds its lock for more than 10 seconds, or other programs keep changing the files.

A person then reads "Document not found: doc-1" for a document that is still there. An open decision disappears from the page when a later read fails, because the page treats "not found" as deleted. The pages already know how to show another error, but the server hides it from them. The document pages also have a Retry button. Issue 1417 reports it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A document or decision that exists but cannot be read shows the reason of the failure, not "not found"
- [x] #2 A document or decision that does not exist still shows "not found"
- [x] #3 The archived documents and decisions show an error when they cannot be read, not an empty list
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a test to `src/test/server-documents-endpoint.test.ts`. A Git project holds a document and a decision. The test breaks a linked worktree, so each read fails at once with a real error from Git. Run it against the unchanged server first.
2. In `src/server/record-routes.ts`, add one small function that answers a failed read. An unclear ID stays 409. Any other failure is logged and answers 500 with its reason, like `/api/overview`. Use it for the document, the decision and both lists.
3. Keep the 404 for a missing record as it is.
4. Add small page tests to `src/test/web-records-2-0.test.tsx`, because no page test covers an error that is not a 404.
5. Run the type check, Biome, the focused tests, the full suite and the code hygiene check. Review the change against the criteria.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
`failedReadResponse` in `src/server/record-routes.ts` answers a failed read of a document, a decision or one of their lists. An unclear ID answers 409. Any other failure is logged and answers 500 with its reason, like `/api/overview`. A missing record still answers 404. The pages needed no change.

Evidence:
- The server test breaks a linked worktree, so Git fails at once. It fails without the change.
- Page tests: all four pages show the error. An open decision stays on the page.
- With a Git lock of more than 10 seconds, all four reads answer "Git is updating this checkout. Try again when it has finished."

Not covered:
- In a workspace, All docs and All decisions leave out a project that cannot be read.
- A file with a damaged header is "not found", as in the CLI.
- The decision pages have no Retry button. The archived decisions page shows no reason.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
When the server cannot read a document or decision, the page now shows the reason, for example "Git is updating this checkout. Try again when it has finished." Before, it said "not found". An open decision stays on the page when a later read fails. The archived lists show an error, not an empty list. A missing record still shows "not found".

A server test with a real Git failure and page tests for all four pages prove this. The pages and the server code were also run together, without a browser, during a Git lock of more than 10 seconds and for a missing record.
<!-- SECTION:FINAL_SUMMARY:END -->
