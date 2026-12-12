---
id: BACK-939
title: Verify browser CLI requests on the port selected at startup
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T08:21:57Z'
updated_date: '2026-12-12T08:23:39Z'
labels: []
dependencies: []
references:
  - >-
    https://github.com/MrLesk/Backlog.md/actions/runs/48951573346/job/150559820299
  - src/test/cli-browser-port.test.ts
modified_files:
  - src/test/cli-browser-port.test.ts
type: bug
ordinal: 519000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The macOS browser CLI test failed with a refused connection after startup. The test probes a free port, releases it, and assumes the CLI will still use that port. If another worker takes it, the CLI selects a new port and the test contacts the old one.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host, workspace and initialization requests use the port reported by the CLI and check that any change from the request matches the port-in-use notice.
- [x] #2 The occupied-port test verifies that the replacement server answers requests, keeping the existing host, warning, config, workspace and initialization checks.
- [x] #3 The reproduced port conflict passes without retries, longer timeouts, or production changes.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the macOS failure by reserving the requested port until the CLI finishes starting.
2. Read the bound port from the complete startup line, check the conflict notice if it changed, and exercise the server in all four CLI scenarios.
3. Run the forced conflict, browser tests, platform test profile, type checks, Biome and Code Hygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
An isolated copy of the saved 0.0.0.0 test with a competing listener reproduced the failure. The CLI announced 59244, then the test requested 59243 and got ECONNREFUSED. The CI log did not include the child startup output, so its exact port switch was not recorded.

The same forced conflict now fetched /api/tasks on the announced port and passed. All ten CLI browser scenarios and the 501-test platform profile passed with four workers in a temporary Git repository. The first platform pass from a source archive had failed only the test requiring Git metadata. Type checking, Biome and Code Hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Browser CLI tests now read the port from the complete startup URL. If the CLI changed ports, they require a matching conflict notice and a higher port. The occupied-port scenario also fetches tasks from the new endpoint. No production code, retry logic or timeouts changed.
<!-- SECTION:FINAL_SUMMARY:END -->
