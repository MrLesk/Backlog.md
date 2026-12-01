---
id: BACK-857
title: Show open questions on task rows, cards and the Overview
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T20:49:27Z'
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
- [ ] #3 In the Needs feedback view each row also shows the text of the oldest unanswered question on one line and says how many more are open
- [ ] #4 Waiting for you on the Overview lists each task that has unanswered questions, in every project, with the task ID, the question text, the project and when it was asked; the Waiting for you count includes these entries
- [ ] #5 Opening such an entry from the Overview opens the task with the question in view
- [ ] #6 The marks and the Overview entries cover the same tasks as the Needs feedback count in the sidebar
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
