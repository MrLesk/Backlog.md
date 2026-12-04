---
id: BACK-740
title: Edit decision title, status and sections in the web UI
status: Done
assignee:
  - '@codex'
created_date: 2026-10-11 19:09
updated_date: '2026-11-29T22:08:00Z'
labels:
  - enhancement
dependencies:
  - BACK-737
  - BACK-745
references:
  - https://github.com/MrLesk/Backlog.md/issues/1065
  - src/web/components/DecisionDetail.tsx
  - src/web/lib/api.ts
  - src/test/web-decision-save.test.tsx
modified_files:
  - src/test/web-decision-save.test.tsx
  - src/web/lib/api.ts
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DecisionDetail.tsx
  - src/markdown/structured-sections.ts
  - src/test/server-decision-sections.test.ts
  - src/server/index.ts
type: enhancement
ordinal: 358000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The web UI shows decisions but cannot edit them properly. The Edit button on the decision page is hidden because editing was never finished, yet the editor behind it is still reachable through the `edit=true` URL parameter and is used when a decision is created. It edits the whole body as one block of text, which is the save that loses content in issue #1065. It cannot change the status, and when a save fails the error goes only to the browser console, so the user sees nothing.

The maintainer's ruling on issue #1065 is that the web decision editor may change the title, the status and the four section fields (Context, Decision, Consequences, Alternatives), through the same core functions the CLI uses and with no logic of its own. The status control offers the decision statuses configured for the project, which BACK-745 adds. Text in the file outside the four sections is kept by the core and is not editable here.

This extends the existing decision page and its create flow, and follows the edit, save and cancel behavior of the task editor instead of introducing a new interaction.

Depends on BACK-737, which provides the JSON write endpoint and the shared core update, and on BACK-745, which provides the configured decision statuses the editor offers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The decision page offers an Edit action, and the editor has a title field, a status control that offers the configured decision statuses (BACK-745), and one field for each of Context, Decision, Consequences and Alternatives.
- [x] #2 Saving sends title, status and section values to `PUT /api/decisions/:id` as JSON; afterwards the file contains the new values, text outside the four sections is unchanged, and the page shows the saved decision.
- [x] #3 Saving with no changes sends no request and leaves the file untouched.
- [x] #4 When the server rejects a save (400, 404, 409 or 500), the editor shows the error message on the page and keeps the unsaved input.
- [x] #5 Creating a decision in the web UI still works through the shared create function, and a failed create shows its error on the page.
- [x] #6 No editing path remains that sends the whole decision body as text; the old editor reachable through `edit=true` is replaced.
- [x] #7 The editor is checked in the running browser UI at desktop width and at a narrow width, with keyboard access to every field, not by tests alone.
- [x] #8 Tests cover a successful save, a rejected save showing its message, and the no-change case.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bunx tsc --noEmit passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Open both Edit and the existing edit=true route in the same decision form. Use the existing task editor's labeled controls and Edit, Save, Cancel interaction. Keep the preview, archive, export and lookup paths intact.
2. Initialize title, status and the four named Markdown fields from the Core decision. Load the configured status choices from GET /api/decision-statuses supplied by BACK-745. Retain a legacy status unless the user changes it.
3. On update, send only changed fields to the existing JSON endpoint. Refresh the saved record so its Markdown, including any text outside the fields, comes from Core. On create, send the entered values together to the shared decision creation endpoint. Omit status when the user uses the project default. Show the server's refusal with the form intact. A response belongs to the record that started its save.
4. Extend the decision save tests for a partial write, a refusal with retained edits, no changes and create; run the focused archive and route tests, type check and Biome. Verify create, edit, cancel, keyboard access and a saved record in a live browser at desktop and narrow widths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
BACK-745 supplies the configured status list and validation. The browser omits an unchanged or default status, so the Core owns both the default and its spelling. The separate BACK-833 task owns the decision log and reading-page design.

The archive and route tests cover an earlier response arriving after navigation. The editor now also waits for the saved decision before another edit can take its starting values. The source write regression failed before passing all named fields through the HTTP create handler and passed afterward.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser now edits a decision’s title, status and four named sections. Updates send only the fields that changed. Creating uses one Core write for the entered fields, and a failed save keeps the form open with the server’s message. The reading view still shows Markdown outside the editable sections.

Verified on the combined BACK-745 server and BACK-740 browser in Chrome at 1440 px light and 390 px dark. Used the keyboard to reach every field, saved with Ctrl+S, canceled with Escape, checked the file retained its unmanaged section, and confirmed that a rejected write preserved the input. The focused decision and archive tests pass, together with both TypeScript checks and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
