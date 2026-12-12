---
id: BACK-930
title: Tell embedded Groma which Backlog version is serving tasks
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:31:46Z'
updated_date: '2026-12-12T00:36:02Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
modified_files:
  - src/server/groma-plugin.ts
type: bug
ordinal: 510000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After installing Groma, a Backlog browser launched from a local binary can get a second prompt to install Backlog. The map already receives live tasks from the running server, even when the backlog command is missing from PATH.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pass the running Backlog version alongside the existing task connection when starting Groma.
- [x] #2 After an install failure and retry, the original project and component open with tasks without another Backlog installation.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the missing command in an isolated copy with a failed first install and a successful retry.
2. Pass the same version the browser reports to the Groma child process. Verify the full recovery with a build of both products, plus the no-manager and setup paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked the missing package manager path and simulated a failed install followed by installation of the local Groma build in an isolated environment. The original component reopened with STORE-1 and editing enabled. Fresh setup recorded the running version. Type checking, Biome, the build, focused workspace and web architecture tests passed. Reviewed the launch environment and Code Hygiene results.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Included the host version in the existing task connection so Groma can recognize Backlog even when its executable is outside PATH. Verified recovery and fresh setup in the browser.
<!-- SECTION:FINAL_SUMMARY:END -->
