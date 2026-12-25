## Task Finalization Guide

Read this guide when implementation is complete and ready to verify and close.

### Verification and Closing Steps

1. **Read the task:** `backlog task view {{TASK_ID:123}}` and identify objective evidence for every acceptance criterion and Definition of Done item.
2. **Verify actual behavior:** Run required tests, typecheckers, and linters. For UI or interactive work, exercise the behavior through a browser, DOM script, test runner, or documented manual interaction. Code presence, grep output, and implementation intent are not verification evidence.
3. **Check only proven items:** `backlog task edit {{TASK_ID:123}} --check-ac 1 --check-dod 1`. Use a list such as `--check-ac 1,3` or `--check-dod 1,3`, or repeat the flag, for several items. Fix any unmet item before proceeding.
4. **Sync the task.** Confirm `--plan`, `--append-notes`, `--modified-file` and configuration updates reflect the final solution. Keep task-specific choices in Questions and Answers (`backlog task ask`, `backlog task answer`).
   - Did the work change reusable guidance or establish a project rule for future work? If so, update or link the relevant doc or project decision in the team's chosen system. See `backlog agent-instructions records` for Backlog commands.
5. **Record final summary:** `backlog task edit {{TASK_ID:123}} --final-summary "Concise summary of what changed, why, verification evidence, and risks or follow-ups."` Complete any required user review before marking the task finished.
6. **Mark configured final status:** `backlog task edit {{TASK_ID:123}} -s "{{STATUS_FINAL}}"` (check configured statuses with `backlog task edit --help`). Backlog checks the resulting acceptance criteria and Definition of Done items, including boxes checked in this edit. If any items remain open, the edit is refused. Use `--force` only when the user explicitly wants to finish with items still open. It leaves them unchecked.

### Lifecycle and Follow-Ups

- Leave finished tasks on the board until periodic cleanup (`backlog cleanup`). Read `backlog agent-instructions records` before running `archive`, `restore`, or `delete`.
- Do not create or start follow-up tasks without user approval. For subtasks, verify each separately and mark the parent finished only after all subtasks are complete; ask before starting the next subtask unless the user assigned the full series.
