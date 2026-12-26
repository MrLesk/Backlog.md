---
id: BACK-1150
title: Keep a milestone link on its own project when that project is missing
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T01:32:29Z'
updated_date: '2026-12-26T12:26:05Z'
field_updated_at:
  status: '2026-12-26T02:08:20.772Z'
  content: '2026-12-26T12:26:05.691Z'
labels: []
dependencies: []
references:
  - src/core/milestone-links.ts
  - src/core/milestones.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/milestone-links.ts
  - src/core/milestone-progress.ts
  - src/core/milestones.ts
  - src/server/index.ts
  - src/test/tui-app-shell.test.ts
  - src/test/workspace-milestones.test.ts
  - src/types/index.ts
  - src/utils/milestone-projects.ts
priority: high
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T01:32:31Z'
    status: In Progress
  - at: '2026-12-26T02:08:20Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace milestone can be linked to milestones of its projects. A link stores only the short name of the project, for example `web::m-0`. When the project `web` is missing or was removed from the workspace, the link finds another project with the same folder name, for example `shop/web`. The list then shows a milestone that nobody linked. Renaming the workspace milestone or changing its due date also changes the milestone in the wrong project.

These links are new and not in a release yet, so their stored form can still change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A link to a missing or removed project is shown as broken with the reason, also when another project has the same folder name
- [x] #2 Renaming a workspace milestone, changing its due date or removing it never changes a milestone in a project that was not linked
- [x] #3 Links to nested projects work in the command line, the terminal and the browser
- [x] #4 A link to a project that is no longer in the workspace can still be removed
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the wrong link with the real program on unchanged main, for a missing and for a removed project.
2. Store the project's tree path in a link: `web::m-1` for a project of the workspace itself and `shop/pay::m-1` for a project of the nested workspace `shop`. This is the name that `milestone list` prints and the `treePath` of the JSON output. A nested workspace stores the tree paths from its own root.
3. Give links their own `parseMilestoneLink` and `formatMilestoneLink` in src/core/milestone-links.ts. `splitProjectReference` stays as it is, because task, document and decision references share it.
4. Let one function decide which project a link belongs to: `findLinkedProject` in src/utils/milestone-projects.ts takes the first project with exactly this tree path. While a nested workspace cannot be read, its projects are unknown. Use this function in `readMilestoneLinks`, in the link, unlink and edit code of src/core/milestones.ts and in the edit forms.
5. Refuse to link a project whose name belongs to a missing one before anything is created or saved, also when the missing one is its nested workspace.
6. For a project that is not in the workspace any more, put the tree path from the link into the row, so that the browser and the terminal can still name and remove it.
7. Extend src/test/workspace-milestones.test.ts: `web` missing and `web` removed while `shop/web` has a milestone with the same ID, a second folder called `web`, a second nested workspace called `shop`, removal by the printed name for a nested project, and the edit form of a nested workspace. Change the expected stored form where a test links a nested project.
8. Update the documentation of the stored form and the help of `milestone unlink`. Compare the old and the new program in scratch workspaces.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Stored form: `formatMilestoneLink` in src/core/milestone-links.ts writes an entry of `project_milestones`, and `parseMilestoneLink` next to it reads one. No other code builds or splits an entry. An entry has the project's `treePath` in the workspace that owns the milestone, as in `backlog workspace list --json`. This is not a folder path: the project in `./apps/web` is `web`. `splitProjectReference` is unchanged, because document and decision references share it.

Which project a link belongs to: only `findLinkedProject` in src/utils/milestone-projects.ts decides this, for reading, linking and unlinking and for the edit forms in the browser and the terminal UI. It takes the first project with exactly this tree path, also when that project cannot be read. The old version took any project with the same folder name.

Two folders with the same name: a workspace can list `./web` and `../repos/web` while `./web` is missing. When `./web` is back, the workspace refuses `../repos/web`. So `web::m-1` always belongs to `./web`. The same is true one level higher: while `./shop` is missing, nobody knows its projects. A link to `shop/web` is then broken and does not lead to the `web` in `../repos/shop`. `findTreePathOwner` next to `findLinkedProject` has this rule.

A link to a project whose name belongs to another one is refused before anything is created or saved: `Cannot link ../repos/web: in this workspace, the name "web" belongs to ./web, which cannot be read. If ./web is no longer needed, take it out of "projects" in the workspace configuration.` When several projects are linked at once, none of them is linked.

The rule asks for `isSuperproject`, which only a nested workspace that can be read has. It does not ask for `error`: a page in the browser also sets an error when it could not load a project once. An open form would then lose a correct link.

Why the old rule is not needed: an unreadable project must not hide a readable one with the same key. This was about an unreadable `shop/web` next to a readable `web`. In a link they have different tree paths now.

A project that left the workspace has no key and no name any more. Its row has the tree path from the link instead (`toLinkedProject` in src/core/milestone-progress.ts). The edit forms send this tree path back, so they can keep or remove the link, also on the page of a nested workspace.

Not in the first plan: the edit form in the browser called the missing `web` "Shop web (web)", because the server gave an unreadable project the name of the open project with the same key. Such a project appears in this form only because of a broken link, so its name is part of this task. The server now leaves it without a name, and the form shows its key `web`. The Overview and the sidebar showed the same wrong name and are correct now too.

Evidence with the real program. `web` is linked, `shop/web` has its own m-0 "Beta", then `web` is missing or removed:
- Before: the list shows `[shop/web] m-0: Beta` below "Release 1". `milestone rename "Release 1" "Release 2" --due-date 2027-03-01` writes this date into Beta.
- After: the list shows `[web] m-0: The project folder is missing.` or `[web] m-0: The workspace cannot find this project.`, and Beta has its own row. Rename, clear due date, archive, restore and delete do not change a byte in the milestone files of both projects called web.
- Nested projects can be linked, kept and removed in the command line, in the terminal UI (tmux) and in the browser (real server, form opened in headless Chrome). The workspace root stores `shop/pay::m-0`, and the workspace `shop` stores `pay::m-0`.

The same with two folders called `web`. `./web` has its own m-0 "Beta" and is away, and `milestone add "Release 1" --link api,../repos/web` runs:
- Before: three milestone files are created. When `./web` is back, the list shows `[web] m-0: Beta` below "Release 1", and a rename with a due date writes this date into Beta.
- After: the command is refused with the message above, no file is created, and Beta stays as it is. The forms for a new and an existing milestone show the same message and save nothing, in the browser and in the terminal UI.

The same with two nested workspaces called `shop`. `shop/web` is linked, `./shop` is moved away, and `workspace add ../repos/shop` adds another one. Its project `web` has its own m-0 "Beta":
- Before: the list shows `[shop/web] m-0: Beta` below "Release 1", and a rename with a due date writes this date into Beta.
- After: the list shows `[shop/web] m-0: The workspace cannot find this project.`, and Beta stays as it is. Linking `../repos/shop/web` is refused, because the name `shop` belongs to `./shop`.

Tests: with the source of main, 8 of 16 tests in src/test/workspace-milestones.test.ts and 1 of 63 in src/test/tui-app-shell.test.ts fail. With the change they pass. The 15 test files that the change can affect passed. After the last correction for nested workspaces, the four nearest ones ran again: workspace-milestones, web-workspace-overview, cli-milestone-management and tui-app-shell. In src/test/tui-app-shell.test.ts, a test that waits for a changed file sometimes fails on this computer, with the source of main too. The full suite was not run locally.

Limits:
- A link follows the tree path. When a project gets another place in the workspace, the list shows its link as broken. Unlink the old name and link the project again.
- When a project is removed and a new one with the same folder name gets its place, for example `../other/web` instead of `./web`, the new project gets the link. Backlog.md cannot know that it is another project.
- While the nested workspace `shop` is missing, the link to `shop/pay` only says that the workspace cannot find this project. `backlog milestone list` also prints an error that names `shop`.
- `backlog workspace remove ./web` also removes `../repos/web`, because it compares the folder names. This is an older bug and not part of this task. So the message for a refused link names the configuration and not this command.
- A link to a nested project from an unreleased build (`pay::m-0` in the workspace root) is shown as broken. `backlog milestone unlink "Release 1" pay` removes it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A milestone link now stores the project's tree path in the workspace, for example `web::m-1` or `shop/pay::m-1`, and leads only to the project with exactly this tree path. When that project is missing or was removed, the link is shown as broken with the reason. It does not lead to a project with the same folder name in another place any more, so a rename or a new due date does not change that project. A new project in the same place with the same folder name still gets the link.

When a workspace lists two folders with the same name and the first one is missing, linking the second one is refused before anything is saved. The message names both folders. The same is true for the projects of two nested workspaces with the same name. A link to a project that left the workspace can be removed by its name in the list, also for a nested project. In the browser, a project that cannot be read no longer has the name of another project with the same folder name.
<!-- SECTION:FINAL_SUMMARY:END -->
