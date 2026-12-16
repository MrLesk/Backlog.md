---
id: BACK-920
title: >-
  Add Web UI motion design system across ui primitives, side panels, overlays,
  and loading controls
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-11T07:05:11Z'
updated_date: '2026-12-16T07:25:25Z'
field_updated_at:
  content: '2026-12-16T07:25:25.162Z'
labels: []
dependencies: []
references:
  - src/web/styles/source.css
  - src/web/components/ui/index.ts
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/Modal.tsx
modified_files:
  - src/web/styles/motion.css
  - src/web/styles/source.css
  - src/web/components/ui/motion.tsx
  - src/web/components/ui/Collapsible.tsx
  - src/web/components/ui/Drawer.tsx
  - src/web/components/ui/icons.tsx
  - src/web/components/ui/controls.ts
  - src/web/components/ui/Button.tsx
  - src/web/components/ui/IconButton.tsx
  - src/web/components/ui/SegmentedControl.tsx
  - src/web/components/ui/SelectPopover.tsx
  - src/web/components/ui/index.ts
  - src/web/components/Layout.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/RecordInspectPanel.tsx
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/SearchDialog.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/Settings.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/MilestoneDialog.tsx
  - src/web/components/CleanupModal.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/OpenInEditor.tsx
  - src/web/components/ColumnQuickAdd.tsx
  - src/web/components/TaskQuestions.tsx
  - src/web/components/QuestionDecision.tsx
  - src/web/components/Modal.tsx
  - src/web/components/ActionsMenu.tsx
  - src/web/components/LabelFilterDropdown.tsx
  - src/web/components/TasksPage.tsx
  - src/web/styles/workspace-overview.css
  - src/web/components/ProjectOverview.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
  - src/web/components/SuccessToast.tsx
  - src/test/web-ui-library.test.tsx
  - src/web/App.tsx
  - src/web/components/TaskProperties.tsx
  - src/web/components/TaskSections.tsx
priority: high
type: feature
ordinal: 500000
workflow_history:
  - at: '2026-12-16T07:20:27Z'
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build a cohesive motion and animation system into src/web/components/ui/ and src/web/styles/source.css so side panels and drawers slide smoothly on open and close, buttons and inline selects display animated loading states with tactile press feedback, segmented controls glide an active pill across options, and modals, popovers, collapsibles, toasts, and view switches transition dynamically with full prefers-reduced-motion support.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Shared motion tokens, keyframes, reduced-motion contract, and Presence/Drawer/Collapsible primitives live in src/web/styles/source.css and src/web/components/ui/
- [x] #2 Task side panels, RecordInspectPanel, DecisionReviewDrawer, and the mobile navigation drawer animate smoothly on open and close without flashing on in-panel task switches
- [x] #3 Button and IconButton support a loading prop (aria-busy, disabled click protection, animated SpinnerIcon) wired across async write actions, plus tactile press feedback and inline SelectPopover saving spinner
- [x] #4 SegmentedControl and SegmentedNav animate a gliding active pill indicator across options
- [x] #5 Modal, popover menus, collapsible sections (TaskFilterPanel, Overview drafts, InitializationAdvancedSettings), SuccessToast, and page/layout switches animate cleanly and respect prefers-reduced-motion
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add motion tokens, keyframes, checkbox spring pop, and reduced-motion rules in src/web/styles/source.css.
2. Build SpinnerIcon, Presence/usePresence, Drawer, and Collapsible in src/web/components/ui/.
3. Upgrade Button, IconButton, SelectPopover, and SegmentedControl/SegmentedNav with loading spinners, press feedback, and a gliding indicator pill.
4. Adopt Drawer across TaskPageLayer/TaskPageLayout, RecordInspectPanel, DecisionReviewDrawer, and BrowserFrame/SideNavigation.
5. Animate Modal, ActionsMenu, LabelFilterDropdown, Collapsible panels, and SuccessToast, wire loading across async action buttons, and verify with DOM tests and bun run check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Test plan: (1) Presence/Drawer/Collapsible exit lifecycle and reduced-motion rules: without animation support or under prefers-reduced-motion overlays unmount synchronously, while with CSS animations enabled data-state transitions from open to closed and unmounts on animationend. (2) Button/IconButton/SelectPopover loading contract: loading sets aria-busy, disables duplicate clicks, and renders SpinnerIcon. (3) SegmentedControl gliding thumb: preserves button semantics while rendering an aria-hidden sliding indicator.

Resumed on current main. Fixed the interrupted entrance case, kept linked task panels mounted for exit, prevented stale record content while loading, and kept spinners running. Types, Biome and 72 focused browser tests passed, including an entrance cancellation regression that failed before the fix.

Final review paired closing decisions with their project, released review state after exit and shared one-shot animation completion with toasts. Types, Biome and 57 affected tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered a zero-dependency Web UI motion and animation system inside src/web/components/ui/ and src/web/styles/motion.css (imported by source.css). Added shared easing tokens (--ease-out-expo, --ease-in-quart, --ease-spring), reduced-motion fallbacks, checkbox spring pop, tactile button press feedback, SpinnerIcon, usePresence/useLatestDefined, Drawer, and Collapsible primitives. Upgraded Button and IconButton with a first-class loading prop (aria-busy, disabled duplicate-click protection, animated spinner) and SelectPopover with an inline saving spinner, wired across async write actions. Added a gliding active thumb indicator to SegmentedControl and SegmentedNav (including cross-route handoff across /tasks and /board). Animated enter/exit transitions on TaskPageLayer/TaskPageLayout, RecordInspectPanel, DecisionReviewDrawer, BrowserFrame mobile drawer, desktop SideNavigation collapse, Modal/SearchDialog, popover menus, collapsible filter/draft/init disclosures, SuccessToast, and page/layout switches. Verified with biome check (0 errors), bun --check (0 errors), 202/202 Web UI tests, codehygiene (0 findings), compiled dist/backlog build, and live Chromium verification (0 console errors).
<!-- SECTION:FINAL_SUMMARY:END -->
