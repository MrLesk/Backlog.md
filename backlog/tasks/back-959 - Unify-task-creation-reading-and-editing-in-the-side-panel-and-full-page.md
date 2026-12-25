---
id: BACK-959
title: Unify task creation, reading and editing in the side panel and full page
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T16:19:28Z'
updated_date: '2026-12-13T16:39:44Z'
field_updated_at:
  status: '2026-12-13T16:39:44.147Z'
  content: '2026-12-13T16:39:44.147Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/App.tsx
  - src/web/components/RecordInspectPanel.tsx
modified_files:
  - src/test/web-markdown-editor-and-panel.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/web/App.tsx
  - src/web/components/ChipInput.tsx
  - src/web/components/DependencyInput.tsx
  - src/web/components/Layout.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/RecordInspectPanel.tsx
  - src/web/components/SearchDialog.tsx
  - src/web/components/Settings.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/components/TaskLink.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskProperties.tsx
  - src/web/components/TaskReferences.tsx
  - src/web/components/TaskSections.tsx
  - src/web/components/TaskSession.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/lib/record-panel.ts
  - src/web/lib/task-links.ts
  - src/web/styles/source.css
type: enhancement
ordinal: 539000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People should be able to work on a task from any entry point without losing context or learning a different editor. The existing popup, linked preview and panel disagree about available actions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One task interface handles creation, reading and editing. New tasks and drafts open in the side panel, with shared fields and actions, project defaults and safe dismissal. Keep Kanban quick add.
- [x] #2 The panel puts compact properties above the description and full pages put them alongside. Switching either way preserves pending text, editing state, selection and scroll. Direct links open full pages.
- [x] #3 Links use the same permission-aware panel with back navigation, including references from a full task. Preserve Groma docking and workspace ownership.
- [x] #4 Verify the affected flows on desktop and narrow screens, including save, cancellation, linked records, task and draft creation and unsaved edits.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Trace task routing, create forms and record references. Cover the approved flows with focused navigation and interaction tests.
2. Share a task view and field components across the panel and page. Use the same controls for new tasks and drafts. Keep the existing task session while changing layout.
3. Route linked tasks to the same editor with back navigation. Verify ownership, edit and save, return paths, default fields, draft handling and Groma docking. Review in isolation from pending motion changes and run repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified creating and saving a task and draft in a test project, dismissing changes, keeping text selection and scroll, and editing linked tasks. Checked a 375 px viewport. In the Orbit workspace, tested List, Kanban, Flow, All tasks and STORE-1 from Groma. The map kept the same iframe through expand, collapse and close. Regression tests reproduced a late archive closing a new panel and a linked file opening twice before the fixes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The side panel and full page share the same task view for creating, reading and editing. Linked tasks open with Back navigation, and the original task keeps its place. Kanban quick add stays available. All 248 browser DOM tests passed, along with type and Biome checks, the CLI build and Chromium checks on desktop and a narrow screen.
<!-- SECTION:FINAL_SUMMARY:END -->
