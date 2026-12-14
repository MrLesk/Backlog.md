---
id: BACK-881
title: Record task status and checklist history
status: Done
assignee:
  - '@claude'
created_date: '2026-12-04T10:07:00Z'
updated_date: '2026-12-14T22:37:45Z'
field_updated_at:
  status: '2026-12-14T22:37:45.076Z'
  assignee: '2026-12-14T20:47:12.646Z'
  content: '2026-12-14T22:37:40.880Z'
labels: []
dependencies: []
references:
  - core
  - markdown
  - output-formats
modified_files:
  - src/types/index.ts
  - src/core/workflow-history.ts
  - src/core/task-fields.ts
  - src/core/backlog.ts
  - src/markdown/frontmatter.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/formatters/task-plain-text.ts
  - src/formatters/json-output.ts
  - CLI-INSTRUCTIONS.md
  - src/test/task-workflow-history.test.ts
  - src/test/task-field-history.test.ts
type: feature
ordinal: 409000
workflow_history:
  - at: '2026-12-14T22:37:19Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8], dod: [1, 2, 3, 4]}
  - at: '2026-12-14T22:37:45Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A timeline should explain how a task actually moved through work, including revisits. A current status and last-updated date cannot tell that story. The checklists have the same gap: nothing shows whether criteria were checked as the work progressed or all at once just before Done.

Keep the history local, human-readable and usable from the canonical CLI. This is task-level workflow history, not time tracking, agent telemetry, or Git commit reconstruction. Git could not supply it anyway: Git is optional, and after squash merges most recent task files in this repository have a single commit.

Limits the history must respect:

- Backlog does not know who runs a command, and one assignee name is shared by many agent sessions. An entry records what changed and when, never who. The live activity panel (BACK-835) follows the same rule.
- Only changes made through Backlog commands are recorded. A hand edit to the file leaves no entry; the prior status on each status entry keeps that gap visible.
- Edits to the title, description, labels, plan or notes are not history events. The file diff shows them better than a log line could.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Changing a task’s workflow status records the prior status, new status, and transition timestamp; a no-op status change or unrelated edit creates no event.
- [x] #2 The history retains custom status names and every repeated visit, including Done → In Progress → Done, after reload and archival.
- [x] #3 Checking or unchecking acceptance criteria or Definition of Done items records which items changed and when; items changed by one command form one event, and setting an item to the state it already has creates no event.
- [x] #4 Existing tasks without recorded history still open and edit normally; past transitions and checks are not guessed or backfilled.
- [x] #5 The history is stored as one ordered list in the task file's frontmatter; no second file, project-wide log or Git lookup is involved.
- [x] #6 No history entry names who made the change.
- [x] #7 A human can inspect history from the CLI, and equivalent CLI and browser changes produce equivalent history.
- [x] #8 Creating a task or promoting a draft records a first entry with its starting status and no prior status.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Cover CLI and browser writes for status and checklist changes, no-op edits, reopen, archival, and legacy Markdown with focused tests.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Entry model (src/types/index.ts): WorkflowHistoryEntry and Task.workflowHistory. One entry per Backlog command that put the task on the board or changed its status or checkboxes: at (UTC, to the second), from (status before; absent when the task entered the board and on checkbox-only entries), status (status after; only when it changed or the task entered the board), checked and unchecked ({ ac?: number[], dod?: number[] }, each item's 1-based number in the list as that command saved it). No author field. The same shape in TypeScript and YAML.
2. Storage: parseTask reads workflow_history leniently, like field_updated_at, keeping readable entries. serializeTask writes it as the last owned key. File format (Q6, compact numbers): entries in block style, checklist numbers on one line, from one YAML writer option in stringifyFrontmatter that both the ordinary save and patchFrontmatter use. Files without the key open and save unchanged; nothing is backfilled.
3. Recording rules in one module, src/core/workflow-history.ts: recordEnteredBoard(task), recordWorkflowChanges(previous, task, visible, input) for a status change plus box flips of items whose text is unchanged (matched by text, stored by number; no entry for no-ops or for added, removed or reworded items), recordMovedToDrafts(previous, draft, visible) and mergeWorkflowHistories(histories). The module computes the prior status itself with statusBefore.
4. Call sites in core: recordFieldChanges (src/core/task-fields.ts) calls recordWorkflowChanges, so CLI edits (single and batch), browser edits, board moves (browser and TUI) and the TUI editor share one rule. saveLockedTask passes statusBefore to the onStatusChange callback. editTaskInTui patches field_updated_at and workflow_history with keepEntryPositions, so both stay where the ordinary save writes them. writePreparedTask (task creation) and promoteDraftFile call recordEnteredBoard; demoteTaskWithUpdates calls recordMovedToDrafts. Archive, restore, cleanup and delete move or remove the file unchanged and record nothing. Drafts record nothing while they are drafts.
5. Cross-branch view: resolveTaskFields shows the entries of every visible copy, duplicates removed, ordered by at. Edits append only to the local file.
6. CLI display: task view --plain adds a Workflow History section when entries exist; task view --json adds workflowHistory (null or [] for absent values, per the JSON contract). CLI-INSTRUCTIONS.md documents what is recorded, when a history is complete, that a number is the item's number at that moment and can point at a different item after a later removal, the JSON fields and the cross-branch rule.
7. Tests: src/test/task-workflow-history.test.ts covers CLI and browser writes with equivalent histories and the file format, no-op and unrelated edits, reopen with custom statuses, archival and reload, legacy and unreadable Markdown, renumbering, the TUI editor and its key positions, and draft promotion and demotion; src/test/task-field-history.test.ts covers the cross-branch view.
8. Verify: bun run check:types, bun run check ., focused tests and bun run test; then the simplicity review, codehygiene and the specification and quality reviews CLAUDE.md requires.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Review round: the file format is compact numbers (Q6): one YAML writer option in stringifyFrontmatter, shared by the ordinary save and the terminal editor path; a before and after serialization of all 1020 records in this repository changed only the synthetic workflow_history sample. patchFrontmatter gained keepEntryPositions, used by the terminal editor, so an editor save no longer moves workflow_history and field_updated_at to the top of the frontmatter. The history recorders compute the prior status themselves. Comments and CLI-INSTRUCTIONS.md now state when a history is complete (first entry with a status and no from), that from is absent on checkbox-only entries, and that the promoting command's ticks are part of the starting state.

Final review round: CLI-INSTRUCTIONS.md now says that changes made to a draft are not recorded, including boxes checked by the command that promotes it. The in-place entry span in patchFrontmatter is back to indented lines only, as before this task, and its unit test is gone; a hand-formatted list written at column 0 still fails closed with the existing error. recordFieldChanges has a one-line doc comment: it covers every save of an existing task, while creation, promotion and demotion record through recordEnteredBoard and recordMovedToDrafts.

Evidence by criterion (src/test/task-workflow-history.test.ts unless named): AC1 and AC3 by "records one entry per command and none for no-ops, unrelated edits, or added and reworded items" and the timestamp checks in the creation test; AC2 by "keeps custom statuses and every revisit after archival and reload"; AC4 by "opens and saves a task without history as before"; AC5 by the CLI and browser test, which reads the list back from the task file and asserts its frontmatter lines; AC6 by the exact entry comparisons in every test, which allow no other key, and the JSON view assertion; AC7 by "records the same history for the same changes made from the CLI and from the browser" (task view --json) and the plain task view assertions; AC8 by "starts the history when a task is created or a draft is promoted". DoD 4 by the same tests plus the terminal editor test and the cross-branch test in src/test/task-field-history.test.ts.

Verification after the final edits: bun run check:types (no type errors in 513 files), bun run check . (380 files, no fixes) and the focused tests (task-workflow-history, task-field-history, markdown, cli-json-output, status-callback: 103 pass, 0 fail). The full bun run test of the previous round gave 1887 pass, 12 skip and 3 failures, all in scripts/update-nix.test.cjs, which requires a newer Node.js than this machine has (v24.13.0); this task does not touch that file. The final edits since that run are one documentation sentence, one doc comment and the removal of one regex alternative with its unit test, so the full suite was not rerun.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog now keeps a workflow history in each task file's frontmatter (workflow_history): one entry per command that puts the task on the board, changes its status, or checks or unchecks acceptance criteria or Definition of Done items, with the time and never the author. A person reads it in backlog task view, as a Workflow History section in plain output and as workflowHistory in --json, and the CLI, TUI and browser record the same entries for the same change. The rules live in src/core/workflow-history.ts, called from recordFieldChanges for every save of an existing task and from task creation, draft promotion and demotion; CLI-INSTRUCTIONS.md documents the format and when a history is complete. Known limits: the history shows only in task view (plain and JSON); browser list responses carry the field with no consumer yet; on a task that has neither key yet, the first terminal editor save adds field_updated_at and workflow_history at the top of the frontmatter once; identical entries from the same second show once in the cross-branch view.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-14T20:43:36Z by @claude

> Where should the history be stored?
>
> Recommended: in the task file's frontmatter, as one ordered list written by the shared code that already stamps `field_updated_at`. For example:
>
> ```yaml
> history:
>   - { at: '2026-12-14T20:23:24Z', status: In Progress, from: To Do }
>   - { at: '2026-12-14T20:25:10Z', checked: [1, 2, 3] }
>   - { at: '2026-12-14T20:26:44Z', status: Done, from: In Progress }
> ```
>
> It travels with the task through archive, branches and merges, works without Git, and needs no second parser. A section in the task body would need its own line grammar, which custom status names make fragile.
>
> Not recommended: a file beside each task (two files to keep together on every archive, rename and delete) or one project-wide log (every branch appends to the same place, so merges conflict).

Answered 2026-12-14T20:43:36Z by @alex

> Yes, store it in the task file's frontmatter.

### Q2

Asked 2026-12-14T20:43:37Z by @claude

> Should checking and unchecking acceptance criteria and Definition of Done items be recorded along with status changes?

Answered 2026-12-14T20:43:38Z by @alex

> Yes, record checklist ticks too.

### Q3

Asked 2026-12-14T21:13:29Z by @claude

> Which frontmatter key should hold the history?
>
> - `history`: short and matches the Q1 example. A user's own `history` key of another shape would be replaced on the next save, and the word is already used by the Git field-version code (`taskHistory()`, `recordHistory()`), which invites confusion.
> - `workflow_history` (TypeScript and JSON `workflowHistory`): no realistic collision and no clash in the code; slightly longer.
> - `status_history`: misleading, because entries also hold checklist changes.

Answered 2026-12-14T21:13:30Z by @alex

> workflow_history.

### Q4

Asked 2026-12-14T21:13:31Z by @claude

> Should a checklist entry name items by number or by text?
>
> - By number, for example `checked: { ac: [1, 2], dod: [1] }`: compact. A number is the item's number when the command saved the list, so after a later removal renumbers the list an older number can point at a different item.
> - By text: explains itself and survives renumbering, but copies the text of every ticked item into the frontmatter, and long items fold over several YAML lines.
> - Both: the largest form, and the numbers still go stale.

Answered 2026-12-14T21:13:31Z by @alex

> By number.

### Q5

Asked 2026-12-14T21:13:32Z by @claude

> Should creating a task or promoting a draft record a first entry?
>
> - Yes, `{ at, status }` with no prior status: a history that starts with such an entry is complete since the task entered the board, and a task without entries is one whose history is unknown. Every new task gets one more frontmatter line.
> - No: a new task without changes cannot be told apart from a task created before this feature.
> - An empty list as a marker: a hidden convention that a writer dropping empty lists would silently erase.

Answered 2026-12-14T21:13:32Z by @alex

> Yes, record it.

### Q6

Asked 2026-12-14T22:20:47Z by @claude

> How should workflow_history entries be laid out in the file? Line counts are for a task with three status entries and two tick commands, including the key line.
>
> - Block style (24 lines): the YAML writer's default. Every ticked number takes its own line, so tick entries grow with the number of items.
> - One line per entry (6 lines): needs a second YAML dump spliced into the header, because the writer's global flow level would also change how long strings in other lists are written.
> - Compact numbers (13 lines): entries stay in block style and the tick numbers go on one line, such as `checked: {ac: [1, 2, 3], dod: [1]}`. It is one writer option that applies to all owned data nested three levels deep; today only these numbers are that deep.

Answered 2026-12-14T22:20:48Z by @alex

> Compact numbers.
<!-- SECTION:QUESTIONS:END -->
