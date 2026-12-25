---
id: BACK-831
title: Open task files in a viewer with an Open in editor action
status: Done
assignee:
  - '@claude'
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-29T22:25:00Z'
labels:
  - web
dependencies:
  - BACK-830
references:
  - src/server/index.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/lib/task-links.ts
  - src/web/components/TaskPageLayout.tsx
  - src/utils/editor.ts
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/InitializationScreen.tsx
  - src/utils/browser-host.ts
  - task-details
  - web-server
  - docs-and-decisions
  - api-client
  - core
  - settings-and-setup
  - src/core/backlog.ts
  - src/file-system/operations.ts
modified_files:
  - src/utils/path-within.ts
  - src/server/browser-export-assets.ts
  - src/server/project-files.ts
  - src/utils/editor.ts
  - src/commands/advanced-config-wizard.ts
  - src/server/index.ts
  - src/utils/browser-host.ts
  - ADVANCED-CONFIG.md
  - src/web/lib/api.ts
  - src/web/components/InitializationScreen.tsx
  - src/web/lib/code-tokens.ts
  - src/web/lib/task-links.ts
  - src/web/components/OpenInEditor.tsx
  - src/web/components/TaskFileViewer.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/styles/source.css
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionDetail.tsx
  - src/test/web-task-details-modified-files.test.tsx
  - src/test/server-project-files.test.ts
  - src/test/server-init.test.ts
  - src/test/code-tokens.test.ts
  - src/test/web-task-file-viewer.test.tsx
  - src/test/web-record-archive.test.tsx
  - scripts/run-ci-tests.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
priority: medium
type: feature
ordinal: 427000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task lists its references and modified files as plain text. To look at one, a person leaves the browser and finds the file by hand.

On 2026-11-23 the maintainer asked for these files to be clickable, opening in a read-only viewer borrowed from the Groma web UI, with a button that opens the file in the editor. Groma's viewer (`src/viewers/web/source/view.ts` and `highlight.ts` in the groma repository) shows the file path, a line count, numbered lines and light syntax coloring, one level deeper inside the pane it was opened from, with a Back button.

The drawing puts the viewer where the task text is and keeps the lists of references and modified files beside it, with the open file marked, so a person can step through a task's files without leaving the task.

Two things make this more than a display change. The browser server is local and has no authentication, so serving file contents and starting an editor are new things a request can ask for. Both must stay inside the request validation added by BACK-806 and inside the project folder. And an editor started by the server has no terminal, so a terminal editor such as vim cannot be opened this way.

To settle with the maintainer at plan review: whether the server may read any file under the project root or only files that a task names; what the editor button does when the configured editor needs a terminal; and whether the remote-access warning for `--host` has to say that file contents become readable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the task page, a reference or modified file that is a path inside the project opens in a read-only viewer in place of the task text, with the path, the line count, numbered lines and syntax coloring. Back returns to the task. A reference that is a URL opens in a new tab.
- [x] #2 The lists of references and modified files stay visible beside the viewer, mark the open file, and switch the viewer when another file is chosen.
- [x] #3 The server returns file contents only for paths that resolve inside the project root after symbolic links and parent segments are resolved, and refuses anything else with a clear error.
- [x] #4 A file that is missing in this checkout, is binary, or is larger than a stated limit shows a message in the viewer instead of content.
- [x] #5 Open in editor, on the viewer and on each file row, opens the file with the editor the CLI would use. When that editor cannot be started from the server, the page says why and offers the path to copy, the request does not hang, and no process is left behind.
- [x] #6 The document and decision pages offer the same Open in editor action for the record file itself.
- [x] #7 The file and editor requests pass the browser request validation from BACK-806, and tests cover path traversal, a symbolic link that leaves the project, symbolic links to files and folders inside the project, a symbolic link loop, and a cross-site request.
- [x] #8 The viewer is checked in the running browser UI in light and dark, at desktop and narrow widths, and with the keyboard alone.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Decided on 2026-11-25 (maintainer: 1 to 4; coordinator: 5 to 7). Built on BACK-830, merged as 92be610a.

Decisions
1. The browser may read any regular file inside the project root, once symbolic links and ".." are resolved.
2. A terminal editor is not started. The page says why (for example "nano runs in a terminal, so the browser cannot open it"), names where the editor came from (EDITOR, defaultEditor or the platform default) and offers the path to copy.
3. The remote-access warning, at startup and in backlog browser --help, also says that anyone who can reach the page can read any file in the project folder and open files in the editor on this computer. No loopback-only check.
4. An open file has its own address, #file=<path>. A reload or a copied link reopens the file, and file rows are real links (new tab with Ctrl/Cmd-click or middle-click) built in the BACK-830 link module. The fragment is written with replace, so browser Back still closes the task. The viewer's Back, Escape and the breadcrumb remove the fragment and return to the task text with focus on the row.
5. Documentation rows and the task's own file stay as they are.
6. defaultEditor leaves the browser's first-run setup (InitializationScreen and /api/init), as BACK-806 did for Settings, because the server now runs that command. It stays settable through backlog config and is documented in ADVANCED-CONFIG.md, including that EDITOR wins.
7. Criterion 7 also names symbolic links inside the project and link loops.

Flows this extends
- Task page (BACK-830): TaskDetails owns the task and draws TaskPageLayout (head, reading column, side column) and the References, Modified files and Documentation panels (TaskFileList). The viewer is a second state of the reading column. Task routes, task links, the page beneath, closing (closeTaskPage) and the unsaved-edits guard do not change.
- Task links (BACK-830, lib/task-links.ts): file links join taskLinkTarget there. They keep the task route, its query and its history state (the page beneath) and change only the fragment, with replace. Inside the routes useLocation names the page beneath, so the task page reads and writes the fragment through useAddressBarLocation, and a page beneath a task never navigates.
- Back and Close: Close, browser Back and Escape close the task as in BACK-830. While a file is open, the viewer's Back, Escape and the task ID in the breadcrumb return to the task text; Close and browser Back still close the task.
- Request validation (BACK-806): the new routes go into the server's routes table, where every handler is already wrapped by rejectUntrustedBrowserRequest (Host check, Origin check). The guard does not change.
- Editor launch: the TUI's E key runs Core.openEditor and openInEditor (src/utils/editor.ts). resolveEditor picks EDITOR, else defaultEditor, else nano on macOS and Linux or notepad on Windows; the editor runs in the terminal and the TUI waits for it to close. The browser uses the same resolveEditor and the same command split, but starts the editor without a terminal and does not wait for it.
- Documents and decisions: core.getDocument and core.getDecision find the record (an ambiguous ID fails closed) and filesystem.contentRecordFilePath gives its file, as archive does.
- Browser first-run setup: InitializationScreen posts to /api/init, which calls initializeProject; the browser's advanced settings lose defaultEditor in the screen and on the server.
- New in this task: the project-file endpoint, the editor endpoints, the list of terminal editors, the viewer and its tokenizer.

1. Server
- src/server/project-files.ts (new), the one rule for which files the browser can reach: resolveProjectFile(projectRoot, path) resolves the path from the project root (an absolute path as given), follows links with realpath, and accepts it only when the real path is inside the real project root and is a regular file. The containment test is the isWithin of browser-export-assets.ts, moved to a shared helper so the export and the viewer use one test. readProjectFileText adds the viewer's checks.
- GET /api/project-file?path=...
  - 200 { path, content }: a text file up to 1 MB, read as UTF-8.
  - 400: an empty path or a NUL character.
  - 403 "<path> is outside the project folder.": also a link that leads out.
  - 404 "<path> is not in this checkout.": a missing file or a dangling link.
  - 422 with the reason: a link loop; a folder or another non-regular file (never opened, so a named pipe cannot block the server); a binary file (a NUL byte in the first 8,000 bytes, Git's test); a file over 1 MB (size from stat before reading; the message states the size and the limit).
- POST /api/project-file/open-in-editor { path }: resolveProjectFile (no size or binary check), then the editor.
- POST /api/docs/:id/open-in-editor and /api/decisions/:id/open-in-editor: the record's own file, wherever Backlog.md keeps it, so a docs folder linked from outside the project still works. Unknown ID 404, ambiguous ID 409.
- An editor that cannot be started answers 422 { error, path }, where path is the file's path to copy.
- /api/init drops defaultEditor from the browser's advanced settings before initializeProject.

2. Editor (src/utils/editor.ts)
- resolveEditor also reports where the editor came from (EDITOR, defaultEditor or the platform default). openInEditor and the new function split the command the same way.
- startEditorFromServer(filePath, config, projectRoot):
  - A terminal editor is not started. It is known by its command name: vi, vim, nvim, nano, pico, micro, hx, kak, joe, ne, mg, ed, emacs with -nw, and emacsclient with -t, -nw or --tty.
  - A command that is not on PATH is not started, and the message says so.
  - Otherwise Bun.spawn runs it with the absolute file path as its own argument (no shell; an absolute path cannot be taken for an option, and the function refuses a relative one), with the project root as working directory (the server can change its own, see BACKLOG_BUNDLE_ASSET_DIR), stdin, stdout and stderr ignored, detached and unref'd, so the request never waits for the editor and stopping the server does not close it.
  - It waits up to one second: a non-zero exit in that time is reported with its code; an editor still running, or an exit with 0, counts as opened. It never waits for the editor to close (code --wait answers after that second) and never kills it.
  - Probed with Bun 1.4.5 on macOS: a missing command throws at spawn; nano without a terminal exits with 1 at once; vim exits with 1 after about two seconds.
- The TUI path does not change.

3. Web
- lib/api.ts: fetchProjectFile(path), a read like the others; openProjectFileInEditor(path), openDocumentInEditor(id) and openDecisionInEditor(id), never retried, because a retry would start a second editor. initializeProject loses defaultEditor.
- lib/task-links.ts: taskFileLinkTarget(path, location), the link to a file of the open task (same route, query and history state, fragment #file=<path>, replace); viewedFileOf(location), the file the fragment names; taskTextTarget(location), the same address without the fragment.
- lib/code-tokens.ts (new): Groma's tokenizer (groma src/viewers/source/highlight.ts) reduced to the four kinds the drawing colors: keywords, strings, numbers and comments. The line comment depends on the file type: // for C-like files and JSON, # for YAML, TOML, shell, Python and Ruby. Markdown, plain text and other types are shown without coloring, so an apostrophe in prose is not read as a string. Unlike Groma, codeLines follows a block comment (from /* to its end) across lines, so the prose of a JSDoc block is not colored as code.
- components/TaskFileViewer.tsx (new), as drawn: Back, the file icon and path, the line count, Open in editor and Copy path in its head; below it the numbered lines (numbers hidden from screen readers and left out of a copy, long lines scroll inside the card, the list scrolls with the keyboard), "Loading", or the server's message. It reads the file when its path changes and drops a response for a file that is no longer shown, as Groma's control.ts does; an editor failure stays with its file.
- components/OpenInEditor.tsx (new): useOpenInEditor(owner) (one request at a time; the last failure belongs to the file or record it was for and is not shown once the page shows another), the failure notice (the reason, the path as text, Copy path when the browser allows the clipboard, and Dismiss), and RecordEditorButton and RecordEditorFailure for the document and decision pages. The notice appears near the button that was pressed: under the panel's list, under the viewer head, or under the document or decision head.
- TaskFileList.tsx: given fileViewer, a path row's text is a link to the file (FileLink, built by taskFileLinkTarget) and the viewed file's row is marked (aria-current; surface-2 with a hairline, as drawn); each path row has the editor icon button ("Open <path> in your editor"). URL rows and plain paths stay as they were (EntryText).
- TaskPageLayout.tsx: a file prop (the file's path, the viewer, and the way back to the task text; the breadcrumb shows the path's last segment). The viewer takes the place of the title and sections, which stay mounted but hidden, so open subtask levels, drawn diagrams and a comment being written are kept. The body scrolls to the top when a file opens and back to where it was when the file closes. The breadcrumb reads Tasks > BACK-1 > name.ts, and the ID returns to the task text. Escape returns to the task text first, and closes the task when no file is open.
- TaskDetails.tsx: the viewed file is the fragment of the address bar (viewedFileOf) while the task is being read on a live server; in edit mode, in the create dialog and in the static export the rows stay as they are. While a file is open the head shows only the breadcrumb and Close, as drawn, and E does nothing. Returning to the task text puts focus back on the row that opened the file.
- DocumentationDetail.tsx and DecisionDetail.tsx: Open in editor beside Edit (RecordEditorButton), shown whenever Edit is (live server, record not archived, not editing), styled like Edit until BACK-832 and BACK-833 restyle those heads.
- InitializationScreen.tsx: the editor field goes.
- styles/source.css: the drawing's syntax colors as tokens (light #2563EB, #0E7C55, #C2410C; dark #79C0FF, #7EE787, #FFA657), comments in ink-3 italic, with their contrast on surface and hover checked in both themes.

4. Text
- REMOTE_ACCESS_WARNING (src/utils/browser-host.ts) per decision 3.
- ADVANCED-CONFIG.md: the defaultEditor row says that Open in editor in the browser uses it too and needs an editor with its own window (for example code --wait), that EDITOR takes precedence, and that it is set with backlog config.

5. Tests (jsdom files run in the serial DOM pass; the new server file joins the platform list in scripts/run-ci-tests.ts)
- server-project-files.test.ts (new), on a temporary project with a folder beside it:
  - a file read by its relative and by its absolute path;
  - traversal (../x, a/../../x, an absolute path outside): 403, and the outside content is never returned;
  - a symlinked file and a symlinked folder that lead outside: 403;
  - a symlinked file and a symlinked folder inside: read;
  - a link loop and a link to itself: 422 at once; a dangling link and a missing file: 404;
  - a folder, a binary file and a file over 1 MB: 422;
  - cross-site: a foreign Host or Origin on the read and a foreign Origin on the editor request get 403, and the fake editor never runs;
  - editor: a fake editor script receives the absolute path and runs in the project root; a script named nano is refused and never runs; a missing command and a script that exits with 1 are reported; a script that keeps running gets its answer within about a second (the test kills it); documents and decisions open their own files; an unknown ID gets 404.
  - File links and editor scripts skip on Windows, and folder links use junctions, as archived-task-folders.test.ts and server-browser-open.test.ts do.
- The browser init: a defaultEditor sent to /api/init is not saved (extend the server init test).
- code-tokens.test.ts, for its regular expressions: keyword, string, number and comment in TypeScript; a # comment in YAML; Markdown without coloring; a block comment over several lines.
- web-task-file-viewer.test.tsx (new): a file row is a link to #file=<path> that keeps the route, the query and the history state and replaces the entry; an address with #file= shows the viewer in place of the task text with path, line count and numbered lines; the viewed file is marked in both lists; Back, Escape and the breadcrumb ID remove the fragment and put focus on the row; a refused file shows the server's message; the editor button sends the path once, and a failure shows the reason and the path; a failure in the viewer stays with its file; edit mode and the static export keep plain rows.
- The document and decision page tests (web-record-archive.test.tsx): Open in editor sends the record's request and is absent for an archived record and in edit mode, and its refusal does not carry over to the next record the page shows.

6. Verification
- bun run check:types, bun run check, the focused tests, the full suite through scripts/run-ci-tests.ts, bun run build and scripts/smoke-compiled-build.ts.
- The compiled binary on a temporary project outside the repository holding the cases above, with EDITOR unset and defaultEditor set first to a fake editor that records its arguments, then to nano. Headless Chrome in light and dark at 1440, 1280, 768 and 390 px, and a keyboard-only pass: open and switch files from both lists; a reload and a new tab with #file=; Back, Escape, the breadcrumb, Close and browser Back; focus and scroll on return; every message; the editor's success and failure with Copy path; the document and decision pages; the first-run setup without the editor field; no sideways page scroll at 390 px; the render time of a file near 1 MB (the limit goes down if it is slow).
- codehygiene on the changed files, a cold simplicity review and a final complexity review. Modified files are recorded on the task as they change (groma backlog guide); new files get a groma owner if the scan works by then.

Complete integration after the November 29 ownership decision. The live server passes project-file reads and editor commands to the selected Core. FileSystem resolves and reads files inside its own project root. The HTTP adapter translates domain refusals into HTTP status codes and preserves the existing responses. Keep web assets and static publishing in the website. Verify two projects with the same relative file name, the existing viewer and editor flows, and the rendered viewer against the approved design.

Isolate the HTTP viewer fixture from the source checkout. Its document and decision creation needs its own allocator lock so parallel suites cannot delay the editor flow. Verify this by holding the allocator in a disposable clone, then rerun the macOS platform suite with the pinned CI runtime.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
How it fits together
- Server: src/server/project-files.ts holds the one rule for which files the browser can reach (resolveProjectFile: realpath, inside the real project root, a regular file) and the viewer's reads (readProjectFileText: the 1 MB limit checked before reading, a NUL byte in the first 8,000 bytes means binary, UTF-8). src/server/index.ts adds GET /api/project-file, POST /api/project-file/open-in-editor, POST /api/docs/:id/open-in-editor and POST /api/decisions/:id/open-in-editor to the routes table, so the BACK-806 guard runs first; /api/init drops defaultEditor. The containment test (isWithin) moved from browser-export-assets.ts to src/utils/path-within.ts, so the export and the viewer share it.
- Editor: src/utils/editor.ts. resolveEditor also says where the editor came from; editorCommand is the one command split of the TUI and the server; startEditorFromServer refuses a terminal editor (by name), a command that is not on PATH and a relative path, starts any other editor detached with no input or output in the project root, and reports a non-zero exit within one second.
- Web: lib/task-links.ts builds the file links (taskFileLinkTarget, taskTextTarget, viewedFileOf). TaskDetails reads the viewed file from the address bar and passes it to TaskPageLayout (the file prop: the viewer in place of the title and sections, which stay mounted and hidden; scroll and focus come back; breadcrumb; Escape) and to TaskFileList (FileLink rows, editor buttons). TaskFileViewer reads the file and colors it with lib/code-tokens.ts. components/OpenInEditor.tsx: useOpenInEditor(owner), the failure notice, Copy path, and the record pages' RecordEditorButton and RecordEditorFailure.

Choices made during implementation
- Refusals of the file endpoint are HTTP errors (400, 403, 404, 422) with the message as JSON, so the viewer shows the server's words for every case; the browser lists them as failed requests in its console.
- The light syntax colors are the drawing's, a shade darker (#2461E6, #0E7B54, #C0400C), so they keep 4.5:1 on the hover of a line; the dark ones are as drawn.
- An editor failure on a file row shows under the panel's list, not under the row; it names the path.
- codeLines follows a block comment across lines, which Groma's tokenizer does not, so the prose of a JSDoc block is not colored as code.
- The 1 MB limit stays: a file of 1,040,470 bytes and 18,200 lines renders and paints in about half a second in headless Chrome.
- The task page has no Open in editor for its own file, and Documentation rows stay plain (decision 5).

Known limits
- The viewer reads a file when it opens; it does not follow later changes to that file. Choosing the file again reads it again.
- Terminal editors are known by name; an unknown terminal editor that keeps running without a terminal past one second counts as opened.
- The new files have no groma owner: giving them one needs a groma scan, which stops responding in this environment (as for BACK-830).

Reviews
- codehygiene: the new files are clean; the row branches of TaskFileList moved into FileLink and EntryText; the remaining squiggles are in code this task did not write.
- Cold simplicity review: an editor failure stayed on the next document or decision (regression test failed before the fix and passes after; failures now belong to their record or file); startEditorFromServer refuses relative paths and states its contract; two misleading comments; the tokenizer comment and multi-line block comments; one mechanism for a viewer's file change (owner-scoped failures instead of a key); names (viewedFile, viewedFileOf, showTaskText, ViewedFile, editorStartResponse); a removable ref; exports. All applied.
- Final complexity review: no blocking findings; module-only exports dropped, wording after the renames, plan text updated.

Verification
- bun run check:types, bun run check, the full suite through scripts/run-ci-tests.ts with the CI flags (3167 pass and 13 skip in the parallel pass, 465 pass in the serial DOM pass, 0 fail), bun run build and scripts/smoke-compiled-build.ts.
- Mutation checks: without realpath the two tests of links that leave the project fail; without the init change the init test fails; without the focus return or with push instead of replace the viewer tests fail; without owner-scoped failures the record and viewer tests fail.
- The compiled binary on a temporary project outside the repository, in headless Chrome:
  - Light and dark at 1440, 1280, 768 and 390 px: viewer as drawn (Back, path, line count, Open in editor, Copy path, numbered lines, coloring of TypeScript, YAML and JSDoc blocks, Markdown plain), the file name in the breadcrumb, only Close in the head, the viewed file marked in References and Modified files, long lines scrolling inside the card, no sideways page scroll.
  - Every refusal: a link and a linked folder leading out, ../, a loop, a missing file, a binary file, a 1.2 MB file and a folder each show the server's message; links and a linked folder inside the project are read.
  - Address: a click replaces the entry with #file=<path> and keeps the history state; a reload and a new tab reopen the file over the Tasks page; browser Back and Close close the task; Back, Escape and the breadcrumb ID return to the task text with focus on the row and the scroll position restored (390 px: 1116 px before, 0 in the viewer, 1116 after).
  - Keyboard only: Enter on a row opens the file, Tab to the next row and Enter switches, E does nothing while a file is open, Escape returns with focus on the row, Back and the breadcrumb ID by keyboard do the same.
  - Editor: with defaultEditor set to a stand-in graphical editor, the viewer, the rows, a document and a decision start it with the absolute path in the project root, and no process is left; with a stand-in named nano the reason ("nano runs in a terminal ... It is set by defaultEditor ...") and the path show next to the control, Copy path copies, and the reason does not follow to the next file, document or decision.
  - Edit mode and the static export keep plain rows; the first-run setup no longer offers an editor field; backlog browser --help shows the new sentence of the warning (the startup warning prints the same constant; not started on a non-local address here).

November 29 integration: live project-file reads and editor requests go through the selected Core. FileSystem resolves and reads within its project. Bun still serves web assets; the static export keeps paths as plain text. Regression checks covered two independent projects, a project-relative editor and a directory link followed by a parent segment. Chrome rendered the 280,622-byte minified D3 file with all source text intact. Compared with the original Claude Design frame 6, all twelve YAML field names now receive the expected syntax color. The compiled live viewer passed at 1440 and 390 pixels in light and dark, including links, focus return, Escape, editor fallback, and file reload. A freshly generated static export made no API calls. Both independent reviews finished, all 101 focused tests passed, and the type, Biome and compiled-binary smoke checks passed.

The macOS test fixture now uses an operating-system temporary directory. In a disposable clone on pinned Bun 1.4.4, holding the checkout allocator while opening a document or decision reproduced the 10-second timeout. With the fixture outside the checkout the same test passed in 219 ms while the lock was still held. On the combined decision-reader branch all 553 tests in the macOS CI platform profile passed with four workers and the original 10-second timeout. The 18 focused viewer server tests, types and Biome also passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task references and modified files open in a read-only, addressable viewer. Its file list stays visible, Back restores the task, and Open in editor is available for files, documents and decisions on the live server. File reads and editor requests use the selected project’s Core and FileSystem. Static exports retain the publisher’s existing content boundary.
<!-- SECTION:FINAL_SUMMARY:END -->
