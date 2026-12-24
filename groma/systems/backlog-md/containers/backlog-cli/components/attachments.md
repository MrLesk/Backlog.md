---
type: C4 Component
title: Attachments
status: stable
groma:
  id: attachments
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/assets.ts
description: Saves uploaded images and files in the project's assets folder
---

The browser's Markdown editor uploads files to the server, and Core saves them here. It accepts files up to 20 MB and refuses an SVG with scripts in it. An identical file is stored once, and a different file with the same name gets a new name. It returns the Markdown that shows or links the file. When a document moves between projects of a workspace, it finds the attachments the text uses.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/assets.ts](../../../../../../src/core/assets.ts) | [backlog/ folder](../../../../../externals/backlog-folder.md "backlog-folder") | Stores attachments | Files |
