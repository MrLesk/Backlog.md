---
id: BACK-1086
title: Publish the Backlog snapshot alongside the Groma map
status: Done
assignee:
  - '@codex'
created_date: '2026-12-18T23:08:21Z'
updated_date: '2026-12-18T23:10:04Z'
field_updated_at:
  content: '2026-12-18T23:10:04.088Z'
  status: '2026-12-18T23:10:04.088Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/pull/1343
modified_files:
  - .github/workflows/architecture.yml
type: bug
ordinal: 665000
workflow_history:
  - at: '2026-12-18T23:08:23Z'
    status: In Progress
  - at: '2026-12-18T23:10:04Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The release workflow uploads two copies of the shared Pages site with the default github-pages artifact name in one workflow run. The second upload conflicts. A late export can also replace newer work or create the shared branch before the map publisher has initialized it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each publisher uploads and deploys a distinct Pages artifact in the main workflow.
- [x] #2 A stale Backlog export or an uninitialized preview branch stays untouched.
- [x] #3 Storing the current export replaces only the backlog directory and keeps the map and pull request previews.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Check the pinned actions and current Pages branch. Give the Backlog upload and deployment their own name and check the branch before storing. Exercise the workflow against temporary Git repositories, run the workflow checks and verify GitHub Pages after merging.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The pinned map publisher and the Backlog job both used github-pages. Exercised the workflow script against temporary Git remotes. The original job wrote stale snapshots and created the branch before Groma. The updated job skipped both cases. Current and unchanged exports kept the ownership marker, architecture map and PR preview, and omitted Git metadata from the site.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use a separate backlog-pages upload and deployment for the read-only board. Check main and the Groma-owned Pages branch before writing. Nine local publication checks, three workflow trust tests, type checking and Biome passed. The main push runs the live deployment.
<!-- SECTION:FINAL_SUMMARY:END -->
