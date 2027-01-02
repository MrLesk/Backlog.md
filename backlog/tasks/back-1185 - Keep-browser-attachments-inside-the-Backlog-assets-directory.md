---
id: BACK-1185
title: Keep browser attachments inside the Backlog assets directory
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T22:41:51Z'
updated_date: '2027-01-02T12:38:10Z'
field_updated_at:
  status: '2027-01-02T12:38:10.385Z'
  content: '2027-01-02T12:38:10.385Z'
labels: []
dependencies: []
references:
  - src/server/record-routes.ts
  - src/server/browser-export-assets.ts
modified_files:
  - src/test/server-assets.test.ts
  - src/server/browser-export-assets.ts
  - src/server/record-routes.ts
  - src/test/server-records-2-0.test.ts
type: bug
ordinal: 714000
workflow_history:
  - at: '2027-01-01T22:41:53Z'
    status: In Progress
  - at: '2027-01-01T22:49:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2027-01-02T12:37:22Z'
    from: Done
    status: In Progress
    unchecked: {ac: [2], dod: [1, 2, 3]}
  - at: '2027-01-02T12:38:10Z'
    from: In Progress
    status: Done
    checked: {ac: [2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The live browser and static export must agree on which attachments belong to a Backlog. Resolving attachment paths consistently keeps files outside the configured assets directory private.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only regular files resolved inside the configured Backlog assets directory are served. An assets directory that is itself a link is refused.
- [x] #2 Missing, broken, looping or out-of-bounds links return 404. Supported nested assets, configured Backlog locations, media types and SVG protections still work.
- [x] #3 Live browser and static export use the same containment rule without changing how export selects attachments.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover the live attachment boundary with isolated fixtures and compare with existing export coverage.
2. Share the export rule for locating the assets directory and resolving regular files. Use the checked path when serving the response.
3. Run browser attachment, workspace and export checks and review the private patch.

4. Preserve media types and SVG protections using the requested attachment name when a valid link has an extensionless target. Verify with a live server regression test and independent re-review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new live server checks first received 200 instead of 404 for both file and directory links to other temporary data. They now pass, including the linked assets root, a missing target, a loop and an in-bounds link. The workspace test also caught a 500 before its first write. Checking the assets directory before resolving the configured folder restored the expected 404.

50 tests passed across server-assets, server-records-2-0, server-workspace and cli-doc-decision-board. A temporary project with linked custom storage served a nested attachment and refused the directory itself. Type checks, lint, formatting and Code Hygiene on changed lines passed.

Independent review reproduced a loss of image/svg+xml, sandbox and nosniff on a valid .svg attachment linked to a file without an extension.

The live server regression test returned application/octet-stream before the correction. It now verifies SVG content type, sandbox, nosniff and exact bytes when the target has no extension. All 50 focused tests, types, lint, formatting and Code Hygiene on changed lines passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The live browser and static export share the checked assets directory and regular-file resolution. The browser reads the verified path and uses the requested attachment name for media type and SVG protections, including in-bounds links to extensionless files.
<!-- SECTION:FINAL_SUMMARY:END -->
