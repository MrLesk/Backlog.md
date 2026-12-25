---
type: C4 Container
title: Backlog CLI
status: stable
groma:
  id: backlog-cli
  parent: backlog-md
  technology: Bun, TypeScript, compiled to one binary
description: Backlog commands, terminal interface and local web server
---

One executable supports commands, a terminal interface and a local web server. A command such as `backlog task create` runs and exits. `backlog board` opens the interactive board. `backlog browser` starts the HTTP and WebSocket server that serves the bundled web app, and `backlog browser export` writes that app as a static site. Each entry point uses the project core for validation, identity and Markdown storage.
