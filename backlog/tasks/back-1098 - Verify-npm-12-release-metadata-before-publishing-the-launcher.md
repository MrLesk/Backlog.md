---
id: BACK-1098
title: Verify npm 12 release metadata before publishing the launcher
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T19:53:40Z'
updated_date: '2026-12-20T19:55:13Z'
field_updated_at:
  status: '2026-12-20T19:55:13.024Z'
  content: '2026-12-20T19:55:13.024Z'
labels: []
dependencies: []
references:
  - .github/workflows/release.yml
  - https://github.com/MrLesk/Backlog.md/actions/runs/50671372415
modified_files:
  - .github/workflows/release.yml
type: bug
ordinal: 676000
workflow_history:
  - at: '2026-12-20T19:53:43Z'
    status: In Progress
  - at: '2026-12-20T19:55:13Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
During the 2.0.2 release, npm accepted all six platform uploads. The workflow treated the version lookup as an object, but npm 12 returned an array. The check rejected the first package before comparing the commit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only accept one matching version and Git commit in the metadata returned by the release runner.
- [x] #2 Reject missing, ambiguous or mismatched metadata and verify the existing 2.0.2 packages before resuming the launcher.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce with the pinned npm version. Fix the metadata check, validate the hosted packages and refusal cases, then resume only launcher publication.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the array result with Node 26.13.1 and npm 12.2.3. Tested the workflow against the registry on npm 11.21.3 and 12.2.3. Checked all six tarball integrity values and matched the binary hashes to GitHub. Refused missing fields, wrong commits, wrong versions and empty or multiple results.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The release check accepts exactly one matching version and commit in the npm response. Actionlint, the workflow trust tests, shell checks, Biome, metadata refusal cases and the launcher's dry run passed. No application source or tag changed.
<!-- SECTION:FINAL_SUMMARY:END -->
