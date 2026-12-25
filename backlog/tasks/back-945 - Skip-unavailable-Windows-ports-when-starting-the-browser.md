---
id: BACK-945
title: Skip unavailable Windows ports when starting the browser
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T15:06:58Z'
updated_date: '2026-12-12T15:08:28Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
  - >-
    https://github.com/MrLesk/Backlog.md/actions/runs/48988970150/job/150678848401
modified_files:
  - src/server/index.ts
type: bug
ordinal: 525000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
During the Windows browser CLI check, probing a local port threw EACCES and ended startup. Windows can use this code when another process has exclusive use of a port. A user starting Backlog on a busy port should still get the next available one.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Windows listen probe that reports EACCES follows the existing occupied-port flow, including when a later candidate is also blocked.
- [x] #2 Non-Windows permission errors and unrelated listen failures remain visible. The CLI serves requests at the announced replacement port.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the Windows EACCES failure for the requested port and the next candidate with an isolated CLI fixture. Check that the CLI reports other errors.
2. Handle only Windows EACCES during the existing port check. Leave the host, user prompt and server startup unchanged.
3. Run the existing CLI occupied-port scenario, platform suite, types, Biome, build and code review. Check Windows on GitHub.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The Windows run ended on listen EACCES in the occupied-port test. Its log did not say which candidate was denied. An isolated CLI fixture simulated denial of the first two ports and denial after an ordinary busy port. Both exited before the change. Both now announce the third port and serve HTTP 200 on it. macOS EACCES and Windows EADDRNOTAVAIL still stop startup. The existing browser test covers a real occupied port and checks the new endpoint. All 501 tests in the platform profile passed with four workers, plus types, Biome and build. Code hygiene reported no issues on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser port check treats Windows EACCES as an unavailable port. The same host, prompt and automatic selection rules apply. Other errors stay visible. Verified the failing case in a disposable CLI fixture and ran the platform suite.
<!-- SECTION:FINAL_SUMMARY:END -->
