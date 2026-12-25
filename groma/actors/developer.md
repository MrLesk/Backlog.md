---
type: C4 Actor
title: Developer
description: Plans, reviews and tracks work in the repository
status: stable
groma:
  id: developer
---

A person working in a Git repository or a plain folder. They capture intent as tasks with acceptance criteria, review specs and plans before an agent writes code, follow progress on the terminal board or in the browser, and keep finished tasks as a readable record. Everything works without an AI agent, an account or a server.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Developer](developer.md "developer") | [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | Runs backlog commands | Terminal |
| [Developer](developer.md "developer") | [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | Manages tasks in the browser | Web browser |
| [Developer](developer.md "developer") | [Terminal app](../systems/backlog-md/containers/backlog-cli/components/terminal-shell.md "terminal-shell") | Manages tasks in the terminal | Terminal UI |
