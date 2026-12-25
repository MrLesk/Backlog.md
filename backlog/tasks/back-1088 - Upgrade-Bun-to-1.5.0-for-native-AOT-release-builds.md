---
id: BACK-1088
title: Upgrade Bun to 1.5.0 for native AOT release builds
status: Done
assignee:
  - '@claude'
created_date: '2026-12-19T00:13:46Z'
updated_date: '2026-12-19T04:47:09Z'
field_updated_at:
  status: '2026-12-19T04:47:09.027Z'
  assignee: '2026-12-19T00:22:55.779Z'
  content: '2026-12-19T04:47:09.027Z'
labels: []
dependencies: []
references:
  - scripts/prepare-bun-runtime.cjs
  - .github/workflows/release.yml
  - .github/workflows/ci.yml
  - flake.nix
modified_files:
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - .github/workflows/architecture.yml
  - scripts/prepare-bun-runtime.cjs
  - flake.nix
  - package.json
  - bun.lock
  - bun.nix
  - scripts/build.ts
  - DEVELOPMENT.md
priority: high
ordinal: 666000
workflow_history:
  - at: '2026-12-19T00:13:48Z'
    status: To Do
  - at: '2026-12-19T00:22:55Z'
    from: To Do
    status: In Progress
  - at: '2026-12-19T00:36:14Z'
    checked: {ac: [1, 2, 3, 5], dod: [1, 2, 3]}
  - at: '2026-12-19T04:47:09Z'
    from: In Progress
    status: Done
    checked: {ac: [4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bun 1.5.0 was released on 2026-12-18. BACK-1081 prepared native Bun 1.5 builds: ahead-of-time compilation (AOT) with trimming on a matching host, and a build flag that keeps the source-only browser compiler out of the executable. On macOS ARM64 with Bun 1.5.0, the executable is 155.8 MB as an untrimmed bytecode build and 80.8 MB with AOT and trimming; Backlog 1.57.4, built with Bun 1.4.4, is 106.8 MB. BACK-1081 measured listing 100 tasks at 19.1 ms with AOT against 32.6 ms with bytecode. CI, release, the architecture workflow and Nix still pin the verified Bun 1.4.4 runtime, so release executables are still 1.4 bytecode builds. Alex asked on 2026-12-19 that Backlog trim its executables and that CI build them the same way as the release. AOT cannot cross-compile, so cross-target builds stay on bytecode; trimming there removes only the embedded Bun command line, which the Backlog executable does not use. BACK-789 is the previous runtime upgrade and shows every place the runtime is pinned.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every Bun 1.4.4 pin uses the official 1.5.0 release: CI, release and architecture workflows, the checksum-verified downloader, the Nix runtime, the Bun type definitions and the Tailwind Bun peer, with bun.lock and bun.nix in sync
- [x] #2 Every Bun 1.5 executable is trimmed: matching-host builds use AOT and cross-target builds use bytecode, and both pass the compiled smoke check of the packaged CLI, static export and live browser
- [x] #3 Type checks, Biome and the full test suite pass on Bun 1.5.0
- [x] #4 CI on the pull request builds every native target with AOT and trimming, and passes on every platform and the Nix package
- [x] #5 DEVELOPMENT.md names the Bun version that CI, release and Nix use, and which builds use AOT and trimming
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Confirm the official bun-v1.5.0 digests from the GitHub asset digests and SHASUMS256.txt, then move every 1.4.4 pin to 1.5.0: BUN_VERSION in the CI, release and architecture workflows, the downloader version and six digests, and the Nix runtime version with its three SRI hashes. The AVX2 Nix control stays at 1.3.13.
2. Update @types/bun to 1.5.0 and refresh bun.lock for @types/bun, bun-types, and the existing Tailwind Bun peer with its @oven/bun-* packages, keeping lock format 1. Write the matching bun.nix entries from bun.lock, because update-nix needs Node 26.12.1; CI's bun2nix lock step regenerates and compares it.
3. In scripts/build.ts, trim every Bun 1.5 executable: AOT on a matching host, bytecode for cross targets. Print one line naming the target and chosen mode so CI logs prove it.
4. Update DEVELOPMENT.md with the Bun version used by CI, release and Nix, and which builds use AOT, bytecode and trimming, and why.
5. Verify types, Biome and the CI test runner on Bun 1.5.0; a host AOT build against a bytecode build with sizes; the compiled smoke and two interactive TUI tests; and a darwin-x64 cross-target bytecode trimmed build smoke-checked under Rosetta.
6. Run codehygiene, review against the criteria, record evidence, commit and push the task branch.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Runtime pins: the GitHub asset digests and SHASUMS256.txt of bun-v1.5.0 agree for all six archives. The downloader uses them, and the three Nix SRI hashes are the same digests in base64 (the conversion reproduces the old 1.4.4 value). The AVX2 Nix control stays at 1.3.13. bun-v1.5.0 is 847 commits ahead of bun-v1.4.4 and 0 behind, so it keeps the 1.4.4 Brotli and eMudhra fixes.

Lock: package.json moves @types/bun to 1.5.0, and `bun update bun` refreshed the existing Tailwind Bun peer and its 12 @oven packages without touching package.json. The lock stays format 1 and changes 16 lines. All 15 integrity values match npm's 1.5.0 dist.integrity. A frozen isolated install passes on Bun 1.5.0. A fresh Bun 1.5 resolution drops the bun peer entirely, so the existing entry was updated in place.

bun.nix was written from bun.lock because update-nix needs Node 26.12.1 and this Mac has Node 24.13.0. 15 entries changed key, URL and sha512. A scripted mirror check found 323 npm entries in bun.lock and 323 fetchurl entries in bun.nix, with the same keys, URLs and hashes, in sorted order. CI's "Verify bun2nix dependency lock" step regenerates bun.nix and fails on any difference.

Build rule (scripts/build.ts): every Bun 1.5 executable is trimmed. Matching-host builds use AOT and cross-target builds use bytecode. Bun older than 1.5 still builds bytecode without trimming. Bun.build prints nothing about the mode, so the script prints `Built <file> for <target> with AOT|bytecode, trimmed|untrimmed` for CI evidence. Without AOT, trimming removes only the embedded bun command line (Bun docs and bun-types). With BUN_BE_BUN=1, both trimmed builds report that the command line is missing, and the untrimmed bytecode build still runs `bun build`. Backlog never uses it: groma-plugin finds bun with Bun.which and never treats process.execPath as bun in a standalone executable.

Sizes on macOS ARM64: AOT trimmed 80,796,514 bytes (80.8 MB), bytecode trimmed 87.8 MB, bytecode untrimmed 155.8 MB. A darwin-x64 cross build from ARM64 is 94.7 MB trimmed and 166.9 MB untrimmed.

Verification on Bun 1.5.0: check:types (530 files) and Biome (393 files) pass. scripts/run-ci-tests.ts --profile=full --parallel=2 --isolate --timeout=10000 --max-concurrency=2 with the bundled test CLI passes 1,754 tests and skips 13 across 101 files, and the serial DOM pass passes 294 across 19 files, with 0 failures. Node build-tool tests: ci-trust passes 3 of 3 and update-nix passes 1 of 4. The 3 failures are the known Node 24 rejection ("Use patched Node.js 26.12.1 or later"); CI uses Node 26.13.1. `bun run build` builds AOT trimmed and passes the compiled smoke check. A CI-style build (target bun-darwin-arm64 with the digest-verified official runtime as BACKLOG_BUILD_EXECUTABLE_PATH) builds AOT trimmed and passes the smoke check and the two compiled-binary TUI tests (6 pass). A darwin-x64 cross build with the digest-verified official x64 runtime builds bytecode trimmed and passes the smoke check under Rosetta. Code Hygiene reports no findings.

Not verified locally: Nix (not installed here), Linux and Windows targets, and an update-nix regeneration. PR CI covers them for AC #4.

Release signing check: the CI-style AOT trimmed build, ad-hoc signed with the release codesign flags (hardened runtime, md.backlog.cli identifier, scripts/macos-entitlements.plist), passes `codesign --verify --strict` and the compiled smoke check. Developer ID signing and notarization run only in the release workflow.

PR #1347 CI run 50419895258 on 20d909a9 passed all 14 checks. The six compile-and-smoke-test jobs each logged `Built backlog-test for <target> with AOT, trimmed` (bun-linux-x64, bun-linux-arm64, bun-darwin-x64, bun-darwin-arm64, bun-windows-x64, bun-windows-arm64) and passed the smoke and TUI checks. "Verify bun2nix dependency lock" passed, so the hand-written bun.nix matches bun.lock; nix-package built and smoke-tested the Nix package. lint-and-unit-test passed on Linux, macOS and Windows. Codex found no issues. Merged as 57b5a357.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved the CI, release and architecture workflows, the checksum-verified downloader, the Nix runtime, the Bun types and the Tailwind Bun peer from Bun 1.4.4 to the official 1.5.0 release, with bun.lock and bun.nix in sync. Every Bun 1.5 executable is now trimmed: matching-host builds use AOT and cross-target builds use bytecode, and the build prints its mode. On macOS ARM64 the AOT trimmed executable is 80.8 MB, against 155.8 MB as untrimmed bytecode and 106.8 MB for 1.57.4; a darwin-x64 cross build drops from 166.9 MB to 94.7 MB. Types, Biome, the full test suite and the smoke checks pass, and PR CI built all six native targets with AOT and trimming and passed on every platform and the Nix package. Developer ID signing and notarization run only in the release workflow, so the first release is their first CI run.
<!-- SECTION:FINAL_SUMMARY:END -->
