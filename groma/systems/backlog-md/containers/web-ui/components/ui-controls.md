---
type: C4 Component
title: UI controls
status: stable
groma:
  id: ui-controls
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/ui/Button.tsx
    - scanner: typescript
      file: src/web/components/ui/Button.tsx
    - scanner: react
      file: src/web/components/ui/Collapsible.tsx
    - scanner: typescript
      file: src/web/components/ui/Collapsible.tsx
    - scanner: typescript
      file: src/web/components/ui/controls.ts
    - scanner: react
      file: src/web/components/ui/Drawer.tsx
    - scanner: typescript
      file: src/web/components/ui/Drawer.tsx
    - scanner: react
      file: src/web/components/ui/IconButton.tsx
    - scanner: typescript
      file: src/web/components/ui/IconButton.tsx
    - scanner: react
      file: src/web/components/ui/icons.tsx
    - scanner: typescript
      file: src/web/components/ui/icons.tsx
    - scanner: typescript
      file: src/web/components/ui/index.ts
    - scanner: react
      file: src/web/components/ui/motion.tsx
    - scanner: typescript
      file: src/web/components/ui/motion.tsx
    - scanner: react
      file: src/web/components/ui/SegmentedControl.tsx
    - scanner: typescript
      file: src/web/components/ui/SegmentedControl.tsx
    - scanner: react
      file: src/web/components/ui/SelectPopover.tsx
    - scanner: typescript
      file: src/web/components/ui/SelectPopover.tsx
    - scanner: react
      file: src/web/components/ActionsMenu.tsx
    - scanner: typescript
      file: src/web/components/ActionsMenu.tsx
    - scanner: react
      file: src/web/components/PropertySelect.tsx
    - scanner: typescript
      file: src/web/components/PropertySelect.tsx
      symbol: PropertySelect
    - scanner: react
      file: src/web/components/Modal.tsx
    - scanner: typescript
      file: src/web/components/Modal.tsx
    - scanner: react
      file: src/web/components/SuccessToast.tsx
    - scanner: typescript
      file: src/web/components/SuccessToast.tsx
      symbol: SuccessToast
    - scanner: react
      file: src/web/components/LabelFilterDropdown.tsx
    - scanner: typescript
      file: src/web/components/LabelFilterDropdown.tsx
      symbol: LabelFilterDropdown
    - scanner: react
      file: src/web/components/ChipInput.tsx
    - scanner: typescript
      file: src/web/components/ChipInput.tsx
      symbol: ChipInput
    - scanner: react
      file: src/web/components/NewerVersionNotice.tsx
    - scanner: typescript
      file: src/web/components/NewerVersionNotice.tsx
      symbol: NewerVersionNotice
description: Buttons, menus, drawers, dialogs and fields used on every page
---

The basic pieces that make all pages look and behave the same: buttons, icons, segmented controls, select lists, action menus, drawers, dialogs, success messages, label filters and tag fields, with their motion and keyboard behaviour. They get their values and actions from the page and load no data.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/LabelFilterDropdown.tsx](../../../../../../src/web/components/LabelFilterDropdown.tsx) | [src/web/components/TaskFilterPanel.tsx](../../../../../../src/web/components/TaskFilterPanel.tsx) | Reports label filter changes | React props |
| [src/web/components/LabelFilterDropdown.tsx](../../../../../../src/web/components/LabelFilterDropdown.tsx) | [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | Reports label filter changes | React props |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ChipInput.tsx](../../../../../../src/web/components/ChipInput.tsx) | [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/ChipInput.tsx](../../../../../../src/web/components/ChipInput.tsx) | [src/web/components/TaskProperties.tsx](../../../../../../src/web/components/TaskProperties.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/LabelFilterDropdown.tsx](../../../../../../src/web/components/LabelFilterDropdown.tsx) | [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/LabelFilterDropdown.tsx](../../../../../../src/web/components/LabelFilterDropdown.tsx) | [src/web/components/TaskFilterPanel.tsx](../../../../../../src/web/components/TaskFilterPanel.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/DecisionDetail.tsx](../../../../../../src/web/components/DecisionDetail.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/Settings.tsx](../../../../../../src/web/components/Settings.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/SuccessToast.tsx](../../../../../../src/web/components/SuccessToast.tsx) | [src/web/hooks/useDependencyCleanupNotice.tsx](../../../../../../src/web/hooks/useDependencyCleanupNotice.tsx) | Invokes supplied callback: onDismiss | react |
| [src/web/components/ui/SegmentedControl.tsx](../../../../../../src/web/components/ui/SegmentedControl.tsx) | [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/ui/SelectPopover.tsx](../../../../../../src/web/components/ui/SelectPopover.tsx) | [src/web/components/LanguageSwitcher.tsx](../../../../../../src/web/components/LanguageSwitcher.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/ui/SelectPopover.tsx](../../../../../../src/web/components/ui/SelectPopover.tsx) | [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/ui/SelectPopover.tsx](../../../../../../src/web/components/ui/SelectPopover.tsx) | [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | Invokes supplied callback: onChange | react |
