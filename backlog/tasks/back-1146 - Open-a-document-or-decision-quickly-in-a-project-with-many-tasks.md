---
id: BACK-1146
title: Open a document or decision quickly in a project with many tasks
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T21:32:57Z'
updated_date: '2026-12-25T22:32:32Z'
field_updated_at:
  status: '2026-12-25T21:38:11.966Z'
  content: '2026-12-25T22:32:32.112Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1420
  - src/core/record-backlinks.ts
modified_files:
  - src/core/record-links.ts
  - src/core/record-backlinks.ts
  - src/test/core-records-lifecycle.test.ts
  - src/utils/record-reference.ts
  - src/test/workspace-records.test.ts
priority: medium
type: bug
ordinal: 696000
workflow_history:
  - at: '2026-12-25T21:33:06Z'
    status: In Progress
  - at: '2026-12-25T21:38:11Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
  - at: '2026-12-25T22:32:32Z'
    checked: {ac: [2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Opening a document or decision in the browser, with `doc view --json` or with `decision view` also shows which records mention it. For that, Backlog parses the Markdown of every task, document and decision that mentions any document or decision. Parsing is slow: in a project with 1,000 tasks of 5 KB one document takes 1 to 2 seconds to open, with 6,747 tasks of 40 KB more than a minute. The browser gives up before the answer comes. Issue 1420 reports it.

Most of these texts do not contain the ID of the opened record. A search in the plain text shows that without parsing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a project where every task mentions some document, the time to open one document no longer includes parsing the tasks that do not mention it
- [x] #2 The records that mention a document or decision stay the same: an ID with leading zeros counts, an ID with its project in front, such as `api::doc-1`, counts in the other projects, an ID in code or inside a Markdown link does not count
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. `src/utils/record-reference.ts`: add `recordReferenceKey`, which gives the key of a document or decision ID. The ID itself says which of the two it is.
2. `src/core/record-links.ts`: replace `extractMarkdownRecordMentions`, which collected every mentioned ID of a text, with `mentionsRecord`, which answers the only question its callers ask: does this text mention this record? It looks for the ID in the plain text and parses the Markdown only when the ID is there.
3. `src/core/record-backlinks.ts`: use both for tasks, documents and decisions.
4. Tests: IDs with leading zeros and IDs that only look similar in `src/test/core-records-lifecycle.test.ts`, a mention from another project in `src/test/workspace-records.test.ts`.
5. Compare the old and the new search on random texts and on real records, and measure the time.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The plain text always contains every ID that the parsed text can mention, because `visitRecordMentions` reads the mentions from the original source. So the plain search can only save work and cannot lose a mention. The parsed text still decides whether an ID is a mention, because IDs in code and in links do not count.

**Time to open one document** with `doc view --json` on a busy Mac:

| Project | Before | After |
| --- | --- | --- |
| 1,000 tasks of 5 KB, each mentions one of 40 documents | 1.1 s | 0.1 s |
| 6,747 tasks of 40 KB, each mentions one of 413 documents | 108 s | 1.0 s |
| 1,000 tasks of 5 KB that all mention the opened document | 0.9 s | 0.8 s |

**Same results.** 358,000 comparisons on random texts, also for unusual IDs such as `doc-decision-1`, and 51 records of a real and two generated projects gave no difference. The new test and the longer workspace test also pass on the old code. They are there because no test covered an ID with leading zeros or a mention from another project.

**Limit.** A text that contains the ID is still parsed each time, so a document that very many tasks mention opens as slowly as before (third row).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Opening a document or decision no longer parses every task that mentions any document. Backlog looks for the ID in the plain text first and parses the Markdown only when it is there. With 6,747 large tasks, a document opens in 1 second instead of 108.

The related tests, types, Biome and Code Hygiene pass. The full test run is left to CI.
<!-- SECTION:FINAL_SUMMARY:END -->
