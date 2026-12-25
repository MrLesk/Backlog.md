---
type: C4 Component
title: Task details
status: stable
groma:
  id: task-details
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/AcceptanceCriteriaEditor.tsx
    - scanner: typescript
      file: src/web/components/AcceptanceCriteriaEditor.tsx
      symbol: AcceptanceCriteriaEditor
    - scanner: react
      file: src/web/components/DependencyInput.tsx
    - scanner: typescript
      file: src/web/components/DependencyInput.tsx
      symbol: DependencyInput
    - scanner: react
      file: src/web/components/DependencyGraphSection.tsx
    - scanner: typescript
      file: src/web/components/DependencyGraphSection.tsx
      symbol: DependencyGraphSection
    - scanner: react
      file: src/web/components/TaskDetails.tsx
    - scanner: typescript
      file: src/web/components/TaskDetails.tsx
      symbol: TaskDetails
    - scanner: react
      file: src/web/components/TaskSession.tsx
    - scanner: typescript
      file: src/web/components/TaskSession.tsx
      symbol: TaskSession
    - scanner: react
      file: src/web/components/TaskSections.tsx
    - scanner: typescript
      file: src/web/components/TaskSections.tsx
    - scanner: react
      file: src/web/components/TaskProperties.tsx
    - scanner: typescript
      file: src/web/components/TaskProperties.tsx
    - scanner: react
      file: src/web/components/TaskPageLayout.tsx
    - scanner: typescript
      file: src/web/components/TaskPageLayout.tsx
    - scanner: react
      file: src/web/components/TaskQuestions.tsx
    - scanner: typescript
      file: src/web/components/TaskQuestions.tsx
      symbol: TaskQuestions
    - scanner: react
      file: src/web/components/QuestionDecision.tsx
    - scanner: typescript
      file: src/web/components/QuestionDecision.tsx
      symbol: QuestionDecision
    - scanner: react
      file: src/web/components/TaskReferences.tsx
    - scanner: typescript
      file: src/web/components/TaskReferences.tsx
      symbol: TaskReferences
    - scanner: react
      file: src/web/components/TaskFileList.tsx
    - scanner: typescript
      file: src/web/components/TaskFileList.tsx
    - scanner: react
      file: src/web/components/TaskFileViewer.tsx
    - scanner: typescript
      file: src/web/components/TaskFileViewer.tsx
      symbol: TaskFileViewer
    - scanner: typescript
      file: src/web/lib/code-tokens.ts
description: One task reader and editor for the panel and full page
---

A task session loads the selected task from its project. The panel and full page share the reader and editor for properties, descriptions, checklists, dependencies, questions, notes and references. A file the task names opens read-only in place of the text, and an answered question can become a decision. The same form creates tasks and drafts. The API client saves edits, and the session signals the app to refresh its data. Closing the reader returns to the previous view.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/TaskDetails.tsx](../../../../../../src/web/components/TaskDetails.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Saves task changes | In-process call |
| [src/web/components/TaskSections.tsx](../../../../../../src/web/components/TaskSections.tsx) | [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | Renders task Markdown | In-process call |
| [src/web/components/TaskSession.tsx](../../../../../../src/web/components/TaskSession.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Reports task changes | React props |
| [src/web/components/TaskDetails.tsx](../../../../../../src/web/components/TaskDetails.tsx) | [src/web/components/SubtaskTree.tsx](../../../../../../src/web/components/SubtaskTree.tsx) | Shows subtasks | In-process call |
| [src/web/components/TaskSections.tsx](../../../../../../src/web/components/TaskSections.tsx) | [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | Edits task text | In-process call |
| [src/web/components/TaskFileList.tsx](../../../../../../src/web/components/TaskFileList.tsx) | [src/web/lib/groma-links.ts](../../../../../../src/web/lib/groma-links.ts) | Links to the map | In-process call |
| [src/web/components/TaskProperties.tsx](../../../../../../src/web/components/TaskProperties.tsx) | [src/web/components/PropertySelect.tsx](../../../../../../src/web/components/PropertySelect.tsx) | Picks property values | In-process call |
| [src/web/components/TaskDetails.tsx](../../../../../../src/web/components/TaskDetails.tsx) | [src/core/task-lifecycle.ts](../../../../../../src/core/task-lifecycle.ts) | Checks allowed actions | Shared code |
| [src/web/components/TaskDetails.tsx](../../../../../../src/web/components/TaskDetails.tsx) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Builds the dependency graph | Shared code |
| [src/web/components/TaskReferences.tsx](../../../../../../src/web/components/TaskReferences.tsx) | [src/core/task-references.ts](../../../../../../src/core/task-references.ts) | Classifies references | Shared code |
