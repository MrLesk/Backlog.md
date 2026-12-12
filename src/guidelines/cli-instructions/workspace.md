## Backlog.md Workspace Overview

This folder mounts nested Backlog projects recursively via `projects` in `backlog/config.yml` (or `backlog.config.yml`). Run `backlog workspace list` to inspect project IDs, relative paths, prefixes, and task counts.

### Choose where to work

- Select a child with `backlog --project <key> agent-instructions` and keep that selector on each command. For example, `backlog --project <key> task list` shows the IDs to use with `backlog --project <key> task view <task-id>`.
- Use `backlog --project .` for the workspace's own records. If a child also mounts projects, reads include its descendants. To edit that child's own tasks, run `backlog --project .` from its directory.
- For Groma, match checkout paths in `backlog workspace list` and `groma project list`. The keys can differ. Use `groma --in <groma-key> view <element-id> --plain` for a child and omit `--in` for the root. See `groma agent-instructions backlog` for linking work.
- Aggregate reads across all mounted projects from the workspace root:
  - `backlog statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`, or `--json`) aggregates pipeline flow, velocity, unblockers, and portfolio health
  - `backlog task flow --json` keeps each project's dependency steps separate. Select one project before a preview with `backlog --project <key> task flow --preview-done <task-id>`.
  - `backlog task list` lists tasks across all projects (`--ready`, `--completed`, `--archived`, or `--needs-feedback --plain --watch` / `--json --watch` to stream open questions)
  - `backlog search "auth"` (`-a @name`, `-l label`, `--type`) searches tasks, docs, and decisions across the tree (pass `--project <project>` to `view` when an ID exists in multiple projects)
- Manage workspace records and child repositories:
  - `backlog doc` and `backlog decision` manage workspace-level docs and decisions (`promote` and `demote` move records between projects and workspace; read `backlog agent-instructions records`)
  - `backlog workspace add ./shop-fe ./shop-be` and `backlog workspace remove shop-fe`
