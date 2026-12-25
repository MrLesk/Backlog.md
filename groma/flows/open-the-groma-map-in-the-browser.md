---
type: Groma Flow
title: Open the Groma map in the browser
groma:
  id: open-the-groma-map-in-the-browser
---

The Architecture page shows Groma's own viewer inside the web UI. The Backlog server starts `groma web` as a child process when the map is first opened and passes the requests on, so the browser only talks to Backlog. Groma asks Backlog for the project's tasks to show them on the map.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Developer](../actors/developer.md "developer") | [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | Opens the Architecture page |
| [App shell](../systems/backlog-md/containers/web-ui/components/app-shell.md "app-shell") | [Architecture page](../systems/backlog-md/containers/web-ui/components/architecture-page.md "architecture-page") | Shows the page |
| [Architecture page](../systems/backlog-md/containers/web-ui/components/architecture-page.md "architecture-page") | [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | Asks whether Groma is ready |
| [API client](../systems/backlog-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | Requests the Groma status |
| [Web server](../systems/backlog-md/containers/backlog-cli/components/web-server.md "web-server") | [Groma map](../systems/backlog-md/containers/backlog-cli/components/groma-map.md "groma-map") | Looks for the Groma command and a map |
| [Architecture page](../systems/backlog-md/containers/web-ui/components/architecture-page.md "architecture-page") | [Groma map](../systems/backlog-md/containers/backlog-cli/components/groma-map.md "groma-map") | Loads the viewer in a frame |
| [Groma map](../systems/backlog-md/containers/backlog-cli/components/groma-map.md "groma-map") | [Groma](../externals/groma.md "groma") | Starts groma web on a local port |
| [Groma](../externals/groma.md "groma") | [Groma map](../systems/backlog-md/containers/backlog-cli/components/groma-map.md "groma-map") | Asks for the project's tasks |
| [Groma map](../systems/backlog-md/containers/backlog-cli/components/groma-map.md "groma-map") | [Workspaces](../systems/backlog-md/containers/backlog-cli/components/workspaces.md "workspaces") | Loads the tasks |
| [Architecture page](../systems/backlog-md/containers/web-ui/components/architecture-page.md "architecture-page") | [Record navigation](../systems/backlog-md/containers/web-ui/components/record-navigation.md "record-navigation") | Opens a task clicked on the map |
