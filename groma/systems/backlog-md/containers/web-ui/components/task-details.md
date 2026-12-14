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
      file: src/web/components/ChipInput.tsx
    - scanner: typescript
      file: src/web/components/ChipInput.tsx
      symbol: ChipInput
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
description: One task reader and editor for the panel and full page
---

A task session loads the selected task from its project. The panel and full page share the reader and editor for properties, descriptions, checklists, dependencies, questions, notes and references. The same form creates tasks and drafts. The API client saves edits, and the session signals the app to refresh its data. Closing the reader returns to the previous view.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/TaskDetails.tsx](../../../../../../src/web/components/TaskDetails.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Saves task changes | In-process call |
| [src/web/components/TaskSections.tsx](../../../../../../src/web/components/TaskSections.tsx) | [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | Renders task Markdown | In-process call |
| [src/web/components/TaskSession.tsx](../../../../../../src/web/components/TaskSession.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Reports task changes | React props |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ChipInput.tsx](../../../../../../src/web/components/ChipInput.tsx) | [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onChange | react |
