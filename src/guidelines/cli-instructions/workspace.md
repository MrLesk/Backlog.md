## Backlog.md workspace

This folder groups independent Backlog projects. Start with `backlog workspace list --plain` and choose the project key for the work. Each key names one checkout, which may be outside this folder.

Run project commands with the selected key:

- `backlog --workspace-project api task list --plain`
- `backlog --workspace-project api task view TASK-1 --plain`
- `backlog --workspace-project api instructions overview` for that project's workflow
- `backlog --workspace-project api board` for its terminal board

When two projects both have `TASK-1`, the key selects the project to read or update. If the intended project is unclear, ask the person who requested the work. To hand a task to someone starting inside a project, start them in the checkout path printed by `workspace list`; they can use the usual project commands there.

### Workspace documents and decisions

Use `backlog workspace doc` and `backlog workspace decision` to manage shared records. Their create, read and edit commands work the same way as the project's commands. Use `backlog workspace decision promote api decision-1` to move a decision out of project `api` and into the workspace. The command prints its workspace ID. IDs belong to one scope, so a matching number in another project means a different record.

A replacement decision must belong to the same owner as the decision it supersedes. Before promoting either decision, clear the link in the project with `backlog decision edit <id> --superseded-by ""`. Restore an archived decision before editing it. If you move both decisions, use `backlog workspace decision edit <old-id> --superseded-by <replacement-id>` with their new workspace IDs.

When working in a project from this workspace, follow its project-specific decision if it differs from shared guidance. A session opened directly in the project sees only its own records. The workspace stores shared records in `backlog/` next to its manifest. Set `backlog_directory` in the workspace file to `.backlog` or another relative folder to use a different location.

### Search the workspace

Run `backlog workspace search "invoice" --plain` to search every project and the workspace's own documents and decisions. The workspace's records come first, then each project under its name and key in the order of the workspace file. A project lists the results that `backlog --workspace-project <key> search "invoice" --plain` prints for its working copy; results are not ranked across projects. A project that cannot be read, or whose task files claim one ID twice, is listed with the reason instead of results. Use `--type task`, `--type document` or `--type decision` to choose result types, `--limit <n>` to cap the results of each project and of the workspace's own records, and `--json` for versioned output grouped the same way. Open a project result with its key, for example `backlog --workspace-project api task view TASK-1 --plain`, and a workspace record with `backlog workspace doc view doc-1 --plain` or `backlog workspace decision view decision-1 --plain`. Searching leaves the workspace and its checkouts unchanged.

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

In the terminal, open `backlog workspace browse` to read or edit shared records and move a decision from a project. With MCP, use the `workspace_document_*` and `workspace_decision_*` tools. Give `workspace_decision_promote` the source project key and its decision ID.
