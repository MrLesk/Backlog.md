---
id: BACK-972
title: Render double-bracket task mentions as clean Markdown links
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:42:11Z'
updated_date: '2026-12-13T21:52:53Z'
field_updated_at:
  status: '2026-12-13T21:52:53.918Z'
  content: '2026-12-13T21:52:53.918Z'
labels: []
dependencies: []
references:
  - markdown-viewer
  - src/web/utils/task-id-links.ts
modified_files:
  - src/test/mermaid-markdown.test.tsx
  - src/web/utils/task-id-links.ts
type: bug
ordinal: 551000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Orbit Identity Service guide displays literal double brackets around both linked tasks. Render the existing wiki-style references cleanly while preserving the original Markdown.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Known double-bracket task IDs render once as clickable task names without visible delimiters, with the same destination as bare task IDs.
- [x] #2 Unknown or incomplete references, code samples and existing links retain their text. Check the real guide in Chrome and run the Markdown tests.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend rendered Markdown coverage with the Identity Service example, unknown IDs and literal examples.
2. Consume exactly the matching double delimiters only when the existing renderer recognizes the target. Preserve source, labels and link destinations.
3. Run Markdown, navigation and code checks. Open both links from the Orbit guide in Chrome.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced both visible bracket pairs in the Orbit guide and a failing Markdown rendering test. Verified bare IDs, double-bracket IDs, unknown IDs, existing links and code. Chrome opened the Identity Service tasks for expired grant eviction and passkey verification respectively. The original source Markdown remained unchanged. Type checking, Biome, the build and 46 focused tests passed. Reviewed the changed lines with Code Hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Show known double-bracket references as ordinary task links in rendered Markdown. Keep the same canonical task lookup and preserve unknown text.
<!-- SECTION:FINAL_SUMMARY:END -->
