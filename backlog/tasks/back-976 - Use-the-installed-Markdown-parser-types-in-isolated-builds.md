---
id: BACK-976
title: Use the installed Markdown parser types in isolated builds
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T22:54:24Z'
updated_date: '2026-12-13T22:54:59Z'
field_updated_at:
  status: '2026-12-13T22:54:59.655Z'
  content: '2026-12-13T22:54:59.655Z'
labels: []
dependencies: []
references:
  - src/core/record-links.ts
  - .github/workflows/ci.yml
modified_files:
  - src/core/record-links.ts
type: bug
ordinal: 555000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Ubuntu type check cannot resolve mdast after a clean install with Bun’s isolated linker. The local dependency tree masked a reference to an undeclared package in the record link reader.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Type checking passes with the same frozen isolated installation as CI, without adding an unnecessary package.
- [x] #2 Reading and rewriting Markdown mentions still pass the workspace and links checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce TS2307 on a clean copy of main using the CI install command.
2. Use the existing parser result to type its nodes, following the other Markdown readers.
3. Run both type checkers, Biome and the related flows in the clean install, and verify CI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
A clean clone with bun install --frozen-lockfile --linker=isolated failed with TS2307 in record-links.ts, as on Ubuntu. The same clone passes bun run check:types, tsc, Biome, the build and 34 record lifecycle, move and server cases after the type-only change. Code Hygiene reviewed the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The record link reader gets its node type from the Markdown parser it already imports. A clean installation now works without access to an undeclared package.
<!-- SECTION:FINAL_SUMMARY:END -->
