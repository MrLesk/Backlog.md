---
type: Groma Flow
title: Work on another branch reaches the open board
groma:
  id: work-on-another-branch-reaches-the-open-board
---

A developer keeps the terminal board open while an agent works on another branch or in another worktree. The open session checks the branches in the background. When one moved, it reads that branch's copy of each changed task and shows the newest value of every field, without changing any file in the developer's checkout.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Developer](../actors/developer.md "developer") | [Terminal app](../systems/backlog-md/containers/backlog-cli/components/terminal-shell.md "terminal-shell") | Keeps the Kanban tab open |
| [Terminal app](../systems/backlog-md/containers/backlog-cli/components/terminal-shell.md "terminal-shell") | [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | Opens a live session |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Change watching](../systems/backlog-md/containers/backlog-cli/components/change-watching.md "change-watching") | Checks whether a branch moved |
| [Change watching](../systems/backlog-md/containers/backlog-cli/components/change-watching.md "change-watching") | [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | Reads the branch tips |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | Loads the other copies |
| [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | [Git operations](../systems/backlog-md/containers/backlog-cli/components/git-operations.md "git-operations") | Reads the changed task files |
| [Git operations](../systems/backlog-md/containers/backlog-cli/components/git-operations.md "git-operations") | [Git](../externals/git.md "git") | Runs git |
| [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | [Markdown format](../systems/backlog-md/containers/backlog-cli/components/markdown.md "markdown") | Parses each copy |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | Refreshes the combined tasks |
| [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | [Terminal app](../systems/backlog-md/containers/backlog-cli/components/terminal-shell.md "terminal-shell") | Reports the changed tasks |
| [Terminal app](../systems/backlog-md/containers/backlog-cli/components/terminal-shell.md "terminal-shell") | [Terminal board](../systems/backlog-md/containers/backlog-cli/components/terminal-board.md "terminal-board") | Redraws the board |
