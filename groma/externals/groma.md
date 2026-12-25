---
type: C4 System
title: Groma
description: Optional architecture map tool
status: stable
groma:
  id: groma
  technology: groma CLI, HTTP
---

A separate command line tool that keeps an architecture map of the code in a `groma/` folder. The browser server starts its local map viewer for the Architecture page, and a task can refer to parts and flows of the map. Backlog.md works without it.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Groma](groma.md "groma") | [src/server/groma-plugin.ts](../../src/server/groma-plugin.ts) | Requests the project's tasks | HTTP |
