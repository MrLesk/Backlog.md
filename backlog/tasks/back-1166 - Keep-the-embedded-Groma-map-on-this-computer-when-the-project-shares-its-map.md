---
id: BACK-1166
title: Keep the embedded Groma map on this computer when the project shares its map
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T13:02:13Z'
updated_date: '2026-12-27T13:07:24Z'
field_updated_at:
  content: '2026-12-27T13:07:24.831Z'
  status: '2026-12-27T13:07:24.831Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - https://github.com/MrLesk/groma.md/issues/274
  - https://github.com/MrLesk/groma.md/pull/301
modified_files:
  - src/server/groma-plugin.ts
  - src/test/server-groma-plugin.test.ts
type: bug
ordinal: 703000
workflow_history:
  - at: '2026-12-27T13:02:17Z'
    status: In Progress
  - at: '2026-12-27T13:04:00Z'
    checked: {ac: [1, 2]}
  - at: '2026-12-27T13:07:24Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog.md starts groma web for the Architecture page and forwards requests to it. When the project sets webHost to 0.0.0.0 in the Groma config.json, that child process listens on every network interface, although only Backlog.md talks to it. Anyone on the network can then read the source and use the editing controls, and the warning Groma prints stays hidden. Groma adds --host for one launch in https://github.com/MrLesk/groma.md/pull/301.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With a Groma that has --host, the embedded map listens on 127.0.0.1 only, whatever webHost says
- [x] #2 With an older Groma that lacks --host, the embedded map still opens
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Read --host from groma web --help, next to the check for --theme-file, and pass --host 127.0.0.1 when it is there. Test: a stand-in Groma with and without the option records how it was started; it catches a map left on the shared host, and an older Groma stopped by an unknown option. No current test looks at the start arguments.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Real starts with webHost 0.0.0.0, with the listening address read from lsof: before the change the embedded map listened on every interface; with the Groma of pull request 301 it listens on 127.0.0.1 only; with Groma 1.0.0 the page still opens and the map still follows webHost. The new test fails when the option is never passed and when it is always passed.

Types, Biome and the full suite pass: 2292 tests, 13 skipped, 0 failed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog.md starts the embedded Groma map with --host 127.0.0.1 when the installed Groma has that option, so a shared webHost no longer opens the map to the network. Older Groma versions still open and keep following webHost.
<!-- SECTION:FINAL_SUMMARY:END -->
