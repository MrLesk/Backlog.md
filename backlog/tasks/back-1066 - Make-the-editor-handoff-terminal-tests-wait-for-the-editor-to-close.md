---
id: BACK-1066
title: Make the editor-handoff terminal tests wait for the editor to close
status: To Do
assignee: []
created_date: '2026-12-16T00:55:44Z'
labels: []
dependencies: []
ordinal: 645000
workflow_history:
  - at: '2026-12-16T00:55:47Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The interactive editor-handoff tests in src/test/tui-interactive-editor-handoff.test.ts fail now and then on macOS with expect exit 93. The fake editor quits on a 1200 ms timer, and the expect script sends its second q at about the same moment. When that key lands in the 1 to 3 ms gap before Backlog switches the terminal back to raw mode, macOS holds setRawMode until expect reads the terminal again; the Ctrl-C the script sends next arrives in normal mode, discards the q, and the board waits until the test times out. Real terminals read continuously, so people are not affected, and CI runs these tests only on Linux. Two independent investigations reproduced the cause; evidence is in the task notes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The fake editor closes on a key the script sends, not on a timer, so the script's next key reaches Backlog after the editor has closed
- [ ] #2 The tests still prove that the editor receives keys, that a key typed during the save is honoured afterwards, and that the save finishes before exit
- [ ] #3 No assertion, timeout or retry is weakened or added
- [ ] #4 The board and task-list editor-handoff tests pass repeatedly on macOS, including runs where Backlog is made to take the terminal back late
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
