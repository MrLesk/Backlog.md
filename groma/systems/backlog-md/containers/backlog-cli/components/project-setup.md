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
    - scanner: typescript
      file: src/core/upgrade-v1.ts
description: Creates, configures and upgrades a project
---

`backlog init` creates the project folder and config, reserves ID prefixes and can add agent instructions. Browser setup uses the same initialization. `backlog config` manages settings for Git, cross-branch work, IDs, the editor and the browser. The first 2.0 command in a 1.x project upgrades its data here: a task's old project field and a document's tags become labels, and finished tasks in the archive move to Completed. The config then records the data version, so the upgrade runs only once.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/init.ts](../../../../../../src/core/init.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Creates the backlog folder | In-process call |
| [src/core/upgrade-v1.ts](../../../../../../src/core/upgrade-v1.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Converts 1.x records | In-process call |
