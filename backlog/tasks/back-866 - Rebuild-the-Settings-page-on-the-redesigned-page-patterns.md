---
id: BACK-866
title: Rebuild the Settings page on the redesigned page patterns
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:04Z'
updated_date: '2026-12-02T01:35:41Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/Settings.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/RecordPage.tsx
modified_files:
  - src/test/web-settings-save.test.tsx
  - src/web/components/Settings.tsx
type: enhancement
ordinal: 459000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Settings page kept the layout it had before the redesign and only took the new colors: a large title over a centered stack of shadowed cards, full-width fields that are taller than every other control in the app, Title Case labels, and a line of supporting text under most fields that restates the label. The settings and their rules stay as they are. The page should use the page header, the controls and the wording of the redesigned pages.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The page header matches the redesigned list pages: the title Settings at the left on the shared page gutters
- [x] #2 Settings are grouped under section captions and separated by hairlines, in one column at the left of the page, without shadowed cards
- [x] #3 Each setting is a row with its label and its control, and the controls are the shared ones in their compact sizes
- [x] #4 Labels and section names use sentence case; supporting text stays only where it prevents an error and never restates the label
- [x] #5 Every setting the page offers today is still there, and saving, validation and error messages behave as they do today
- [x] #6 A read-only browser shows the page as it does today, without controls that cannot save
- [x] #7 At 390 px nothing scrolls sideways and every control stays usable
- [x] #8 The page reads correctly in light and dark with the shared tokens only
- [x] #9 The existing Settings tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Rebuild `src/web/components/Settings.tsx` on the redesigned page patterns. The settings, how they save, their validation and their messages stay as they are; the layout, the controls and the wording change. No shared file changes and no new shared component.

1. Page frame. Every state of the page (loading, load failure, read-only values, the form) renders in one frame inside Settings.tsx: `PageHeader` with the title Settings, then the content on `panel-gutter` in one column at the left, at most about 36rem wide. From md up the header stays in place and only the content scrolls, as on the Tasks and Docs pages, so Save and Cancel in the header stay in reach. Loading and load failure are one line below the header, as on the Docs page, with today's texts ("Loading settings…", "Failed to load configuration").

2. Sections and rows. `SettingsSection` draws a `section-caption` heading and its content. Sections are separated by hairlines (`divide-line-soft`), with no cards, shadows or centering. `SettingRows` is the grid of a section (a label column and a control column, as the Properties of a task) and `SettingRow` is one setting: its label and its control. Groups and order stay: Project (Project name, Date format), Workflow (Auto commit, Remote operations, Default status), Definition of Done defaults (the items), Web UI (Default port, Auto open browser, Hide empty columns), Advanced (Max column width, Zero-padded IDs, Task prefix). Captions and labels use sentence case; captions drop the word Settings, which the page title already says.

3. Controls, each matching an existing one. The form carries `data-framed-fields`, so every field shows its frame, as in the dialog that creates a task.
   - Project name: text input with `property-field` (26 px), as the fields of that dialog's Properties.
   - Date format: `PropertySelect` with the format drawn in mono, as the Type and Milestone properties of a task.
   - Default status: `PropertySelect` with `StatusMark` and the name, as the Status property of a task.
   - Both selects offer a stored value that is not among their choices as it is, as TaskDetails does for a status, so the drawn value and the select agree.
   - Auto commit, Remote operations, Auto open browser, Hide empty columns: the shared `checkbox` utility, as the checklists of the task page and the first-run setup; the label toggles it. It replaces the switch, which no other page uses.
   - Default port, Max column width, Zero-padded IDs: narrow number inputs with `property-field` in mono, as the Due date field of a task, with today's min and max.
   - Definition of Done items: a `property-field` text input and a quiet Remove per item, and Add item as `SECONDARY_BUTTON`, as the checklist editor of the task page in edit mode. Add item still appends an empty field.
   - Task prefix: `TaskPrefix` from ProjectMark.tsx, as the page header shows it, instead of a disabled field.
   - Cancel and Save: `SECONDARY_BUTTON` and `PRIMARY_BUTTON` in the header's toolbar, as the task page in edit mode and the decision editor. "Save Changes" becomes "Save", and "Saving…" while saving, as on the task page.

4. Supporting text stays only where it prevents an error.
   - Task prefix: "(read-only)" goes, because the value is no longer a field. "Set during initialization. Cannot be changed to avoid breaking existing task IDs." stays: it prevents changing the prefix by hand in config.yml, which breaks existing task IDs. The CLI refuses the change for the same reason.
   - Zero-padded IDs: "Number of digits for ID padding (0 = disabled, 3 = task-001, 4 = task-0001)" becomes the unit "digits" after the field. The number is the digit count of every new ID and file name, and "3" alone could be read as three zeros. The first-run setup and the CLI also say digits.
   - Goes, because it restates the label or caption: Auto commit ("Automatically commit changes to Git after task operations"), Default status ("Default status for new tasks"), Definition of Done defaults ("These checklist items are added to new tasks by default."), Auto open browser ("Automatically open browser when starting web UI").
   - Goes, because it explains without preventing an error: Date format ("Controls how dates are displayed in the web UI and TUI. Dates in markdown files are always stored as yyyy-mm-dd."; a new format never changes a file), Remote operations ("Fetch tasks information from remote branches"), Hide empty columns ("Hide board columns whose status has no tasks. Columns reappear while dragging a task so they remain valid drop targets.").
   - Goes, because it is no longer true: Max column width ("Maximum width for text columns in CLI output"). No code reads maxColumnWidth today.

5. Behavior kept. Same config state and `validateConfig`: "Project name is required" and "Port must be between 1 and 65535" show under their field with a blocked frame, now tied to the field with aria-invalid and aria-describedby, as the error of the Type property. The save error shows above the sections (role alert, as in the decision editor), the toast is unchanged, and Save and Cancel stay disabled until something changed and while saving. One deviation, for the rule that a web mutation sends no request unless the final state differs: Save and Cancel compare the config as Save sends it (Definition of Done items trimmed, empty ones left out), so adding an empty item or only changing spaces no longer rewrites config.yml with the same values. If utilities cannot draw the blocked frame over a framed field, ask before changing source.css.

6. Read-only browser. `PublishedSettings` shows the same sections and labels with the values as text: no toolbar, fields or buttons, and only the settings a published site carries, as today. An empty value reads None, as in Properties, instead of a dash. Statuses come from `apiClient.fetchStatuses()` in both modes (it reads the snapshot on a published site), for the status mark.

7. Remove what becomes obsolete: `switchTrackClass` and the switch markup, the cards, the `max-w-4xl` centering and `page-shell` on this page, the Title Case labels and the disabled task prefix field.

8. Tests in `src/test/web-settings-save.test.tsx`: the existing test finds the save button by its new name "Save". A new test renders a published snapshot and expects its values and no input, select or button. A regression test expects Save to stay disabled after adding an empty Definition of Done item, shown failing on the current code first.

9. Checks: check:types, check ., the focused test, then the full suite compared with the known failures. Build, serve a scratch project and an exported read-only site, and check light and dark and 390 px. Then the codehygiene review of Settings.tsx.

10. Review round (2026-12-02): the save error moved from above the sections to the header row, left of Cancel and Save; Save moves focus to the first invalid field; Cancel clears the save error; Default status offers None when nothing is stored; Add item focuses the new field and every item field and Remove button has an item-specific name; the read-only list numbers items #n; Cancel and Save show, disabled, while loading; the label column is 8.5rem; the task prefix note reads "Changing it in config.yml breaks existing task IDs."; the Definition of Done item fields use the checklist editor's framed field instead of property-field.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rebuilt `src/web/components/Settings.tsx` on the redesigned patterns. `SettingsPage` is the frame of every state: `PageHeader` (Cancel and Save on the form only), then one column at the left whose sections are separated by hairlines; from md up the header stays in place and only the column scrolls. `SettingsSection`, `SettingRows` and `SettingRow` draw the captions and the label and control rows; `CheckboxSetting` and `NumberField` hold the two repeated controls; `PublishedSettings` shows the same sections as text on a read-only site. The load, validation and save logic is today's, except `configToSave` below.

Confirmed in plan review on 2026-12-02: Cancel and Save in the header; Save compares the config as it would be sent (`configToSave`: Definition of Done items trimmed, empty ones left out), so an empty item or a change of spaces alone sends nothing; hairlines between sections only; the read-only page grouped into the same sections; the labels "Date display format" and "Save" ("Saving…" while saving); the unit "digits" after Zero-padded IDs; the date format note dropped.

Differences from the plan, found while checking the built page: the Definition of Done item fields use the framed field of the checklist editor in compact size instead of `property-field`, whose negative margin pushed their frames out of the column; labels are ink-2 at 13px rather than the Properties' ink-3, because on this page the label is read first and a checkbox has no text of its own; the task prefix note uses text-balance. No `source.css` change: `aria-invalid:border-blocked` already outranks the framed-field border (checked in the built CSS and in the browser).

Tests (`src/test/web-settings-save.test.tsx`): the existing test keeps its steps and assertions, with the save button now named Save; its DOM setup and fetch stub moved into helpers shared with two new tests. "keeps Save disabled while the only change is an empty Definition of Done item" failed on the old page (Save was enabled) and passes now; "shows a published site's settings as text, without controls that cannot save" renders a snapshot and finds its values and no input, select or button.

Checks: check:types and check . pass; the Settings test and the four suites that import App.tsx pass, also with --isolate as in the CI DOM pass. Full `bun run test`: 3778 pass, 13 skip, 24 fail, all in the known list (3 update-nix, 18 from the DEBUG leak in cli-decision-archive and cli-create-preserves-existing-files, 3 server tests timing out under load, whose socket hang-ups are the 3 reported errors). codehygiene: wrapped one dense line and added the two helpers; the remaining deep_nesting flags are the JSX tree of the form and were left.

Checked in a built browser with a scratch project: saving (toast, config.yml written), Cancel, both validation messages with blocked frames, a refused save showing "Failed to update config", keyboard focus rings, light and dark, 390 px without sideways scrolling, and a site exported with `backlog browser export` that shows the values with no controls.

Out of scope and unchanged: nothing reads maxColumnWidth; unset remote operations and auto open browser show as off; the save error stays after Cancel, as before.

Review round on 2026-12-02, on the base with BACK-856 to BACK-862 finished.

- Default status with nothing stored: `choicesIncluding` offers an empty stored value as None, and choosing None stores nothing again, so choosing it after another status leaves nothing to save. Before, the select read "To Do" while the field drew None, and To Do could not be chosen.
- A failed save shows where Save is: a refused save gives its message in the header row, left of Cancel and Save, and a save that fails validation moves focus to the first invalid field (`validationErrorsOf` keeps the page order), which scrolls it into view. Cancel clears the message. `error` became `saveError`; a failed load only shows its own line.
- `CheckboxSetting` draws a setting that is not stored as unchecked (`checked ?? false`), so a box toggled and canceled is unchecked again and React no longer switches it between controlled and uncontrolled.
- Definition of Done: Add item focuses the new field; fields and Remove buttons are named "Definition of Done item n" and "Remove Definition of Done item n", as the checklist editor names its fields; the read-only list numbers items #n as a task's checklist does.
- A writable browser shows Cancel and Save, disabled, while the settings load. The label column is 8.5rem. Read-only values follow the Properties box: text in medium weight, mono values in ink-2. The task prefix note reads "Changing it in config.yml breaks existing task IDs." `taskPrefixOf` no longer uppercases, because `TaskPrefix` does. The `PublishedSettings` comment names `handleUpdateConfig` and `publishedConfig` as the other places a new setting needs.
- Tests: four tests failed on the old page first (no named field after Add item, Default status "To Do", the box still checked after Cancel, focus not moved) and pass now. All six pass, also with --isolate, and the four suites that import App.tsx pass (84 tests). check:types and check . pass. The reviewer's probes now report a select value "" with a None option, no message after Cancel, and an unchecked box after Cancel without a React warning.
- Browser, headless Chrome on a scratch project and its export: None drawn and chosen with nothing stored, and To Do then None returns Save to disabled; the save error in the header in light, dark and at 390 px, where it stays on the buttons' row; Save from the bottom of the page scrolls to and focuses Project name; Add item focuses item 4; no label wraps at 8.5rem; nothing scrolls sideways at 390 px; the export numbers #1 to #3 and has no controls. A DOM probe shows the disabled Cancel and Save while the settings load.

PR review (Codex): choosing a status removed None, because the selects took their extra option from the edited value; they now take it from the stored config, and the test's chooseOption refuses an option the select does not offer, which made the test fail first.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rebuilt the browser Settings page on the redesigned patterns. It has the page header with Cancel and Save, captioned sections separated by hairlines in one column at the left, and rows of labels with the shared compact controls (PropertySelect, framed property fields, the shared checkbox, TaskPrefix). A published site shows the same sections as text, with no controls.

Every setting keeps its keys, validation and messages. On top of that, Save sends nothing unless the config it would send differs from what is stored. A failed save shows its message beside Save, and Cancel clears it. A save that fails validation focuses the first invalid field, and Default status offers None when nothing is stored.

Verified with six DOM tests (four shown failing on the old page first), the App suites, types, Biome, and the full suite (only the known failures). Also checked in headless Chrome in light, dark and at 390 px, including a site exported with backlog browser export.

Not done, for follow-up: maxColumnWidth is read by nothing; unset Remote operations and Auto open browser show as off; framed property-field frames hang 8 px left of the checkboxes (the shared utility).
<!-- SECTION:FINAL_SUMMARY:END -->
