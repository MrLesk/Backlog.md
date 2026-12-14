---
type: C4 Actor
title: AI coding agent
description: Claude Code, Codex, Gemini CLI, Kiro and other assistants
status: stable
groma:
  id: ai-coding-agent
---

An AI assistant reads `backlog agent-instructions`, then follows the guide for its current step. It uses the CLI to search for work, record a plan, update tasks and check acceptance criteria. The developer can review the same Markdown records in Git.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [AI coding agent](ai-coding-agent.md "ai-coding-agent") | [Commands](../systems/backlog-md/containers/backlog-cli/components/commands.md "commands") | Runs backlog commands | Shell |
| [AI coding agent](ai-coding-agent.md "ai-coding-agent") | [Agent instructions](../systems/backlog-md/containers/backlog-cli/components/agent-instructions.md "agent-instructions") | Reads workflow guides | backlog agent-instructions |
