---
type: Groma Flow
title: Create a task with a free ID
groma:
  id: create-a-task-with-a-free-id
---

Several agents can create tasks at the same time, each in its own worktree. Core takes a lock that all worktrees of the repository share, then collects the IDs already used in every checkout and on every branch before it picks the next number. A task that exists only on another branch therefore keeps its ID.

## Steps

| From | To | Action |
| --- | --- | --- |
| [AI coding agent](../actors/ai-coding-agent.md "ai-coding-agent") | [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | Runs backlog task create |
| [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | Asks for a new task |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | Takes the shared create lock |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Task identity](../systems/backlog-md/containers/backlog-cli/components/task-identity.md "task-identity") | Asks for the next free ID |
| [Task identity](../systems/backlog-md/containers/backlog-cli/components/task-identity.md "task-identity") | [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | Reads the IDs in the checkouts |
| [Task identity](../systems/backlog-md/containers/backlog-cli/components/task-identity.md "task-identity") | [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | Reads the IDs on all branches |
| [Cross-branch loading](../systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md "cross-branch-loading") | [Git operations](../systems/backlog-md/containers/backlog-cli/components/git-operations.md "git-operations") | Lists the task files of each branch |
| [Git operations](../systems/backlog-md/containers/backlog-cli/components/git-operations.md "git-operations") | [Git](../externals/git.md "git") | Runs git |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | Saves the task, then releases the lock |
| [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | [backlog/ folder](../externals/backlog-folder.md "backlog-folder") | Writes the Markdown file |
