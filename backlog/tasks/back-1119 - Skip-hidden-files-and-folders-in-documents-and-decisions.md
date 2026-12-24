---
id: BACK-1119
title: Skip hidden files and folders in documents and decisions
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T17:30:41Z'
updated_date: '2026-12-24T18:28:43Z'
field_updated_at:
  status: '2026-12-24T17:45:41.086Z'
  content: '2026-12-24T18:28:43.493Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1379
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/content-reader.ts
  - src/core/record-ids.ts
  - src/file-system/operations.ts
  - src/markdown/document-file.ts
  - src/utils/document-id.ts
  - src/utils/document-path.ts
  - src/test/content-store.test.ts
  - src/test/core-records-lifecycle.test.ts
  - src/test/docs-recursive.test.ts
  - src/test/task-field-history.test.ts
  - src/test/worktree-refresh.test.ts
  - src/guidelines/cli-instructions/records.md
priority: high
type: bug
ordinal: 687000
workflow_history:
  - at: '2026-12-24T17:30:43Z'
    status: In Progress
  - at: '2026-12-24T17:42:26Z'
    checked: {ac: [1, 2, 3, 4, 5, 6]}
  - at: '2026-12-24T17:45:41Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since 2.0.0 a file such as `.Guide.md` or a note in `.trash/` counts as a document, and a hidden file in the decisions folder counts as a decision. A hidden backup then claims the ID of the visible record, `backlog doc view` refuses the ID as ambiguous, and `backlog doctor --fix` keeps the ID on the hidden file and renames the visible one (GitHub issue 1379). The browser also writes IDs into files that belong to other tools, and an unreadable macOS `._` file blocks new documents. BACK-848 included hidden files so that people can edit existing notes, and BACK-956 did the same for decisions. Tasks, drafts, milestones and version 1.x skip them. The maintainer decided on 2026-12-24 to skip them again and not to rename existing hidden files during an upgrade.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Markdown file whose name starts with a dot, or that is inside such a folder, is not a document or decision in lists, lookups, search, live views and doctor. This also holds for files on other branches and in the archive.
- [x] #2 A project folder named .backlog keeps working, and visible links to folders outside docs, including hidden ones, are still read.
- [x] #3 Hidden files never receive an automatic ID, and an unreadable hidden file does not stop a new document or decision from being created.
- [x] #4 A new document or decision whose title starts with a dot, such as .NET upgrade guide, is saved under a visible filename and keeps its title.
- [x] #5 Creating a document in a hidden folder or moving one there is refused with a clear message, and nothing is written.
- [x] #6 The CLI instructions say that hidden files and folders are skipped.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Put the hidden-name rule in isDocumentFileSelector, which the scanner, the live watchers, the server and the browser already use. Use it in the reader for files on other branches too.
2. Do not walk hidden folders in findDocumentFiles and drop dot: true from the decision scan.
3. Remove leading dots only where a new document or decision gets its filename. Task filenames and records moved between projects keep their names. Refuse hidden folders in normalizeDocumentSubPath, and say so in the help of doc create and doc edit.
4. Move the tests that expect hidden files to the new rule, update CLI-INSTRUCTIONS.md and try the built binary in scratch projects.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Choices made during the work:
- A committed hidden file still reserves its ID, as an excluded document does. Otherwise a new document could take the number, and task links to the hidden one would open the wrong document. Removing the dot by hand brings the record back with its ID and links.
- A committed hidden file with a broken header no longer blocks new records. No list shows that file, so the error was hard to act on.
- An uncommitted hidden file does not reserve its ID.
- A visible link inside docs to a hidden folder that is also inside docs is not read, as in 1.57.4. A link to a hidden folder outside docs is read.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Documents and decisions skip names that start with a dot again, as tasks, drafts and milestones do. One function, isHiddenName in src/utils/document-id.ts, says what is hidden. The document scan, the live watchers, the server, the browser, the reader for files on other branches, the ID check and the -p check use it. The decision scan gets the same result from its glob. doctor no longer sees hidden copies, so it cannot rename the visible file.

New records never get a hidden filename. The title ".NET upgrade guide" is saved as NET-upgrade-guide.md, and doc create and doc edit refuse a hidden folder.

Upgrade: no file is changed. A document or decision that 2.0.0 to 2.0.6 saved under a hidden name leaves the lists. To bring it back, remove the dot from its filename. Its ID and links then work again. Once the hidden file is committed, no new record gets its ID. An uncommitted hidden file does not hold its ID, so a new record can get the same one before the dot is removed.

An independent review found nothing blocking. It led to the shared isHiddenName check, the rule in the shipped records guide, and a test for records on another branch when the project folder is .backlog. Without that test, a one-word mistake could hide all of them unnoticed.

Verified with the built binary in scratch projects: hidden copies of a document and a decision, doctor --fix, a 2.0.6 project after the update, another branch, a .backlog project folder, links and loops, and a live browser session with automatic IDs. The type check and Biome pass. The full test suite passed before the rebase onto bb4d347b. After it, all tests passed except the one below. After the review fixes, the 350 tests in the 12 affected test files pass.

Not part of this change: on macOS a live session can miss a file edit made right after it starts. The test "hides marked documents from live reads and search" fails now and then because of it. It fails on main without this change as often: 10 of 115 runs there and 11 of 115 here.
<!-- SECTION:FINAL_SUMMARY:END -->
