---
type: C4 Component
title: Project setup
status: stable
groma:
  id: project-setup
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/init.ts
    - scanner: typescript
      file: src/commands/advanced-config-wizard.ts
    - scanner: typescript
      file: src/commands/configure-advanced-settings.ts
      symbol: configureAdvancedSettings
description: 'Creates and configures a project: backlog init and backlog config'
---

`backlog init` creates the project folder and config, reserves ID prefixes and can add agent instructions. Browser setup uses the same initialization. `backlog config` manages settings for Git, cross-branch work, IDs, the editor and web UI.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/init.ts](../../../../../../src/core/init.ts) | [src/agent-instructions.ts](../../../../../../src/agent-instructions.ts) | Writes agent instruction files | In-process call |
| [src/core/init.ts](../../../../../../src/core/init.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Creates the backlog folder | In-process call |
