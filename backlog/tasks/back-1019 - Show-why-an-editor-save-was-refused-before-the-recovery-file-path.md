---
id: BACK-1019
title: Show why an editor save was refused before the recovery file path
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:35Z'
updated_date: '2026-12-16T00:04:35Z'
field_updated_at:
  status: '2026-12-16T00:04:35.369Z'
  assignee: '2026-12-15T23:26:03.999Z'
  content: '2026-12-16T00:04:35.369Z'
labels: []
dependencies: []
references:
  - src/ui/task-lifecycle.ts
modified_files:
  - src/test/tui-edit-outcome-notice.test.ts
  - src/ui/task-lifecycle.ts
  - src/ui/footer-content.ts
type: bug
ordinal: 598000
workflow_history:
  - at: '2026-12-15T21:52:36Z'
    status: To Do
  - at: '2026-12-15T23:26:03Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:36:01Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2]}
  - at: '2026-12-15T23:38:21Z'
    from: In Progress
    status: Done
    checked: {dod: [3]}
  - at: '2026-12-15T23:48:37Z'
    from: Done
    status: In Progress
    unchecked: {ac: [1, 2]}
  - at: '2026-12-16T00:04:35Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a person edits a task in their editor from the terminal and the save is refused, for example because the title was removed, Backlog keeps the edit in a recovery file and reports it in the footer. The footer line starts with the recovery path, which is about 130 characters on macOS. In an 80-column terminal the line is cut inside the path, so the reason never appears. The person cannot tell what to fix on the next try.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a refused editor save in an 80-column terminal, the footer shows the whole reason, for example "Keep the original task ID and a non-empty title."
- [x] #2 The recovery file location is still shown, after the reason, on its own footer line when both do not fit on one.
- [x] #3 The notice reads the same when the edit was started from Tasks, Kanban or Drafts.
- [x] #4 A refused save without a recovery file shows only the reason, and every other edit outcome reads as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In the "unsaved" case of formatEditTaskOutcomeNotice (src/ui/task-lifecycle.ts), put the reason first and "Edit kept in <path>" second, as two footer segments joined by " | ", so the path starts on its own line when the two do not fit on one. Without a recovery file only the reason is shown, as before. Other edit outcomes keep their wording.
2. Tasks, Kanban and Drafts already call formatEditTaskOutcomeNotice and lay their footers out with formatFooterContent, so the notice change covers all three; no view changes.
3. Review follow-up: in formatFooterContent (src/ui/footer-content.ts), wrap a line still wider than the footer, or one with line breaks, into rows (between words, inside a word only when the word alone is too wide, never inside a blessed tag) and count every row in the height, so blessed never wraps behind the formatter and hides the path. Lines that fit stay unchanged; with no column left for text (a 1-column headless screen) lines are left whole as before.
4. Tests: lay the notice out through formatFooterContent at 80 columns for a blank title, a concurrent change, the real DraftParseError reason and a real multi-line YAML reason: every row fits, the height equals the rows, the whole reason comes before "Edit kept in" and the whole path after it. Show the new cases failing before the fix. A refused save without a recovery file shows only the reason.
5. Compare old and new layouts of every hint footer; check live at 80x24 in Tasks, Kanban and Drafts; run check:types, check ., focused tests, the interactive TUI tests and the full suite; codehygiene on changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Dropped the "Not saved: " prefix proposed in the scoping notes. With the footer indent, the concurrent-change reason ("Task TASK-1 has changed. Refresh and discard your edits before saving.") is 71 columns and the invalid-status reason with the 3 default statuses is 70; the prefix takes both past 80. The bare reason is terser, matches criterion 4, and keeps the no-recovery notice exactly as before.

Which reasons are wider than an 80-column footer (corrected after review): every draft parse refusal (DraftParseError's fixed text is 79 characters before the file name, about 112 to 133 columns in all), a draft whose frontmatter id no longer matches its file name (about 200), an invalid status once the project has more statuses (85 with Backlog, To Do, In Progress, In Review, Done), and a YAML parse error, whose message spans several lines. The first commit only reordered the notice; for these reasons the wrapped reason took the path's row and "Edit kept in" disappeared, in Drafts with broken YAML worse than before. Cause: formatFooterContent set the height from its " | " lines while the footer boxes wrap long lines without adding rows.

Fix in formatFooterContent (src/ui/footer-content.ts): a packed line still wider than the footer, or one with line breaks, is wrapped into rows (between words; inside a word only when the word alone is too wide; never inside a blessed tag), continuation rows keep the indent, and every row counts in the height. The kept copy's path wraps too, so it is now shown whole instead of cut at 80 columns. Lines that fit are returned unchanged. With no column left for text (the 1-column headless screen in board-tui-move.test.ts) lines are left whole, as before.

Hint footers: compared the old and new formatFooterContent on 23 hint footers (every literal footer in src/ui plus the Tasks and Kanban variants) at every width from 20 to 220 columns. Identical from 30 columns up; below 30, a single hint wider than the terminal now wraps inside the footer.

Live check at 80x24 (NO_COLOR, throwaway project with 5 statuses, test editor script): the whole reason, then "Edit kept in" and the whole path, for Tasks with an invalid status and with broken YAML, Kanban with a blank title, Drafts with a draft parse error and with a changed id. Hint footers in Tasks, Kanban and Drafts read as before. Without NO_COLOR the wrapped rows stay red.

Left as it was (older than this task): a " | " inside a YAML error is treated as a footer separator, so the code snippet's gutter is rejoined or broken like footer hints.

Checks after the review fix, rebased on origin/main 58f02b37: check:types and check . pass; tui-edit-outcome-notice.test.ts 5 pass (the draft parse and YAML cases fail on the old formatter: a 134-column row, and 8 rows with a height of 3); tui-app-shell, board-tui-move, tui-statistics and tui-task-composer 128 pass; interactive TUI tests (scripts/run-tui-interactive-tests.sh) 12 pass; full suite 1917 pass, 13 skip, 4 fail: the three known scripts/update-nix.test.cjs failures (local Node v24) and a ContentStore file-watcher test that timed out under load and passes alone (content-store.test.ts, 71 of 71).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A refused editor save now shows its reason first, then "Edit kept in" and the kept copy's path on their own rows, in Tasks, Kanban and Drafts. formatEditTaskOutcomeNotice builds the notice as two footer segments; formatFooterContent now wraps a line wider than the footer, or one with line breaks, into rows and counts them all in the footer height, so long reasons (draft parse errors, a changed draft id, invalid statuses with many statuses, YAML errors) no longer push the path out of the footer, and the path is shown whole instead of cut. Without a recovery file only the reason is shown, as before; other edit outcomes are unchanged, and hint footers lay out as before from 30 columns up.

The "Not saved: " prefix from the scoping notes was left out to keep the notice terse and to match criterion 4.

Verified by src/test/tui-edit-outcome-notice.test.ts (blank title, concurrent change, real DraftParseError and YAML reasons; the new cases fail before the fix), an old-versus-new comparison of all hint footers at widths 20 to 220, the existing TUI and interactive tests, and live at 80x24 in all three views.

Limitations: the notice still leaves after 3 seconds, and a long YAML error fills about 11 footer rows while it shows. The " | " gutter inside a YAML error is still split like footer hints (older behaviour, left as it was).
<!-- SECTION:FINAL_SUMMARY:END -->
