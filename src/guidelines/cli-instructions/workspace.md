## Backlog.md workspace

This folder composes nested Backlog projects recursively via `projects` in `backlog/config.yml` (or `backlog.config.yml`). Start with `backlog workspace list --plain` to inspect available project names and relative paths.

Run commands inside a specific project with `--project <project>` (accepted before or after subcommands):

- `backlog task list --project api --plain`
- `backlog task view TASK-1 --project api --plain`
- `backlog --project api agent-instructions` for that project's workflow
- `backlog board` for the unified 3-tab terminal view (`Projects`, `Kanban`, `Tasks`), or `backlog board --project api` to start on `api`'s Kanban tab

Aggregated read commands also work directly from the workspace root:

- `backlog task list --plain` lists active tasks across all mounted projects
- `backlog task list --needs-feedback --plain --watch` (or `--json --watch`) streams open questions across the workspace
- `backlog search "auth" --plain` searches tasks, docs, and decisions across the tree

Every project in a workspace has a unique name and ID across the entire recursive tree. When two projects both have `TASK-1`, pass `--project <project>` (`backlog task view TASK-1 --project api --plain`) to choose one. Pass `--project .` to target tasks stored directly in this workspace root.

### Workspace documents and decisions

Use `backlog doc` and `backlog decision` to manage shared documents and architecture decisions in this workspace's `backlog/` folder. Use `backlog decision promote decision-1 --project api` to promote a decision out of project `api` into this workspace, and `backlog decision demote decision-1` (or `backlog decision demote decision-1 --project web`) to move a workspace decision down into a project.

### Configuring workspace projects

Add, list, or remove child repositories with CLI commands or by editing `projects` in `backlog/config.yml`:

```yaml
project_name: Acme Platform
projects:
  - ./commerce
  - ./identity
```

- `backlog workspace add ./shop-fe ./shop-be`
- `backlog workspace remove shop-fe`
- `backlog workspace list --json`

Each path is relative to the workspace folder, and child workspaces compose recursively with automatic cycle protection and duplicate-name rejection.
