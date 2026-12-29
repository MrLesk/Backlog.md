---
id: BACK-1177
title: Add JSON output to config get and config list
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T22:26:11Z'
updated_date: '2026-12-28T22:44:44Z'
field_updated_at:
  status: '2026-12-28T22:44:44.488Z'
  content: '2026-12-28T22:44:44.489Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1364
  - src/core/config-schema.ts
  - src/formatters/json-output.ts
modified_files:
  - src/test/config-commands.test.ts
  - src/core/config-schema.ts
  - src/formatters/json-output.ts
  - src/cli.ts
  - src/test/core-state-machines.test.ts
  - src/test/cli-json-output.test.ts
  - CLI-INSTRUCTIONS.md
  - src/guidelines/cli-instructions/overview.md
  - ADVANCED-CONFIG.md
  - README.md
type: enhancement
ordinal: 711000
workflow_history:
  - at: '2026-12-28T22:26:15Z'
    status: To Do
  - at: '2026-12-28T22:26:29Z'
    from: To Do
    status: In Progress
  - at: '2026-12-28T22:44:44Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Scripts need to read one setting or the complete list without parsing human-facing labels, placeholders or comma-separated values.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 config get <key> --json returns the requested key and its typed value. config list --json returns the CLI-visible settings using the same schema version and values.
- [x] #2 Keep the existing text format and lookup rules, including defaults and milestone IDs. Invalid keys fail without mixing diagnostics into JSON output.
- [x] #3 Command help and shipped guides explain the JSON results for both reads.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the existing configuration read rules for one value and for the list. Keep the text output intact and use the shared JSON version and printer.
2. Add CLI coverage for native types, defaults, milestone IDs and rejected keys. Document the two read commands in CLI help and the shipped guides.
3. Check types, lint, focused tests and a compiled CLI in a temporary project. Compare text with the previous version and review the diff.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completed shipped docs, strengthened config JSON CLI assertions, ran check:types, check, focused tests, compiled build, plain-text parity against main f9a09bbf, and codehygiene (zero squiggles in touched code).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added --json output to backlog config get <key> and backlog config list using schemaVersion 3 (kinds config-value and config-list) with native JSON types and CLI-visible settings only (omitting browserHostname and onStatusChange). Kept existing plain-text formatting and lookup rules unchanged, updated CLI help and shipped docs, and verified type checks, Biome, 71 focused tests, compiled binary build, plain-text parity against main, and codehygiene.
<!-- SECTION:FINAL_SUMMARY:END -->
