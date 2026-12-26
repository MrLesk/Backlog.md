---
id: BACK-1158
title: Keep milestone identity unambiguous in tasks and workspace links
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:48:51Z'
updated_date: '2026-12-26T19:16:28Z'
field_updated_at:
  content: '2026-12-26T19:16:28.687Z'
  status: '2026-12-26T19:16:28.687Z'
labels: []
dependencies: []
references:
  - src/core/milestones.ts
  - src/test/workspace-milestones.test.ts
  - BACK-1150
  - BACK-1161
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/core/milestone-links.ts
  - src/core/milestones.ts
  - src/file-system/operations.ts
  - src/markdown/parser.ts
  - src/test/tui-app-shell.test.ts
  - src/test/workspace-milestones.test.ts
  - src/types/index.ts
type: bug
ordinal: 700000
workflow_history:
  - at: '2026-12-26T18:48:56Z'
    status: In Progress
  - at: '2026-12-26T19:16:28Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The release audit reproduced two wrong writes. A deleted milestone number could silently join a different project milestone to a release. Duplicate milestone files could also save a task against the wrong title.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A replacement at a released ID cannot inherit a broken workspace link or receive changes from it.
- [x] #2 Current links, archived records and explicit relinking remain usable. Workspace milestone views reflect supported edits.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce milestone deletion, number reuse and conflicting files. Check link identity before counting or writing, and verify the terminal workspace refresh and explicit relinking.

Keep the reusable milestone number documented by the delete command. Following BACK-1150, store a creation key on each new milestone and include it after # in the project link. Only follow the link if one active or archived file matches the ID and has the expected key. Keep earlier milestones and links without a key readable.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The duplicate task assignment fix and its regression test moved to BACK-1161 so that board and CLI writes can ship independently of the link format.

The failing CLI case counted a replacement at m-0. A workspace now reports a broken link, leaves the replacement and its due date alone and can explicitly link it again. A keyless milestone and link survive a rename, and duplicate files refuse a linked write. All 122 scoped tests passed across the CLI, browser, server and a color-capable terminal. Corrected an optional array assertion after type checking. Types, Biome, build, targeted rerun and Code Hygiene review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New links include the target creation key. Numbers remain reusable. Workspace reads and edits require one file with the expected identity. Keyless pairs retain the earlier behavior until deletion.
<!-- SECTION:FINAL_SUMMARY:END -->
