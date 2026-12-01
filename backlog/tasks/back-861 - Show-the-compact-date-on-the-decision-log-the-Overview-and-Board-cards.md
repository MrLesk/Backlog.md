---
id: BACK-861
title: Show the compact date on the decision log, the Overview and Board cards
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:45Z'
labels:
  - web
dependencies:
  - BACK-857
references:
  - src/web/components/StoredDate.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/TaskCard.tsx
type: enhancement
ordinal: 454000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Lists show dates in one compact form: today, yesterday, a number of days up to a week, then the date without a time, with the full stored value on hover. The Tasks list and the documents index follow it. Three places do not. The decision log prints the full date and time, which wraps onto two lines in its narrow column. The Waiting for you rows of the Overview print the raw stored date and ignore the configured date format. A Board card prints the created date and the updated date side by side, so a task created today reads "today Updated: today".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Decision log rows show the date of the decision in the compact form on one line
- [ ] #2 Waiting for you rows on the Overview show their dates in the compact form and follow the configured date format of the project
- [ ] #3 A Board card shows one date, the last change of the task in the compact form, as the List row does; the due date stays as it is
- [ ] #4 Each compact date keeps the full stored value on hover, as in the Tasks list
- [ ] #5 Tests cover the three places
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
