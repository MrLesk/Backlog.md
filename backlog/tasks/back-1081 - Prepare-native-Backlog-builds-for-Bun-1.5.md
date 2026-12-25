---
id: BACK-1081
title: Prepare native Backlog builds for Bun 1.5
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T22:18:08Z'
updated_date: '2026-12-16T22:31:17Z'
field_updated_at:
  status: '2026-12-16T22:31:17.618Z'
  content: '2026-12-16T22:31:17.618Z'
labels: []
dependencies: []
references:
  - scripts/build.ts
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - src/server/browser-export.ts
  - scripts/smoke-compiled-build.ts
  - DEVELOPMENT.md
modified_files:
  - scripts/build.ts
  - src/server/browser-export.ts
  - scripts/smoke-compiled-build.ts
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - DEVELOPMENT.md
ordinal: 660000
workflow_history:
  - at: '2026-12-16T22:18:08Z'
    status: To Do
  - at: '2026-12-16T22:18:26Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T22:31:17Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 2.0 needs a native build on each supported platform. A Bun 1.5 trial retained the source-only browser compiler in the standalone executable. The release must keep using verified official runtimes while Bun 1.5 is being prepared.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Run standalone builds and smoke checks on the matching hosts for all six release targets without changing the existing official Bun pin or download verification.
- [x] #2 Bun 1.5 can build the native executable ahead of time. Keep cross-target bytecode builds and the separate Nix bundle working.
- [x] #3 Keep source browser export and the packaged browser working without bundling the source-only builder into the native executable.
- [x] #4 Measure the effect of trimming on the CLI and its package, verify the compiled flows and document build selection.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build on a matching runner for each release target and run the compiled smoke checks for all six. Reuse the host runtime that the Node helper already verifies.
2. Select native AOT on Bun 1.5 and retain bytecode for earlier versions and foreign targets. Separate bundled browser assets from source builds at build time.
3. Compare trimmed binaries, packages and startup costs. Verify packaged export, live browser, terminal and JavaScript bundle, and document the result.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified matching six-target CI and release matrices with one checked download and a smoke test per target. The pin and checksums are unchanged. Types, Biome, three workflow trust tests, the pinned build and compiled smoke passed. The Bun 1.5 preview at 8b504fbb8 passed 2,040 tests with 13 skips plus all 12 interactive tests. Checked browser export in source, the JavaScript bundle used by Nix and compiled builds. Ran macOS and Linux ARM64 builds plus x64 under emulation, and an ARM-to-Intel bytecode build. Windows will run in pinned CI. Code Hygiene reported no findings in changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Native Bun 1.5 builds use AOT with trimming. A build flag keeps the source-only browser compiler out of packaged exports. On macOS ARM64 this took an AOT binary from 156.1 MB to 87.6 MB, then trimming reduced it to 82.9 MB. The npm package measured 37.0 MB. Listing 100 tasks took 19.1 ms with the prepared build and 32.6 ms with 1.5 bytecode across 25 runs per build. Stable version and digest updates remain separate.
<!-- SECTION:FINAL_SUMMARY:END -->
