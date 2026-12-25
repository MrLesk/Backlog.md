---
id: BACK-912
title: >-
  Standardize Web UI buttons, icon buttons, and segmented switches on
  src/web/components/ui
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T21:22:57Z'
updated_date: '2026-12-09T21:55:28Z'
labels: []
dependencies: []
modified_files:
  - src/web/components/ui/controls.ts
  - src/web/components/ui/icons.tsx
  - src/web/components/ui/Button.tsx
  - src/web/components/ui/IconButton.tsx
  - src/web/components/ui/SegmentedControl.tsx
  - src/web/components/ui/index.ts
  - src/web/components/BrowserFrame.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/BrandMark.tsx
  - src/web/components/ThemeToggle.tsx
  - src/web/components/LanguageSwitcher.tsx
  - src/web/components/PageHeader.tsx
  - src/web/components/ProjectOverview.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/Modal.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/RecordInspectPanel.tsx
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/ActionsMenu.tsx
  - src/web/components/CleanupButton.tsx
  - src/web/components/DuplicateIdWarning.tsx
  - src/web/components/SuccessToast.tsx
  - src/web/components/TaskRouteNotice.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/RecordReadActions.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/OpenInEditor.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/EmptyProjectBanner.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/ErrorBoundary.tsx
  - src/web/components/HealthIndicator.tsx
  - src/web/components/TaskFileViewer.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/styles/source.css
  - src/test/web-ui-library.test.tsx
  - src/web/components/LabelFilterDropdown.tsx
priority: high
type: enhancement
ordinal: 492000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
src/web/components/ui/ currently exposes only raw compact class strings and SelectPopover, leaving 39 Web component files to hand-roll inconsistent button heights (26px compact-control vs 32px h-8), border radii (rounded-[6px] vs rounded-[7px] vs rounded-control), oversized 44x44px mobile icon boxes, and raw Unicode multiplication glyphs instead of shared SVG icons. Complete src/web/components/ui/ with typed Button, IconButton, and SegmentedControl primitives and migrate Web UI buttons across shell, headers, toolbars, modals, drawers, and record views onto them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 src/web/components/ui/ provides typed Button (and ButtonLink/ButtonAnchor), IconButton (and IconButtonLink with shared CloseIcon/MenuIcon/PlusIcon SVGs), and SegmentedControl/SegmentedNav primitives with two explicit scales: md (32px h-8, rounded-control 8px) for page headers, toolbars, and modal footers, and sm (26px compact-control / 24px size-6, rounded-[6px]/[7px]) for dense subheaders, cards, and editor bars
- [x] #2 Page headers, toolbars, and modal/dialog footers (including ProjectOverview, TasksPage/TaskToolbar, PageHeader NewButton, RecordIndexHeader, RecordReadActions, CleanupModal, DuplicateIdRepairModal, MilestoneDialog, Settings, and InitializationScreen) share the md 32px Button scale so primary, secondary, quiet, and destructive actions align identically side by side
- [x] #3 Shell, drawer, modal, and panel icon buttons (SideNavigation collapse/expand and drawer close, BrowserFrame menu open, ThemeToggle, LanguageSwitcher, Modal close, TaskPageLayout close, RecordReader close, RecordInspectPanel close, DecisionReviewDrawer close, ActionsMenu, CleanupButton, SuccessToast, MilestonesPage, MarkdownEditor, and DuplicateIdWarning) use IconButton with shared crisp SVG icons, eliminating oversized size-11 boxes and raw x text glyphs
- [x] #4 Segmented switches across TaskToolbar (SegmentedNav), RecordFilterTabs (DocumentationIndex, DecisionLog, DraftsList, TasksPage, WorkspaceRecords), and MarkdownEditor view modes use SegmentedControl/SegmentedNav from src/web/components/ui/
- [x] #5 Repository typecheck (672 files), Biome check on all touched files, codehygiene, single-binary plus Web SPA bundle build, and focused unit plus existing Web DOM test suites pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build src/web/components/ui/ library primitives: upgrade controls.ts with explicit buttonClass({ variant, size }) and iconButtonClass({ variant, size }) builders (md = 32px h-8 rounded-control 8px, sm = 26px compact-control / 24px size-6 rounded-[6px]), add Button.tsx (Button + ButtonLink + PlusIcon), IconButton.tsx (IconButton + CloseIcon + MenuIcon + ChevronIcon with optional mobile touch hit-slop without bloated visual boxes), SegmentedControl.tsx, and index.ts barrel.
2. Migrate shell, headers, toolbars, and modal chrome: BrowserFrame, SideNavigation, ThemeToggle, LanguageSwitcher, PageHeader (NewButton), ProjectOverview, TaskToolbar, TasksPage, Modal, TaskPageLayout, RecordInspectPanel, DecisionReviewDrawer, CleanupButton, CleanupModal, DuplicateIdWarning, DuplicateIdRepairModal, MilestoneDialog, TaskRouteNotice, SuccessToast, ErrorBoundary, HealthIndicator.
3. Migrate record pages, editors, and cards: RecordPage, RecordReadActions, RecordArchive, DocumentationIndex, DocumentationDetail, DecisionDetail, DecisionEditor, DecisionReader, DraftsList, MilestonesPage, ArchitecturePage, EmptyProjectBanner, InitializationScreen, InitializationAdvancedSettings, Settings, MarkdownEditor, EditorToolbar, OpenInEditor, QuestionDecision, TaskQuestions, TaskFileList, TaskFileViewer, WorkspaceRecords, SuperprojectTasksView, Statistics.
4. Test plan:
   - UI primitive contract test (src/test/web-ui-library.test.tsx): verify Button, ButtonLink, IconButton, and SegmentedControl variants, md vs sm scales, aria-label/aria-pressed/aria-current accessibility attributes, and shared SVG icon rendering to detect regressions back to mismatched heights or raw text glyphs.
   - Run all Web DOM test suites, Biome check, TypeScript check across Web files, codehygiene, and Web SPA bundle build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Left Statistics.tsx untouched because active sibling task BACK-910 is concurrently redesigning Statistics.tsx and StatisticsSections.tsx. All 25 functions in src/web/components/ui/ have cognitive complexity <= 5.

Aligned all button variants on explicit 1px border-box geometry with dark:bg-surface-2 + dark:border-ink/30 on secondary and dark:border-ink/35 + dark:bg-clip-padding on primary so both outer 32px borders and inner 30px fill bodies match to the pixel in light and dark themes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the in-repo Web UI primitive library in src/web/components/ui/ and standardized Web UI buttons, icon buttons, and segmented switches across 42 files (BACK-912):
- Upgraded src/web/components/ui/controls.ts with explicit md (32px h-8, rounded-control 8px) and sm (26px compact-control / 24px size-6, rounded-[6px]/[7px]) buttonClass and iconButtonClass builders, explicit 1px border-box parity across all variants (dark:bg-surface-2 + dark:border-ink/30 on secondary and dark:border-ink/35 + dark:bg-clip-padding on primary/destructive so outer 32px borders and inner 30px fill bodies align pixel-for-pixel), plus icons.tsx, Button.tsx, IconButton.tsx, SegmentedControl.tsx, and index.ts.
- Unified page headers, toolbars, dropdown triggers, and modal actions onto the 32px md scale across ProjectOverview, PageHeader (NewButton), TaskToolbar, TasksPage, LabelFilterDropdown, RecordPage (RecordIndexHeader, DemoteToProjectModal), RecordReadActions, RecordArchive, OpenInEditor, DocumentationIndex, DecisionLog, WorkspaceRecords, SuperprojectTasksView, EmptyProjectBanner, InitializationScreen, ErrorBoundary, HealthIndicator, and TaskFileViewer.
- Replaced ad-hoc square buttons, oversized 44x44px size-11 boxes, and raw Unicode multiplication glyphs with IconButton/IconButtonLink and shared 16x16 stroke-1.5 SVG icons across BrowserFrame, SideNavigation, BrandMark, ThemeToggle, LanguageSwitcher, Modal, TaskPageLayout, RecordInspectPanel, DecisionReviewDrawer, ActionsMenu, CleanupButton, DuplicateIdWarning, SuccessToast, MilestonesPage, and MarkdownEditor, removing dead .gh-editor-tab CSS rules from source.css.
- Added src/test/web-ui-library.test.tsx and verified bun run check:types (0 errors in 674 files), Biome check (0 issues), codehygiene (0 findings), bun run build, and 11 Web DOM test suites.
<!-- SECTION:FINAL_SUMMARY:END -->
