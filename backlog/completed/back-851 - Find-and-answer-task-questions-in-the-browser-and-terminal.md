---
id: BACK-851
title: Find and answer task questions in the browser and terminal
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:26:00Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskDetails.tsx
  - src/web/lib/task-filters.ts
  - src/server/project.ts
modified_files:
  - src/web/lib/api.ts
  - src/server/project.ts
  - src/web/lib/task-filters.ts
  - src/web/components/TasksPage.tsx
  - src/web/components/Layout.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/TaskQuestions.tsx
  - src/ui/components/task-questions.ts
  - src/web/components/TaskDetails.tsx
  - src/ui/task-viewer-with-search.ts
  - src/ui/unified-view.ts
  - src/ui/board.ts
  - src/ui/footer-content.ts
  - src/ui/components/help-popup.ts
  - src/test/tui-task-viewer-focus.test.ts
  - src/test/web-tasks-page.test.tsx
  - src/cli.ts
  - src/test/footer-content.test.ts
  - src/test/web-task-detail-deeplink.test.tsx
ordinal: 444000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Humans need to see which tasks need an answer and reply directly in the context of the task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task page and side panel share Fable's body Q&A design. A project Needs feedback filter lists each task once until its last unanswered question is answered.
- [x] #2 Terminal users can find tasks needing feedback, read questions, ask and answer. Browser navigation and filtered return paths are preserved.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the existing project task update route and revision queue for numbered questions and answers. 2. Add the approved Q&A section to the shared task body and a URL-backed Needs feedback view in project navigation. 3. Add equivalent discovery, reading and editing in the terminal task browser. 4. Verify live and published readers, filtered navigation and terminal behavior against Core.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser task body and terminal details expose numbered questions and answers. The project feedback filter uses the shared unanswered-question predicate. Desktop and mobile panel/page checks passed, including returning to the filter after the last answer, read-only published data with no API traffic, and a complete browser save with the live socket disconnected. A real terminal session verified asking, answering and board/list navigation. Regression tests cover focus after a row disappears and a late terminal detail read selecting the wrong task. Type and Biome checks and 125 focused tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
