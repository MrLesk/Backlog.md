---
id: BACK-857
title: Show open questions on task rows, cards and the Overview
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T20:49:27Z'
updated_date: '2026-12-01T23:49:00Z'
labels:
  - web
dependencies:
  - BACK-851
  - BACK-834.3
references:
  - src/utils/task-questions.ts
  - src/web/components/TaskList.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/lib/workspace-overview.ts
  - src/web/components/TaskQuestions.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/WorkspacePage.tsx
modified_files:
  - src/utils/task-questions.ts
  - src/web/components/OpenQuestionsMark.tsx
  - src/web/components/TaskQuestions.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/TasksPage.tsx
  - src/test/web-task-acceptance-progress.test.tsx
  - src/web/components/TaskCard.tsx
  - src/web/lib/workspace-overview.ts
  - src/web/components/WorkspaceOverview.tsx
  - src/web/styles/workspace-overview.css
  - src/web/components/WorkspacePage.tsx
  - src/test/web-tasks-page.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/test/server-workspace-overview-live.test.ts
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/components/SideNavigation.tsx
type: enhancement
ordinal: 450000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task with an unanswered question is waiting for a person, but the browser shows that in only two places: the Needs feedback count in the sidebar, and a chip beside the title once the task is open. List rows and Board cards look the same with or without a question. The Needs feedback view shows which tasks wait but not what is asked. The Overview lists proposed decisions and drafts under Waiting for you, but no questions. A person looking over their projects cannot see that work is blocked on their answer.

Questions already ride on every task the browser loads, and `needsFeedback` in src/utils/task-questions.ts is the shared rule for a task that has an unanswered question. The change shows that existing information in more places and adds no new rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A List row and a Board card of a task with unanswered questions show an open-questions mark with the count; a task without unanswered questions shows none
- [ ] #2 The mark is the same one the open task shows beside its title, so the three places share one component and one wording
- [ ] #3 In the Needs feedback view each row also shows the text of the newest unanswered question on one line, the question the open task lists first, and says how many more are open
- [ ] #4 Waiting for you on the Overview lists each task that has unanswered questions, in every project, with the task ID, the text of the newest unanswered question, the project and when it was asked; the Waiting for you count includes these entries
- [ ] #5 Opening such an entry from the Overview opens the task with the question in view
- [ ] #6 The marks cover the same tasks as the Needs feedback count in the sidebar; the Overview entries cover the tasks in each project working copy, as the other Overview sections do
- [ ] #7 Answering the last open question removes the mark from the row and the card and the entry from the Overview without a reload
- [ ] #8 The mark has an accessible name that states the count and adds no extra tab stop to a row or card
- [ ] #9 The mark and the Overview entries use the shared waiting-for-a-person colors, read correctly in light and dark, and cause no sideways scrolling at phone width
- [ ] #10 Tests cover the mark on rows and cards, the question line in the Needs feedback view and the Overview entries
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Findings that shape the plan:
- The Overview payload (`readWorkspaceProjectData`, `/api/overview?records=true`) already sends every active working-copy task as a full parsed record, so `questions` ride on it; archived tasks are left out. Nothing is added on the server and no request is added per task.
- The sidebar count and the Tasks page read the browser's task list, which also holds tasks found on other branches. The Overview reads each checkout's working copy only, as its other sections do (decided: criterion #6 says so).
- The question shown everywhere is the newest unanswered one: the one the open task's Questions and answers section lists first, which the Needs feedback view and the title chip already focus. The focus effect in TaskDetails stays as it is.
- The Overview never renders in a read-only browser (a static export has no workspace mode). The existing Waiting for you rows ignore write access, so the new entries do too. The export keeps `questions` on its tasks, so marks and the question line show there.

1. Rule: `src/utils/task-questions.ts` gains `unansweredQuestions(task)`, the open questions in the order the task lists them, newest first; `needsFeedback` becomes "has any". `TaskQuestions.tsx` takes its open questions (order and count) from it and keeps only the order of the answered ones; `TaskDetails.tsx` stops counting inline.
2. Mark: new `src/web/components/OpenQuestionsMark.tsx` (one file per mark, like StatusMark and AcceptanceCriteriaProgress). Renders nothing without open questions. With `onShowQuestions` it is today's title chip, unchanged in look and wording ("2 open questions", a button that moves focus to the questions). Without it, the compact mark for rows and cards: a question icon and the count in `you` on `you-bg`, `role="img"` with "2 open questions" as name and tooltip, no tab stop (the StatusMark pattern). One wording function; the icon is exported for the Overview.
3. Task page: `TaskDetails.tsx` renders the mark with `onShowQuestions` beside the title; the inline count goes.
4. List: `TaskList.tsx` puts the mark right after the title link, inside the flexible title column, so the fixed-width detail columns keep lining up. A new required prop `showNewestOpenQuestion` (`TasksPage.tsx` passes `filters.needsFeedback`) adds a second line to the title cell: "Q2" and the newest open question's text, one line cut with an ellipsis in ink-2, then "and N more" kept visible when several are open. Rows with that line keep their priority, ID and status beside the title line at every width (items-start instead of `@5xl:items-center`), so normal rows keep their height and alignment.
5. Board: `TaskCard.tsx` puts the mark in the header row beside the acceptance-criteria ring, and the title link's name adds "2 open questions" the way it already adds criteria progress. Rows' link names stay as they are. Under the Needs feedback filter the Board shows only the matching cards, each with its mark and no question line.
6. Overview data: `src/web/lib/workspace-overview.ts` adds to ProjectOverview `questions` (one entry per task with unanswered questions, in task-list order like In progress and Up next, with its newest open question and how many more) and the project's `dateFormat` from the config the payload already carries.
7. Overview rows: `WorkspaceOverview.tsx`, per project: questions, then proposed decisions, then drafts. The three kinds share one cell layout. A question row: the mark's icon in `you`, task ID in mono, the newest open question's text, the project, "asked" plus the compact StoredDate of that question, and "Answer". It is a TaskLink with `overviewProject` and `questionIndex`, so it opens in the Overview's side panel at `#qN`, like Up next entries and the source-question link of decisions. The shared title cell (`workspace-overview.css`) cuts its text with an ellipsis and keeps "and N more" in view on a wide card and wraps both on a narrow one; drafts use it too. The Waiting for you count includes the entries; the empty text names questions. The other rows' dates stay as they are.
8. Focus: `WorkspacePage.tsx` gives the Overview's main `tabIndex={-1}` and the focus ring, as Layout's main has, so closing the task returns focus to the page when answering removed the entry that opened it.
9. Tests, with each fixture's questions out of number order: extend `src/test/web-tasks-page.test.tsx` (mark name on a row and a card, the card link's name, no new tab stop, none without open questions, the Needs feedback line with the newest question and "and N more", marks gone once the last question is answered); extend `src/test/web-workspace-overview.test.tsx` (question entries first in each project, link to `#qN` of the newest question, its text, "and N more", project, date, count); add one case to `src/test/server-workspace-overview-live.test.ts` (questions ride the payload; answering the last one through the project API notifies the Overview and the task no longer needs feedback); one assertion on the title chip in `src/test/web-task-detail-deeplink.test.tsx`. `src/test/web-task-acceptance-progress.test.tsx` passes the new required List prop.
10. Checks: `bun run check:types`, `bun run check .`, focused tests, `bun run test`, codehygiene on changed files, then commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as planned, with the decisions recorded in the plan:
- `unansweredQuestions(task)` (src/utils/task-questions.ts) returns the open questions newest first, the order the task lists them; `needsFeedback`, the questions section, the marks, the Needs feedback line and the Overview all read it.
- `OpenQuestionsMark` is the one mark: beside the open task's title it is the unchanged chip button; on List rows (after the title) and Board cards (header, beside the criteria ring) it is the compact icon and count with "N open question(s)" as name and tooltip and no tab stop. A card's title link name adds the same wording, as it adds criteria progress.
- In the Needs feedback view each List row shows "Q<n>" and the newest open question on one line, then "and N more"; those rows keep their cells beside the title line.
- The Overview builds its question entries from the existing payload (task-list order, newest open question, count, project date format). Waiting for you lists per project questions, proposed decisions, drafts through one shared cell layout; the title cell keeps "and N more" in view on a wide card (drafts too) and wraps on a narrow one. A question entry opens the task in the side panel at `#qN`, shows "asked" with the compact date and "Answer". The Overview's main is focusable so focus returns to the page when an answered entry disappears.
- Browser check of the Overview, List, Needs feedback, Board, task panel and a static export at 1440, 1024 and 390 px in light and dark: detail columns line up with and without marks (measured), card headers keep their height, answering in the Overview panel moves the entry to the next question and removes it after the last one without a reload, and closing the panel returns focus to the page.

Review round 1, applied:
- One chip: the mark has the shape of the label chips (rounded-chip, `you-bg` fill, `you` text, mono) everywhere. Rows and cards show the speech bubble and the count; beside the task title the same chip is a button (`onClick`) that spells out the wording after the icon, with the focus ring, and still moves focus to the first open question. Card headers with the mark are 20 px tall instead of 16 px, the height of a label chip.
- One glyph: `OpenQuestionsIcon` in OpenQuestionsMark.tsx is the sidebar's speech bubble with a 1.33 px line at every size (non-scaling stroke, the weight of the sidebar's other icons); the sidebar's Needs feedback item, the mark and the Overview's question entries draw it.
- List rows: every row aligns its cells at the top, and the details are at least one title line tall from 64rem; measured at 1440 px, rows with and without tags keep every visible part in place.
- Needs feedback line: the full question as its tooltip, "and N more" in `ink-3`.
- `newestOpenQuestion(task)` beside `unansweredQuestions` names the question for the List line and the Overview (`questionEntries`); the file keeps questions oldest first, the task view lists the open ones newest first.
- The Overview payload check moved into the existing Overview server test (one fixture, one assertion); narrow Overview titles wrap anywhere, so a long URL or path stays inside the card.
<!-- SECTION:NOTES:END -->
