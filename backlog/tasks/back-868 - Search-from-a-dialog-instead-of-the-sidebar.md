---
id: BACK-868
title: Search from a dialog instead of the sidebar
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:12Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/SideNavigation.tsx
  - src/web/components/Modal.tsx
  - src/web/utils/search-command-query.ts
  - src/web/lib/api.ts
type: enhancement
ordinal: 461000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Search results open inside the sidebar, which is 232 px wide. Titles are cut after a few words, every result carries a relevance percentage that tells a reader nothing, and the results push the navigation out of view. The approved design opens search in a dialog with room for the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The search field of the sidebar and Ctrl or Cmd+K open a search dialog; typing lists the matching tasks, documents and decisions grouped by kind, each with its mark, ID and title
- [ ] #2 No relevance score is shown, and the results keep the order the search returns
- [ ] #3 The arrow keys move through the results, Enter opens the chosen one, and Escape closes the dialog and returns focus to where it was
- [ ] #4 A task result opens the task the way a list row does, and a document or decision result opens its page
- [ ] #5 The search text accepts what the sidebar search accepts today, including its type and status filters
- [ ] #6 The dialog says when it is searching, when nothing matches and when the search failed
- [ ] #7 The dialog uses the shared dialog frame, traps focus and has an accessible name
- [ ] #8 A read-only browser searches as it does today
- [ ] #9 The sidebar no longer lists results, and opening search from the navigation drawer closes the drawer
- [ ] #10 At 390 px the dialog fits the screen, and it reads correctly in light and dark with the shared tokens only
- [ ] #11 Tests cover opening by field and by shortcut, the grouping, keyboard choice of a result and the three states
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
