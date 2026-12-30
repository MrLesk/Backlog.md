---
id: BACK-1181
title: Replace proper-lockfile and unify process termination handling
status: Done
assignee:
  - '@MrLesk'
created_date: '2026-12-29T22:24:49Z'
updated_date: '2026-12-29T22:36:42Z'
field_updated_at:
  status: '2026-12-29T22:36:42.718Z'
  content: '2026-12-29T22:36:42.718Z'
labels: []
dependencies: []
ordinal: 712000
workflow_history:
  - at: '2026-12-29T22:24:53Z'
    status: To Do
  - at: '2026-12-29T22:36:42Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace proper-lockfile with an internal file-lock module that never installs global signal handlers or patches process.emit, deduplicate multi-lock acquisition helpers, and unify process termination and parent-exit handling.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Importing stable-read, file-lock, and FileSystem installs zero SIGTERM/SIGINT/SIGHUP listeners
- [x] #2 All file, git, refresh, and browser-export locks share src/utils/file-lock.ts with stale recovery, heartbeat maintenance, compromised detection, and lazy exit cleanup
- [x] #3 proper-lockfile is removed from package.json, bun.lock, and bun.nix
- [x] #4 Termination signal and parent-exit handling is unified in src/utils/cli-parent.ts with clean teardown
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced proper-lockfile across all 5 call sites with src/utils/file-lock.ts (atomic mkdir, stale recovery, unref'd heartbeat, compromised detection, lazy exit cleanup only while locks are held, and shared withOrderedLocks). Removed proper-lockfile from package.json, bun.lock, bun.nix, and deleted src/types/proper-lockfile.d.ts. Unified termination signal and parent-exit handling in src/utils/cli-parent.ts and updated watch-json, subproject-read, and cli.ts. Verified check:types, Biome, build, file-lock and cli-launcher tests (21/21), and full CI suite (330/330 serial DOM; 2008/2011 parallel with the 3 load/timeout tests passing 26/26 on rerun).
<!-- SECTION:FINAL_SUMMARY:END -->
