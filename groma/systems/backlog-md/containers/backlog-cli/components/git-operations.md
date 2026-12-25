---
type: C4 Component
title: Git operations
status: stable
groma:
  id: git-operations
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/git/operations.ts
    - scanner: typescript
      file: src/utils/github-file-url.ts
      symbol: buildGitHubFileUrl
  technology: git CLI
description: Runs git for auto-commits and cross-branch reads
---

Wraps the git command line. It stages and commits task changes (with --no-verify when bypassGitHooks is set), lists local, remote and recent branches and worktrees, fetches remotes, and reads trees and file contents from other refs for cross-branch loading. It also builds the GitHub address of a file. Remote operations can be switched off in config.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/git/operations.ts](../../../../../../src/git/operations.ts) | [Git](../../../../../externals/git.md "git") | Runs git commands | git CLI |
