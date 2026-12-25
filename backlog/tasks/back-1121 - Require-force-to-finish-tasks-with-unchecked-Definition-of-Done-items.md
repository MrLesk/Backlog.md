---
id: BACK-1121
title: Require --force to finish tasks with unchecked Definition of Done items
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T17:39:57Z'
updated_date: '2026-12-24T18:11:42Z'
field_updated_at:
  status: '2026-12-24T18:11:42.455Z'
  content: '2026-12-24T18:11:42.455Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1380
  - src/core/task-completion.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - README.md
  - src/cli.ts
  - src/core/task-completion.ts
  - src/guidelines/cli-instructions/task-finalization.md
  - src/markdown/task-body.ts
  - src/server/task-rows.ts
  - src/test/core-move-tasks-to-status.test.ts
  - src/test/task-workflow-history.test.ts
  - src/test/tui-task-composer.test.ts
  - src/test/web-board-batch-move.test.tsx
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/types/index.ts
  - src/ui/board.ts
  - src/ui/components/completion-prompt.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/task-composer.ts
  - src/ui/tui.ts
  - src/ui/views/drafts-view.ts
  - src/web/components/Board.tsx
  - src/web/components/ColumnQuickAdd.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskColumn.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/lib/api.ts
  - src/web/lib/completion-prompt.ts
priority: medium
type: bug
ordinal: 687000
workflow_history:
  - at: '2026-12-24T17:40:00Z'
    status: In Progress
  - at: '2026-12-24T18:11:42Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The README and the 2.0 upgrade guide say that a task with unchecked Definition of Done items needs `--force` to reach Done. Since 2.0.0 only acceptance criteria were checked, so a task could be finished with a check such as "Tests pass" still open and without a warning. GitHub issue 1380 reports the difference. The maintainer decided on 2026-12-24 that the documented rule is the right one. This replaces the part of BACK-1080 that left the Definition of Done rules unchanged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Entering the final configured status with unchecked acceptance criteria or Definition of Done items requires `--force` or a confirmed prompt. This applies to create, edit, draft promotion and board moves in the CLI, terminal and browser. A refusal leaves the task unchanged and names the open items of both lists
- [x] #2 The resulting checklists count, so an edit that checks the last open items can also finish the task. `--check-dod` accepts comma-separated positions like `--check-ac` and rejects malformed lists without a partial write
- [x] #3 A task created directly in the final status also counts the Definition of Done defaults of the project. The CLI then names only options that `task create` has. The terminal form, the browser form and the quick add of the browser board ask first and keep the input when the person declines
- [x] #4 An override leaves the items unchecked. Finished tasks can still be edited and reordered without a prompt
- [x] #5 CLI help, the shipped finalization guide, CLI-INSTRUCTIONS.md and all browser languages name both lists
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the tests of BACK-1080 with open Definition of Done items and see them fail: CLI edit and create, core moves, browser rows, quick add and create form, terminal form.
2. src/core/task-completion.ts owns the rule. Let it read both checklists and build the refusal from them. Browser rows send no checklist items, so they carry only the result of the same function (rowSummary.hasUncheckedItems).
3. The terminal form and the quick add of the browser board have no criteria, so BACK-1080 never refused them. Defaults can now refuse them. Let both ask like draft promotion does, through one shared helper per interface.
4. Accept comma lists in --check-dod, so the refusal can name all open items in one flag. Update help, guides and the nine translations.
5. Try the CLI, the browser and the terminal with a compiled build in a scratch project.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Every new test failed before the change. The clearest case: `task create -s Done` in a project with Definition of Done defaults created the task without a word.

The terminal popup had room for three lines. With ten criteria and six Definition of Done items open, the question itself was cut off, so the popup now grows with its message.

The browser keeps the HTTP code `UNCHECKED_CRITERIA` for both lists.

Reading both checklists for the browser rows takes 6 ms more for 1,060 tasks (36 to 42 ms).

Checked with a compiled build in scratch projects that have Definition of Done defaults, answering yes and no: CLI edit, batch edit, create, wizard and draft promotion; terminal board, form (also resized while the question was open) and draft promotion; browser quick add, card drag, create form, task panel and draft promotion. The browser dialog was replaced by a hook, so the native dialog itself was not seen.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Finishing a task with unchecked Definition of Done items now needs `--force` or a confirmed prompt, like unchecked acceptance criteria. This matches what the README and the 2.0 upgrade guide already said. One rule in src/core/task-completion.ts reads both lists for the CLI, the terminal and the browser. Finished tasks are not affected.

Project Definition of Done defaults are added unchecked to every new task. In projects that set them, creating a task directly in the final status therefore needs `--force` or `--no-dod-defaults`. The terminal form, the browser form and the quick add of the browser board ask instead and keep the input after a no.

`--check-dod` accepts comma lists like `--check-ac`, because the refusal names all open items in one flag.

Verified with type check, Biome, new regression tests and a compiled build. The full suite passed except for one test in scripts/update-nix.test.cjs, which needs a newer npm than this machine has and also fails on the unchanged main.
<!-- SECTION:FINAL_SUMMARY:END -->
