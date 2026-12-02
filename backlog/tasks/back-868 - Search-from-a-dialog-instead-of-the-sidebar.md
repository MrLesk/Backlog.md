---
id: BACK-868
title: Search from a dialog instead of the sidebar
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:12Z'
updated_date: '2026-12-02T01:06:39Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/SideNavigation.tsx
  - src/web/components/Modal.tsx
  - src/web/utils/search-command-query.ts
  - src/web/lib/api.ts
  - src/web/components/Layout.tsx
  - src/web/App.tsx
modified_files:
  - src/web/components/Modal.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/SearchDialog.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/Layout.tsx
  - src/web/App.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-search-dialog.test.tsx
type: enhancement
ordinal: 461000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Search results open inside the sidebar, which is 232 px wide. Titles are cut after a few words, every result carries a relevance percentage that tells a reader nothing, and the results push the navigation out of view. The approved design opens search in a dialog with room for the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The search field of the sidebar and Ctrl or Cmd+K open a search dialog; typing lists the matching tasks, documents and decisions grouped by kind, each with its mark, ID and title
- [x] #2 No relevance score is shown, and the results keep the order the search returns
- [x] #3 The arrow keys move through the results, Enter opens the chosen one, and Escape closes the dialog and returns focus to where it was
- [x] #4 A task result opens the task the way a list row does, and a document or decision result opens its page
- [x] #5 The search text accepts what the sidebar search accepts today, including its type and status filters
- [x] #6 The dialog says when it is searching, when nothing matches and when the search failed
- [x] #7 The dialog uses the shared dialog frame, traps focus and has an accessible name
- [x] #8 A read-only browser searches as it does today
- [x] #9 The sidebar no longer lists results, and opening search from the navigation drawer closes the drawer
- [x] #10 At 390 px the dialog fits the screen, and it reads correctly in light and dark with the shared tokens only
- [x] #11 Tests cover opening by field and by shortcut, the grouping, keyboard choice of a result and the three states
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Plan approved in review, with top placement for the dialog, DocumentMark shared from the Docs list, the button text "Search or jump to", the query kept between openings and all 15 results listed; updated after the review round.

1. The sidebar (SideNavigation.tsx) stays the owner of every way into search. In a project its search field becomes a button drawn as the field, as in the approved drawings: the search magnifier, "Search or jump to" at the size of the navigation rows, and a ⌘K key (no key in the navigation drawer). That button, the collapsed sidebar's search icon and Ctrl or Cmd+K call one openSearch(): it closes the navigation drawer first (the drawer is a modal dialog that would cover search) and opens the search dialog. The sidebar keeps the search text (searchQuery) while the dialog is closed, so search opens again on the last search, its text selected and searched at once. The dialog is rendered into document.body through a portal, because on a narrow screen the sidebar sits inside the drawer's dialog element, which is hidden once closed. The result list, its states and the search request leave the sidebar. The workspace view keeps Find project as it is (projectFilter; BACK-869 changes it), and only Find project uses the helper that expands the sidebar and moves focus; the chevron leaves focus where it is.
2. New SearchDialog.tsx: the shared Modal titled "Search", opened near the top of the screen, with a search field (the look of the toolbar search fields, placeholder "Search or jump to"), a status line and the results. It searches 200 ms after typing, through useBrowserAccess().apiClient as before (a read-only export searches its snapshot), with parseSearchCommandQuery and the rule, moved from the sidebar, that a task filter limits the results to tasks. It asks for 15 results as the sidebar did and lists all of them, without scores.
3. Accessible pattern: the field is a combobox with a listbox, as in ChipInput. Focus stays in the field, so typing keeps refining, and aria-activedescendant names the chosen result. The search's best match, its first result, is chosen when results arrive, wherever its kind is listed; ArrowDown and ArrowUp move the choice in the order of the list and wrap, and the pointer chooses the row it moves over. The chosen row has the hover background and a 2 px accent-strong bar. Enter clicks the chosen result's link, so the keyboard opens a result exactly as a mouse click does, including the unsaved-edits question of an open task. An Enter pressed while the text is still being searched waits for that text's answer and opens its best match, or nothing when it finds nothing; typing again drops it, so a result of older text never opens. Escape closes the dialog and Modal returns focus; Modal leaves Escape to a combobox whose list is open, so the dialog handles it while results are listed. Each option is the result's own link, out of the tab order: TaskLink for a task, a Link to its page for a document or decision, so Ctrl or Cmd-click and middle-click still open a new tab.
4. The result list is a plain function of the results it is given: one group per kind, in the order backlog search --plain prints them (Tasks, Docs, Decisions; captions from APP_PAGES), each keeping the search's order. A row shows the kind's mark, the ID in mono (one width for the whole list, so every title starts at the same place) and the title, which wraps. Task: StatusMark with the project's statuses, named by its status for screen readers. Decision: DecisionStatusMark, named by its status. Document: DocumentMark, shared with the Docs list, and the ID as that list shows it (./path for a Markdown file). The list takes the height left below the field and scrolls on its own.
5. States: a status line under the field says "Searching…", "No matching results" or "Search failed" (blocked color). Earlier results stay listed while the next search runs, so the list does not flicker while typing.
6. A plain click on a result, and Enter, close the dialog inside the click, in the same update as the navigation, so focus is back on what opened search before App mounts the task page, which gives focus back there when it closes. A click with a modifier key or another button opens a new tab and leaves the dialog open.
7. Shared files: Modal.tsx: Tab wraps over the controls Tab reaches, skipping tabindex -1 (the result links), and a placement option ("center" by default; "top" opens 12vh below the top on a wide screen and makes the body a column that shrinks to the height left, so a child with min-h-0 scrolls on its own). Layout.tsx and App.tsx pass the project's statuses to the sidebar. DocumentationIndex.tsx exports DocumentMark.
8. Tests: src/test/web-search-dialog.test.tsx covers opening by field and by Ctrl or Cmd+K, Escape returning focus with and without results, grouping and order without scores, the query syntax reaching the search, the best match chosen first, arrow keys and the pointer, Enter on a task and on a decision, Enter before the answer, the query kept, selected and searched at once on reopening, the three states, the focus trap, the drawer closing, no results in the sidebar, and a read-only export searching its snapshot. The four cases of web-task-detail-deeplink.test.tsx that typed into the sidebar field search through the dialog instead; one also checks that the chevron leaves focus where it is.
9. Checks: check:types, check ., the focused tests and the full test run; the dialog at 390 px and in light and dark in a built browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as planned. One change from the reviewed plan: the dialog closes without flushSync. App opens a task page in its route effect, after the navigation's update, so the dialog's close in that same update already gives focus back before the task page takes its opener. The case "keeps a filtered board query when a search result opens and closes" in web-task-detail-deeplink.test.tsx asserts that closing a task opened from search returns focus to the search button; it passes with and without flushSync, so flushSync would add nothing.

Checked by tests failing without the change: the focus trap case of web-search-dialog.test.tsx fails without the Modal Tab fix (Shift+Tab from Close lands on a result link).

Verified in a built browser (headless Chrome, scratch copy of a sample project): button, Ctrl and Cmd+K, arrow keys round the ends, Tab and Shift+Tab inside the dialog, Enter opening a task over the Tasks page with focus on the task, Escape closing the task with focus back on the search button, reopening on the last search with its text selected, a click on a decision opening its page, the three states, the drawer closing at 390 px, no sideways scroll at 390 px. In a scratch workspace the Overview keeps Find project (Ctrl or Cmd+K focuses it, typing filters the projects) and a selected project's sidebar opens the dialog.

Review round: an Enter pressed while the text is still being searched waits for that text's answer and opens its best match, or nothing when the search finds nothing; typing again drops that Enter. The test for it failed before the fix (Enter opened the best match of the previous text). The search's best match, its first result, is chosen first wherever its kind is listed. The pointer chooses the row it moves over; the chosen row has the hover background and a 2 px accent-strong bar, and rows have no hover look of their own. One ID width for the whole list. Reopening searches the kept text at once. The field has the placeholder "Search or jump to" and the toolbar search field's look; the sidebar button has a 13 px label and the dialog's magnifier (SearchIcon). Modal's top placement makes the body a column that shrinks to the height left, so the list takes the height below the field and scrolls on its own. In the sidebar, projectFilter (Find project) and searchQuery (the dialog) are separate states, the chevron leaves focus where it is, and the focus helper serves Find project only.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Search moved from the sidebar into a dialog, so results get room and the navigation stays in view. In a project, the sidebar's field is a button ("Search or jump to", ⌘K); it, the collapsed sidebar's icon and Ctrl or Cmd+K open SearchDialog, closing the navigation drawer first. The dialog uses the shared Modal near the top of the screen: a combobox field and a listbox of results grouped Tasks, Docs, Decisions, in the search's order, without scores. Each row is the result's own link (TaskLink for a task, its page for a document or decision) with its mark, mono ID and title. The best match is chosen first; the arrow keys and the pointer choose, Enter opens (after the answer, when the text is still being searched), and Escape closes and returns focus. The query syntax, the read-only snapshot search and Find project in the workspace view work as before.

Shared changes: Modal's Tab trap skips tabindex -1, and its top placement lets a list take the height left and scroll on its own. DocumentationIndex exports DocumentMark. Layout and App pass the project's statuses to the sidebar.

Verified by src/test/web-search-dialog.test.tsx (10 cases) and the updated sidebar cases of web-task-detail-deeplink.test.tsx, by check:types, check . and all 490 web tests, and in a built browser in light and dark at 1440 and 390 px. Not verified: screen readers, Safari, Firefox and touch keyboards. BACK-869 builds workspace-wide search on this dialog.
<!-- SECTION:FINAL_SUMMARY:END -->
