---
id: BACK-1096
title: Resume npm launcher publication after interrupted platform uploads
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T19:04:18Z'
updated_date: '2026-12-20T19:07:57Z'
field_updated_at:
  status: '2026-12-20T19:07:57.800Z'
  content: '2026-12-20T19:07:57.800Z'
labels: []
dependencies: []
references:
  - .github/workflows/release.yml
  - https://github.com/MrLesk/Backlog.md/actions/runs/50666205767
modified_files:
  - .github/workflows/release.yml
type: bug
ordinal: 674000
workflow_history:
  - at: '2026-12-20T19:04:19Z'
    status: In Progress
  - at: '2026-12-20T19:07:57Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
During the 2.0.1 release, an artifact download failed and GitHub cancelled other publishing jobs after npm accepted their uploads. Repeating those uploads would fail because the versions already exist. The launcher must still reach users with the exact binaries from the published release.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Support finishing the launcher for a verified public release without rebuilding, retagging or publishing the platform packages again.
- [x] #2 Require the matching release commit and the existing platform and install checks. Keep ordinary releases tied to the prepared tag.
- [x] #3 Let other platform publishes finish when one fails, and avoid the concurrent artifact download that failed during publication.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Confirm which uploads succeeded and retry only missing jobs. 2. Add a recovery option to the existing release workflow for the verified release. 3. Check both paths and refusal cases, run CI, and use the recovery path to finish 2.0.1.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The download action failed while parsing the job context. Three uploads were cancelled just after npm accepted them. Retried only the three missing platforms. GitHub still skipped the verification job on its own retry. All six platform files from npm matched their GitHub release checksums and commit. Tested both source checks and refusal paths with the actual scripts, the registry metadata check against all six published packages, and a dry run of the launcher package. Actionlint, shell syntax, types, Biome and 15 launcher tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The release workflow can finish the launcher from main for the latest public tag after matching its commit and every platform package. It checks out that exact commit to package the launcher. Platform jobs finish independently, and downloads finish before npm setup. Both paths retain platform and installation checks.
<!-- SECTION:FINAL_SUMMARY:END -->
