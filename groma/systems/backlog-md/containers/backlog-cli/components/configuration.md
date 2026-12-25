---
type: C4 Component
title: Configuration
status: stable
groma:
  id: configuration
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/constants/index.ts
    - scanner: typescript
      file: src/utils/priority-config.ts
    - scanner: typescript
      file: src/utils/task-type-config.ts
    - scanner: typescript
      file: src/utils/status.ts
    - scanner: typescript
      file: src/utils/terminal-status.ts
    - scanner: typescript
      file: src/utils/app-info.ts
      symbol: getPackageName
    - scanner: typescript
      file: src/utils/version.ts
      symbol: getVersion
    - scanner: typescript
      file: src/core/config-schema.ts
    - scanner: typescript
      file: src/file-system/config-serialization.ts
    - scanner: typescript
      file: src/utils/decision-status.ts
      symbol: getDecisionStatusValues
    - scanner: typescript
      file: src/utils/cleanup-age.ts
      symbol: CLEANUP_AGE_OPTIONS
description: Config keys, defaults, statuses, priorities and task types
---

Defines the default folders and files, which config keys exist and where each one may be changed, and how `config.yml` is read and written. It also holds the rules every interface uses for statuses, the final done status, decision statuses, priorities and task types, and reports the running version.
