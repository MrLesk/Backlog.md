## Backlog.md Workspace Overview

This folder mounts nested Backlog projects recursively via `projects` in `backlog/config.yml` (or `backlog.config.yml`). Run `backlog workspace list` to inspect project IDs, relative paths, prefixes, and task counts.

### Targeting vs Aggregating

- Target one project with `--project <project>` (accepted before or after subcommands, or `--project .` for records in this workspace root):
  - `backlog task list --project api`
  - `backlog task view TASK-1 --project api`
  - `backlog board --project api`
- For projects using Groma, match checkout paths in `backlog workspace list` and `groma project list`. The two keys can differ. Use `backlog --project <backlog-key> task view <task-id> --plain` and `groma --in <groma-key> view <element-id> --plain` for the same child. For root records use `--project .` and omit `--in`. See `groma agent-instructions backlog` for linking work.
- Aggregate reads across all mounted projects from the workspace root:
  - `backlog statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`, or `--json`) aggregates pipeline flow, velocity, unblockers, and portfolio health
  - `backlog task list` lists tasks across all projects (`--ready`, `--completed`, `--archived`, or `--needs-feedback --plain --watch` / `--json --watch` to stream open questions)
  - `backlog search "auth"` (`-a @name`, `-l label`, `--type`) searches tasks, docs, and decisions across the tree (pass `--project <project>` to `view` when an ID exists in multiple projects)
- Manage workspace records and child repositories:
  - `backlog doc` and `backlog decision` manage workspace-level docs and decisions (`promote` and `demote` move records between projects and workspace; read `backlog agent-instructions records`)
  - `backlog workspace add ./shop-fe ./shop-be` and `backlog workspace remove shop-fe`
