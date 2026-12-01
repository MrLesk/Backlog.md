---
id: BACK-860
title: Search all projects of a workspace from the CLI
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:41Z'
updated_date: '2026-12-01T22:34:58Z'
labels:
  - cli
dependencies:
  - BACK-853
  - BACK-854
references:
  - src/commands/workspace.ts
  - src/core/workspace.ts
  - src/core/search-service.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/cli.ts
  - src/formatters/json-output.ts
  - src/core/workspace-records.ts
modified_files:
  - src/core/search-service.ts
  - src/core/workspace.ts
  - src/types/index.ts
  - src/core/workspace-search.ts
  - src/formatters/json-output.ts
  - src/formatters/search-plain-text.ts
  - src/utils/search-type-option.ts
  - src/cli.ts
  - src/commands/workspace.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/test/workspace-search.test.ts
type: feature
ordinal: 453000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace lists several projects, and `backlog search` reads one of them: the project in the current folder, or the one named with `--workspace-project`. Finding where something was written down means running the search once per project and remembering which projects were skipped. The browser has the same gap, because its search covers only the open project.

Searching all projects starts in the CLI, so the search dialog of the browser can call the same core function afterwards and both give the same answer. Each project keeps its own search index and its own configuration, so results are grouped by project and are not ranked against each other. The documents and decisions owned by the workspace itself are part of the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog workspace search <query>` prints the matching tasks, documents and decisions of every project in the workspace file, and the documents and decisions owned by the workspace, grouped by project and named by workspace key and project name
- [ ] #2 Inside a project the matches and their order are the ones `backlog --workspace-project <key> search <query>` prints for the working copy of that project
- [ ] #3 `--type` limits the results to tasks, documents or decisions, and `--limit` caps the results of each project
- [ ] #4 `--plain` prints text for people and agents, and `--json` prints the versioned JSON form, grouped like the text, in which each group names its workspace key and each result has the form `backlog search --json` gives it
- [ ] #5 A project that cannot be read is named with the reason and does not hide the results of the other projects, in the way `backlog workspace list` reports such a project
- [ ] #6 The command only reads: it changes no file in any project
- [ ] #7 It finds the workspace file like the other workspace commands, including `--workspace-file`
- [ ] #8 `backlog workspace search --help` and the workspace CLI instructions describe the command with an example
- [ ] #9 The search across projects is one core function that takes the workspace and the query, so another interface can call it without going through the CLI
- [ ] #10 Tests cover results from two projects and from the workspace records, the type filter, the limit per project, the JSON form and a project that cannot be read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved approach (plan review 2026-12-01): search every store of the workspace from disk with the same `SearchIndex` that `backlog search` uses, without the ContentStore, SearchService or Git: working copy only, like `backlog workspace list`. Other branches and duplicate task IDs are not reproduced (criterion #2 is about the working copy).

1. Core, new `src/core/workspace-search.ts`: `searchWorkspace(workspaceFile, { query, types?, limit? }): Promise<WorkspaceSearch>`, `WorkspaceSearch = { workspace: { path } & (StoreMatches | { error }), projects: Array<({ id, name, path } & StoreMatches) | { id, name, path, error }> }`, `StoreMatches = { results: SearchResultWithReadiness[], docsDirectory }`. Reads the manifest with `readWorkspaceProjects` (a missing or invalid file throws, as for `workspace list`), then searches the workspace records (`openWorkspaceRecords`) and every project in file order, in parallel. Per store: `new SearchIndex({ tasks, documents, decisions }).search({ query, types, limit })` over the working-copy tasks, `listDocuments` and `listDecisions`; task results get the verdict `backlog search --json` prints (`createReadinessGraph(loadTaskCorpus(core))`). `docsDirectory` stays: document paths are relative to it, so it is needed to locate a document at all; the JSON uses it for the project-relative path.
2. `src/core/workspace.ts`: extract `readWorkspaceCheckout(project)` from `readWorkspaceProjectSummary`, the one place that opens, names and reports an unreadable workspace project; `workspace list` and `workspace search` use it.
3. `src/core/search-service.ts`: `SearchResultInput` moves here from `json-output.ts` as `SearchResultWithReadiness`.
4. `src/types/index.ts`: `SEARCH_RESULT_TYPES` (the result types in printed order) next to `SearchResultType`, for the plain grouping and the `--type` check.
5. New `src/formatters/search-plain-text.ts`: the row format, headings, `formatScore`, `documentListRow` and `formatSearchPlainText(results)` move out of `cli.ts`; `backlog search` output must stay byte-identical (baseline of 19 commands captured before the change).
6. New `src/utils/search-type-option.ts`: the `--type` parsing of `backlog search` (lowercase, warn and skip an unsupported value), used by both commands.
7. `src/formatters/json-output.ts`: per-result mapping of `searchJson` extracted; `workspaceSearchJson` = `{ schemaVersion: 1, kind: "workspace-search", workspace: { path, results } | { path, error }, projects: [{ id, name, path, results } | { id, name, path, error }] }`; each result exactly the `{ type, data }` of `backlog search --json`.
8. `src/commands/workspace.ts`: `workspace search <query>` with `--file`, `--type`, `--limit`, `--plain`, `--json` and a help schema (Output says "for the working copy of that project"); `Name (key) — path` heading helper shared with `workspace list`, reason line as `workspace list` prints it; workspace group always first. Exit 0 also with unreadable projects; 1 for a missing or invalid workspace file and invalid options.
9. Docs: section with example in `src/guidelines/cli-instructions/workspace.md`. `CLI-INSTRUCTIONS.md` only if it lists the workspace commands; `src/ui/root-entry.ts` unchanged.
10. Tests, new `src/test/workspace-search.test.ts`: groups and headings; per project equal to `--workspace-project <key> search` (plain text and JSON results); unreadable projects reported as `workspace list` reports them; `--type`; `--limit` per project; JSON form with `--workspace-file`; snapshot of every file unchanged, including a Git checkout with an `origin` remote and a config-only project.
11. Checks: `check:types`, `check .`, focused and full tests, `backlog search` and `workspace list` outputs compared with the baseline, hand run on a temporary workspace, codehygiene review of the changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Plan written; implementation waits for plan review.

Checked by hand on this branch before planning (temporary folders):
- `backlog search` with the default configuration (`remote_operations: true`, `check_active_branches: true`) runs `git fetch origin`: `.git/FETCH_HEAD` appears after a search.
- `backlog search` hides a working-copy task whose copy on another branch has a later status: with TASK-1 "To Do" on main and "Done" on a branch, `backlog search invoice --plain` prints "No results found." while `task list` shows TASK-1.
- `backlog --workspace-project <key> search` creates the data folders (tasks, drafts, docs, decisions, milestones, archive) of a config-only project, and `backlog workspace doc search` creates the same folder tree in the workspace records folder.
- Reading through `readWorkspaceProjects`, `openWorkspaceRecords`, the working-copy task index, `listDocuments`, `listDecisions` and `loadTaskCorpus` created nothing in a config-only project or a workspace without a records folder, and a `SearchIndex` built from them ranked the matches of a sample project exactly as `backlog --workspace-project api search invoice` did (same rows, same scores).

Implemented as planned after plan review.
- Core: `searchWorkspace` in `src/core/workspace-search.ts`. `readWorkspaceCheckout` in `src/core/workspace.ts` now opens, names and reports an unreadable project for both `workspace list` and `workspace search`.
- `docsDirectory` stays in the core result: a document's `path` is relative to the docs folder everywhere in Backlog.md, so a reader of the result needs that folder to locate the file; the JSON uses it for the project-relative path `backlog search --json` prints. Deriving it in the formatter would mean reading configuration again (and the workspace records folder comes from the workspace file, not from a project configuration); a root-relative path on each document result would add a second path and a second result type.
- `CLI-INSTRUCTIONS.md` unchanged: it names only `workspace list`, not the workspace commands. `src/ui/root-entry.ts` unchanged.
- The `--limit` option line says "limit the results of each group", because it also caps the workspace records; the help schema says so in full.

Verification so far:
- `backlog search` (19 variants, including `doc search`, `doc list`, `decision list`, list windows, `--count`, the unsupported-type warning and an error exit) and `backlog workspace list` (3 variants) printed byte-identical stdout, stderr and exit codes before and after the change, on the same fixture.
- `src/test/workspace-search.test.ts`: 5 tests pass. With the search switched to `core.getSearchService()`, the read-only test fails: it reports the folder trees created in the workspace records and the config-only project, and `.git/FETCH_HEAD` and `refs/remotes/origin/HEAD` in the Git checkout.
- Hand run on a temporary workspace with a logging `git` shim on PATH: 10 runs of `workspace search` ran no Git command and changed no file (144 folders and files compared by SHA-1). The api and web groups equal `--workspace-project <key> search --plain`. Control: `backlog --workspace-project web search` ran `git fetch origin` and created `.git/FETCH_HEAD`.

Checks: `bun run check:types` and `bun run check .` pass. Full `bun run test`: 3763 pass, 13 skip, 24 fail in 5 files, none caused by this change:
- `scripts/update-nix.test.cjs` (3): fail the same way on the base commit (exported with `git archive`).
- `src/test/cli-decision-archive.test.ts` (10) and `src/test/cli-create-preserves-existing-files.test.ts` (8): pass alone. In the suite they print "Remote operations disabled - generating ID from local … only" because `src/test/offline-mode.test.ts` restores `process.env.DEBUG = originalDebug`, which leaves the string "undefined" (truthy) for every later file. The base commit fails the same tests when `offline-mode.test.ts` runs first, and the directory order runs it first in both trees.
- `src/test/server-project-files.test.ts` (1) and `src/test/server-hostname.test.ts` (2): 10 s timeouts while another full suite ran on the machine; both files pass alone (28 tests).
- Codehygiene: the new files are clean after splitting one wide assertion line in the test; the changed lines of the edited files have no findings.
<!-- SECTION:NOTES:END -->
