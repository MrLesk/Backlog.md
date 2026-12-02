---
id: BACK-856
title: Accept or reject a proposed decision from its page
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T20:49:07Z'
updated_date: '2026-12-02T00:40:44Z'
labels:
  - web
dependencies:
  - BACK-855
references:
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/PropertySelect.tsx
modified_files:
  - src/web/components/DecisionStatus.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionDetail.tsx
  - src/test/web-decision-save.test.tsx
  - src/test/web-record-archive.test.tsx
type: enhancement
ordinal: 449000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A proposed decision waits for a person. The Overview lists it under Waiting for you with a Review button, and the decision page shows an amber "Proposed, not decided yet" bar, but neither place offers the decision itself. To decide, the reader opens Edit, finds the Status select in the form and saves. The approved design puts Accept and Reject in the bar and makes the Status property a control, so a decision is made in one step where it is read.

The change is browser only. `backlog decision edit <id> -s <status>` already changes the status from the CLI, and the decision editor in the browser already saves a status through the same update. The new controls use that update and add no new rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On a proposed decision the bar offers Accept and Reject; choosing one saves the status accepted or rejected, the page shows the new status and the bar is gone, without a reload
- [x] #2 The Status property is a control that lists the configured decision statuses and saves the one chosen; choosing the current status sends no request
- [x] #3 Accept and Reject are offered only when the configured decision statuses contain accepted and rejected, so no button saves a status the project does not have
- [x] #4 A decision that cannot be changed shows its status as plain text and no buttons: an archived decision, and any decision in a read-only browser
- [x] #5 When a save fails, the page keeps showing the stored status and reports the error, and the controls work again afterwards
- [x] #6 The controls behave the same on a project decision and on a workspace decision
- [x] #7 After a decision is accepted or rejected it leaves the Waiting for you list on the Overview, and the decision log shows the new status, without a reload
- [x] #8 The buttons and the status control work by keyboard, and keyboard focus stays on the page after the bar disappears
- [x] #9 The bar, the buttons and the control use the shared color tokens and read correctly in light and dark
- [x] #10 Tests cover accepting, rejecting, changing the status through the control, the unchanged-status case and the read-only case
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. DecisionDetail.tsx (DecisionPage, owner of the read and the refresh): extract refreshAfterSave() from finishSave (bump readVersion to reread this decision, call onRefreshData so the decision log and other lists reload) and pass it to the reader as onStatusSaved, only when the page's existing `editable` holds (browser can write, decision not archived). Unlike finishSave it keeps the reader mounted (no setRead(null)), so keyboard focus can stay on the page. No toast: the changed badge and the gone bar are the feedback, as for task property changes.
2. DecisionReader.tsx (owner of the bar and the Properties box): onStatusSaved also means "this decision can be changed here" (said in its doc comment). With it, the reader loads the configured statuses with apiClient.getDecisionStatuses() (as DecisionEditor does; a load failure shows under the Status control, as in the editor) and keeps one saveStatus(status, place) for the bar and the control. That function owns the in-flight guard (a ref, as useRecordArchive): it returns when the status equals the stored one or a save is running, marks the save as running, sends apiClient.updateDecision(record.id, { status }) (the editor's update), then focuses the Status control with preventScroll and calls onStatusSaved. A failure is kept with its place and shows only there: a failed Accept or Reject right below the bar, a failed control change under the control with aria-describedby and aria-invalid (as the task page's Type select). One failure, one alert; a new save clears it. The page keeps showing the stored record. Without onStatusSaved the reader renders exactly as today.
3. Bar: Accept (PRIMARY_BUTTON plus a check icon) and Reject (SECONDARY_BUTTON) in a group pushed to the right end; the bar wraps, so on a narrow screen the group moves below the text. Each button exists only when the configured statuses contain accepted or rejected (compared without letter case, saving the configured spelling). While a save runs both buttons carry aria-disabled="true" and the dimmed look, never the disabled attribute, so focus stays and the guard ignores another activation.
4. Status property: PropertySelect (label "Decision status") over DecisionStatusBadge drawn with a caret. Choices are the configured statuses labeled with decisionStatusLabel, the badge's labels. A stored status the configuration does not list is a normal first choice, as on the task page: it is the current value, and choosing the current value sends nothing.
5. DecisionStatus.tsx: DecisionStatusBadge gets an optional caret, drawn inside the badge in its text color. PropertySelect.tsx: a ref prop (React 19) reaches the select so the reader can focus it. TaskPageLayout.tsx: the shared PRIMARY_BUTTON and SECONDARY_BUTTON dim with aria-disabled as they do with disabled, so the dimmed look stays defined once.
6. Freshness: the reread shows the new status and removes the bar; onRefreshData reloads the decision log (project App and WorkspaceRecords alike). The Overview needs no change: it reads on page load and its record watcher reloads it when the decision file changes. To verify in the browser.
7. Tests, extending src/test/web-decision-save.test.tsx (its server helper becomes openDecision with the stored decision, the statuses, a refusal switch, held writes and a read-only mode): Accept and Reject (aria-disabled while saving without disabled, one PUT despite another activation, new status shown, bar gone, focus on the Status control, onRefreshData called); Status control (labels, the current status sends nothing, another status saves); no Reject when the project has no rejected status; an unlisted stored status stays the current choice; refused saves (alert below the bar for Accept, under the control for the control, one alert each time, stored status kept, a retry works); read-only browser and archived decision (plain badge, no buttons, no control). No separate workspace test: the coordinator checks workspace decisions in the browser.
8. Checks: bun run check:types, bun run check ., focused tests, bun run test; codehygiene on changed files; browser check in light and dark, desktop and narrow, on a project and a workspace decision, and the Overview's Waiting for you after a decision.

9. Review round: the bar's button group sits 10px from the border (pl-3.5 pr-2.5). The Status control also dims while a save runs (PropertySelect saving: aria-disabled on the select, the same opacity as disabled). The current status is the configured status matched without regard to letter case, used as the select value and in the unchanged check. As the control's face the caret badge is 20px tall, like the other property faces, so the hovered frame keeps a gap around it. The shared buttons' comment names the pages that use them.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as planned. DecisionReader keeps one saveStatus(status, place) for Accept, Reject and the Status control: it owns the in-flight guard (ref), marks the bar buttons aria-disabled while saving, sends updateDecision(id, { status }), then focuses the Status control (preventScroll) and calls onStatusSaved. A refused save shows only at the place used: below the bar for Accept or Reject, under the control for the control. A failure to load the status list shows under the control, as in the editor.
DecisionDetail shares refreshAfterSave (reread plus onRefreshData) between finishSave and the reader, and passes it only when the decision is editable. DecisionStatusBadge draws the caret at size-3.5, which matches the approved drawing. The shared PRIMARY_BUTTON and SECONDARY_BUTTON dim with aria-disabled as with disabled.
Tests: web-decision-save.test.tsx gained the status cases (its helper became openDecision). web-record-archive.test.tsx: its fake server now answers /api/decision-statuses like the real server; its catch-all 404 showed as a status list alert on the decision page. Temporary mutations (no focus move, no guard, no unchanged check, disabled instead of aria-disabled, unlisted choice dropped, wrong failure place, controls when not editable, no list refresh) each failed the intended test.
Browser check on a scratch workspace (headless Chrome, light and dark, 1440 and 375 wide): keyboard Accept, mouse Reject, saving state, refusals at the bar and at the control, narrow wrap without overflow, workspace decision, decision log and Overview update without a reload, archived decision and static export show today's plain status. Going Back to the Overview loaded a fresh page; no stale back/forward cache page was seen.
Full suite: the failures are unrelated to this change. update-nix.test.cjs needs Node 26.12.1 (this machine has v24.13.0) and fails the same on base 2bf84003. cli-decision-archive and cli-create-preserves-existing-files fail only after offline-mode.test.ts in the same process: it restores DEBUG with process.env.DEBUG = undefined, which Bun stores as the string "undefined", so later CLI runs print debug lines; reproduced the same on base, and both files pass alone. server-project-files and server-hostname timed out under machine load and pass alone.

Review round: the bar is pl-3.5 pr-2.5, so its button group sits 10px from the border at the top, right and bottom, also in the corner where the buttons wrap on a phone. The Status control dims while a save runs: PropertySelect takes saving, which sets aria-disabled on the select and dims the field with the same opacity as disabled, so focus stays. The current status is the configured status matched without regard to letter case; it is the select value and the unchanged check, so a file holding proposed in a project configured with Proposed lists it once and never writes a case-only change. Hover gap: as the control's face the caret badge is 20px tall, like the other property faces, so the 26px frame keeps 2px around it. One pixel of padding inside PropertySelect was the alternative: it kept the 24px badge but made the Status row 28px and set the badge 1px below its label. Task property fields measured 26px before and after. The comment of the shared buttons names task, document and decision pages.

Codex finding on PR #1303: Accept and Reject now also require canChangeStatus. A decision archived elsewhere while its page is open keeps the reader mounted with its loaded statuses, which left both buttons visible but inert; a regression test re-renders the reader without onStatusSaved and expects no buttons.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A proposed decision can now be decided where it is read. The amber bar offers Accept and Reject, and the Status property is a control listing the configured decision statuses by their badge labels.

- One save path in DecisionReader serves the bar and the control. It sends the editor's update (`updateDecision(id, { status })`), ignores an unchanged status and a second activation while a save runs, and marks the bar buttons and the control as busy without disabling them, so keyboard focus stays. After a save, focus moves to the Status control, and the page rereads the decision and refreshes its lists the same way as after an edit.
- A refused save is reported next to the control that made it: below the bar, or under the Status control. The page keeps showing the stored status.
- Accept and Reject appear only when the project configures those statuses. Statuses are matched without regard to letter case, as in the CLI. An archived decision, or any decision in a read-only browser, renders as before.

Verified with tests in web-decision-save.test.tsx (Accept, Reject, the control, unchanged status, letter case, unlisted status, refusals, read-only and archived), deliberate mutations that each failed the intended test, all 46 web test files, and a headless Chrome check of project and workspace decisions in light and dark at desktop and phone width. The check covered the decision log and the Overview updating without a reload.

Risks and follow-ups: the full suite's failures here are unrelated and reproduce on the base commit (update-nix needs Node 26.12.1; offline-mode.test.ts leaks DEBUG="undefined" into later CLI tests run in the same process). The decision editor still loads the status list itself; BACK-867 is expected to reuse the reader's loading.
<!-- SECTION:FINAL_SUMMARY:END -->
