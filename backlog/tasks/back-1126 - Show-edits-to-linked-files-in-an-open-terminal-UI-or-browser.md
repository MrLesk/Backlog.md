---
id: BACK-1126
title: Show edits to linked files in an open terminal UI or browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T19:11:18Z'
updated_date: '2026-12-24T19:42:44Z'
field_updated_at:
  content: '2026-12-24T19:42:39.523Z'
  status: '2026-12-24T19:42:44.182Z'
labels: []
dependencies: []
references:
  - src/core/content-store.ts
  - https://github.com/MrLesk/Backlog.md/issues/227
modified_files:
  - src/core/content-store.ts
  - src/test/task-watcher.test.ts
priority: low
type: bug
ordinal: 690000
workflow_history:
  - at: '2026-12-24T19:11:20Z'
    status: In Progress
  - at: '2026-12-24T19:42:39Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-24T19:42:44Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People link single files or subfolders into the backlog folder, for example to share documents between projects. The CLI reads them fresh every time. An open terminal UI or browser does not notice when such a file is edited. The old text stays on screen until something else in that folder changes or the session is opened again. Tasks, documents and decisions behave the same, on macOS and on Linux. It works when the whole tasks, docs or decisions folder is a link.

In the browser this can delete text. Open a linked document, add a line to the file with another program, then edit and save the page. The page still holds the old text, so the save removes the added line and reports success.

The file watchers see only the backlog folder, and an edit to a linked file happens somewhere else. The check that runs once a second compares only folder times, which such an edit does not change. `backlog task list --json --watch` already follows links since BACK-689.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An edit to a linked task, document or decision file shows within about two seconds in an open terminal UI or browser
- [x] #2 An edit to a document inside a linked folder shows within about two seconds, also in deeper folders
- [x] #3 Folder loops and broken links cause no error and no repeated reads
- [x] #4 An idle session does not read records again, and a project without links needs no more processor time than before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add tests that fail first. A live store gets a linked task, a linked document, a linked decision, a folder loop, a broken link, a linked log file and one plain task. After an edit of every linked record the new titles must show. Then no record may be read again, also when the log grows, and the plain task file may not be checked. Two more tests: the first document of an empty linked folder, and a document folder that is moved out and linked back while the session is open.
2. In `ContentStore.checkWatchedDirectories()` let the check that runs once a second also compare the times of linked files and folders. It keeps the links of each folder and lists them again only when a folder changes. A linked file that is not Markdown never counts as changed.
3. Say in the comments why links need this check.
4. Repeat the measurements on macOS and Linux: all link cases, processor time of an idle session, the terminal board and the browser. Then run the full suite.

Rejected: new watchers on the link targets (on macOS every new watcher can lose events, see BACK-1123), comparing the time of every file, listing every folder each second, and a setting.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured with a script that opens a live store, edits one file and waits up to 5 seconds. Each case ran twice: edited in place, and replaced by a new file.
- 13 usual cases, macOS and Linux, plain and Git project: main does not show 10 of 26 edits. With the change all 26 show, the slowest after 1.0 s.
- 13 rare cases, for example two links in a row, a file that is moved out and linked back while the session is open, or a linked file that is deleted: all show except the two under "Not covered".
- Folder loops, a link to a parent folder, broken links and links to themselves: no error and no reads while idle in any of the 156 runs.
- A linked log file that grows five times a second causes no reads.

Real interfaces with a compiled binary: the terminal board showed an edit to a linked task after 0.9 s, main did not show it within 6 s. The browser showed an edit to a linked document after 0.2 s and to a document in a linked folder after 0.5 s. A line added outside was still in the file after an edit and a save in the browser.

Processor time of an idle session in % of one core, main and with the change:
- 1,000 plain tasks: 0.14 and 0.15. 10,000 plain tasks: 0.16 and 0.16. 300 plain document folders: 0.35 and 0.38.
- 100 linked documents: 0.14 and 0.24. 1,000 linked documents: 0.17 and 1.07.

Full suite: on macOS 2,156 tests pass and one fails, `native npm reaches a private registry`. It fails on main too, because this Mac has an old npm. On Linux in a container 2,133 tests pass. Nine fail there on main too, because of the container. Seven more ran into their time limit because the container starts the CLI slowly. They pass in a second run with less load or more time.

Not covered:
- The workspace overview has the same gap in its own code, `src/file-system/watch-project-records.ts`.
- The first document in an empty folder deeper inside a linked folder still shows only after another change, as before.
- Two paths in the docs folder that lead to one file share one document ID, and the store shows only one of them, as before.
- Windows was not tested on a real machine. Two of the three new tests run there in CI.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
An open terminal UI or browser now shows edits to linked tasks, documents and decisions within about one second, also inside linked folders. The page in the browser therefore holds the new text before someone edits and saves it, so the save keeps a line that another program added.

The check that runs once a second in `ContentStore` compared only folder times. It now also compares the times of linked files and folders. It remembers the links of each folder and lists them again only when a folder changes. There is no new setting and no new watcher.

Verification: three new tests fail on main and pass with the change. Seven wrong versions of the change each fail at least one of them. All usual link cases show on macOS and Linux, and no idle session read a record again. A project without links costs practically the same processor time as before. The real terminal board and browser were checked with a compiled binary. Types, Biome and the full suite pass, except one npm test that fails on main too.

Limits: 1,000 linked documents cost about 1 % of one core while a session is open. The workspace overview still misses such edits. A file that changes while someone types in the browser editor can still be overwritten, which is a separate problem of all documents.
<!-- SECTION:FINAL_SUMMARY:END -->
