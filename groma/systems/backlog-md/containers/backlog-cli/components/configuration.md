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
description: Project defaults, statuses, priorities and task types
---

Defines folder and file defaults and the values each interface uses for statuses, the final done status, priorities and task types. It also reports the running version.
