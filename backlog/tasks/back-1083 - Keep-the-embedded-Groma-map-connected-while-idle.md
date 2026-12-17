---
id: BACK-1083
title: Keep the embedded Groma map connected while idle
status: Done
assignee:
  - '@codex'
created_date: '2026-12-17T22:28:21Z'
updated_date: '2026-12-17T22:36:37Z'
field_updated_at:
  content: '2026-12-17T22:36:37.875Z'
  status: '2026-12-17T22:36:37.875Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
modified_files:
  - src/test/server-groma-plugin.test.ts
  - src/server/groma-plugin.ts
type: bug
ordinal: 662000
workflow_history:
  - at: '2026-12-17T22:28:23Z'
    status: In Progress
  - at: '2026-12-17T22:36:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An idle Architecture tab loses live updates every five to six minutes. Bun logs TimeoutError each time the connection to Groma resets, even though the browser side already allows long periods of silence.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An idle map receives the next live task update over the same connection without a TimeoutError.
- [x] #2 Regular requests retain their timeout and closing a map still cancels the upstream stream.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover the missing upstream idle policy in the existing proxy test, including ordinary requests and cancellation. The current checks cover routing and shutdown only.
2. Use the same event-stream classification on both sides of the proxy.
3. Run focused server checks, types and lint. Leave the real embedded map idle beyond the default timeout, edit a task and close the connection.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, three /plugins/groma/events connections reset together after 304 seconds without an update. Bun printed three TimeoutError blocks. The regression test failed on the missing fetch timeout option. It now covers both event routes and Accept headers, browser cancellation and normal page requests.

Passed 31 tests across the Groma proxy, workspace server and browser CLI, plus bun run check:types, bun run check and bun run build. A compiled Orbit workspace received a Storefront task edit without reconnecting with a four-second test timeout. Closing the map released its upstream connection.

With normal Bun settings, three live streams remained on their original sockets for 393 quiet seconds. One CLI task edit reached all three without a TimeoutError or a second map snapshot. Disconnecting the clients released all three upstream connections.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kept both sides of the embedded Groma event stream open through idle periods. Regular requests retain the default timeout. Closing the tab still cancels the request to Groma.
<!-- SECTION:FINAL_SUMMARY:END -->
