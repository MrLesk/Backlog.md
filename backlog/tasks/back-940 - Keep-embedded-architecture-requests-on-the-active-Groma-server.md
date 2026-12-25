---
id: BACK-940
title: Keep embedded architecture requests on the active Groma server
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T12:49:57Z'
updated_date: '2026-12-12T12:52:41Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - src/test/server-groma-plugin.test.ts
modified_files:
  - src/test/server-groma-plugin.test.ts
  - src/server/groma-plugin.ts
type: bug
ordinal: 520000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog starts one local Groma server for the architecture view. Requests through that view should only change the path and query on that server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reject ambiguous paths with HTTP 400 before starting Groma or forwarding a request.
- [x] #2 Valid map requests keep the active server address and port, preserve the path and query, and keep redirect handling manual.
- [x] #3 Verify the proxy contract with isolated tests and check the embedded map in a compiled build.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover the proxy boundary with isolated requests and a stand-in for the local viewer.
2. Validate the incoming path before startup and construct the destination from the active Groma address, assigning the path and query separately.
3. Run focused server and browser checks, type checking, Biome, code review and a compiled playground check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change both invalid cases returned the mocked viewer response. They now return 400 before the viewer starts or a fetch is made. The normal project request reaches the selected local port and keeps its query.

Verified the compiled CLI with an isolated playground workspace. The workspace and project maps loaded with the selected theme, nested project redirects kept the query and the viewer script loaded. All 32 server and CLI tests and 7 architecture UI tests passed, along with type checking, Biome, the build and Code Hygiene on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The embedded viewer now builds its destination from the local Groma server address and assigns the requested path and query separately. Invalid paths are rejected before startup. Tests cover rejection and valid project navigation.
<!-- SECTION:FINAL_SUMMARY:END -->
