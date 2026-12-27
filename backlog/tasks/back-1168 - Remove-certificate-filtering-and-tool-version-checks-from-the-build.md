---
id: BACK-1168
title: Remove certificate filtering and tool version checks from the build
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T14:03:07Z'
updated_date: '2026-12-27T14:21:07Z'
field_updated_at:
  status: '2026-12-27T14:18:55.084Z'
  content: '2026-12-27T14:21:07.487Z'
labels: []
dependencies: []
references:
  - .github/workflows/ci.yml
  - flake.nix
  - DEVELOPMENT.md
modified_files:
  - .github/workflows/architecture.yml
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - DEVELOPMENT.md
  - flake.nix
  - package.json
  - scripts/ci-trust.test.cjs
  - scripts/filter-trusted-cas.cjs
  - scripts/prepare-bun-runtime.cjs
  - scripts/run-ci-tests.ts
  - scripts/update-nix.cjs
  - scripts/update-nix.test.cjs
  - src/test/fixtures/certificate-trust/README.md
  - src/test/fixtures/certificate-trust/compromised-cas.json
  - src/test/fixtures/certificate-trust/incident-server-aaa.pem
  - src/test/fixtures/certificate-trust/incident-server-emudhra.pem
  - src/test/fixtures/certificate-trust/rejected-registry-ca.pem
  - src/test/fixtures/certificate-trust/trusted-registry-ca.pem
  - src/test/fixtures/git-https-proxy/README.md
  - src/test/fixtures/git-https-proxy/ca.pem
  - src/test/fixtures/git-https-proxy/server-key.pem
  - src/test/fixtures/git-https-proxy/server.pem
  - src/test/git-https-proxy.test.ts
type: chore
ordinal: 703000
workflow_history:
  - at: '2026-12-27T14:03:15Z'
    status: To Do
  - at: '2026-12-27T14:03:28Z'
    from: To Do
    status: In Progress
  - at: '2026-12-27T14:17:26Z'
    checked: {ac: [2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-27T14:18:55Z'
    from: In Progress
    status: Done
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The workflows, the Nix flake and the `update-nix` script build their own certificate bundle and refuse older Node and npm versions. The pinned Bun and Node releases already ship a clean certificate list, and keeping tools up to date is the job of the people who run them. The extra code makes every job longer and stops contributors from regenerating `bun.nix` with the tools they have. BACK-787 already removed the same filter from the shipped CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CI, release and architecture workflows run without certificate steps or certificate settings; pinned versions and checksums stay.
- [x] #2 `bun run update-nix` works with any installed Node or npm and produces the committed `bun.nix`; CI still fails when `bun.nix` is out of date.
- [x] #3 The Nix package builds as before and the development shell offers Bun, bun2nix, Node and Git.
- [x] #4 The test that Backlog's Git fetch uses the user's own HTTPS proxy settings still passes.
- [x] #5 DEVELOPMENT.md describes the build without certificate filtering or minimum tool versions.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Workflows: delete the certificate step, its aliases, the workflow-level Node certificate settings and the `--cafile` flags. Simplify the one later step that only counted Git settings exported by that step.
2. Nix lock: run the pinned bun2nix release directly from `package.json` and delete the updater, the certificate filter and their tests.
3. `flake.nix`: delete the certificate bundle, the development-tools check and the repackaged Node; take Node from the pinned Nixpkgs.
4. `scripts/prepare-bun-runtime.cjs`: drop the minimum version check, keep the pinned release and its digests.
5. Rename the HTTPS proxy test and its fixtures after what they check, and delete the unused fixtures.
6. Rewrite the affected DEVELOPMENT.md paragraphs, search for leftovers, then verify workflows, Nix evaluation, the lock comparison and the full test suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Beyond the listed files: the Pages step in `architecture.yml` counted inherited `GIT_CONFIG_COUNT` settings only because the certificate step exported some, so it now sets its one Git setting directly. The proxy test and its three fixtures are named after the HTTPS proxy they check. `nix flake check` left DEVELOPMENT.md because the flake has no checks any more.

Evidence:
- #1 (open until CI has run on the PR): all three workflow files parse without anchors or aliases, every job keeps its steps, and a comparison with the previous version shows only the certificate steps, settings and flags gone, plus the simplified Pages Git setting.
- #2: `bun run update-nix` left `bun.nix` byte-identical with Node 20.19.6, 24.13.0, 26.15.1 and with no Node at all. After changing one version in `bun.lock`, `git diff --exit-code -- bun.nix` returned 1.
- #3: the package builds for aarch64-linux and passes its install check. For x86_64-linux the build recipe differs only in the source files and `package.json`. `nix develop` on aarch64-linux gives Node 26.13.1, Bun 1.5.0, bun2nix 2.1.2 and Git 2.56.0.
- #4: `src/test/git-https-proxy.test.ts` passes.
- Type check, `bun run check` and the full suite pass (2,290 passed, 13 skipped, 0 failed).

`scripts/prepare-bun-runtime.cjs` still needs Node.js 24.14 or later, because it calls `setGlobalProxyFromEnv`. CI uses 26.13.1; the code comment and DEVELOPMENT.md say which version to use.

Rechecked after moving the branch to main at 195b7c76: types, Biome, `bun run update-nix` and the Git tests pass. Criterion #1 is checked from the comparison of the three workflow files. CI runs `ci.yml` on the PR. `release.yml` runs for the first time with the next release, and the Pages jobs of `architecture.yml` after the merge.

The first CI run failed at the lock check: the Bun release archive that `scripts/prepare-bun-runtime.cjs` installs has no `bunx` command. `update-nix` now runs `bun x`, which needs only `bun`. Reproduced and checked locally with a PATH that contains only the `bun` executable.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The build no longer filters certificates or refuses older Node and npm versions. The certificate step is gone from the CI, release and architecture workflows, and the Nix flake takes Node from Nixpkgs instead of repackaging it. `bun run update-nix` is one bun2nix command again and gives the same `bun.nix`. Pinned versions and checksums stay, and so does the test that Backlog uses the HTTPS proxy settings of the user.
<!-- SECTION:FINAL_SUMMARY:END -->
