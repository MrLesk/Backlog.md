---
id: BACK-1094
title: Test macOS signing in CI before release
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T06:41:42Z'
updated_date: '2026-12-19T06:45:48Z'
field_updated_at:
  content: '2026-12-19T06:45:48.654Z'
  status: '2026-12-19T06:45:48.654Z'
labels: []
dependencies: []
references:
  - scripts/sign-macos.sh
  - .github/workflows/ci.yml
modified_files:
  - scripts/smoke-macos-signing.sh
  - .github/workflows/ci.yml
ordinal: 672000
workflow_history:
  - at: '2026-12-19T06:41:43Z'
    status: In Progress
  - at: '2026-12-19T06:45:48Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The macOS release failed because codesign could not resolve the imported signing identity. Ordinary CI did not exercise the keychain step. Maintainers need to catch this before publishing a release.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 macOS CI signs and runs a copy of the compiled CLI with a disposable identity and no Apple credentials.
- [x] #2 The check catches a missing signing keychain and verifies the user keychain list is restored.
- [x] #3 The real release still requires a valid Developer ID, timestamp and Apple notarization.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise the existing release script on the build runner. Use local certificate and Apple service fixtures only in the CI test. Compare the previous faulty script with the fix, then check the signed executable and cleanup.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The check failed on the pre-fix signer from edbcbb53 and passed on 2da01766 using a compiled Backlog binary. Verified the certificate on the signed copy, its launch, the submission ZIP, the original binary hash and the keychain search list after the run. Both Intel and Apple Silicon jobs use this step. The three CI trust tests and bun run check passed. No TypeScript changed. Apple accepted both real release builds in workflow 50454446881.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The macOS build now exercises the release signing script with a disposable identity. The test runs offline, leaving the Apple credentials and the actual notarization check in the release workflow.
<!-- SECTION:FINAL_SUMMARY:END -->
