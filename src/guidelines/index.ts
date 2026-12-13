import cliAgentNudgeContent from "./cli-agent-nudge.md" with { type: "text" };

// Bump only when the managed instructions change, independently of CLI releases.
export const CLI_AGENT_NUDGE_VERSION = "2.0.0";
export const CLI_AGENT_NUDGE = cliAgentNudgeContent.trim();
