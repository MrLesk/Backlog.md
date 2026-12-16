---
id: BACK-1075
title: Shut down the browser and its embedded Groma session together
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T19:04:22Z'
updated_date: '2026-12-16T19:33:11Z'
field_updated_at:
  status: '2026-12-16T19:33:11.097Z'
  content: '2026-12-16T19:33:11.097Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - src/cli.ts
modified_files:
  - src/test/server-groma-plugin.test.ts
  - src/test/cli-launcher.test.ts
  - src/server/groma-plugin.ts
  - src/server/index.ts
  - src/utils/cli-parent.ts
  - src/commands/watch-json.ts
  - src/cli.ts
priority: high
type: bug
ordinal: 654000
workflow_history:
  - at: '2026-12-16T19:04:23Z'
    status: In Progress
  - at: '2026-12-16T19:27:01Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-16T19:30:01Z'
    from: Done
    status: In Progress
    unchecked: {ac: [2], dod: [3]}
  - at: '2026-12-16T19:33:11Z'
    from: In Progress
    status: Done
    checked: {ac: [2], dod: [3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Stopping backlog browser during Groma discovery can start a viewer after the server reports it stopped. Terminal hangup and a killed Bun or npm launcher can also leave a server running, holding ports and subscriptions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A stop during Groma discovery or startup cannot leave a late viewer or temporary themes. Normal stops and terminal hangups close the owned child, task streams and browser ports.
- [x] #2 A browser launched through the npm or Bun command stops if the launcher disappears. A running service remains independent of unrelated processes.
- [x] #3 Verify the real browser and map together through Ctrl+C, SIGTERM, terminal hangup and forced parent loss, including the npm launcher. Preserve live updates and shared map reuse.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the discovery race, terminal hangup and launcher loss. Cover both discovery and a viewer starting with its temporary themes in the process tests.
2. Cancel the session before a late launch, await viewer and theme cleanup, and give the embedded viewer an input pipe it can follow if Backlog dies. Register shutdown before waiting for the browser opener. Follow Bun and npm launchers while letting a service outlive its shell.
3. Exercise normal and forced shutdown, repeated starts and real workspace updates through the native, npm and source commands. Run the server, watch and CLI test suites, type checks, lint and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change a stop during discovery could start a late viewer. Terminal hangup and a killed launcher could leave both services running. The CLI must register handlers before waiting for the browser opener. The regression with a pending opener failed before this change. A separate test showed a 15-second timer keeping Bun alive after shutdown. The same run now exits immediately after cleanup.

A terminal interrupt reached the Bun script twice in 24 of 25 trials. Waiting one event loop turn missed a duplicate in a longer timing check. For bun run cli only, the interrupt handler stays installed for 50 ms. In ten full terminal runs a single Ctrl+C completed cleanup, and the launcher regression for a deliberate second press still passes.

With Groma TASK-746, macOS checks covered direct and wrapped commands, startup, connected and closed tabs, slow browser opening, background services, terminal hangup and SIGKILL. Every tested port was reusable. One workspace closed 16 record watches, eight architecture watches and eight task feeds. Real task changes reached Chromium, and five reopenings reused one viewer. Sixty start/stop cycles kept the same descriptor count. A SIGKILL of Backlog itself can leave the two temporary theme files because the host cannot run its cleanup.

bun run check:types, bun run check and bun run build passed. The focused run passed 230 tests in 20 files. The affected launcher, watch and browser tests and the expanded Groma proxy cases passed after the later changes. Code review found no remaining shutdown failure in the tested flows.

An additional early startup check killed bun run cli just after it spawned its script and before the browser had opened. On macOS the script could already have been reparented to launchd before importing the CLI. This bypassed the check for a change of parent. Verify that path without tying a service to its launching shell.

Killing the npm or Bun launcher immediately after it spawned the CLI left a server running in three of three macOS trials for each command. The new launcher test timed out before the fix. The browser now checks the launch marker and parent before listening. Neither command started a server in the six matching trials after the fix. Independent native and direct Bun services whose parent was already launchd both served the map and stopped cleanly on request. The 56 affected tests, type check, Biome and build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser stops its embedded viewer and releases its listeners during startup or while the map is open. It also handles terminal hangup and the loss of a Bun or npm launcher. The companion Groma change lets the viewer close when the browser is force-killed. Verified with the real commands, live task changes and repeat shutdown tests.

On macOS this also covers a launcher that disappears before the CLI imports finish.
<!-- SECTION:FINAL_SUMMARY:END -->
