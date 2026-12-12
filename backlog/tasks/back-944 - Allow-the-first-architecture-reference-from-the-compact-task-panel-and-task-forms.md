---
id: BACK-944
title: >-
  Allow the first architecture reference from the compact task panel and task
  forms
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T14:53:00Z'
updated_date: '2026-12-12T15:01:45Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/zh-CN.ts
type: enhancement
ordinal: 524000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People cannot link a new task to the map from the create form or the compact task panel, and deleting the last reference hides the field. The current hint also omits Groma IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A writable compact task can add its first reference without expanding, including after its last reference is removed.
- [x] #2 Create and edit forms accept references. Creation sends them only on Create. Existing task properties retain inline save behavior.
- [x] #3 The input names the supported Groma ID, file and URL formats. Read-only tasks remain read-only.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the existing reference field for each writable task view, including the empty compact panel. Keep existing inline saves and pending creation behavior. Mention Groma IDs in the localized placeholders. Exercise creation, compact edits, removal, and read-only views.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The two task form tests failed before the change and passed afterward. In an isolated browser workspace, created STORE-6 with saved-wishlist-drawer, removed and re-added the only reference in the compact panel, then added cartdrawer in edit mode. Opening the task from the combined map showed both links in Storefront Web. The archived original STORE-5 showed no add or remove controls. Type, Biome and build checks passed, along with 86 DOM tests. Code hygiene reported no issues on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
People can add their first reference on create, edit and compact task views. All nine languages name Groma IDs in the field. Creation waits for Create, and saved tasks keep inline property updates. Verified the forms and read-only state in the browser.
<!-- SECTION:FINAL_SUMMARY:END -->
