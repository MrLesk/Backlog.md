---
id: BACK-860
title: Search all projects of a workspace from the CLI
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:41Z'
updated_date: '2026-12-02T01:37:12Z'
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
  - src/utils/document-id.ts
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
- [x] #1 `backlog workspace search <query>` prints the matching tasks, documents and decisions of every project in the workspace file, and the documents and decisions owned by the workspace, grouped by project and named by workspace key and project name
- [x] #2 Inside a project the matches and their order are the ones `backlog --workspace-project <key> search <query>` prints for the working copy of that project
- [x] #3 `--type` limits the results to tasks, documents or decisions, and `--limit` caps the results of each project
- [x] #4 `--plain` prints text for people and agents, and `--json` prints the versioned JSON form, grouped like the text, in which each group names its workspace key and each result has the form `backlog search --json` gives it
- [x] #5 A project that cannot be read is named with the reason and does not hide the results of the other projects, in the way `backlog workspace list` reports such a project
- [x] #6 The command only reads: it changes no file in any project
- [x] #7 It finds the workspace file like the other workspace commands, including `--workspace-file`
- [x] #8 `backlog workspace search --help` and the workspace CLI instructions describe the command with an example
- [x] #9 The search across projects is one core function that takes the workspace and the query, so another interface can call it without going through the CLI
- [x] #10 Tests cover results from two projects and from the workspace records, the type filter, the limit per project, the JSON form and a project that cannot be read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved approach (plan review 2026-12-01, review round 2026-12-02): search every Backlog folder of the workspace from disk with the same `SearchIndex` that `backlog search` uses, without the ContentStore, SearchService or Git: working copy only, like `backlog workspace list`. Other branches and duplicate task IDs are not reproduced (criterion #2 is about the working copy).

1. Core, new `src/core/workspace-search.ts`: `searchWorkspace(workspaceFile, { query, types?, limit? }): Promise<WorkspaceSearch>`, `WorkspaceSearch = { workspace: { path } & (FolderMatches | { error }), projects: Array<({ id, name, path } & FolderMatches) | UnreadableWorkspaceProject> }`, `FolderMatches = { results: SearchResultWithReadiness[], docsDir }`. Reads the manifest with `readWorkspaceProjects` (a missing or invalid file throws, as for `workspace list`), then searches the workspace records (`openWorkspaceRecords`) and every project in file order, in parallel. Per folder: `new SearchIndex({ tasks, documents, decisions }).search({ query, types, limit })` over the working-copy tasks, `listDocuments` and `listDecisions`; task results get their readiness from `loadSearchResultsWithReadiness`, which reads no task corpus when no task matched (so the workspace records read none). `docsDir` stays in the result because document paths are relative to it; the JSON uses it for the project-relative path.
2. `src/core/workspace.ts`: `readWorkspaceCheckout(project)`, extracted from `readWorkspaceProjectSummary`, opens, names and reports an unreadable project for `workspace list` and `workspace search`.
3. `src/core/search-service.ts`: `SearchResultWithReadiness` (was `SearchResultInput` in `json-output.ts`) and `loadSearchResultsWithReadiness` (was `projectSearchTaskRows` in `cli.ts`), used by `backlog search --json` and the workspace search.
4. `src/types/index.ts`: `SEARCH_RESULT_TYPES`, the one list of result types: `backlog search` help, `--type` text and default, the `--type` parser and its warning, the index default and the workspace command use it.
5. New `src/formatters/search-plain-text.ts`: the row format, headings, `formatScore` and `formatSearchPlainText(results)` moved out of `cli.ts`. `documentListRow` moved to `src/utils/document-id.ts`, next to `documentSelector`. `backlog search` output stays byte-identical (baseline captured before each change).
6. New `src/utils/search-type-option.ts`: the `--type` parsing of `backlog search`, used by both commands.
7. `src/formatters/json-output.ts`: per-result mapping of `searchJson` extracted; `workspaceSearchJson` = `{ schemaVersion: 1, kind: "workspace-search", workspace: { path, results } | { path, error }, projects: [{ id, name, path, results } | { id, name, path, error }] }`; each result exactly the `{ type, data }` of `backlog search --json`.
8. `src/commands/workspace.ts`: `workspace search <query>` with `--file`, `--type`, `--limit`, `--plain`, `--json` and a help schema; `Name (key) — path` heading helper shared with `workspace list`, reason line as `workspace list` prints it; workspace group always first. One wording for `--limit` in the option, the help schema, the help Output and the instructions: it caps the results of each project and of the workspace's own records. Exit 0 also with unreadable projects; 1 for a missing or invalid workspace file and invalid options.
9. Docs: section with example in `src/guidelines/cli-instructions/workspace.md`. `CLI-INSTRUCTIONS.md` unchanged (it does not list the workspace commands); `src/ui/root-entry.ts` unchanged.
10. Tests, new `src/test/workspace-search.test.ts`: groups and headings; per project equal to `--workspace-project <key> search` (plain text and JSON results); unreadable projects reported as `workspace list` reports them; `--type`; `--limit` per project; JSON form with `--workspace-file`; snapshot of every file unchanged, including a Git checkout with an `origin` remote and a config-only project; help and instructions name the command with an example.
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

Review round (2026-12-02), after an independent cold review with no blocking finding:
- Comments made true: `readWorkspaceCheckout` names its two callers, `readWorkspaceProjectSummary` says what it returns, `formatSearchPlainText` says it groups by type itself.
- `SEARCH_RESULT_TYPES` is the one list of result types in the CLI search code: `backlog search` help field, `--type` description and default, the `--type` parser and its warning, the `SearchIndex` default and the workspace command. The server endpoint and the web search keep their own lists; they are outside this task.
- The workspace records read no task corpus: `projectSearchTaskRows` moved from `cli.ts` to `src/core/search-service.ts` as `loadSearchResultsWithReadiness`. It serves `backlog search --json` and the workspace search and reads no corpus when no task matched.
- Names: `docsDir` (was `docsDirectory`), `FolderMatches` and `searchFolder` (were `StoreMatches` and `searchStore`, which suggested the ContentStore).
- `documentListRow` moved to `src/utils/document-id.ts`, next to `documentSelector`.
- One `--limit` wording in the option, the help schema, the help Output and the instructions: it caps the results of each project and of the workspace's own records. The help Output now says each project lists what `--workspace-project <key> search` prints.

Verification of this round:
- `backlog search` (24 cases: the 19 earlier ones plus `search --help`, the task-only default of `--modified-file` in plain and JSON, mixed-case `--type` values and an unsupported-only `--type`) and `backlog workspace list` (3 cases) printed byte-identical stdout, stderr and exit codes before and after this round; the 19 cases also still match the baseline taken before the feature.
- Hand run: the workspace search JSON is identical to the first round's; no file changed and no Git command ran.
- `check:types` and `check .` pass; codehygiene finds nothing in the changed lines. Focused tests: 122 pass in 12 files. Full `bun run test`: 3773 pass, 13 skip, 25 fail: the 24 known failures plus one watcher timeout in `src/test/content-store.test.ts`. `content-store`, `server-hostname`, `server-project-files`, `cli-decision-archive` and `cli-create-preserves-existing-files` pass when run without the rest of the suite (168 tests); `scripts/update-nix.test.cjs` fails the same way on the base commit.

PR review (Codex, PR #1307): a project whose task files claim one ID twice is now reported like an unreadable project, with the duplicate warning `backlog search` prints (`findLocalDuplicateTaskIds` and `formatDuplicateTaskIdWarning`), and the other projects keep their results; new test shown failing before the fix, `backlog search` output unchanged (27 cases byte-identical).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added `backlog workspace search <query>`. It searches every project in the workspace file and the workspace's own documents and decisions, and groups the results: the workspace records first, then each project under `Name (key) — path` in file order. Inside a project the matches and their order are those `backlog --workspace-project <key> search` prints for its working copy, because each Backlog folder is searched with the same `SearchIndex`. A project that cannot be read is listed with the reason, as `workspace list` lists it. Options: `--type`, `--limit` (per project and for the workspace records), `--plain`, `--json` (`kind: "workspace-search"`, each result in the `backlog search --json` form) and `--file`/`--workspace-file`.

The search across projects is one core function, `searchWorkspace` in `src/core/workspace-search.ts`, which the browser can call later. It reads each checkout as it is on disk and never uses the ContentStore or Git. `backlog search` with default settings runs `git fetch`, can hide a working-copy task whose copy on another branch is further along, and creates data folders in a config-only project; this search does none of that. To share code with `backlog search`, its plain row format, `--type` parsing, result readiness and the list of result types moved out of `cli.ts`; its output stayed byte-identical in every case compared before and after.

Verification: 5 new tests in `src/test/workspace-search.test.ts` (grouping, parity with the per-project search, unreadable projects, `--type`, `--limit`, JSON with `--workspace-file`, help and instructions, an unchanged file snapshot including a Git checkout with a remote). A hand run on a temporary workspace showed no Git command and no file change. `check:types` and `check .` pass. The full suite's 25 failures are outside this change: they fail the same way on the base commit or when another test runs first, or they are timeouts that pass alone.

Follow-ups reported, not done here: `backlog search` fetches and reads other branches; it creates folders in a config-only project; `workspace doc search` creates a folder tree in the records folder although it is documented as read-only; `src/test/offline-mode.test.ts` leaves `process.env.DEBUG` set to "undefined", which breaks later stdout assertions in a single-process test run.
<!-- SECTION:FINAL_SUMMARY:END -->
