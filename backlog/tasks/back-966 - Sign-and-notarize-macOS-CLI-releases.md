---
id: BACK-966
title: Sign and notarize macOS CLI releases
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T18:08:30Z'
updated_date: '2026-12-13T18:58:07Z'
field_updated_at:
  status: '2026-12-13T18:58:07.762Z'
  content: '2026-12-13T18:58:07.762Z'
labels: []
dependencies: []
references:
  - .github/workflows/release.yml
  - https://github.com/MrLesk/Backlog.md/issues/1323
  - DEVELOPMENT.md
  - scripts/sign-macos.sh
  - scripts/macos-entitlements.plist
modified_files:
  - scripts/macos-entitlements.plist
  - scripts/sign-macos.sh
  - .github/workflows/release.yml
  - DEVELOPMENT.md
type: chore
ordinal: 546000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A macOS user reported the Apple Silicon CLI failing on launch after npm installation (#1323). The release builds currently keep the signature that Bun generates. Both existing Mac targets need Apple to verify the publisher and the code before distribution.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only the macOS release builds for Apple Silicon and Intel use Developer ID Application signing and Apple notarization.
- [x] #2 Before upload each signed CLI passes signature verification and a launch check, and only an Accepted notarization can proceed to npm and GitHub.
- [x] #3 Maintainers can set up Apple credentials without committing secrets. Regular CI and other platforms need no Apple credentials.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Sign the Apple Silicon and Intel CLIs on matching native GitHub runners after tag verification and before artifact upload. Only publishing Mac builds use the tag-restricted macos-signing environment.
2. Use a disposable keychain, hardened runtime and secure timestamp. Enable Bun JIT. Verify the signature and require an Accepted result for a ZIP of the exact executable. Remove temporary credentials on exit.
3. Run the existing compiled smoke test on both signed binaries. Current CI skips the native ARM64 launch, so an intact package that fails to start (issue #1323) could be published. Document Apple setup and verify with local release builds and repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Both Bun 1.4.4 release builds launch locally. The initial ARM64 signature was ad hoc, and strict verification of the Intel signature failed after compilation. Replacing both with local hardened signatures permitting JIT made the compiled smoke checks pass.

Tested the signing flow on macOS with Bun 1.4.4. A temporary local identity exercised keychain import, signature replacement, strict verification and cleanup. The ZIP contained just the signed executable. Simulated Apple responses verified the acceptance gate. Each missing secret blocked signing. The test binary stayed byte-identical after npm packing and unpacking. ShellCheck and plutil passed. The release workflow parsed with no new actionlint diagnostics. Existing parallel steps are unsupported by actionlint. The compiled smoke checks passed on Apple Silicon and on Intel under Rosetta after unpacking. A simulated notary service error blocked upload. Biome, 18 launcher and resolution tests, and the codehygiene review passed. No TypeScript changed. The macos-signing environment allows only v*.*.* tags. Live Developer ID verification requires Apple credentials.

Developer ID signing and strict verification succeeded for both targets. The native ARM64 smoke check passed. A first Intel launch under Rosetta failed the existing 8 second limit. A fresh signature took 14.44 seconds to translate, then 0.08 seconds to start. The full Intel smoke test passed after translation. Use macos-26-intel for the Intel release job to test natively and preserve the time limit.

All five secrets are configured in the macos-signing environment for v*.*.* tags. Ran the release script for both Bun targets with the real Developer ID and team key. Apple returned Accepted for each with zero issues. Each ticket matched its executable. Strict online signature verification and the compiled CLI smoke checks passed on Apple Silicon and under Rosetta after translation. Each local GitHub asset and its unpacked npm binary were byte-identical. Both private test submissions used local builds. No release was published.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Apple Silicon and Intel release jobs now sign the CLI and require Apple acceptance and a successful launch before uploading the same executable for npm and GitHub. Both local builds passed live notarization. The first release after merge will run the protected jobs on native GitHub runners.
<!-- SECTION:FINAL_SUMMARY:END -->
