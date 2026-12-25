---
id: BACK-1099
title: Strengthen Bun 1.5 checks for local development and release builds
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T20:48:17Z'
updated_date: '2026-12-20T20:56:06Z'
field_updated_at:
  status: '2026-12-20T20:56:06.801Z'
  content: '2026-12-20T20:56:06.801Z'
labels: []
dependencies: []
references:
  - src/test/content-identity.test.ts
  - package.json
  - .github/workflows/release.yml
  - scripts/smoke-compiled-build.ts
documentation:
  - https://bun.com/blog/bun-v1.5
modified_files:
  - package.json
  - src/test/content-identity.test.ts
  - .github/workflows/release.yml
  - scripts/smoke-compiled-build.ts
  - DEVELOPMENT.md
type: chore
ordinal: 677000
workflow_history:
  - at: '2026-12-20T20:48:19Z'
    status: To Do
  - at: '2026-12-20T20:48:31Z'
    from: To Do
    status: In Progress
  - at: '2026-12-20T20:56:06Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bun 1.5 changed when asynchronous assertions finish. Three document identity assertions can run out of order, and our existing checks missed them. Developers also repeat full type checks, the release installs dependencies differently from CI, and packaging checks can pass without running the browser JavaScript.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Await the blank and ambiguous document checks. Catch new unawaited assertions in the normal read-only checks alongside Biome.
- [x] #2 Provide a documented incremental type check for local work while CI continues to check the full project.
- [x] #3 Install the frozen dependencies with the same isolated layout in CI and release builds.
- [x] #4 Use WebKit on macOS to confirm the edited task actually renders in the packaged live and exported browser pages, keeping the existing cross-platform checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the three missing awaits with Bun lint, fix the assertions and include read-only Bun errors in the existing Biome check.
2. Keep the current full type check in CI. Add an incremental local command and document both.
3. Use the same frozen, isolated install for release as in CI. Retain the current AOT and trimming settings.
4. Extend the packaged smoke check on macOS using the existing task, WebKit and the live and exported task pages. Verify a broken browser script is detected.
5. Run the relevant local checks, review the diff, and verify all native builds in CI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, Bun 1.5.0 lint reported exactly three bun:test/valid-expect errors in content-identity.test.ts at lines 103, 114 and 115.

Verified on macOS ARM64, Bun 1.5.0. The normal check rejected all three unawaited assertions before the fix. After the fix, Bun lint and Biome passed, as did full types, two incremental checks (115 ms then 8 ms), and all 13 content identity tests. Git ignores the incremental file. CI and release use the same frozen isolated install. The trust and Nix tests passed with Node 26.13.1 and npm 12.2.3. The compiled v2.0.2 CLI passed with both pages rendered. Emptying the exported JavaScript in a temporary project passed the former check and failed the new one. Code hygiene reported no findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The standard check now catches unawaited Bun assertions alongside Biome. Local development can opt into incremental type checks while CI keeps a full check. Release installs match CI. On macOS, the packaged smoke check now proves the live and exported task pages render the edited title. The other platforms retain their existing HTTP and file checks.
<!-- SECTION:FINAL_SUMMARY:END -->
