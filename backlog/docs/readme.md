---
exclude-from-backlog: true
---
# Documentation

This directory contains the project's documentation files, including guides, specifications, and other relevant information.

Use `backlog doc create <title>` to add a new document. By default, files are saved here, but you can specify a docs-relative subfolder with `-p <path>`.
List all documents with `backlog doc list`.
Document paths are always relative to this directory; absolute paths and `..` traversal segments are rejected.

## Configuration Options

`config.yml` supports the following keys:

- `project_name`: Name of the project
- `default_assignee`: Optional user assigned to new tasks
- `default_status`: Default status for new tasks
- `statuses`: List of allowed task statuses
- `labels`: List of available labels
- `milestones`: Project milestones
- `date_format`: Format for `created_date` values (default `yyyy-mm-dd`)

Default statuses are `To Do`, `In Progress`, and `Done`. Draft tasks live in `.backlog/drafts`.
