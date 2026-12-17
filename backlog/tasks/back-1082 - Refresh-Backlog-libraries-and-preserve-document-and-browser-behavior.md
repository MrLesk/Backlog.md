---
id: BACK-1082
title: Refresh Backlog libraries and preserve document and browser behavior
status: Done
assignee:
  - '@codex'
created_date: '2026-12-17T06:48:57Z'
updated_date: '2026-12-17T07:20:41Z'
field_updated_at:
  status: '2026-12-17T07:20:41.389Z'
  content: '2026-12-17T07:20:41.389Z'
labels: []
dependencies: []
references:
  - package.json
  - src/markdown/frontmatter.ts
  - src/web/utils/mermaid.ts
modified_files:
  - biome.json
  - bun.lock
  - package.json
  - src/core/backlog.ts
  - src/core/config-schema.ts
  - src/core/statistics-loader.ts
  - src/core/task-flow.ts
  - src/core/task-identity-index.ts
  - src/ui/components/top-nav.ts
  - src/ui/views/milestones-view.ts
  - src/utils/browser-loading-state.ts
  - src/web/hooks/useProjectSearches.ts
  - bun.nix
  - src/web/utils/mermaid.ts
ordinal: 661000
workflow_history:
  - at: '2026-12-17T06:48:57Z'
    status: To Do
  - at: '2026-12-17T06:49:17Z'
    from: To Do
    status: In Progress
  - at: '2026-12-17T07:14:49Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-17T07:20:41Z'
    from: In Progress
    status: Done
    checked: {ac: [4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The release build uses older runtime and development libraries. Check their stable versions and upgrade where the existing CLI, Markdown and browser contracts can be preserved with reasonable changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Check each external library against the registry, update supported versions and explain any retained pins.
- [x] #2 Keep Markdown metadata and diagram rendering working through the upgraded dependencies.
- [x] #3 Keep the official Bun pin, existing dependency patches and reproducible Bun and Nix inputs in sync.
- [x] #4 Verify the updated checkout with local checks, packaging and platform CI.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Check stable npm versions, patches and release pins.
2. Test the diagram renderer and YAML upgrade with existing Markdown and browser behavior, updating only necessary call sites.
3. Refresh locked dependencies and Nix inputs, then verify the CLI, browser, tests and packaging.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked all 37 external npm declarations. Updated eight plus compatible indirect dependencies. Kept Bun and its types at 1.4.4. The jsdom versions from 31.1.0 through 31.3.0 need undici.interceptors.decompress, which is absent on 1.4.4. They worked on the 1.5 preview. Kept jsdom 31.0.1 until the runtime changes.

The js-yaml 5.6.0 trial failed an owned timestamp round-trip and no longer supplies the node listener used to preserve metadata. Updated the override to the latest 4.x patch, 4.3.3. Preserved the gray-matter and terminal patches. Regenerated bun.nix and verified identical regeneration, a frozen install and a clean bun audit.

The Mermaid 13 CDN entry tried to fetch diagram modules missing from the executable. Importing the package bundles them. Disabling the rotating palette restores sequence actor colors. Tested 11 diagrams in Chromium, toggled the theme on the open document, checked literal HTML labels and confirmed a malformed diagram does not prevent subsequent diagrams from rendering.

Local checks passed on macOS arm64 with the pinned Bun. Types, Biome, three trust checks, the compiled CLI smoke test, 1,752 non-DOM tests, 288 DOM tests and all 13 separately run interactive tests passed. Repeated the browser and packaging checks on the Bun 1.5 preview. Twelve paired Backlog and Groma shutdown cases left no processes or listening ports. Code review found no blocking issues. Platform CI follows the direct push.

All ten platform checks for 0db219bd passed, including tests on macOS, Linux and Windows, CLI builds and smoke tests on six targets, and Nix packaging. See https://github.com/MrLesk/Backlog.md/actions/runs/49999093690. The exported site also rendered all 11 diagrams in both themes from a nested static directory with external requests blocked, using both the pinned build and the 1.5 preview.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Updated eight Backlog libraries and their compatible indirect dependencies. Bundled Mermaid 13 for live and exported diagrams. Preserved Markdown metadata with js-yaml 4.3.3. Local tests and all platform checks passed. Recheck jsdom after changing the official Bun pin.
<!-- SECTION:FINAL_SUMMARY:END -->
