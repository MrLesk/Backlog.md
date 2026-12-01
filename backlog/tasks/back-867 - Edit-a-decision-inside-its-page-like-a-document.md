---
id: BACK-867
title: Edit a decision inside its page like a document
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:08Z'
labels:
  - web
dependencies:
  - BACK-856
  - BACK-862
references:
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/RecordPage.tsx
type: enhancement
ordinal: 460000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Editing a document keeps its page: the breadcrumb row holds Cancel and Save, the title becomes a field where the title was, the text becomes an editor in the reading column, and the Properties box stays beside it. Editing a decision replaces the whole page with a centered form: an "Edit decision" heading, a status select that lists raw lowercase values, and four plain text boxes. The breadcrumb is gone, and the page looks like a different product from the reading page the person just left. A decision should be edited inside its page as a document is.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Editing a decision keeps the page frame: the breadcrumb row with Cancel and Save, the title as a field where the title was, the four sections as editors in the reading column, and the Properties box beside them
- [ ] #2 The status is chosen in the Properties box with the control and the labels of the reading page
- [ ] #3 The four sections are edited with the Markdown editor that the task page uses for its text sections
- [ ] #4 Creating a decision uses the same layout
- [ ] #5 Save, Cancel, Escape and Ctrl or Cmd+S behave as they do today, and only the changed fields are saved
- [ ] #6 At 390 px nothing scrolls sideways and every field stays usable
- [ ] #7 The page reads correctly in light and dark with the shared tokens only
- [ ] #8 The existing decision save tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
