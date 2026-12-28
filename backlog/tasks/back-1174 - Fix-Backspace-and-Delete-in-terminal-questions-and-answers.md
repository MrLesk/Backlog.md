---
id: BACK-1174
title: Fix Backspace and Delete in terminal questions and answers
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T19:56:03Z'
updated_date: '2026-12-28T20:19:23Z'
field_updated_at:
  content: '2026-12-28T20:19:23.664Z'
  status: '2026-12-28T20:19:23.664Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1459
  - https://github.com/MrLesk/neo-neo-bblessed
  - src/ui/components/task-questions.ts
  - src/ui/components/composer-input.ts
  - src/ui/components/task-composer.ts
  - src/ui/components/task-comment.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-task-composer.test.ts
  - patches/neo-neo-bblessed@2.0.1.patch
  - package.json
  - bun.lock
  - bun.nix
  - https://github.com/MrLesk/neo-neo-bblessed/pull/4
  - https://github.com/MrLesk/neo-neo-bblessed/releases/tag/v2.0.2
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/components/task-comment.ts
  - src/ui/tui.ts
  - src/ui/components/task-composer.ts
  - src/test/tui-task-composer.test.ts
  - src/ui/components/composer-input.ts
  - package.json
  - patches/neo-neo-bblessed@2.0.1.patch
  - groma/systems/backlog-md/containers/backlog-cli/components/task-composer.md
  - bun.lock
  - bun.nix
type: bug
ordinal: 708000
workflow_history:
  - at: '2026-12-28T19:56:06Z'
    status: In Progress
  - at: '2026-12-28T20:14:14Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-28T20:19:23Z'
    from: In Progress
    status: Done
    checked: {ac: [4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Typing in the terminal question or answer prompt leaves mistakes that neither Backspace nor Delete can correct. The terminal input library skips both keys in Unicode mode. Comments and the task editor partly compensate by replacing the keyboard handler.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a terminal question or answer, Backspace removes the character before the cursor and Delete removes the character after it. Saving keeps the corrected text.
- [x] #2 Single-line and multiline editing keep the correct cursor position through insertion, deletion and line wrapping without damaging Unicode text.
- [x] #3 Tasks and comments keep their existing field navigation and word deletion with the duplicate editing logic removed.
- [x] #4 Backlog uses the published patch of neo-neo-bblessed and still releases destroyed input targets.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the failed question and answer edits and the related single-line, multiline and Unicode failures in the terminal library. Move the existing cleanup of destroyed keyboard and mouse targets into the fork.
2. Give the classic text widgets shared cursor-aware editing, then exercise the library and Backlog with the built package before publishing a patch.
3. Install the published version and refresh the Bun and Nix locks. Remove duplicate key handling and the local package patch. Keep field navigation in Backlog.
4. Verify saved questions and answers, task and comment editing, the terminal test suite and the built CLI. Check types, lint and the dependency locks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The same raw keys left abcd unchanged in both question fields on 2.0.1. In a comment, Left, Backspace and Delete correctly gave ab. The fork also handles both deletion keys by removing the final code unit in single-line fields.

The fork also had a color test that inherited NO_COLOR or FORCE_COLOR. Its isolated terminal now asks for truecolor explicitly. The built Backlog CLI saved both a corrected question and a corrected answer from the Tasks tab in a temporary project. The plain task view read back the saved text.

Fork PR #4 passed CI on Node 20, Node 22 and Bun. All 453 fork tests passed. Release v2.0.2 points at ea739744. The packaged build matched the published checksum and passed all 64 shell tests with the BACK-1173 change under NO_COLOR=1 and TERM=dumb. A separate save and reload check in a temporary project verified Backspace and Delete across an emoji and a combining accent, Ctrl+W, and insertion in questions, answers and comments.

The 2.0.1 regression left Ship to CanadaXY? unchanged. The published 2.0.2 removed X and Y in the middle and kept the question mark. The frozen install matched the registry checksum in both lockfiles. Regenerating bun.nix made no further change. With the npm build, 168 focused tests and 12 interactive tests passed, including cleanup of destroyed input targets. Type checks, lint, formatting and the CLI build passed. No Code Hygiene findings on the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backspace, Delete and Ctrl+W now edit at the cursor through neo-neo-bblessed 2.0.2. The task and comment forms keep their own field navigation. Removed the local keyboard handler and the package patch for destroyed inputs. Verified saved questions and answers in the compiled CLI with color disabled, including a separate read through the plain task view.
<!-- SECTION:FINAL_SUMMARY:END -->
