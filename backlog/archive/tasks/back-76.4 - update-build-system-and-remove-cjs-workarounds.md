---
id: BACK-76.4
title: Update build system and remove CJS workarounds
status: Won't Do
assignee: []
created_date: '2025-06-16'
labels:
  - build
  - configuration
  - cleanup
dependencies: []
parent_task_id: task-76
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update the build system to fully leverage ESM modules and remove any CommonJS-specific workarounds that were required for the blessed library.

This includes:
- Updating build scripts to use ESM throughout
- Removing CJS compatibility layers or polyfills
- Optimizing bundler configuration for tree shaking
- Updating TypeScript configuration for ESM output
- Cleaning up any blessed-specific patches or scripts
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Update bundler configuration to optimize for ESM and tree shaking
- [ ] #2 Remove `patch-blessed.js` script if no longer needed
- [ ] #3 Update TypeScript config to output pure ESM modules
- [ ] #4 Remove any CJS polyfills or compatibility code
- [ ] #5 Update build script in package.json for ESM compilation
- [ ] #6 Ensure compiled binaries work correctly with ESM modules
- [ ] #7 Verify bundle size reduction through tree shaking
- [ ] #8 Update any import resolution configurations
- [ ] #9 Clean up scripts/cli.cjs if using CJS workarounds
- [ ] #10 Document build process changes
<!-- AC:END -->

## Migration Cancellation Note

This task has been cancelled. After assessment (task 76.1), it was determined that neo-neo-blessed does not support ESM modules, which contradicts its main selling point. The migration to neo-neo-blessed has been abandoned in favor of continuing with the current blessed implementation.
