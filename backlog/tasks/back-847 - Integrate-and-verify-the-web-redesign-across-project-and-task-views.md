---
id: BACK-847
title: Integrate and verify the web redesign across project and task views
status: In Progress
assignee:
  - '@codex'
created_date: '2026-11-30T00:58:00Z'
updated_date: '2026-11-30T00:59:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/App.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/server/project.ts
type: task
ordinal: 440000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Verify the combined redesign against the approved Claude screens and the November 30 decisions. The feature PRs cover their own flows. This task owns the behavior where those changes meet, including task panels with file previews, Ready with live updates, and path-based Docs in multi-project views and read-only exports.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A filtered task panel, its file reader, Expand, and Close keep the correct task, project and filters across reloads and ordinary browser navigation.
- [ ] #2 One browser instance can open two projects with the same task and document names. A change from one project appears only in its own views. The Overview leaves both projects unchanged.
- [ ] #3 Desktop and narrow layouts in both themes are checked against the original screens and later decisions. Ready uses the same dependency result as the CLI, and an ordinary Markdown file retains its filename and unrelated metadata when edited.
- [ ] #4 The combined build, checks and relevant live and read-only browser paths pass. The review includes durable references to the scoped feature PRs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Combine scoped PRs, resolve changes at shared entry points, and test a real two-project workspace, a standalone project and an offline export. Compare the rendered screens to the source artwork. Fix reproduced interactions and run the combined test suite before marking this task done.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked the actual browser across two workspace projects that both contain TASK-2 and preview.yml. Opening a file in the filtered task panel, sharing its URL, reloading, expanding, and closing stayed in the right project and restored the filtered board. Ready used the selected project's client. The Chrome run observed zero unscoped project requests. The combined server, readiness and task navigation checks passed (74 tests).
<!-- SECTION:NOTES:END -->
