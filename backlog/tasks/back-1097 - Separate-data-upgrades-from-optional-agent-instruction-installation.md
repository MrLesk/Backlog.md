---
id: BACK-1097
title: Separate data upgrades from optional agent instruction installation
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T19:21:34Z'
updated_date: '2026-12-20T19:39:46Z'
field_updated_at:
  status: '2026-12-20T19:39:46.123Z'
  content: '2026-12-20T19:39:46.123Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1348
  - src/agent-instructions.ts
  - src/core/upgrade-v1.ts
  - src/cli.ts
  - src/core/init.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - MIGRATING-TO-2.0.md
  - README.md
  - scripts/build.ts
  - scripts/smoke-compiled-build.ts
  - src/agent-instructions.ts
  - src/cli.ts
  - src/constants/index.ts
  - src/core/init.ts
  - src/core/upgrade-v1.ts
  - src/file-system/operations.ts
  - src/guidelines/human-instructions/overview.md
  - src/server/index.ts
  - src/test/agent-instructions.test.ts
  - src/test/cli-browser-port.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/cli-upgrade-v1.test.ts
  - src/test/tui-agent-instructions-refresh-pty.test.ts
  - src/test/workspace-list.test.ts
  - src/types/index.ts
  - src/ui/loading.ts
  - src/ui/startup.ts
  - src/ui/tui.ts
type: bug
ordinal: 675000
workflow_history:
  - at: '2026-12-20T19:21:36Z'
    status: In Progress
  - at: '2026-12-20T19:39:46Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A project must be able to remove Backlog guidance without a command reinstalling it. Existing projects still need current guidance at data upgrades and when opening the UI. A separate data version keeps the one-time migration independent of CLI releases and agent preferences.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Store v2.0.2 as the project data version after a completed upgrade or initialization, independent of CLI releases. Preserve prior completed migrations, future data versions and retry behavior.
- [x] #2 Data upgrades and actual terminal or browser UI entry update only existing obsolete Backlog sections in AGENTS.md or CLAUDE.md. Preserve current and newer content, other rules and missing files or sections.
- [x] #3 Init asks before installing a missing AGENTS.md section, warns when skipped and updates obsolete sections using the same refresh logic.
- [x] #4 Verify and document the migration, normal commands, interactive entry points and unattended init behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Trace data migrations and actual UI entry points. 2. Add regression coverage and use one refresh function with a separate installation choice. 3. Check real upgrades and CLI, terminal and web behavior, then update upgrade guidance and verify the release.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified upgrades from published 1.57.4, 2.0.0 and 2.0.1 in disposable projects. Tested both config locations, retry after a broken document, completed archives, numeric and newer markers, ten simultaneous creates, scripted install and skip, interactive yes and no, terminal screens, exports and browser startup. The compiled Mac build reproduced HTML in the guides and instruction files. The release check now exercises the packaged Markdown.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog records v2.0.2 in project config. Successful data upgrades, UI startup and init refresh only outdated sections. Init alone can install a missing section. Scripted init installs by default and supports --no-agent-instructions. The native build preserves Markdown and corrects exact generated HTML while keeping custom content. Verified the full test suite, interactive checks, types, Biome and compiled smoke test.
<!-- SECTION:FINAL_SUMMARY:END -->
