---
id: BACK-832
title: Add a documents index and a reading view to the web UI
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-30T00:51:00Z'
labels:
  - web
dependencies:
  - BACK-828
references:
  - src/web/components/DocumentationDetail.tsx
  - src/web/lib/docs-tree.ts
  - src/web/components/SideNavigation.tsx
  - docs-and-decisions
  - markdown-viewer
  - app-shell
  - web-server
  - api-client
modified_files:
  - src/test/server-documents-endpoint.test.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/components/RecordPage.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/lib/app-pages.ts
  - src/web/lib/docs-tree.ts
  - src/web/components/DocumentationIndex.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-documentation-index.test.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/App.tsx
  - src/test/mermaid.test.ts
  - src/web/utils/mermaid.ts
  - src/test/web-record-archive.test.tsx
  - src/web/components/OpenInEditor.tsx
  - package.json
  - bun.lock
  - src/test/mermaid-markdown.test.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/styles/source.css
  - src/test/web-document-properties.test.tsx
  - src/web/components/PropertySelect.tsx
  - src/test/web-ambiguous-id.test.tsx
priority: medium
type: enhancement
ordinal: 428000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The `/documentation` page already lists document titles. Each title opens its document. The sidebar also has a folder tree. The document page shows the raw ID, a fixed "Documentation" label and the full file path, but never the type or the tags, which only the CLI can set. A body that starts with its own level-one heading repeats the title, and the reading styles depend on a class that has no effect in this build.

The web redesign approved by the maintainer on 2026-11-23 builds on this list and updates the reading view. Group the documents by folder and show each document’s type, tags and last update. The reading view shows the title once, a line with the ID, type and dates, the text in a readable column, an outline of the headings, and the type and tags as properties that can be changed.

This slice follows the slice that introduces the colors, type and page shell. It uses the document commands that exist when it is picked up; BACK-741 and BACK-742 may rename or extend them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The /documentation page lists every document with title, ID, type, tags and last update, grouped by folder under collapsible headers with top-level documents first.
- [x] #2 The index can be narrowed by type and by a search box that matches title and ID.
- [x] #3 The sidebar has one Docs entry with the document count in place of the document tree.
- [x] #4 A document opens as a reading page that shows the title once, a line with ID, type, updated and created dates, and the rendered Markdown in a readable column with working styles for headings, lists, tables, code, callouts and Mermaid diagrams.
- [x] #5 The reading page shows an outline of the document headings that scrolls to the chosen heading.
- [x] #6 Type and tags are shown on the page and can be changed there through the same core update the CLI uses, and saving without a change sends no request.
- [x] #7 Edit and Archive keep working, and creating a document asks for title, type and folder in labeled fields.
- [x] #8 The index and the page have clear empty, loading and error states in light and dark.
- [x] #9 Both are checked in the running browser UI in light and dark, at desktop and narrow widths, and with the keyboard alone, and tests cover the folder grouping, the type filter, and a type or tag change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Build on the BACK-831 document editor action and the November 25 Docs implementation plan. Use frames 7 and 8 of the approved Claude export and the task acceptance criteria. Confirm sidebar sizing, index order, leading heading handling and the existing creation route before changing the UI.
1. Preserve document write semantics. Allow partial type or tag changes on the existing HTTP update route without resending Markdown, using the same Core update as the CLI. Send only changed fields and test that the body stays intact.
2. Replace the sidebar tree with one Docs link and count, and bring the folder groups into the index. Make each document a normal link. Keep the selected type and title/ID search in the URL, with usable loading, empty and error states.
3. Use the documented two-column reader and shared record header with breadcrumb, actions and Close. Keep theme-aware, styled Markdown, diagrams, and an outline that moves to the actual rendered headings. Preserve ambiguous-ID and archived/static read-only behavior, current editor, labeled creation fields, and archive flow.
4. Preserve local document edits and focus through live updates, retain changed properties and prevent stale responses from changing another document. Keep component responsibilities close to the data or layout they own. Coordinate shared index/reader components with Decisions.
5. Test folder grouping, filtering, property writes, identity and read-only mode. Compare rendered pages to both design frames in Chrome and verify keyboard, narrow and dark layouts and the exported site. Complete type, lint, focused/full test and build checks, followed by the required reviews.

6. Apply the approved choices: order each folder by its most recent document updates, keep the existing New doc page and remove an opening H1 only when it matches the title. Final desktop sidebar sizing follows in BACK-833.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The November 24 Claude PDF and its Docs.dc.html, Doc.dc.html and backlog.css sources were verified against the running index and reader. Folder rows measure 34px and document rows 42px. The index, outline, property edits, no-op Save, live update during a title edit, creation and archive were checked in Chrome, including light/dark, narrow layouts and a Docs-only static export. The source has no mobile frame. Cold and full-context reviews found and prompted fixes to heading anchors, outline navigation after a theme change, narrow scrolling and an ID that becomes ambiguous on refresh.

Compared the frame 8 callout with the original CSS in Chrome. In both themes, the note ends 24px before the next section rule, its four 1px borders use the line color, and inline code uses the panel background. Verified inline code in a nested list and bold text, plus a fenced code block inside a callout.

The maintainer approved newest-updated first in each folder, the existing New doc page, and hiding an opening H1 only when its text matches the record title. The document index uses the creation time until the first edit. Chrome and static export checks cover the two-level order, both H1 cases, creation with title, type and folder, and a CLI update that moved the document to the top of its own folder. The DOM test compares different UTC offsets. Both themes passed loading, empty, missing, failed-request, and Retry checks in Chrome. BACK-833 implements the narrower desktop sidebar after the Decisions tree is removed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Docs index groups records by folder, with the most recently updated first, and supports type and title or ID filters. Its reader preserves authored Markdown and provides an outline, editable type and tags, and the existing create, edit and archive flows. Verified live and exported pages in Chrome in both themes, at desktop and narrow widths, including keyboard navigation, error recovery, and updates from the CLI. Type checks, Biome, the build, and the focused tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
