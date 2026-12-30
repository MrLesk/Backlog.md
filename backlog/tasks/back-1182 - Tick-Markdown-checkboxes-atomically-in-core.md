---
id: BACK-1182
title: Tick Markdown checkboxes atomically in core
status: Done
assignee:
  - '@MrLesk'
created_date: '2026-12-30T21:25:33Z'
updated_date: '2026-12-30T21:27:50Z'
field_updated_at:
  status: '2026-12-30T21:27:50.585Z'
  content: '2026-12-30T21:27:50.585Z'
labels: []
dependencies: []
ordinal: 713000
workflow_history:
  - at: '2026-12-30T21:25:39Z'
    status: To Do
  - at: '2026-12-30T21:27:50Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Allow ticking Markdown task-list checkboxes in task/draft fields and documents without entering edit mode, performing the Markdown toggle atomically in core under the record lock and revision guard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Markdown task-list checkbox parsing and toggling live in src/markdown/ and agree with browser preview comment stripping
- [x] #2 Core exposes atomic locked toggle methods for task/draft Markdown fields and documents with revision checks
- [x] #3 Server exposes thin toggle-checkbox routes for tasks/drafts, managed docs, and plain doc files
- [x] #4 Browser UI maps checkbox clicks to sequential index and queues rapid clicks against the new endpoints while keeping read-only surfaces disabled
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented atomic Markdown checkbox toggling in core: extracted prose-comment stripping with offset mapping to src/markdown/prose-comments.ts, added src/markdown/task-list.ts, added locked toggleTaskMarkdownCheckbox and toggleDocumentMarkdownCheckbox in Core, exposed POST toggle-checkbox routes for tasks/drafts and project/workspace docs, and wired thin indexed/queued toggles into MermaidMarkdown, TaskSections, TaskDetails, and DocumentationDetail. Verified check:types, Biome, 99 focused tests passing, and build.
<!-- SECTION:FINAL_SUMMARY:END -->
