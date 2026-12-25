---
id: BACK-975
title: Group All docs and All decisions by their owning project
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T22:01:56Z'
updated_date: '2026-12-13T22:06:28Z'
field_updated_at:
  status: '2026-12-13T22:06:28.053Z'
  content: '2026-12-13T22:06:28.053Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/WorkspaceNavigation.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/RecordProjects.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: enhancement
ordinal: 554000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The workspace lists mix records with the same IDs from different projects. A folder label can look like a project name. In a nested superproject the index also interprets the local scope marker as the global root. Make the actual record owner clear and use it to open the record.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use All docs and All decisions in aggregate navigation and lists. Show the current root's own records first, followed by projects in tree order with counts. Only group real folders within each owner.
- [x] #2 Keep project filters, archive state, label and status filters, search and direct links. Records with the same ID or folder in two projects stay separate. A nested superproject opens its own local records.
- [x] #3 Preserve standalone and single-project screens. Check both aggregate views at desktop and narrow widths, run related browser tests, type checking and lint.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce duplicate ID and nested project routing cases using the actual index response. Add coverage with identical folder names and move the project checks out of the unrelated supersession test.
2. Share project ordering, filtering, display names and group headings. Put folder controls inside each document group. Match the All tasks naming in each locale.
3. Check records, filters and owner links in Chrome and run quality and regression checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The nested project regression expected /projects/commerce/documentation/1/team-charter but got /projects/@root/documentation/1/team-charter before the fix. Tested two owners using the same record numbers and folder name, a replacement decision, filtering and independent folder expansion. In Chrome, Orbit Cloud appeared first with two docs and one decision. Checked the operations folder, search, proposed status, two routes to the same Commerce decision and 390/768-pixel layouts. 25 related tests passed, including existing unsaved editor and archive coverage. Bun and TypeScript checks, Biome and build passed. Applied the readability review to the list. Kept separate link expectations for docs and decisions to make failures clear.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All docs and All decisions now group records by owner in project order. Files without a folder sit directly under their project. The project filter and headings use the same names. A nested superproject opens its own records, including replacement decisions. Standalone projects retain their local lists.
<!-- SECTION:FINAL_SUMMARY:END -->
