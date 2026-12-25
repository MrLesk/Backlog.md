---
id: BACK-1058
title: >-
  Create a new decision or document in the project the workspace page is
  filtered to
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:31:18Z'
updated_date: '2026-12-16T02:35:17Z'
field_updated_at:
  status: '2026-12-16T02:35:17.973Z'
  assignee: '2026-12-16T02:21:09.342Z'
  content: '2026-12-16T02:35:17.973Z'
labels: []
dependencies: []
references:
  - src/web/components/DecisionLog.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/RecordProjects.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/DocumentationIndex.tsx
type: bug
ordinal: 637000
workflow_history:
  - at: '2026-12-15T22:31:20Z'
    status: To Do
  - at: '2026-12-16T02:21:09Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:35:17Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the workspace Decisions page a person filters the log to one project, such as Storefront Web, and clicks New decision. The link always opens the workspace's own new-decision page, so the decision is created in the workspace instead of the project the person is looking at. The breadcrumb says Workspace, but this is the one place where a beginner can easily create a record in the wrong owner.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With the workspace Decisions page filtered to one project, New decision creates the decision in that project.
- [x] #2 Without a project filter, New decision creates a workspace decision, as today.
- [x] #3 The new-decision page names the project the decision will be created in.
- [x] #4 With the workspace Docs page filtered to one project, New document creates the document in that project.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Regression check: extend the parent-scope index test in src/test/web-records-2-0.test.tsx so New document and New decision are checked with no filter and a child-project filter, and New decision with the "." filter. It fails on main: filtered to a child project, New still opens the scope's own new-record page.
2. Put the routing rule in one helper next to RecordIndexLink (src/web/components/RecordProjects.tsx): a page of "." or of a local project opens in this router; a page of a child project opens by its full path in that project's own router. RecordIndexLink uses it for rows.
3. Let RecordIndexHeader (src/web/components/RecordPage.tsx) link New to another router's page: an { label, href } variant rendered with ButtonAnchor, as DecisionReviewDrawer does. A router Link cannot leave its basename. Coordinator approved this change of about 7 lines in a file with another agent's uncommitted work.
4. DecisionLog and DocumentationIndex build New from their project filter with the helper.
5. Criterion 3: the project's own new-record page names the project in its breadcrumb (usePageOwner and OwnerCrumb). Verify it, and where the new files land, in a scratch workspace with the source browser.
6. Run the type check, Biome and the DOM test file on its own; review the changed lines with codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Cause: DecisionLog and DocumentationIndex passed New as { to: "/decisions/new" } and { to: "/documentation/new" }. A router path resolves in the current router: /workspace, or /projects/<parent> for a parent project. A child project's pages run in their own router under /projects/<id>, which a router Link cannot reach. The rows of the same lists already used a plain href for that (RecordIndexLink).

Fix: indexLinkTarget(projectId, path) in RecordProjects.tsx holds the rule for rows and New. RecordIndexHeader accepts { label, href } and renders ButtonAnchor, as DecisionReviewDrawer does for another project's pages. Both lists pass { label, ...indexLinkTarget(projectFilter, "<list>/new") }. Criterion 3 needed no code: the project's own new-record page already names the project first in its breadcrumb.

Scope: on 2026-12-16 the coordinator extended the task to New document, which had the same bug (DocumentationIndex.tsx:364), added criterion 4 and retitled the task.

Limitation, left for BACK-1067: a child that is itself a parent project opens its scope's records view. The record lands in that project and the scope bar names it, but the record breadcrumb says Workspace, as on every record page of a parent project.

Verification:
- The extended test in src/test/web-records-2-0.test.tsx failed on main for both lists (filtered to api, New still led to /projects/commerce/...) and passes after the fix.
- bun run check:types and bun run check . pass. The DOM files web-records-2-0 (15 pass) and web-ui-library (2 pass) were run on their own.
- Live walk with the source browser in a scratch workspace (root Commerce, children storefront-web and api-service):
  - Decisions filtered to Storefront Web led to /projects/storefront-web/decisions/new. Breadcrumb: Storefront Web, Decisions, New decision. Create wrote storefront-web/backlog/decisions/Filtered-walk-decision.md.
  - Docs filtered to API Service led to /projects/api-service/documentation/new. Breadcrumb: API Service, Docs, New doc. Create wrote api-service/backlog/docs/Filtered-walk-guide.md.
  - Unfiltered, and filtered to the workspace's own project, New decision kept /workspace/decisions/new.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New decision and New document on a workspace Decisions or Docs page filtered to a child project now open that project's own new-record page. The record is created there, and the page names the project first in its breadcrumb. Without a filter, or filtered to the workspace's own project, they still create a workspace record. One helper, indexLinkTarget in RecordProjects.tsx, decides where index links lead, for rows and New alike. RecordIndexHeader gained an href variant for a page in another project's router. Verified with an extended DOM test that failed on main and passes now, the type check, Biome, and a live walk in a scratch workspace that checked where each new file was written. Follow-up: on a parent project's record pages the record breadcrumb says Workspace (BACK-1067).
<!-- SECTION:FINAL_SUMMARY:END -->
