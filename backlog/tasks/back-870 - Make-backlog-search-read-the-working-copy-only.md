---
id: BACK-870
title: Make backlog search read the working copy only
status: To Do
assignee: []
created_date: '2026-12-01T23:21:26Z'
labels:
  - cli
dependencies: []
references:
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/search-service.ts
  - src/core/content-store.ts
priority: medium
type: bug
ordinal: 463000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In August 2026 the CLI's task commands moved to the working copy only, because loading other branches on every command made real repositories unusable. `backlog search` still goes through the cross-branch store. Checked on the released 1.55.3:

- In a project with an `origin` remote and the default configuration, every search runs a fetch: `.git/FETCH_HEAD` appears after `backlog search`. `backlog task list` in the same project does not fetch.
- A task in the working copy is missing from the results when its copy on another branch is further along. With TASK-1 "To Do" on `main` and "Done" on another branch, `backlog task list` shows TASK-1 and `backlog search invoice --plain` prints `No results found.`
- In the same project `backlog search e --limit 2 --plain` printed one result although two tasks match.
- In a project folder that holds only `backlog/config.yml`, a search creates the tasks, drafts, docs, decisions, milestones and archive folders.

People and agents use search to find work before they act on it, so a search that skips a task in the working copy, or changes the folder it reads, misleads them. The interactive search view is a long-lived terminal view; whether it keeps other branches, like the terminal board, is a question for the plan review.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog search --plain` and `--json` read tasks, documents and decisions from the working copy only, as `backlog task list` does
- [ ] #2 A search runs no `git fetch` and no other Git command that contacts a remote, whatever `remote_operations` and `check_active_branches` say
- [ ] #3 A task in the working copy is found when its copy on another branch has a later status
- [ ] #4 `--limit` returns up to the limit from the matching working-copy records
- [ ] #5 A search creates no file or folder, also in a project that holds only its config file
- [ ] #6 Matching, ranking and output stay as they are for a project without other branches
- [ ] #7 Regression tests cover the fetch, the task with a later status on another branch, the limit and the config-only project
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
