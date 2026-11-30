## Backlog.md workspace

This folder groups independent Backlog projects. Start with `backlog workspace list --plain` and choose the project key for the work. Each key names one checkout, which may be outside this folder.

Run project commands with the selected key:

- `backlog --workspace-project api task list --plain`
- `backlog --workspace-project api task view TASK-1 --plain`
- `backlog --workspace-project api instructions overview` for that project's workflow
- `backlog --workspace-project api board` for its terminal board

When two projects both have `TASK-1`, the key selects the project to read or update. If the intended project is unclear, ask the person who requested the work. To hand a task to someone starting inside a project, start them in the checkout path printed by `workspace list`; they can use the usual project commands there.

### Workspace file

Run `backlog workspace list` in the directory containing `backlog-workspace.yml`, or use `backlog workspace list --file <path>` to select a file. Add or remove projects by editing the file:

```yaml
projects:
  api:
    path: ../services/api
    name: Platform API
  web:
    path: ../website
```

Choose a stable key for each project, starting with a letter or digit and using letters, digits, underscores or hyphens. Each path names a checkout and can be absolute or relative to the workspace file. The optional name overrides the name in that project's configuration. The command reports each project's task prefix and active task counts by status, including any project it could not read and the reason. Choose `--plain` for text or `--json` for versioned machine-readable output. Listing projects leaves the workspace and its checkouts unchanged.

Use `--workspace-file <path>` before a command if the manifest has a different name. For example, `backlog --workspace-file team.yml --workspace-project api task list --plain`.

From the workspace folder, run `backlog agents --update-instructions` to install the short startup instruction for your tools. Choose AGENTS.md for Codex or Antigravity and CLAUDE.md for Claude Code. The instruction asks Backlog for the workflow in the current folder.

Installing instructions for a nonstandard manifest writes its filename to `.backlog-workspace` beside it. The startup command then opens that workspace from its folder. A checkout still opens its own project. Use separate folders to install startup instructions for different workspaces.
