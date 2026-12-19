---
id: BACK-1093
title: Make the release signing keychain visible to macOS
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T06:21:41Z'
updated_date: '2026-12-19T06:23:36Z'
field_updated_at:
  status: '2026-12-19T06:23:36.741Z'
  content: '2026-12-19T06:23:36.741Z'
labels: []
dependencies: []
references:
  - scripts/sign-macos.sh
modified_files:
  - scripts/sign-macos.sh
ordinal: 671000
workflow_history:
  - at: '2026-12-19T06:21:43Z'
    status: To Do
  - at: '2026-12-19T06:21:53Z'
    from: To Do
    status: In Progress
  - at: '2026-12-19T06:23:36Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Both 2.0.0 Mac jobs imported a valid Developer ID, but codesign could not find the identity. The release must keep Apple signing and notarization mandatory.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The disposable signing keychain is searchable while signing and removed on exit without losing existing entries.
- [x] #2 The script still selects one Developer ID and requires strict signature verification and Apple acceptance.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Register the temporary signing keychain in the user search list and keep the existing entries.
2. Select the imported Developer ID by fingerprint and keep the strict verification and notarization checks.
3. Exercise lookup, signing, failure handling and cleanup with a disposable keychain. Check the actual release on both Mac runners.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2.0.0 jobs 155676890627 and 155676890649 imported the certificate but codesign could not resolve the identity. Default lookup of a disposable test identity failed until its keychain was registered. A local script check signed a small Mach-O executable, verified it with codesign --strict, compared the submitted ZIP with the signed executable and tested simulated accepted and rejected notary responses. Both paths restored the original search list and removed the temporary files. bash -n, plutil, bun run check and codehygiene passed. No TypeScript or public behavior changed. The actual Apple service runs on the release tag.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Make the temporary keychain searchable while signing by the validated Developer ID fingerprint. Keep the existing signature checks, notarization requirement and cleanup. Live verification follows on the two macOS release runners.
<!-- SECTION:FINAL_SUMMARY:END -->
