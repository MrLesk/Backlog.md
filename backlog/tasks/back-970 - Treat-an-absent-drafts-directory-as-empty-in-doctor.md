---
id: BACK-970
title: Treat an absent drafts directory as empty in doctor
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:30:39Z'
updated_date: '2026-12-13T21:33:54Z'
field_updated_at:
  status: '2026-12-13T21:33:54.882Z'
  content: '2026-12-13T21:33:54.882Z'
labels: []
dependencies: []
references:
  - src/file-system/operations.ts
  - src/test/cli-doctor.test.ts
modified_files:
  - src/test/cli-doctor.test.ts
  - src/file-system/operations.ts
type: bug
ordinal: 549000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Running backlog doctor on a fresh checkout of Groma reports unreadable drafts even though the project has no drafts. Git omits empty folders. Match the other optional record directories while continuing to report real scan failures.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A project without a drafts directory passes doctor without creating the directory.
- [x] #2 An inaccessible drafts directory and actual duplicate drafts still produce findings.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a CLI check for a clean checkout with no drafts folder. The existing permission check never removes the folder and starts with unrelated duplicate tasks that can hide the real exit status.
2. Ignore only a missing scan root, matching document lookup. Keep unreadable directory and duplicate diagnostics.
3. Run doctor on a temporary Groma checkout, existing draft and doctor tests, TypeScript, Biome and a changed-line review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new CLI regression returned 1 before the fix. On a fresh Groma checkout, doctor now reports no problems and leaves the absent drafts directory alone. Only ENOENT is ignored. The permission test no longer starts with unrelated duplicate tasks and still reports the unreadable folder. Type checking, Biome and the doctor, draft edit and draft endpoint suites passed (73 passed, one interactive case skipped). Changed-line review found no issues.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Doctor now treats a missing drafts directory as empty. Real scan errors and duplicate drafts still surface. Verified against a checkout without drafts and the existing draft workflows.
<!-- SECTION:FINAL_SUMMARY:END -->
