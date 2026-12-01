---
id: BACK-857
title: Show open questions on task rows, cards and the Overview
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T20:49:27Z'
updated_date: '2026-12-01T23:52:18Z'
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
- [x] #1 A List row and a Board card of a task with unanswered questions show an open-questions mark with the count; a task without unanswered questions shows none
- [x] #2 The mark is the same one the open task shows beside its title, so the three places share one component and one wording
- [x] #3 In the Needs feedback view each row also shows the text of the newest unanswered question on one line, the question the open task lists first, and says how many more are open
- [x] #4 Waiting for you on the Overview lists each task that has unanswered questions, in every project, with the task ID, the text of the newest unanswered question, the project and when it was asked; the Waiting for you count includes these entries
- [x] #5 Opening such an entry from the Overview opens the task with the question in view
- [x] #6 The marks cover the same tasks as the Needs feedback count in the sidebar; the Overview entries cover the tasks in each project working copy, as the other Overview sections do
- [x] #7 Answering the last open question removes the mark from the row and the card and the entry from the Overview without a reload
- [x] #8 The mark has an accessible name that states the count and adds no extra tab stop to a row or card
- [x] #9 The mark and the Overview entries use the shared waiting-for-a-person colors, read correctly in light and dark, and cause no sideways scrolling at phone width
- [x] #10 Tests cover the mark on rows and cards, the question line in the Needs feedback view and the Overview entries
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Findings that shape the plan:
- The Overview payload (`readWorkspaceProjectData`, `/api/overview?records=true`) already sends every active working-copy task as a full parsed record, so `questions` ride on it; archived tasks are left out. Nothing is added on the server and no request is added per task.
- The marks read the browser's task list, which also holds tasks found on other branches, like the sidebar's Needs feedback count. The Overview reads each project's working copy only, as its other sections do.
- The question a view names is the newest unanswered one: the one the open task's Questions and answers section lists first, which the Needs feedback view and the title chip already focus.
- The Overview never renders in a read-only browser: a static export has no workspace mode. The export keeps `questions` on its tasks, so marks and the question line show there.

1. Rule, `src/utils/task-questions.ts`: `unansweredQuestions(task)` returns the open questions newest first, the order the open task lists them (the file keeps every question oldest first); `newestOpenQuestion(task)` returns the question a view names and how many more are open; `needsFeedback` is "has any". `TaskQuestions.tsx` takes its open questions from `unansweredQuestions`; `TaskDetails.tsx` no longer counts inline.
2. Mark, new `src/web/components/OpenQuestionsMark.tsx`: one chip with the shape of the label chips (rounded-chip, `you-bg` fill, `you` text, mono, 20 px). On rows and cards it shows the speech bubble and the count, with "N open question(s)" as name and tooltip and no tab stop. Beside the open task's title the same chip is a button (`onClick`) that spells out the wording after the icon and moves focus to the first open question. `describeOpenQuestions` is the one wording and `OpenQuestionsIcon` the one glyph: the sidebar's speech bubble with a 1.33 px line at every size, drawn by the mark, the Overview's question entries and the sidebar's Needs feedback item (`SideNavigation.tsx`).
3. Task page: `TaskDetails.tsx` renders the mark with `onClick` beside the title.
4. List, `TaskList.tsx` and `TasksPage.tsx`: the mark follows the title link in the flexible title column, so the fixed-width detail columns keep lining up. Every row aligns its cells at the top and every first-line cell is one title line tall (the details have `@5xl:min-h-5`). `showNewestOpenQuestion` (the Needs feedback filter) adds the question line: "Q<n>" and the text cut on one line, with the full question as tooltip, then "and N more" in `ink-3`.
5. Board, `TaskCard.tsx`: the mark sits in the header beside the acceptance-criteria ring (a header with the mark is 20 px tall), and the title link's name adds the wording as it adds criteria progress. Under the Needs feedback filter cards keep only the mark.
6. Overview data, `src/web/lib/workspace-overview.ts`: `questionEntries` from `newestOpenQuestion`, in task-list order, and the project's `dateFormat`, all from the existing payload.
7. Overview rows, `WorkspaceOverview.tsx` and `workspace-overview.css`: per project, questions, then proposed decisions, then drafts, through one shared cell layout. A question entry shows the speech bubble, the task ID, the question, the project, "asked" with the compact date and "Answer"; it is a TaskLink that opens the task in the side panel at `#qN`. The shared title cell keeps "and N more" in view when a long title is cut on a wide card, and wraps everything, long URLs too, on a narrow one; drafts use it as well. The Waiting for you count includes the entries and the empty text names questions.
8. Focus, `WorkspacePage.tsx`: the Overview's main is focusable like a project page's, so focus returns to the page when an answered entry disappears.
9. Tests, with questions out of number order: `web-tasks-page.test.tsx` (marks on a row and a card, the card link's name, no extra tab stop, the Needs feedback line, marks gone after the last answer), `web-workspace-overview.test.tsx` (entries first in each project, `#qN`, text, "and N more", project, date, count), `server-workspace-overview-live.test.ts` (the payload carries the questions), `web-task-detail-deeplink.test.tsx` (the title button by its name).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decisions made with the coordinator during review:
- Every view names the newest unanswered question, the one the open task lists first; the focus effect in TaskDetails stays as it was.
- The Overview covers each project's working copy (criterion #6), like its other sections; tasks that exist only on other branches are counted in the sidebar but have no Overview entry, and they are read-only in the browser anyway.
- One chip everywhere, with the sidebar's speech bubble as the shared glyph; a Board card header with the mark is 20 px tall instead of 16 px.
- A card's title link names the open questions, as it names criteria progress; row links stay as they were. The Overview action is "Answer". Per project the order is questions, proposed decisions, drafts, and questions follow the task-list order.
- The shared Waiting for you title cell keeps "and N more" in view; the drafts row gets it too and loses its comma. The decision and draft rows keep their raw dates; a separate task brings every list date to the compact form.

Validation:
- `bun run check:types` and `bun run check .` pass; the browser tests, the Overview server test and `task-questions.test.ts` pass on the final base (489 tests in 50 files).
- Full suite before the review round: 3761 pass, 13 skip, 24 fail; the base commit fails the same 24 tests. They are three `scripts/update-nix.test.cjs` cases, 18 decision and record creation CLI tests that break after `offline-mode.test.ts` leaves `process.env.DEBUG` set to the string "undefined" (a pre-existing isolation bug, not fixed here), and three server tests that time out under the full load and pass alone.
- Headless Chrome before and after screenshots, light and dark, of the title chip, List rows, a Board card, Needs feedback rows, Overview entries and the sidebar item; at 1440 px every ordinary row keeps its height and the place of every visible part (measured).
- Browser checks: the detail columns line up with and without a mark; answering in the Overview's panel moves the entry to the next question and removes it after the last one without a reload, and closing the panel returns focus to the page; at 390 px no page scrolls sideways and a long URL wraps inside its Overview card; a static export shows the marks and the question line.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task waiting for an answer is now visible wherever it is listed, not only in the sidebar count and on the open task.

- One mark, `OpenQuestionsMark`, shows the open questions beside the open task's title (a button with the wording that moves to the questions) and on List rows and Board cards (the speech bubble and the count, named "N open question(s)", no tab stop). It shares one chip, one wording and one glyph; the sidebar's Needs feedback item draws the same speech bubble.
- The Needs feedback List adds a line to each row with the newest open question, the one the open task lists first, and how many more are open.
- Waiting for you on the Overview lists, per project and before proposed decisions and drafts, each working-copy task with open questions: its newest question, the project, when it was asked and "Answer", which opens the task in the Overview's side panel at that question.
- One rule in `src/utils/task-questions.ts` (`unansweredQuestions`, `newestOpenQuestion`, `needsFeedback`) feeds the marks, the line, the Overview and the sidebar count. The Overview uses the payload it already loads; the server is unchanged.

Verified with types, Biome, the browser and Overview tests (489 pass on the final base), headless Chrome screenshots in light and dark, and browser checks of live removal, focus return, row alignment and phone width.

Known limits: the Overview leaves out tasks that exist only on other branches, as its other sections do. Waiting for you still mixes raw dates (decisions, drafts) with the compact date of questions until the planned date task. The full suite's 24 failures also fail on the base commit; one cause is `offline-mode.test.ts` leaking `DEBUG`, left for a separate fix.
<!-- SECTION:FINAL_SUMMARY:END -->
