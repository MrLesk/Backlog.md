---
id: BACK-1043
title: Send workspace page addresses and Statistics record links to pages that exist
status: To Do
assignee: []
created_date: '2026-12-15T22:23:35Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
  - src/web/components/Statistics.tsx
type: bug
ordinal: 622000
workflow_history:
  - at: '2026-12-15T22:23:36Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, typing an address such as /docs, /milestones, /settings or /workspace/settings shows raw JSON with HTTP 400 instead of a page. On workspace Statistics, Open drafts leads to such an address, and Docs, Decisions and Proposed decisions change the address bar without changing the page. People land on a dead end with no way back except the browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace root, a page address that names no project redirects to the workspace Overview
- [ ] #2 API addresses without a project still answer with their JSON error
- [ ] #3 On workspace and parent-project Statistics, Docs, Decisions and Proposed decisions open those record pages
- [ ] #4 On workspace Statistics, Open drafts opens a page that lists the drafts by project
- [ ] #5 Tests cover the redirect, the unchanged API error and one Statistics record link
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
