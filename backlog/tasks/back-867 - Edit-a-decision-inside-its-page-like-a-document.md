---
id: BACK-867
title: Edit a decision inside its page like a document
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:08Z'
updated_date: '2026-12-01T23:48:37Z'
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
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionStatus.tsx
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

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. One decision page with two modes. DecisionDetail.tsx keeps its role: it reads the decision, keeps `?edit=true`, the saved toast, Archive, Open in editor and Move to workspace, and renders DecisionEditor while a decision is edited or created and DecisionReader otherwise. Both modes draw the same frame from a new DecisionPageLayout.tsx, as TaskPageLayout does for tasks: RecordReader (breadcrumb row with the mode's actions and Close, reading column, outline, side column), the title slot followed by the line of ID and date, and the Properties box (Status slot, Date, Updated, Source question, Superseded by; a new decision shows Status only). The Properties list moves there from DecisionReader, so it exists once.
2. DecisionReader.tsx (reading mode, no visible change): passes Edit, Open in editor and More actions, the h1, the notices, the proposed bar with Accept and Reject, the rendered sections and the outline; its Status control still saves at once.
3. DecisionEditor.tsx (editing mode, for edit and create) keeps the edit session as it is: only changed fields are sent, update or create, the save error, Escape cancels an existing decision (not on the Status control, not while saving), Ctrl or Cmd+S and Enter in the title save through the form, fields are disabled while saving (a `contents` fieldset around the frame, as TaskDetails does). It passes Cancel and Save (SECONDARY_BUTTON, PRIMARY_BUTTON) as the frame's actions, the title field in the title's place, the save error below the ID line, and the four sections as TaskSection captions with the Markdown editor. Removed: the PageHeader heading, the centered column, the native select of raw values, the plain text boxes, its own status fetch. The form keeps its accessible name, Edit decision or New decision.
4. Status control: the Status control and the fetch of the configured statuses move out of DecisionReader into DecisionStatus.tsx, as DecisionStatusSelect and useDecisionStatuses, so both modes use one control with the labels of the reading page (PropertySelect with DecisionStatusBadge and caret; a stored status the configuration does not list stays a choice). While editing, the control changes the session's status: Save sends it, Cancel drops it, as today. A new decision's first choice is Project default (Workspace default for workspace decisions), which sends no status, so Core keeps owning the default.
5. Markdown editor (proposed shared component, waits for approval): MarkdownEditor.tsx holds the task page's MDEditor setup (preview edit, a height, data-color-mode from the theme, the task-markdown frame; the source is Geist sans and the colors are the shared tokens through source.css). TaskDetails' MarkdownField and DecisionEditor use it (each section 220 px high, resizable); DocumentationDetail too if approved.
6. Title field (proposed, waits for approval): RecordTitleField in RecordPage.tsx, the document page's Title caption and 26 px field, used by DocumentationDetail and DecisionEditor (placeholder Decision title, required).
7. PageHeader.tsx: remove "the decision editor" from its doc comment, since the editor no longer uses PageHeader.
8. Tests: web-decision-save.test.tsx finds the fields by accessible name instead of name attributes, and is extended where the change can break today's behavior: the editing Status control lists the statuses by label inside Properties and is sent by Save; a status change followed by Cancel sends nothing; a new decision offers the default first and sends no status; Escape and Ctrl+S typed in a section editor cancel and save. The archive and ambiguous-ID tests should pass unchanged.
9. Checks: check:types, check, the focused web decision and record tests, the full suite; build and check the edit and new pages in Chrome at 1440 and 390 px, light and dark, with the keyboard.
10. Pending decisions before phase 2: no unsaved-changes question (the document page has none; the task page asks), recommended; Tab inside the shared editor indents and does not leave it, recommended to keep here and handle on all pages in a follow-up; approval of MarkdownEditor, RecordTitleField and DecisionPageLayout.tsx; the button that creates keeps the label Save.
<!-- SECTION:PLAN:END -->
