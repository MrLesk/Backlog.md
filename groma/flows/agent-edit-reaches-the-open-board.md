---
type: Groma Flow
title: Agent edit reaches the open board
groma:
  id: agent-edit-reaches-the-open-board
---

An agent edits a task from the command line while a developer has `backlog browser` open. The CLI process writes the Markdown file and exits; the separate web server process notices the change through its file watchers, tells the browser over WebSocket, and the browser refetches and updates the board in place. The two processes never talk to each other directly: the backlog folder is the hand-off.

## Steps

| From | To | Action |
| --- | --- | --- |
| [AI coding agent](../actors/ai-coding-agent.md) | [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | Runs backlog task edit |
| [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | Applies the edit |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | Saves the task |
| [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | [backlog/ folder](../externals/backlog-folder.md "backlog-folder") | Rewrites the Markdown file |
| [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | [backlog/ folder](../externals/backlog-folder.md "backlog-folder") | Notices the change in the web server process |
| [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | Reports the changed task |
| [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | Pushes tasks-updated |
| [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | Refetches tasks |
| [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | Requests the fresh list |
