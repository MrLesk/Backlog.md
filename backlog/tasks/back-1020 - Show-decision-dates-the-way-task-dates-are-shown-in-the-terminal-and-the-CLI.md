---
id: BACK-1020
title: Show decision dates the way task dates are shown in the terminal and the CLI
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:36Z'
updated_date: '2026-12-15T22:58:48Z'
field_updated_at:
  status: '2026-12-15T22:42:58.363Z'
  assignee: '2026-12-15T22:29:34.780Z'
  content: '2026-12-15T22:58:48.173Z'
labels: []
dependencies: []
references:
  - src/ui/views/decisions-view.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/formatters/decision-plain-text.ts
  - src/ui/views/decisions-view.ts
  - src/utils/utc-date-display.ts
  - src/formatters/task-plain-text.ts
type: bug
ordinal: 599000
workflow_history:
  - at: '2026-12-15T21:52:37Z'
    status: To Do
  - at: '2026-12-15T22:29:34Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:42:52Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-15T22:42:58Z'
    from: In Progress
    status: Done
  - at: '2026-12-15T22:44:35Z'
    checked: {ac: [5]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person reading a decision in the terminal Decisions tab sees its date as the stored value, for example 2026-12-11T07:49:17Z. Task details in the same terminal show 2026-12-11 07:49 and follow the project's dateFormat setting, and so does the web decision reader. ADVANCED-CONFIG.md says dateFormat controls how dates are displayed in the web UI and the terminal UI, so the Decisions tab ignores a documented setting and should follow dateFormat.

`backlog decision view --plain` and the terminal previews that reuse its text (the decision popup from an answered question, the workspace overview decision detail and the workspace search preview) print the same raw value. They should print dates as `task view --plain` does: canonical, with the UTC label, for example 2026-12-11 07:49 (UTC). Plain and JSON output stay canonical whatever dateFormat says, as ADVANCED-CONFIG.md and BACK-421 state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With default settings the Decisions tab shows a decision's date as year-month-day and time, for example 2026-12-11 07:49, the same form as task details.
- [x] #2 With dateFormat set to dd/mm/yyyy the same decision shows 11/12/2026 07:49.
- [x] #3 A decision from an older repository whose date has no time shows the date alone, with no invented time.
- [x] #4 The decision file on disk is unchanged.
- [x] #5 `backlog decision view --plain` and the terminal previews that reuse its text print dates as `task view --plain` does, canonical with the UTC label (for example 2026-12-11 07:49 (UTC)) whatever dateFormat says, and `--json` keeps the stored value.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Decisions tab (src/ui/views/decisions-view.ts): keep the project dateFormat from the config that reload() already loads and show the decision date through formatUtcDateForDisplay(date, { dateFormat }), the helper the terminal task details use. Date-only values stay date-only (helper behaviour).
2. Plain decision text (src/formatters/decision-plain-text.ts): show Date and Updated through formatUtcDateForDisplay(value, { appendUtcLabel: true }), the same call task view --plain uses, so backlog decision view and the three terminal previews that reuse this text (answered-question decision popup, workspace overview detail, workspace search preview) show 2026-12-11 07:49 (UTC) instead of the stored T...Z value. It stays canonical rather than following dateFormat: ADVANCED-CONFIG.md and BACK-421 keep --plain CLI output canonical, and task view --plain does not apply dateFormat either.
3. --json keeps decisionViewJson unchanged (stored value).
4. Tests: a self-contained Decisions tab test in src/test/tui-app-shell.test.ts (dd/mm/yyyy, timestamped and date-only decisions, files unchanged; expectation derived from the created record) and a CLI test for decision view plain text and JSON.
5. Checks: check:types, check ., focused tests, full test suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decisions tab: formatDecisionMarkdown in src/ui/views/decisions-view.ts shows the date through formatUtcDateForDisplay with the dateFormat read in reload(), the same helper and option the terminal task details use. Plain decision text: formatDecisionPlainText shows Date and Updated through formatUtcDateForDisplay with appendUtcLabel, the exact call formatTaskPlainText makes, so backlog decision view and the three terminal previews that reuse it (answered-question decision popup, workspace overview decision detail, workspace search preview) print 2026-12-11 07:49 (UTC) instead of the stored T...Z value. JSON is untouched and keeps the stored value.

Plain output does not apply dateFormat, matching task view --plain and the rule in ADVANCED-CONFIG.md and BACK-421 that --plain and --json output stay canonical. The first version of this task said plain output should follow dateFormat because task view did; that premise was wrong (only the terminal task details follow it), the coordinator confirmed the canonical reading, and the description and criterion 5 were reworded to match.

Regression tests, both failing before the change: tui-app-shell.test.ts "shows decision dates in the project's date format and leaves the decision files unchanged" and cli-doc-decision-board.test.ts "should show decision dates as task view does and keep the stored dates in JSON". Live checks in scratch projects: the Decisions tab with default settings showed Date: 2026-12-15 22:32; decision view printed Date: 2026-12-15 22:32 (UTC), the same as task view Created; the decision popup from an answered question showed the same line; with dateFormat dd/mm/yyyy, decision view and task view both still printed the canonical UTC form and --json the stored value; the decision file hash did not change.

Review follow-up: the plain-date rule (canonical UTC with the label, no dateFormat) now lives in one exported function, formatUtcDateForPlainText in src/utils/utc-date-display.ts, used by formatTaskPlainText and formatDecisionPlainText; the separate plainDateDisplayOptions and formatPlainDate are gone. task view --plain and decision view --plain output compared byte for byte against the previous commit: identical.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The terminal Decisions tab now shows a decision's date through the same helper and dateFormat option as the terminal task details: 2026-12-11 07:49 with default settings, 11/12/2026 07:49 with dd/mm/yyyy, and a date-only value from an older repository stays date-only. backlog decision view and the three terminal previews that reuse its text show Date and Updated as task view --plain shows its dates, canonical with the UTC label (2026-12-11 07:49 (UTC)), instead of the stored T...Z value; plain output stays canonical whatever dateFormat says, as ADVANCED-CONFIG.md and BACK-421 state. --json and the files on disk are unchanged.

Verified with two regression tests that failed before the change (Decisions tab in tui-app-shell.test.ts, decision view plain and JSON in cli-doc-decision-board.test.ts), live checks of the Decisions tab, decision view (default and dd/mm/yyyy) and the answered-question decision popup, check:types, check . and the full test suite (only the three known environment-only update-nix failures).
<!-- SECTION:FINAL_SUMMARY:END -->
