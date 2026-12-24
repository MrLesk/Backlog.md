---
id: BACK-1139
title: Keep the keys working in a terminal popup after a click inside it
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T22:40:06Z'
updated_date: '2026-12-24T23:37:44Z'
field_updated_at:
  status: '2026-12-24T23:11:55.430Z'
  content: '2026-12-24T23:37:44.631Z'
labels: []
dependencies: []
references:
  - src/ui/components/filter-popup.ts
modified_files:
  - src/ui/components/filter-popup.ts
  - src/ui/components/task-comment.ts
  - src/ui/components/task-composer.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/text-prompt-popup.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-task-composer.test.ts
  - src/ui/tui.ts
priority: high
type: bug
ordinal: 694000
workflow_history:
  - at: '2026-12-24T22:40:09Z'
    status: To Do
  - at: '2026-12-24T22:40:22Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T23:11:48Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-24T23:11:55Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the terminal UI, a click on some parts inside a popup turns its keys off. After it, no key works in the popup, or typed text does not arrive, and nothing on the screen says why. Examples are the text of the help popup, an empty spot of the new task form, a hint in the bottom row of a filter, and the text field for a question.

The worst case ends the whole program. On Tasks, press `c`, type a comment, click `[Tab]Switch field` and then `[Esc]Close`. The program stops with `TypeError: done is not a function`, and the typed comment is lost.

These parts accept clicks for a good reason: hints work with the mouse, and the wheel scrolls long text. But the terminal library also gives the keyboard to every part that is clicked. Version 2.0.2 has the same problem. BACK-1135 repaired only clicks on the border and the title.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the comment popup, a click on `[Tab]Switch field` and then on `[Esc]Close` asks about the typed comment, and the program keeps running
- [x] #2 After a click on any part inside a popup, its keys still work and typed text still arrives: help, new task, filters with several values, Flow, one-line prompt, comment, question, answer and linked decision
- [x] #3 The mouse works as before: the wheel scrolls, the hints in the bottom row do their action, a click into a text field lets you type there, and a click outside closes the popup or asks about unsaved text
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Click every part of every popup in a headless terminal, on the code as it is, and note which clicks turn the keys off.
2. Extend the comment test in tui-app-shell.test.ts: switch the field, type there, close, and go back to the comment, all with clicks. Let the Kanban popup test also click the text of the help popup. See both fail.
3. Fix it with one rule in `createPopupChrome`: a click on a part of the popup ends at the popup, so the library does not give that part the keyboard. All popups in the acceptance criteria use this function, and a new part cannot bring the bug back.
4. Remove the workarounds that this rule makes unnecessary: `autoFocus: false` in the yes/no popup and in the one-line prompt, and `return false` in the comment popup and in the new task form.
5. Keep the keys harmless during a save, as before. In the new task form, a click on "Create task" moves the keys to that button. The comment popup ignores keys and clicks until the comment is saved.
6. Measure all popups again, headless and in a real terminal, and also the wheel, the hints, clicks into text fields, clicks outside and keys during a slow save.
7. Run types, Biome, all tests and scripts/run-tui-interactive-tests.sh.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** Parts of a popup accept clicks for good reasons: hints work with the mouse, and the wheel scrolls long text. But the terminal library also gives the keyboard to every part that is clicked, right after the part has handled the click. These parts know no keys, so the popup seems dead.

In the comment popup, `[Tab]Switch field` moved the keyboard to the other text field, and in the same moment the library gave it to the row of hints. This interrupted the field while it was starting to read. The next `[Esc]Close` tried to stop a reading that was already gone, and this error ended the program.

**Fix.** `createPopupChrome` builds the frame of all popups except the task popup and the command palette, which already keep the keyboard. It now has one rule: a click on a part of a popup ends at the popup, after the part has handled it. So the library no longer moves the keyboard inside a popup. Popups with several fields move it themselves.

`autoFocus: false` on five parts repairs the same clicks. But then every new clickable part needs this option too, and nobody notices a missing one until somebody clicks there. With the rule, four older workarounds were no longer needed and are gone.

**During a save.** A text field can open the external editor: on `Ctrl+E`, and on `e` when it has the keyboard but does not read text. After a click on a save button, the library's own move had prevented this. Now the popups do it themselves. A click on "Create task" moves the keyboard to that button. The comment popup ignores keys and clicks until the comment is saved (`screen.lockKeys`). The new task form cannot use this lock, because a question about open items can appear during its save.

This also repairs Ctrl+S in the comment popup, after which `e` opened the editor before. It matters only when a save is slow, for example with auto-commit and a commit hook.

**Proof.** 81 clicks on all parts of 15 popups in a headless terminal, each followed by Escape, before and after the change.

| Click | Before | After |
| --- | --- | --- |
| Comment: `[Tab]Switch field`, then `[Esc]Close` | the program ends, the comment is lost | asks about the typed comment |
| Text of the help popup, empty spot of the new task form | no key works | the keys work |
| Hints that leave the popup open, and the empty end of the bottom row: filters with several values, Flow, one-line prompt, comment, question, answer, linked decision | no key works | the keys work |
| Text field for a question or an answer, question text above an answer | typed text is lost | typed text arrives |
| All other parts | the keys work, or the click closes the popup | the same |

A built program gives the same results in a real terminal on macOS. The mouse works as before: the wheel on 93 parts, all hints, 26 clicks into text fields and 19 clicks outside. During the save of a comment, no key and no click opens the editor: 72 cases in a headless terminal, and `e`, Escape with `e`, and `Ctrl+E` in a real terminal with a commit hook of two seconds. The comment is saved once, and the keys work again afterwards. `Ctrl+C` does nothing during this save, as before.

**Tests.** The comment test now also does the reported steps with the mouse. On the old code it stops with `done is not a function`. It also presses Escape and `e` during the save, and it fails when this opens the editor or when the keys stay locked. The Kanban test that opens and closes popups with clicks now also clicks the text of the help popup. The test for a new finished task checks that "Create task" has the keyboard during the save.

**Not part of this task.** `backlog doc view` shows a plain Markdown file in a full-screen viewer, which is not a popup. After a click on the empty part of its footer, the scroll keys do nothing until you click the text. The cause is the same. `q` and Escape still close it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
After a click on any part inside a popup of the terminal UI, the keys of the popup keep working and typed text still arrives. This holds for help, new task, filters with several values, Flow, one-line prompt, comment, question, answer and linked decision. In the comment popup, `[Tab]Switch field` and then `[Esc]Close` no longer ends the program. It asks about the typed comment.

The terminal library gave the keyboard to every part that was clicked. Now `createPopupChrome`, which builds these popups, ends each click at the popup. So a new clickable part cannot bring the bug back. The wheel, the hints, clicks into text fields and clicks outside work as before.

While a comment is being saved, keys and clicks do nothing. Before, `e` after Ctrl+S opened the external editor.
<!-- SECTION:FINAL_SUMMARY:END -->
