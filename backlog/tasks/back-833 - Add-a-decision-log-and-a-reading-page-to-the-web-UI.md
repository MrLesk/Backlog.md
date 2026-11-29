---
id: BACK-833
title: Add a decision log and a reading page to the web UI
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-29T22:24:00Z'
labels:
  - web
dependencies:
  - BACK-828
  - BACK-740
references:
  - src/web/components/DecisionDetail.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/App.tsx
  - src/markdown/structured-sections.ts
modified_files:
  - src/markdown/structured-sections.ts
  - src/web/components/DecisionStatus.tsx
  - src/web/components/DecisionLog.tsx
  - src/test/web-decision-log.test.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/App.tsx
  - src/web/components/SideNavigation.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/server/browser-export.ts
  - src/web/components/DecisionDetail.tsx
  - src/web/utils/reading-markdown.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/RecordReadActions.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/RecordIndex.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/styles/source.css
priority: medium
type: enhancement
ordinal: 429000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The `/decisions` page already lists decision titles. Each title opens its decision, where the reader can see its status. The sidebar also links to individual decisions. The decision that replaces a superseded one (`superseded_by`, BACK-738) is never shown, the status label has no dark styling, and an ID that does not exist renders a page with a blank ID.

The web redesign approved by the maintainer on 2026-11-23 turns this list into a decision log and updates the reading page. List decisions newest first with status, ID, title and date. The page shows the sections Context, Decision, Consequences and Alternatives in a readable column with an outline, and the status, date, last update and superseded-by as properties.

This slice follows the slice that introduces the colors, type and page shell, and builds on BACK-740, which adds the editor and the status control. It adds no editing path of its own.

To settle with the maintainer at plan review: the drawing shows Accept and Reject buttons on a proposed decision. BACK-745 makes the list of decision statuses configurable, so the plan has to say how such shortcuts map to configured statuses, or leave status changes to the control from BACK-740.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The /decisions page lists every decision newest first with status, ID, title and date, and a superseded decision names and links the decision that replaces it.
- [x] #2 The log can be narrowed by status, using the decision statuses of the project, and by a search box that matches title and ID.
- [x] #3 The sidebar has one Decisions entry with the decision count in place of the decision list.
- [x] #4 A decision opens as a reading page with the title, ID and date, the sections Context, Decision, Consequences and Alternatives in that order, and an outline of them. An empty section says that nothing is recorded, and text the file holds outside the four sections is still shown.
- [x] #5 The page shows status, date, last update and superseded-by as properties, and a superseded decision links to the decision that replaces it.
- [x] #6 A decision in the proposed status is marked as waiting for a decision in the log and on its page.
- [x] #7 The status is changed only through the control and save path that BACK-740 provides.
- [x] #8 An ID that does not exist shows a not-found message with a link back to the log.
- [x] #9 The log offers New decision, and the log and the page have clear empty, loading and error states in light and dark.
- [x] #10 Both are checked in the running browser UI in light and dark, at desktop and narrow widths, and with the keyboard alone, and tests cover the log order, the status filter and the not-found state.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build the Decisions log from the loaded project records and configured decision statuses. Show newest dates first, title and ID search, supersession links, one sidebar entry and the existing create route. Match frame 9 of the November 24 design export.
2. Present the reading page using the shared Docs and Decisions reading layout, with the four ordered sections, links in the outline, proposed banner, metadata and supersession. Use the existing Markdown section parser so the page also shows writing outside those sections. Distinguish missing records from other read failures. Preserve ambiguous-ID, archived and static-export behavior.
3. Keep Edit and Save in BACK-740; the proposed banner is informational. BACK-831 supplies Open in editor. Use the approved BACK-828 colors, recorded changes and frames 10 and 13 for visual verification.
4. Exercise the log, reader and forms in a running browser at 1440 px and a narrow width, in both themes and by keyboard. Test ordering, custom statuses, missing records, outside Markdown and the full existing save/archive contracts. Verify types and Biome.

After both record trees have left the sidebar, use the original expanded desktop sidebar width, 30px rows and 13px labels. Preserve the collapsed rail and mobile drawer touch targets.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared the running log and reader with the original design frames 9, 10 and 13. Chrome verified desktop at 1440px, the 390px drawer, both themes, keyboard-only opening and closing, status and ID filters, replacement links, New decision and the missing-ID link. Isolated browser responses also verified list and reader loading, empty and error states. An export retained custom status filters and made no API calls. Expanded navigation measured 224px wide with 30px rows and 13px labels; drawer rows measured at least 44px.

Final reader comparison corrected list spacing in Docs and Decisions. Four-item lists now measure 108px with a 20px indent, zero outer margins and 4px between items. Running Chrome confirmed nested list markers and ordered starts, mixed checkboxes and plain items, table cells, and the existing task-description layout.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Decisions log sorts by the stored instant, supports project status filters and title or ID search, and links superseded records to their replacements. The reader shares the Docs layout, keeps additional handwritten Markdown, and links its outline to the four managed fields. Status changes use the existing editor. All 162 focused tests passed, as did types, Biome, the CLI build, desktop/mobile browser checks and a read-only export.
<!-- SECTION:FINAL_SUMMARY:END -->
