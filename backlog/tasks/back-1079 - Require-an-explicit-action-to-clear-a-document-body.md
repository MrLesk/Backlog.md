---
id: BACK-1079
title: Require an explicit action to clear a document body
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T20:38:55Z'
updated_date: '2026-12-16T20:51:03Z'
field_updated_at:
  content: '2026-12-16T20:51:03.571Z'
  status: '2026-12-16T20:51:03.571Z'
labels: []
dependencies: []
references:
  - src/core/record-lifecycle.ts
  - src/ui/markdown-document.ts
  - src/web/components/DocumentationDetail.tsx
  - https://github.com/MrLesk/Backlog.md/issues/1266
modified_files:
  - src/test/cli-doc-decision-board.test.ts
  - src/test/server-documents-endpoint.test.ts
  - src/types/index.ts
  - src/core/record-lifecycle.ts
  - src/cli.ts
  - src/server/record-routes.ts
  - src/ui/markdown-document.ts
  - src/web/components/DocumentationDetail.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - CLI-INSTRUCTIONS.md
  - src/guidelines/cli-instructions/records.md
priority: high
type: bug
ordinal: 658000
workflow_history:
  - at: '2026-12-16T20:38:55Z'
    status: In Progress
  - at: '2026-12-16T20:51:03Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A failed shell substitution can pass a blank body to doc edit. The command currently reports success and erases the entire document. Intentional removal should be distinguishable from a failed replacement.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Blank replacements and conflicting replacement and clear requests are refused without writing any fields, for both managed documents and ordinary Markdown.
- [x] #2 The CLI offers --clear-content and interactive editors ask before clearing. Cancellation leaves the file intact.
- [x] #3 Document creation, omitted body fields and nonempty replacements keep their existing behavior. CLI help and instructions describe the explicit clear.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise a blank replacement and a conflicting request through the CLI and document API. Current invalid metadata tests do not catch an erased body. Use shared update validation to distinguish a replacement from an explicit clear. Pass that choice through the CLI and server, confirm it in both editors, and check cancellation and save behavior.

A real terminal trace shows the document viewer and editor decode each input twice. Give the editor its own input stream so Tab can submit and users can accept or decline a clear. Verify repeated edits in a terminal.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Three regression cases failed before the change. 101 CLI and API tests and 18 DOM tests passed. Types, Biome, build and code hygiene passed. Verified shipped help and instructions. In a real browser, cancelling sent no request for either document kind. A terminal trace found duplicate keypresses when switching from viewer to editor. Real terminal sessions now preserve cancelled edits, apply each keystroke once across repeated edits and keep the header when clearing.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Doc edits reject empty or whitespace-only replacements before saving any fields. Use --clear-content to erase the body. The browser and terminal editors ask first. Confirmation keeps metadata, and omitted content is unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
