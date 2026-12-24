## Backlog.md Workspace Overview

This folder mounts nested Backlog projects recursively via `projects` in `backlog/config.yml` (or `backlog.config.yml`). Run `backlog workspace list` to inspect project IDs, relative paths, prefixes, and task counts.

### Choose where to work

- Select a child with `backlog --project <key> agent-instructions` and keep that selector on each command. For example, `backlog --project <key> task list` shows the IDs to use with `backlog --project <key> task view <task-id>`.
- Use `backlog --project .` for the workspace's own records. If a child also mounts projects, these include its descendants with `--project <key>`: task, draft, milestone, doc and decision lists, `search`, `statistics`, `task flow`, and task, doc and decision `view`. Every other command works on that child's own records.
- For Groma, match checkout paths in `backlog workspace list` and `groma project list`. The keys can differ. Use `groma --in <groma-key> view <element-id> --plain` for a child and omit `--in` for the root. See `groma agent-instructions backlog` for linking work.
- Aggregate reads across all mounted projects from the workspace root:
  - `backlog statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`, or `--json`) aggregates pipeline flow, velocity, unblockers, and portfolio health
  - `backlog task flow --json` keeps each project's dependency steps separate.
  - `backlog task list` lists tasks across all projects (`--ready`, `--completed`, `--archived`, or `--needs-feedback --plain --watch` / `--json --watch` to stream open questions)
  - `backlog search "auth"` (`-a @name`, `-l label`, `--type`) searches tasks, docs, and decisions across the tree (pass `--project <project>` to `view` when an ID exists in multiple projects)
  - `backlog milestone list` lists the milestones of all projects with their progress, and linked milestones below the workspace milestone they belong to
- Manage child projects with `backlog workspace add ./shop-fe ./shop-be` and `backlog workspace remove shop-fe`.

### Where to record work

Keep task-specific choices in the task's **Questions and Answers**. Use `backlog doc` for reusable guidance and `backlog decision` only for project choices that guide future work. If the user or project has chosen another system for either, use it for that purpose.

Keep records in the project they apply to. A task can only depend on tasks in its own project. Use the workspace root for guidance, decisions and milestones shared across projects. See `backlog agent-instructions records` for `promote` and `demote`.

For a release that needs work in several projects, run `backlog milestone add "Release 1.0" --link web,api` at the workspace root, or `backlog milestone link "Release 1.0" web` for a milestone that exists. Each project gets its own milestone with that title. Tasks use the milestone of their own project: `backlog --project web task create "Checkout" -m "Release 1.0"`. At the workspace root, `backlog task list -m "Release 1.0"` and `backlog task flow -m "Release 1.0"` read the tasks of all linked milestones, and `backlog statistics` counts them.
