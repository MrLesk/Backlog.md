---
id: BACK-1018
title: >-
  Ask before discarding text typed into the terminal task composer and question
  prompts
status: To Do
assignee: []
created_date: '2026-12-15T21:52:34Z'
labels: []
dependencies: []
references:
  - src/ui/components/task-composer.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/confirm-popup.ts
type: bug
ordinal: 597000
workflow_history:
  - at: '2026-12-15T21:52:35Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person who types a new task or an answer to an agent's question in the terminal loses the text with one press of Esc: the popup closes without asking. The comment box already asks "Discard this unsaved comment?" since BACK-958, which set the rule that leaving a draft requires an explicit choice. The task and draft composer and the question prompts (ask, answer, promote an answer to a decision) do not follow it. An answer can run to several paragraphs, so one stray key costs real work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the new-task and new-draft composer, Esc, Cancel, the Close badge and a click outside ask whether to discard when any field was entered or changed, with the same Discard and Keep editing choice as the comment box.
- [ ] #2 The ask-a-question, answer and promote-to-decision prompts ask the same question when their text was typed or changed.
- [ ] #3 Keep editing returns to the same field with the text unchanged, and saving afterwards stores exactly that text.
- [ ] #4 Discard closes the popup and writes nothing.
- [ ] #5 A composer or prompt that is empty, or unchanged from what it opened with, closes at once.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
