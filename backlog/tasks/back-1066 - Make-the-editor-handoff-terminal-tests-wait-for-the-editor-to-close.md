---
id: BACK-1066
title: Make the editor-handoff terminal tests wait for the editor to close
status: Done
assignee:
  - '@claude'
created_date: '2026-12-16T00:55:44Z'
updated_date: '2026-12-16T01:10:17Z'
field_updated_at:
  status: '2026-12-16T01:10:17.251Z'
  assignee: '2026-12-16T00:57:42.615Z'
  content: '2026-12-16T01:10:17.251Z'
labels: []
dependencies: []
references:
  - src/test/tui-interactive-editor-handoff.test.ts
modified_files:
  - src/test/tui-interactive-editor-handoff.test.ts
ordinal: 645000
workflow_history:
  - at: '2026-12-16T00:55:47Z'
    status: To Do
  - at: '2026-12-16T00:57:42Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:10:17Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The interactive editor-handoff tests in src/test/tui-interactive-editor-handoff.test.ts fail now and then on macOS with expect exit 93. The fake editor quits on a 1200 ms timer, and the expect script sends its second q at about the same moment. When that key lands in the 1 to 3 ms gap before Backlog switches the terminal back to raw mode, macOS holds setRawMode until expect reads the terminal again; the Ctrl-C the script sends next arrives in normal mode, discards the q, and the board waits until the test times out. Real terminals read continuously, so people are not affected, and CI runs these tests only on Linux. Two independent investigations reproduced the cause; evidence is in the task notes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The fake editor closes on a key the script sends, not on a timer, so the script's next key reaches Backlog after the editor has closed
- [x] #2 The tests still prove that the editor receives keys, that a key typed during the save is honoured afterwards, and that the save finishes before exit
- [x] #3 No assertion, timeout or retry is weakened or added
- [x] #4 The board and task-list editor-handoff tests pass repeatedly on macOS, including runs where Backlog is made to take the terminal back late
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/test/tui-interactive-editor-handoff.test.ts, make the fake editor quit when it reads "q" instead of on its 1200 ms timer; keep logging every key it reads.
2. Comment in the expect script which q closes the editor and which one quits Backlog.
3. Leave every assertion, timeout, sleep and the Ctrl-C probe as they are; no product code changes.
4. Verify: run the editor-handoff test file several times with RUN_INTERACTIVE_TUI_TESTS=1 and scripts/run-tui-interactive-tests.sh once.
5. In a scratch copy only, make Backlog take the terminal back 500 and 900 ms late after the editor exits and show the fixed tests pass; then skip bufferInput and show the tests still fail (exit 93).
6. bun run check:types and bun run check .; record run counts in the notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Change: the fake editor in src/test/tui-interactive-editor-handoff.test.ts quits when it reads "q" instead of on a 1200 ms timer, and still logs every key first. The expect script now says which q closes the editor and which quits Backlog. No assertion, timeout, sleep, retry or product code changed. I used chunk.includes("q") in place of the validated bytes.includes(113): same byte, easier to read.

Verification on macOS, with load averages of 5 to 11 from other agents:
- Test file with RUN_INTERACTIVE_TUI_TESTS=1: 5 of 5 runs passed, 5 tests each.
- Board and task-list editor-handoff tests (-t "launches terminal editor"): 15 of 15 runs passed.
- scripts/run-tui-interactive-tests.sh: 1 of 1 run passed, 12 tests.

Forced-delay check in a scratch copy (instrumentation never committed): Backlog sleeps before terminal.bufferInput() after the editor exits.
- Control, old test, 500 ms late: 2 of 2 runs failed, board and task list both exit 93.
- Fixed test, 500 ms late: 5 of 5 runs passed. 900 ms late: 5 of 5 runs passed.
- Simulated regression, bufferInput() skipped, fixed test: 3 of 3 runs, the board test fails with exit 93 and the task-list test passes.
- Same regression, old test: 2 of 2 runs, both tests fail with exit 93.

Coverage note: board and task list share core.editTaskInTui, and since BACK-956 only the board scenario holds the save open with .git/index.lock. Before this fix the task-list test also caught a missing bufferInput(), but only because its second q landed in the short save window at the moment the editor timer fired, which is the same race this task removes. Now the task-list q arrives after the save, so the board test alone guards bufferInput().
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The fake editor in the interactive editor-handoff tests now quits when the script sends q, not on a 1200 ms timer. The script's second q therefore reaches Backlog a second after the editor has closed instead of in the 1 to 3 ms before Backlog takes the terminal back, which on macOS let the following Ctrl-C discard it (exit 93). Test-only change. No assertion, timeout or retry changed, and the product code is untouched.

Verified on macOS: test file 5 of 5 runs, both handoff tests 15 of 15 runs, the interactive runner script once (12 tests). With Backlog taking the terminal back 500 or 900 ms late, the fixed tests passed 10 of 10 runs while the old tests failed 2 of 2. With bufferInput() removed, the board test still fails with exit 93. bun run check:types and bun run check . pass.

Limitation: only the board scenario holds the save open, so the board test alone now guards bufferInput(). The task-list test caught it before only through the timing race. Details are in the notes.
<!-- SECTION:FINAL_SUMMARY:END -->
