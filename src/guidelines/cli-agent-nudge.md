<CRITICAL_INSTRUCTION>

## Backlog.md Workflow

Run Backlog.md commands from the current working directory.

**At the beginning of each conversation in this project, run `backlog agent-instructions` before answering or taking action. Re-read it only if you have not read it yet in the current conversation.**

Use the overview it prints to decide whether to search, read, create, or update Backlog tasks, and read the matching detailed guide before lifecycle actions:
- `backlog agent-instructions task-creation` before creating or splitting tasks
- `backlog agent-instructions task-execution` before planning, changing status or assignee, adding a plan or implementation notes, or implementing task work
- `backlog agent-instructions task-finalization` before checking acceptance criteria, writing final summaries, or moving tasks to terminal statuses

Use `backlog <command> --help` before running unfamiliar commands. Help shows options, fields, and examples.

Do not edit Backlog task, draft, document, decision, or milestone markdown files directly. Use the `backlog` CLI so metadata, relationships, and history stay consistent.

</CRITICAL_INSTRUCTION>
