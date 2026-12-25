import cliAgentNudgeContent from "./cli-agent-nudge.md" with { type: "text" };

// Bump only when the managed instructions change, independently of CLI releases.
export const CLI_AGENT_NUDGE_VERSION = "2.0.0";
// A Windows checkout bundles this Markdown with CRLF. Keep the template LF: each instruction file gets its own
// line endings when the block is written.
export const CLI_AGENT_NUDGE = cliAgentNudgeContent.replaceAll("\r\n", "\n").trim();
