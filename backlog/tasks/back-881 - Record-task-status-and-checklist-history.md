---
id: BACK-881
title: Record task status and checklist history
status: To Do
assignee: []
created_date: '2026-12-04T10:07:00Z'
updated_date: '2026-12-14T20:43:38Z'
field_updated_at:
  content: '2026-12-14T20:43:38.440Z'
labels: []
dependencies: []
type: feature
ordinal: 409000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A timeline should explain how a task actually moved through work, including revisits. A current status and last-updated date cannot tell that story. The checklists have the same gap: nothing shows whether criteria were checked as the work progressed or all at once just before Done.

Keep the history local, human-readable and usable from the canonical CLI. This is task-level workflow history, not time tracking, agent telemetry, or Git commit reconstruction. Git could not supply it anyway: Git is optional, and after squash merges most recent task files in this repository have a single commit.

Limits the history must respect:

- Backlog does not know who runs a command, and one assignee name is shared by many agent sessions. An entry records what changed and when, never who. The live activity panel (BACK-835) follows the same rule.
- Only changes made through Backlog commands are recorded. A hand edit to the file leaves no entry; the prior status on each status entry keeps that gap visible.
- Edits to the title, description, labels, plan or notes are not history events. The file diff shows them better than a log line could.

Open points for plan review: the key names of an entry, how an entry tells acceptance criteria from Definition of Done items, and what an older entry means after a criterion is removed and the rest are renumbered.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Changing a task’s workflow status records the prior status, new status, and transition timestamp; a no-op status change or unrelated edit creates no event.
- [ ] #2 The history retains custom status names and every repeated visit, including Done → In Progress → Done, after reload and archival.
- [ ] #3 Checking or unchecking acceptance criteria or Definition of Done items records which items changed and when; items changed by one command form one event, and setting an item to the state it already has creates no event.
- [ ] #4 Existing tasks without recorded history still open and edit normally; past transitions and checks are not guessed or backfilled.
- [ ] #5 The history is stored as one ordered list in the task file's frontmatter; no second file, project-wide log or Git lookup is involved.
- [ ] #6 No history entry names who made the change.
- [ ] #7 A human can inspect history from the CLI, and equivalent CLI and browser changes produce equivalent history.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Cover CLI and browser writes for status and checklist changes, no-op edits, reopen, archival, and legacy Markdown with focused tests.
<!-- DOD:END -->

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
<!-- SECTION:QUESTIONS:END -->
