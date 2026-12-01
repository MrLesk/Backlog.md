---
id: BACK-856
title: Accept or reject a proposed decision from its page
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T20:49:07Z'
labels:
  - web
dependencies:
  - BACK-855
references:
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/PropertySelect.tsx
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
- [ ] #1 On a proposed decision the bar offers Accept and Reject; choosing one saves the status accepted or rejected, the page shows the new status and the bar is gone, without a reload
- [ ] #2 The Status property is a control that lists the configured decision statuses and saves the one chosen; choosing the current status sends no request
- [ ] #3 Accept and Reject are offered only when the configured decision statuses contain accepted and rejected, so no button saves a status the project does not have
- [ ] #4 A decision that cannot be changed shows its status as plain text and no buttons: an archived decision, and any decision in a read-only browser
- [ ] #5 When a save fails, the page keeps showing the stored status and reports the error, and the controls work again afterwards
- [ ] #6 The controls behave the same on a project decision and on a workspace decision
- [ ] #7 After a decision is accepted or rejected it leaves the Waiting for you list on the Overview, and the decision log shows the new status, without a reload
- [ ] #8 The buttons and the status control work by keyboard, and keyboard focus stays on the page after the bar disappears
- [ ] #9 The bar, the buttons and the control use the shared color tokens and read correctly in light and dark
- [ ] #10 Tests cover accepting, rejecting, changing the status through the control, the unchanged-status case and the read-only case
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
