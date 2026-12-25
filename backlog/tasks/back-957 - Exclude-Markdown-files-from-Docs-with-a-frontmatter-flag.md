---
id: BACK-957
title: Exclude Markdown files from Docs with a frontmatter flag
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T10:07:48Z'
updated_date: '2026-12-13T10:19:52Z'
field_updated_at:
  content: '2026-12-13T10:19:52.123Z'
  status: '2026-12-13T10:19:52.123Z'
labels: []
dependencies: []
references:
  - markdown
  - content-store
modified_files:
  - CLI-INSTRUCTIONS.md
  - backlog/docs/readme.md
  - src/cli.ts
  - src/completions/helper.ts
  - src/completions/helper.test.ts
  - src/core/backlog.ts
  - src/core/content-reader.ts
  - src/core/content-store.ts
  - src/core/record-ids.ts
  - src/core/workspace-records.ts
  - src/file-system/operations.ts
  - src/markdown/document-file.ts
  - src/markdown/parser.ts
  - src/test/cli-records-2-0.test.ts
  - src/test/core-records-lifecycle.test.ts
  - src/test/task-field-history.test.ts
  - src/types/index.ts
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/human-instructions/authoring.md
type: enhancement
ordinal: 537000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The docs folder can contain a directory guide such as backlog/docs/readme.md. Showing it as project documentation adds noise and makes it eligible for automatic ID assignment. A filename rule would also hide real guides.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A file with exclude-from-backlog: true stays on disk and out of Docs, search and ID assignment, regardless of its filename.
- [x] #2 Local reads, live updates and branch reads apply the same rule. Other READMEs remain eligible.
- [x] #3 Mark the existing directory guide in this project and explain the reversible opt-out in shipped instructions.
- [x] #4 An excluded numbered document keeps its existing ID reserved.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read the boolean marker in document frontmatter. Keep excluded files available to ID checks while leaving them out of document views, searches and adoption.
2. Apply the same rule to Git records and live file updates. Provide a reversible CLI action to set the marker on an existing file without changing its body.
3. Mark this repository’s docs guide, update the shipped guidance and verify the behavior using isolated projects and the source CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified unmarked READMEs remain visible, the marked directory guide is absent from list, search and adoption, and numbered files keep their IDs. Checked browser API reads and undo in an isolated project. Ran 270 tests in 11 files, plus 60 affected tests after simplifying the YAML edits. TypeScript, Biome and the CLI build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use exclude-from-backlog: true in a Markdown file’s YAML header to leave it out of Docs and automatic ID assignment. The doc exclude command sets the marker and --undo removes it. Backlog applies the flag to the selected document version and keeps its ID reserved. Marked the directory guide and documented the workflow in CLI help and the human and agent guides.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-13T10:09:16Z by @codex

> Should the opt-out apply to ordinary Markdown files only, or also to documents with an ID?

Answered 2026-12-13T10:09:25Z by @alex

> Hide any Markdown file with this flag in its frontmatter, including numbered documents.
<!-- SECTION:QUESTIONS:END -->
