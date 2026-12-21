---
id: BACK-1104
title: Add JSON output to milestone list
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:45:29Z'
updated_date: '2026-12-21T19:54:32Z'
field_updated_at:
  status: '2026-12-21T19:54:32.755Z'
  assignee: '2026-12-21T19:45:54.314Z'
  content: '2026-12-21T19:54:32.755Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1355
  - commands
  - output-formats
modified_files:
  - src/test/cli-json-output.test.ts
  - src/formatters/json-output.ts
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
  - README.md
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/human-instructions/authoring.md
type: enhancement
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:45:31Z'
    status: To Do
  - at: '2026-12-21T19:45:54Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:54:32Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Scripts need to read milestone progress without parsing terminal text or calculating completion independently. Issue #1355 requests the same versioned output as other list commands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 milestone list --json returns a version 2 milestone-list with id, title, dueDate, total, doneCount, progress and isCompleted for current milestones.
- [x] #2 JSON respects milestone selection, order, and explicit paging, with the same option conflicts and page metadata as other JSON lists. Plain text and counts stay unchanged.
- [x] #3 CLI tests cover the supported output and users can find the format in help and documentation.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing milestone list command and version 2 JSON formatter. Use the same task groups, counts, completion rules, ordering and dates as plain output. Keep archived reads separate and confirm their fields before implementation.
2. Use shared list paging and output validation. Verify JSON, filters, conflicts and plain behavior in isolated CLI tests.
3. Document the contract in help, shipped instructions and CLI reference. Run type, lint and focused tests, review and open a draft PR.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new CLI tests failed before implementation. The final JSON and milestone suites passed 39 tests and the instruction suite passed 18. Type checks, lint and formatting passed. Code Hygiene reported no findings on the changed lines.

Verified in temporary projects that two of three tasks done gives 67%, plain text retains its sections and due dates, and JSON returns all 51 milestones where plain text pages at 50. Checked empty lists, archived paging, --count and --plain conflicts, help and both shipped guides.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Scripts can read milestone progress with milestone list --json using the same version and paging rules as task list. Archived rows expose only ID, title and due date because the archive does not store progress. Verified with 57 focused tests and CLI checks.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-21T19:45:56Z by @codex

> Should --archived --json list only id, title and dueDate, matching the archived text view, or include null progress fields?

Answered 2026-12-21T19:51:45Z by @alex

> Use the seven requested fields for current milestones and only id, title and dueDate for archived ones. Match task list JSON behavior.
<!-- SECTION:QUESTIONS:END -->
