---
type: Groma Flow
title: Save a task edit in the browser
groma:
  id: save-a-task-edit-in-the-browser
---

A developer changes a task in the web UI. The page sends only the changed fields and the version it loaded, so the server can refuse the save when the file changed in the meantime. Core writes the Markdown file, and the change notice goes to every open page, not only to the one that saved.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Developer](../actors/developer.md "developer") | [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | Opens a task |
| [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | [Task details](../systems/backlog-md/containers/web-ui/components/task-details.md "task-details") | Shows it in the panel or on its page |
| [Task details](../systems/backlog-md/containers/web-ui/components/task-details.md "task-details") | [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | Sends the changed fields |
| [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | Calls the task endpoint |
| [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | [Task lifecycle](../systems/backlog-md/containers/backlog-cli/components/task-lifecycle.md "task-lifecycle") | Checks the fields |
| [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | Asks for the edit |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Task lifecycle](../systems/backlog-md/containers/backlog-cli/components/task-lifecycle.md "task-lifecycle") | Records a status or checkbox change |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | Saves the task under its lock |
| [File storage](../systems/backlog-md/containers/backlog-cli/components/file-storage.md "file-storage") | [backlog/ folder](../externals/backlog-folder.md "backlog-folder") | Rewrites the Markdown file |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Git operations](../systems/backlog-md/containers/backlog-cli/components/git-operations.md "git-operations") | Commits when autoCommit is on |
| [Core](../systems/backlog-md/containers/backlog-cli/components/core.md "core") | [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | Publishes the saved task |
| [Content store](../systems/backlog-md/containers/backlog-cli/components/content-store.md "content-store") | [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | Reports the change |
| [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | Pushes tasks-updated to every open page |
