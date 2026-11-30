---
id: BACK-840
title: Tick Markdown checkboxes without entering edit mode
status: Done
assignee: []
created_date: '2026-11-30T07:43:44Z'
updated_date: '2026-11-30T10:17:01Z'
labels: []
dependencies:
  - BACK-839
references:
  - https://github.com/MrLesk/Backlog.md/issues/1291
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Task-list checkboxes written in Markdown (`- [ ]`) render disabled in the browser, so ticking one in a task description, a milestone description, or a document means switching to edit mode and changing the text by hand. Acceptance criteria and Definition of Done items can already be ticked in place, which makes the Markdown checkboxes look broken by comparison.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Outside edit mode, clicking a Markdown task-list checkbox in a task description, implementation plan, implementation notes, or final summary flips that item and saves the field
- [x] #2 Outside edit mode, clicking a Markdown task-list checkbox in a milestone description or a document flips that item and saves it
- [x] #3 Only the clicked item changes in the stored Markdown: other text, nested items, and ordered-list items keep their exact content
- [x] #4 Checkboxes stay disabled where the content cannot be changed, including read-only tasks, the published read-only site, and decisions
- [x] #5 A task toggle uses the same revision check as other task saves, so a stale page reports a newer version instead of overwriting it
- [x] #6 Tests cover locating and flipping the clicked checkbox in the Markdown source
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a rehype plugin that tags each task-list checkbox with its list item's source offset, and a function that flips the `[ ]`/`[x]` at that offset (src/web/utils/markdown-task-list.ts).
2. MermaidMarkdown takes an optional onSourceChange; with it, checkboxes are enabled and a click passes the new source. Without it they stay disabled, so decisions, comments and the published site are unchanged.
3. Task view: outside edit mode, description, plan, notes and final summary save through persistTaskUpdates (revision-checked), like acceptance criteria toggles.
4. Milestone details dialog: save through updateMilestone, showing the new state while saving.
5. Document preview: save through updateDoc; reload the open document quietly on data refresh so focus and scroll survive the save broadcast.
6. Test offsets and flipping against real rendered Markdown; verify in a browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Browser-checked against a fixture project with the built binary: mouse and Space toggles save in task description and plan, milestone description and document, with focus kept on the checkbox; nested, ordered (`1.` and `3)`), and blockquoted items flip only themselves.
The published export keeps task and document checkboxes disabled.
The document page used to replace its content with Loading on every data refresh, including the tasks-updated broadcast that follows any save, which dropped focus after a toggle. A refresh of the document already on screen now updates it in place.
Task toggles send expectedRevision through persistTaskUpdates (seen in the PUT body); a stale-revision conflict was not reproduced in the browser because live updates refreshed the page first.

Checks: bun run check:types and bun run check pass; src/test/mermaid-markdown.test.tsx 23/23; the CI runner's serial DOM pass 459/0.
The parallel CI pass failed 194 tests across 55 files, none of which import a changed module. They were timeouts on this machine (load 15-19 on 12 cores, endpoint security scanning every spawned process), and the same failures reproduce on unmodified BACK-839.
Those timeouts let CLI processes outlive their tmp/ test directories and write into this repository's own backlog (tests using createUniqueTestDir under the repo). The working tree was restored and nothing was committed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Markdown task-list checkboxes (`- [ ]`) can now be ticked outside edit mode in task description, plan, notes and final summary, milestone descriptions, and documents.

A rehype plugin tags each rendered checkbox with its list item's source offset; a click flips only that item's mark and the owning view saves the field through its existing save path (task saves keep the revision check). Without a save callback the checkboxes stay disabled, so decisions, comments and the published site are unchanged.

The document page now refreshes the open document in place instead of showing Loading on every data refresh, which kept focus and scroll after a toggle.

Verified in a browser with mouse and keyboard on all three surfaces, plus the published export. Follow-up worth considering: the same data refresh still leaves document edit mode, discarding unsaved edits.
<!-- SECTION:FINAL_SUMMARY:END -->
