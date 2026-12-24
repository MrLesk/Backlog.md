---
type: C4 Component
title: Docs and decisions
status: stable
groma:
  id: docs-and-decisions
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/DocumentationDetail.tsx
    - scanner: typescript
      file: src/web/components/DocumentationDetail.tsx
      symbol: DocumentationDetail
    - scanner: react
      file: src/web/components/DecisionDetail.tsx
    - scanner: typescript
      file: src/web/components/DecisionDetail.tsx
      symbol: DecisionDetail
    - scanner: react
      file: src/web/components/AmbiguousIdNotice.tsx
    - scanner: typescript
      file: src/web/components/AmbiguousIdNotice.tsx
      symbol: AmbiguousIdNotice
    - scanner: react
      file: src/web/components/DecisionContent.tsx
    - scanner: typescript
      file: src/web/components/DecisionContent.tsx
    - scanner: react
      file: src/web/components/DecisionEditor.tsx
    - scanner: typescript
      file: src/web/components/DecisionEditor.tsx
      symbol: DecisionEditor
    - scanner: react
      file: src/web/components/DecisionLog.tsx
    - scanner: typescript
      file: src/web/components/DecisionLog.tsx
      symbol: DecisionLog
    - scanner: react
      file: src/web/components/DecisionPageLayout.tsx
    - scanner: typescript
      file: src/web/components/DecisionPageLayout.tsx
      symbol: DecisionPageLayout
    - scanner: react
      file: src/web/components/DecisionReader.tsx
    - scanner: typescript
      file: src/web/components/DecisionReader.tsx
      symbol: DecisionReader
    - scanner: react
      file: src/web/components/DecisionReview.tsx
    - scanner: typescript
      file: src/web/components/DecisionReview.tsx
    - scanner: react
      file: src/web/components/DecisionReviewDrawer.tsx
    - scanner: typescript
      file: src/web/components/DecisionReviewDrawer.tsx
      symbol: DecisionReviewDrawer
    - scanner: react
      file: src/web/components/DecisionStatus.tsx
    - scanner: typescript
      file: src/web/components/DecisionStatus.tsx
    - scanner: react
      file: src/web/components/DocumentationIndex.tsx
    - scanner: typescript
      file: src/web/components/DocumentationIndex.tsx
    - scanner: react
      file: src/web/components/SourceQuestionProperty.tsx
    - scanner: typescript
      file: src/web/components/SourceQuestionProperty.tsx
      symbol: SourceQuestionProperty
    - scanner: react
      file: src/web/components/RecordArchive.tsx
    - scanner: typescript
      file: src/web/components/RecordArchive.tsx
    - scanner: react
      file: src/web/components/RecordPage.tsx
    - scanner: typescript
      file: src/web/components/RecordPage.tsx
    - scanner: react
      file: src/web/components/RecordReadActions.tsx
    - scanner: typescript
      file: src/web/components/RecordReadActions.tsx
      symbol: RecordReadActions
    - scanner: react
      file: src/web/components/RecordProjects.tsx
    - scanner: typescript
      file: src/web/components/RecordProjects.tsx
    - scanner: react
      file: src/web/components/OpenInEditor.tsx
    - scanner: typescript
      file: src/web/components/OpenInEditor.tsx
description: Lists, reads and edits project documents and decision records
---

The index pages list documents and decisions with search and filters. A record opens in a reader with its outline, properties and the records that link to it, and can be edited, archived, restored or, in a workspace, moved to another project. Proposed decisions can be accepted, rejected or replaced by a new one. A plain Markdown file can be adopted as a document. An ID that two files claim is reported instead of opening one of them.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads and saves docs | In-process call |
| [src/web/components/DecisionDetail.tsx](../../../../../../src/web/components/DecisionDetail.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads and saves decisions | In-process call |
| [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | Renders doc Markdown | In-process call |
| [src/web/components/DecisionDetail.tsx](../../../../../../src/web/components/DecisionDetail.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Requests a data refresh | React props |
| [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Requests a data refresh | React props |
| [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | Edits doc text | In-process call |
| [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | [src/web/hooks/useLinkExitGuard.ts](../../../../../../src/web/hooks/useLinkExitGuard.ts) | Guards unsaved edits | In-process call |
| [src/web/components/DecisionDetail.tsx](../../../../../../src/web/components/DecisionDetail.tsx) | [src/core/record-lifecycle.ts](../../../../../../src/core/record-lifecycle.ts) | Checks allowed actions | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Invokes supplied callback: onRetry | react |
| [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | [src/web/components/WorkspaceRecords.tsx](../../../../../../src/web/components/WorkspaceRecords.tsx) | Invokes supplied callback: onRetry | react |
