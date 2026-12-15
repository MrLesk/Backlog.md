---
id: BACK-1024
title: Offer the folder name as the default project name in backlog init
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:40Z'
updated_date: '2026-12-15T22:58:53Z'
field_updated_at:
  status: '2026-12-15T22:41:25.021Z'
  assignee: '2026-12-15T22:27:20.743Z'
  content: '2026-12-15T22:58:53.955Z'
labels: []
dependencies: []
references:
  - src/cli.ts
modified_files:
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
  - src/test/cli-init-create.test.ts
type: enhancement
ordinal: 603000
workflow_history:
  - at: '2026-12-15T21:52:41Z'
    status: To Do
  - at: '2026-12-15T22:27:20Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:35:59Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2]}
  - at: '2026-12-15T22:41:25Z'
    from: In Progress
    status: Done
    checked: {dod: [3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog init` without a name asks "Project name:" with an empty field and refuses an empty answer. The web initialization screen fills in the folder name, which is what most people would type. The two setup paths should start from the same default, and the terminal prompt already shows a default when a project is initialized again.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a terminal, `backlog init` without a name shows the current folder's name as the default project name.
- [x] #2 Pressing Enter at that prompt creates the project with the folder name.
- [x] #3 A typed name replaces the default.
- [x] #4 Running init again in an initialized project still offers the existing project name.
- [x] #5 Without an interactive terminal, `backlog init` without a name still fails with the message that asks for a name.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In the init action in src/cli.ts, give the project name prompt a default in every interactive run: the existing project name on re-initialization, otherwise the current folder name (basename of the init directory). Show it in the prompt message and let Enter accept it, as the re-initialization prompt already does; keep "Project name is required." only when there is no default (filesystem root).
2. Leave the non-interactive rule from BACK-698 unchanged: without a terminal a name is still required.
3. Keep the default in the CLI: the web setup screen derives the folder name in its own component, which this task must not edit, so a shared core value would have no second user yet.
4. Verify in temporary folders only: an expect script drives `backlog init` (Enter accepts the folder name, a typed name replaces it, re-init offers the existing name) and a run with closed stdin still fails with the name message.
5. Run check:types, Biome, focused init tests and the full suite; codehygiene on the changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced before the change with an expect script in a temporary git folder `my-shop`: the prompt read `Project name:` and Enter answered `Project name is required.`

Change: the init name prompt in src/cli.ts now always offers a default, the existing project name on re-initialization, otherwise the folder name (`basename(cwd)`, the same directory the web screen reads its name from). The prompt reads `Project name (default: <name>):`, the same form as the `Task prefix (default: task):` prompt that follows it. Enter accepts the default; whitespace-only input also falls back to it. Only at a filesystem root (empty basename) is a typed name still required. The re-initialization special case and the unreachable empty-name abort are gone. The redundant dynamic `node:path` import in board export now uses the shared top-level `basename` import. CLI-INSTRUCTIONS.md now says the name defaults to the folder name on a first run and to the existing project name when init runs again.

Regression test: src/test/cli-init-create.test.ts "offers the folder name at the name prompt, and the existing name when init runs again" uses the existing pseudo-terminal helper `runCliInPseudoTerminal` (skipped where no pseudo terminal exists). In a temporary `my-shop` git folder it runs `init --defaults`, accepts `Project name (default: my-shop):` with Enter and checks the stored name is `my-shop`; after `config set projectName "Corner Shop"` it runs init again, accepts `Project name (default: Corner Shop):` and checks the name is kept. Against the base commit's src/cli.ts (via BACKLOG_TEST_CLI_BUNDLE) it fails: the prompt reads `Project name:` and the run times out. With the change it passes.

Manual verification of plain `backlog init` (expect script, 120x40 PTY, temporary folders outside any repository):
- AC1/AC2: fresh `my-shop` folder, Enter on every prompt: prompt `Project name (default: my-shop):`, config `project_name: "my-shop"`.
- AC3: fresh `typed-folder`, typed `Typed Name`: prompt `Project name (default: typed-folder):`, config `project_name: "Typed Name"`.
- AC4: re-init in that folder: prompt `Project name (default: Typed Name):`; Enter keeps `Typed Name`; typing `Renamed` stores `Renamed`.
- AC5: `init </dev/null` and `init --defaults </dev/null` both print the BACK-698 name message, exit 1, and create nothing.
- A whitespace-only answer in a fresh folder `blank-answer` stores `project_name: "blank-answer"`.

The default stays in the CLI: the web setup screen derives the folder name inside InitializationScreen.tsx, which this task must not edit. Sharing one default-name rule between CLI and web is planned as its own task after the web work in progress lands.

Checks: `bun run check:types` and `bun run check .` pass; src/test/cli-init-create.test.ts 35/35 pass. codehygiene: no flags on the changed lines; the deep-nesting flags left in that block sit on unchanged lines of the init action (7 flags before, 5 after).

Full `bun run test` after the review fixes: 1889 pass, 12 skip, 4 fail. Three are the known Node v24 environment failures in scripts/update-nix.test.cjs. The fourth, content-store "lists new hidden Markdown files with their exact paths in live updates", is a file-watcher timeout that also failed in the run before the new test existed; it passes alone (71/71), does not run the CLI, and the machine was running five other test suites at the time.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`backlog init` without a name now offers a default project name in the terminal prompt, `Project name (default: <name>):`: the existing name on re-initialization, otherwise the current folder name, as the web setup screen already does. Enter accepts it and a typed name replaces it; only at a filesystem root, where the folder has no name, is typing still required. Without an interactive terminal a name is still required (BACK-698 unchanged). CLI-INSTRUCTIONS.md describes the new default.

The change is confined to the name prompt in src/cli.ts, which also lost its re-initialization special case and an unreachable abort; board export now uses the top-level `basename` import instead of a dynamic one.

A pseudo-terminal test in src/test/cli-init-create.test.ts accepts the default with Enter on a first run and on a re-run; it fails against the old prompt. Plain `backlog init` was also driven by hand with expect in temporary folders (Enter, typed name, whitespace, re-init), and init with closed stdin still fails with the name message.

Follow-up: the web screen still derives the folder name itself in InitializationScreen.tsx; one shared default-name rule is planned after the web work in progress lands.
<!-- SECTION:FINAL_SUMMARY:END -->
