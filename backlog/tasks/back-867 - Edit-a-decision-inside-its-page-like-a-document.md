---
id: BACK-867
title: Edit a decision inside its page like a document
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:08Z'
updated_date: '2026-12-02T01:05:49Z'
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
modified_files:
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/PageHeader.tsx
  - src/test/web-record-archive.test.tsx
  - src/test/web-decision-save.test.tsx
  - src/web/styles/source.css
type: enhancement
ordinal: 460000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Editing a document keeps its page: the breadcrumb row holds Cancel and Save, the title becomes a field where the title was, the text becomes an editor in the reading column, and the Properties box stays beside it. Editing a decision replaces the whole page with a centered form: an "Edit decision" heading, a status select that lists raw lowercase values, and four plain text boxes. The breadcrumb is gone, and the page looks like a different product from the reading page the person just left. A decision should be edited inside its page as a document is.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Editing a decision keeps the page frame: the breadcrumb row with Cancel and Save, the title as a field where the title was, the four sections as editors in the reading column, and the Properties box beside them
- [x] #2 The status is chosen in the Properties box with the control and the labels of the reading page
- [x] #3 The four sections are edited with the Markdown editor that the task page uses for its text sections
- [x] #4 Creating a decision uses the same layout
- [x] #5 Save, Cancel, Escape and Ctrl or Cmd+S behave as they do today, and only the changed fields are saved
- [x] #6 At 390 px nothing scrolls sideways and every field stays usable
- [x] #7 The page reads correctly in light and dark with the shared tokens only
- [x] #8 The existing decision save tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. One decision page with two modes. DecisionDetail.tsx keeps its role: it reads the decision, keeps `?edit=true`, the saved toast, Archive, Open in editor and Move to workspace, and renders DecisionEditor while a decision is edited or created and DecisionReader otherwise. Both modes draw the same frame from a new DecisionPageLayout.tsx, as TaskPageLayout does for tasks: RecordReader (breadcrumb row with the mode's actions and Close, reading column, outline, side column), the title slot followed by the line of ID and date, and the Properties box (Status slot, Date, Updated, Source question, Superseded by; a new decision shows Status only). The Properties list moves there from DecisionReader, so it exists once.
2. DecisionReader.tsx (reading mode, no visible change): passes Edit, Open in editor and More actions, the h1, the notices, the proposed bar with Accept and Reject, the rendered sections and the outline; its Status control still saves at once.
3. DecisionEditor.tsx (editing mode, for edit and create) keeps the edit session as it is: only changed fields are sent, update or create, the save error, Escape cancels an existing decision (not on the Status control, not while saving), Ctrl or Cmd+S and Enter in the title save through the form, fields are disabled while saving (a `contents` fieldset around the frame, as TaskDetails does). It passes Cancel and Save (SECONDARY_BUTTON, PRIMARY_BUTTON) as the frame's actions; the button that creates a decision says Create, as on the document and task pages, and editing keeps Save. It passes the title field in the title's place, a refused save as the document page's boxed alert below the ID line, scrolled into view because Save and Ctrl or Cmd+S work from anywhere, and the four sections in a column with the task page's 22 px gap, each named with the reading page's section heading style (record-section-heading in source.css shares the rule of the Markdown h2) above its Markdown editor. Removed: the PageHeader heading, the centered column, the native select of raw values, the plain text boxes, its own status fetch. The form keeps its accessible name, Edit decision or New decision.
4. Status control: the Status control and the fetch of the configured statuses move out of DecisionReader into DecisionStatus.tsx, as DecisionStatusSelect and useDecisionStatuses, so the reader and the editor load the statuses once and use one control with the labels of the reading page. It keeps the BACK-856 behavior: the current status is matched to the configured statuses without regard to letter case (select value and unchanged check, in the editor too), the field dims with aria-disabled while the reader saves a status (PropertySelect saving), and the face is the compact DecisionStatusBadge with caret; a stored status the configuration does not list stays a choice. While editing, the control changes the session's status: Save sends it, Cancel drops it, as today. A new decision's first choice is Project default (Workspace default for workspace decisions), drawn as a neutral badge (optional label on DecisionStatusBadge), which sends no status, so Core keeps owning the default.
5. Markdown editor: MarkdownEditor.tsx holds the task page's MDEditor setup (preview edit, a height, data-color-mode from the theme, the task-markdown frame, an optional accessible label; the source is Geist sans and the colors are the shared tokens through source.css). The task page's text sections (MarkdownField), DocumentationDetail and the decision sections (220 px each, resizable) use it; nothing visible changes on the task and document pages.
6. Title field: RecordTitleField in RecordPage.tsx, the document page's Title caption and 26 px field, used by DocumentationDetail and DecisionEditor (placeholder Decision title in ink-3, required). It is the only change to RecordPage.tsx.
7. PageHeader.tsx: remove "the decision editor" from its doc comment, since the editor no longer uses PageHeader.
8. Tests: web-decision-save.test.tsx finds the fields by accessible name instead of name attributes, and is extended where the change can break today's behavior: the editing Status control lists the statuses by label inside Properties and is sent by Save; a status change followed by Cancel sends nothing; a new decision offers the default first and sends no status; Escape and Ctrl+S typed in a section editor cancel and save, and Escape on the Status control keeps the edit; a refusal is scrolled into view. web-record-archive.test.tsx expects Create on both new-record pages. The task and document page tests pass unchanged.
9. Checks: check:types, check, the focused web decision, record, document and task tests, the full suite; build and check in Chrome at 1440 and 390 px, light and dark: editing a decision, creating one, a failed save, and the task and document pages in edit mode with the shared editor.
10. Decisions (coordinator): no unsaved-changes question, as on the document page (a guard for both record pages is its own task); the editor keeps Tab for indenting (the keyboard problem on all three pages is a follow-up); MarkdownEditor, RecordTitleField, DecisionPageLayout.tsx, useDecisionStatuses and DecisionStatusSelect are approved; the button that creates a decision says Create.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The decision page is one page with two modes. DecisionDetail.tsx still reads the decision and picks the mode; DecisionReader (reading) and DecisionEditor (editing and creating) both draw DecisionPageLayout.tsx: RecordReader with the breadcrumb row, the title slot, the line of ID and date, and the Properties (DecisionProperties; a new decision shows only Status).

DecisionEditor keeps its edit session unchanged (only changed fields, update or create, errors, Escape, Ctrl or Cmd+S, Enter in the title, fields disabled while saving) inside the frame: Cancel and Save in the breadcrumb row, RecordTitleField in the title's place, the four sections as TaskSection captions with MarkdownEditor (220 px), the Status control in Properties. The button that creates a decision says Create.

The Status control (DecisionStatusSelect), the statuses fetch (useDecisionStatuses) and the case-insensitive match (configuredDecisionStatus) live in DecisionStatus.tsx and serve both modes, with the BACK-856 behavior (configured spelling as the select value, saving sign, compact face). While editing, a status change joins the session; the editor's unchanged check ignores letter case as the reader's does. A new decision's first choice is Project default (Workspace default in the workspace), a neutral badge that sends no status.

MarkdownEditor.tsx is the task page's MDEditor setup, now used by the task page's text sections, the document page and the decision sections. RecordTitleField (RecordPage.tsx) is the document page's title field, used by documents and decisions.

Focus: entering edit mode focuses the page (the frame's rule), as on the document and task pages; the title is no longer autofocused. The keys still work because the page is inside the form.

Verified: check:types, check, 317 focused tests (decision, record, task and document pages; the task and document page tests unchanged). New or extended in web-decision-save: labels in Properties while editing, a status change then Cancel sends nothing, case-insensitive unchanged status while editing, Ctrl+S and Escape typed in a section editor, the default choice of a new decision. The two new tests fail when the editor's case rule or Ctrl+S is broken.

Browser (built binary, Chrome, light and dark, 1440 and 390 px): edit, create, a refused save (500, edit kept with the message), Cmd+S in an editor saved status and Context together, Escape in an editor canceled without a write, Escape on the Status control kept the edit, Enter in the title created a decision with Core's default status, no sideways scroll at 390 px. Against a build of the base commit: the task page's four editors and the document page's editor have identical HTML, the document title field has the same box and computed style (markup adds required and drops the overridden text-sm), and the reading page's article HTML is identical.

Observed, not changed: the placeholder of the record title field draws in the full ink color in both themes (measured on the screenshots), so an empty title reads like an entered one. The document page's title field had no placeholder color before, nor did the old decision title field. Suggested follow-up: placeholder:text-ink-3 on RecordTitleField, as the task page's title field has; it changes the document page's look, so it was left out here.

Full suite: bun run test gave 3779 pass, 13 skip, 24 fail, exactly the known 24 of this machine (3 update-nix on the Node version, 18 in cli-decision-archive and cli-create-preserves-existing-files after the DEBUG leak, 3 server timeouts under load). The CI-style run (run-ci-tests --profile=full --parallel=4 --isolate) on the final code: DOM pass 529 pass, 0 fail; parallel pass 3247 pass, 20 fail, all git-heavy commit-failure, linked-record and CLI pipe tests hitting the 5 s timeout under load; their three files pass alone (43 tests). Workspace decisions checked in the browser: Workspace breadcrumb and the Workspace default choice; that label wraps onto two lines inside the badge at the Properties width.

Review round: a refused save shows the document page's boxed alert and is scrolled into view (16 px scroll margin) because Save and Ctrl or Cmd+S work from anywhere; the section names in edit mode use the reading page's section heading style (record-section-heading shares the rule of the Markdown h2 in source.css), in a column with the task page's 22 px gap; RecordTitleField's placeholder is ink-3 (the document page's too); the Create or Save label is inline; comments explain why the form is h-full and that the fieldset disables every field and button. Tests: Escape on the Status control keeps the edit; a refusal is scrolled into view; the title field is found by its accessible name. The new assertions fail when the exclusion or the scroll is removed. Checked in Chrome at 1440 and 390 px, light and dark: editing, creating, and a refused save triggered at the bottom of the page comes into view under the pinned header without moving the app frame; the section headings have the reading page's computed style; the document page's title placeholder is dimmed as well.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Editing and creating a decision now happen inside its page. DecisionReader and DecisionEditor both draw the new DecisionPageLayout (RecordReader frame, title slot, ID line, Properties), so the reading and editing pages are one page with two modes. The editor keeps its edit session (only changed fields, update or create, Escape, Ctrl or Cmd+S, Enter in the title) and puts Cancel and Save (Create for a new decision) in the breadcrumb row, the title field where the title was, and the four sections under the reading page's section headings with the task page's Markdown editor, now the shared MarkdownEditor of the task, document and decision pages. The status is chosen in Properties with the reading page's control, now shared as DecisionStatusSelect with useDecisionStatuses; a new decision offers Project default, which leaves the default to Core. A refused save shows a boxed alert scrolled into view. RecordTitleField is shared with the document page, whose title placeholder is now dimmed too.

Verified: check:types and check pass; 318 focused tests pass with the task and document page tests unchanged; the full suite failed only the known 24 of this machine. In Chrome at 1440 and 390 px, light and dark: edit, create, save, cancel, the keys, a refused save from the bottom of the page, no sideways scroll; against the base build, the task and document editors and the reading page are unchanged.

Follow-ups noted by the coordinator, not done here: an unsaved-changes guard for record pages, Tab leaving the Markdown editor, the editor toolbars and fixed height across the three pages, the title moving when Edit opens, and the Status placement on the phone.
<!-- SECTION:FINAL_SUMMARY:END -->
