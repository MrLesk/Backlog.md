---
id: BACK-1034
title: Count drafts in the Statistics Waiting on You figure
status: To Do
assignee: []
created_date: '2026-12-15T22:23:19Z'
labels: []
dependencies:
  - BACK-1033
references:
  - src/core/statistics.ts
  - src/ui/statistics-tui-model.ts
type: bug
ordinal: 613000
workflow_history:
  - at: '2026-12-15T22:23:21Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Statistics shows Waiting on You 10 at the Orbit root while the Overview shows 16 for the same items, because Statistics leaves drafts out and shows them only in a separate Drafts to Triage queue. The two labels read as the same thing on the same tab bar. With one Overview count in core, Statistics should show that same count and keep Drafts to Triage as its breakdown.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Statistics Waiting on You figure in the terminal and the browser equals the Overview's Waiting for you count for the same project or workspace.
- [ ] #2 Its detail line names the questions, decisions and drafts it counts.
- [ ] #3 `backlog statistics --plain` and `--json` report the same total for waiting work.
- [ ] #4 Portfolio waiting values and the waiting sort count each project's drafts.
- [ ] #5 The Drafts to Triage list still shows the drafts with their ages.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
