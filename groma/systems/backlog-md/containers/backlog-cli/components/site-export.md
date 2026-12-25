---
type: C4 Component
title: Site export
status: stable
groma:
  id: site-export
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/server/browser-export.ts
    - scanner: typescript
      file: src/server/browser-export-assets.ts
      symbol: copyBrowserAttachments
description: Publishes the project as a read-only website
---

`backlog browser export <directory>` writes the web app as static files, together with a snapshot of the chosen tasks, documents, decisions and milestones. Drafts and archived records are left out, and links are kept only to records that are published. It copies the attachments the records use, refuses to replace an `index.html` that is not an earlier export, and swaps in the new page only after its files are in place. The site needs no server and cannot change the project.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/server/browser-export.ts](../../../../../../src/server/browser-export.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Reads the project | In-process call |
| [src/server/browser-export.ts](../../../../../../src/server/browser-export.ts) | [src/web/lib/browser-snapshot.ts](../../../../../../src/web/lib/browser-snapshot.ts) | Embeds the snapshot | JSON |
| [src/server/browser-export.ts](../../../../../../src/server/browser-export.ts) | [src/web/main.tsx](../../../../../../src/web/main.tsx) | Packages the web app | Bun build |
