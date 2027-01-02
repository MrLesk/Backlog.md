---
id: BACK-1187
title: Avoid parsing entire Markdown documents to find a leading title
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T18:43:47Z'
updated_date: '2027-01-02T19:14:26Z'
field_updated_at:
  status: '2027-01-02T19:14:26.975Z'
  assignee: '2027-01-02T19:12:02.718Z'
  content: '2027-01-02T19:14:26.975Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1481
  - src/markdown/document-file.ts
  - src/markdown/parser.ts
modified_files:
  - src/test/markdown.test.ts
  - src/markdown/document-file.ts
type: bug
ordinal: 716000
workflow_history:
  - at: '2027-01-02T18:43:48Z'
    author: '@codex'
    status: To Do
  - at: '2027-01-02T19:12:02Z'
    author: '@codex'
    from: To Do
    status: In Progress
  - at: '2027-01-02T19:14:26Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Document lists and searches must still read documents once task-only commands stop loading them. When a file has no YAML title, Backlog parses all its Markdown to extract the first heading of level one, even when the file starts with a simple title followed by many pages of text. Measure this independently from BACK-1186, which changes when records are loaded.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 For the leading level-one headings in issue 1481, extracting a title no longer parses the rest of each Markdown file.
- [x] #2 Title precedence and Markdown meaning stay the same for plain and managed documents, including explicit titles, formatted headings, code examples and the filename fallback.
- [x] #3 Document listing, search and display retain their titles, content and order. The change is independent of task and search loading policy.
- [x] #4 Verify the title behavior and compare document listing and search on the 200-document example with and without YAML titles, holding the loading policy fixed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify title and body behavior for formatted leading headings, explicit titles, later reference definitions, code blocks, underlined headings and the filename fallback.
2. Keep the existing Markdown parser, giving it just the opening level-one heading when that line determines its own title. Retain the full input for headings that may depend on the rest of the document. Preserve the entire body for display and search.
3. Check how much text reaches the parser and compare CLI output and timings on the issue fixture against 2.2.0. Keep the loading policy unchanged in this PR.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change a parser probe received all 19,814 characters of a document starting with a 12-character heading. With 200 documents of 18 KB, the published 2.2.0 binary took a median 1.680 s for doc list and 1.923 s for document search without YAML titles, or 0.063 s and 0.110 s with them.

The regression test caught the parser consuming the body before the change. The same probe now passes only the 12-character title to Markdown. A comparison of 561 combinations of indentation, line endings, formatting, references, code and other Markdown matched the old titles and preserved the original bodies.

Paired medians from three runs of the Apple Silicon binaries, with 200 documents of 18 KB and the same loading policy, showed doc list going from 1.590 s to 0.058 s and search Document --type document going from 1.628 s to 0.085 s. With YAML titles the same commands went from 0.062 s to 0.065 s and 0.083 s to 0.084 s. List and search output matched across binaries, including result order. Plain view matched the source of each file, including its YAML header when present.

An isolated build with both this change and BACK-1186 took 0.063 s for task list, 0.063 s for task view and 0.133 s for mixed search without YAML titles. These are local medians, not performance thresholds.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A standalone opening # heading can supply a title without parsing the rest of the file. The Markdown parser still handles formatting, and the full document remains available to resolve references or find later headings. Type and lint checks, native builds and 183 tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
