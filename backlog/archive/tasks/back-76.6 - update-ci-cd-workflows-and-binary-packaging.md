---
id: BACK-76.6
title: Update CI/CD workflows and binary packaging
status: Won't Do
assignee: []
created_date: '2025-06-16'
labels:
  - ci-cd
  - deployment
  - infrastructure
dependencies: []
parent_task_id: task-76
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update CI/CD workflows and binary packaging processes to ensure they work correctly with the new neo-neo-blessed ESM-based implementation.

This involves:
- Updating GitHub Actions workflows
- Ensuring binary compilation works with ESM modules
- Verifying cross-platform binary generation
- Testing binary distribution and installation
- Updating any deployment scripts
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Update GitHub Actions workflows to handle ESM builds
- [ ] #2 Ensure binary compilation succeeds on all platforms (Windows, macOS, Linux)
- [ ] #3 Verify generated binaries include neo-neo-blessed correctly
- [ ] #4 Test binary size and ensure tree shaking is effective
- [ ] #5 Update npm packaging scripts if needed
- [ ] #6 Test installation via npm/bun on all platforms
- [ ] #7 Verify standalone binaries work without node_modules
- [ ] #8 Update release workflow to package new binaries
- [ ] #9 Test auto-update mechanism with new binaries
- [ ] #10 Document any changes to release process
- [ ] #11 Ensure CI tests pass with neo-neo-blessed
<!-- AC:END -->

## Migration Cancellation Note

This task has been cancelled. After assessment (task 76.1), it was determined that neo-neo-blessed does not support ESM modules, which contradicts its main selling point. The migration to neo-neo-blessed has been abandoned in favor of continuing with the current blessed implementation.
