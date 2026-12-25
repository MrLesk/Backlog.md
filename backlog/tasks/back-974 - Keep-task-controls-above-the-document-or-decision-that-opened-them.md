---
id: BACK-974
title: Keep task controls above the document or decision that opened them
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:53:12Z'
updated_date: '2026-12-13T21:57:53Z'
field_updated_at:
  status: '2026-12-13T21:57:53.161Z'
  content: '2026-12-13T21:57:53.162Z'
labels: []
dependencies: []
references:
  - app-shell
  - src/web/components/Layout.tsx
modified_files:
  - src/web/components/Layout.tsx
type: bug
ordinal: 553000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Opening a linked task from a document or decision puts the record toolbar over the task toolbar. The task title and fields change but the visible controls still belong to the inactive record.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The linked task header and its edit, close, save and cancel controls are visible and usable above the underlying page on desktop and narrow layouts.
- [x] #2 Opening and closing the panel preserves the originating document or decision and does not prevent the record panel from appearing over a task. Verify in Chrome and run related web checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare document and task toolbar stacking in the running browser.
2. Put the task layer above the inactive page and below the record inspector. Preserve the existing focus handling.
3. Check both panels in Chrome, then run related navigation and panel tests, types and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced over the Identity Service guide in Chrome. The document header was above the active task, masking its actual edit buttons. Verified task read and edit controls at desktop and 390 px, closing to the same guide and opening a second decision inspector. Back to AUTH-2 restored task focus. The release build, Bun types, TypeScript, Biome, Code Hygiene and 38 related web tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Place the task layer above the inactive page header and below the record inspector so the visible buttons belong to the active task.
<!-- SECTION:FINAL_SUMMARY:END -->
