---
id: BACK-969
title: Remove circular imports in task lookup and the project switcher
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:20:34Z'
updated_date: '2026-12-13T21:26:31Z'
field_updated_at:
  status: '2026-12-13T21:26:31.465Z'
  content: '2026-12-13T21:26:31.465Z'
labels: []
dependencies: []
references:
  - src/utils/task-path.ts
  - src/utils/status.ts
  - src/core/assets.ts
  - src/ui/superproject-session.ts
modified_files:
  - src/utils/task-path.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/utils/status.ts
  - src/core/assets.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/superproject-session.ts
  - src/ui/app-shell.ts
type: chore
ordinal: 548000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The release review found a 14-file loop through task and status helpers and a second loop between the TUI shell and its launcher. Make the current project explicit when resolving work so a maintainer can trace the caller without booting another project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task lookup uses the selected project and keeps active, archived and duplicate identity rules intact.
- [x] #2 Status matching and asset validation keep their public results without importing the project runtime into the helpers.
- [x] #3 Switching projects in the TUI keeps the project hierarchy and counts. The shell and session no longer import one another.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Pass the caller's filesystem into path lookup, reuse configured status matching and import the asset error from its definition.
2. Keep the project picker with the existing workspace view model. The session launches the shell, which can read choices without importing the launcher.
3. Recheck the runtime import graph and run identity, status, editing, archive, asset and workspace tests. Exercise the switcher in a temporary workspace. Existing behavior tests cover the contracts, so no new internal API tests are needed.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The static TypeScript import scan went from two circular groups of 14 and 2 files to none. Type checking and Biome passed on a clean copy of main with these changes. All 161 tests in 10 focused suites and 11 interactive terminal tests passed. In the Orbit workspace, the picker showed the root and all seven descendants with their counts. Selecting Storefront opened three To Do, one In Progress and one Done task. Code Hygiene reported no findings on changed lines. The change leaves the public CLI and record formats intact.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task paths now use the current filesystem. Status helpers read the selected configuration and share the existing matcher. The asset validator imports its error directly. The workspace view model owns the project picker so the shell no longer imports the session that starts it. Verified by the import scan, 172 tests and a live terminal switch.
<!-- SECTION:FINAL_SUMMARY:END -->
