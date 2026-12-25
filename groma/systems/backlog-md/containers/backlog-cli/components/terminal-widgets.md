---
type: C4 Component
title: Terminal widgets
status: stable
groma:
  id: terminal-widgets
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/tui.ts
    - scanner: typescript
      file: src/ui/components/generic-list.ts
    - scanner: typescript
      file: src/ui/components/filter-popup.ts
    - scanner: typescript
      file: src/ui/components/filter-header.ts
    - scanner: typescript
      file: src/ui/components/confirm-popup.ts
      symbol: openConfirmPopup
    - scanner: typescript
      file: src/ui/components/help-popup.ts
    - scanner: typescript
      file: src/ui/heading.ts
      symbol: formatHeading
    - scanner: typescript
      file: src/ui/footer-content.ts
    - scanner: typescript
      file: src/ui/loading.ts
    - scanner: typescript
      file: src/ui/utils/strip-tags.ts
      symbol: stripBlessedFgTags
    - scanner: typescript
      file: src/ui/status-icon.ts
    - scanner: typescript
      file: src/ui/checklist.ts
    - scanner: typescript
      file: src/ui/code-path.ts
    - scanner: typescript
      file: src/ui/acceptance-criteria-progress.ts
    - scanner: typescript
      file: src/ui/task-type.ts
      symbol: formatTaskTypeBadge
    - scanner: typescript
      file: src/ui/task-lifecycle.ts
    - scanner: typescript
      file: src/utils/clipboard.ts
      symbol: copyToClipboard
    - scanner: typescript
      file: src/ui/components/action-bar.ts
    - scanner: typescript
      file: src/ui/components/text-prompt-popup.ts
    - scanner: typescript
      file: src/ui/theme.ts
    - scanner: typescript
      file: src/ui/task-row.ts
    - scanner: typescript
      file: src/ui/priority-marker.ts
      symbol: formatPriorityMarker
    - scanner: typescript
      file: src/ui/components/task-yank-popup.ts
      symbol: openTaskYankPopup
    - scanner: typescript
      file: src/ui/components/live-rows.ts
    - scanner: typescript
      file: src/ui/components/text-popup.ts
      symbol: openTextPopup
    - scanner: typescript
      file: src/ui/milestone-title.ts
  technology: neo-neo-bblessed
description: Shared screens, lists, popups and formatting for the terminal UI
---

Building blocks the terminal views share: screen setup and input handling, the color theme, scrollable lists, action bars, filter, text and confirmation popups, the help popup, loading screens, headings and footers, task rows, status and priority icons, checklist and code-path styling, acceptance-criteria progress, clipboard copy and the complete-task action. Some of this formatting also appears in plain text output.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/question-decision.ts](../../../../../../src/ui/components/question-decision.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/splash-popup.ts](../../../../../../src/ui/components/splash-popup.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/task-architecture.ts](../../../../../../src/ui/components/task-architecture.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/task-comment.ts](../../../../../../src/ui/components/task-comment.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/task-flow.ts](../../../../../../src/ui/components/task-flow.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/task-questions.ts](../../../../../../src/ui/components/task-questions.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | [src/ui/components/text-popup.ts](../../../../../../src/ui/components/text-popup.ts) | Invokes supplied callback: onDismiss | typescript |
