import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GitOperations } from "./git/operations.ts";
import { CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "./guidelines/index.ts";

const instructionFiles = ["AGENTS.md", "CLAUDE.md"] as const;
export type AgentInstructionFile = (typeof instructionFiles)[number];

export type AgentInstructionWriteAction = "created" | "updated" | "unchanged";

export interface AgentInstructionWriteResult {
	action: AgentInstructionWriteAction;
	fileName: AgentInstructionFile;
	filePath: string;
}

const MARKERS = {
	start: "<!-- BACKLOG.MD GUIDELINES START -->",
	end: "<!-- BACKLOG.MD GUIDELINES END -->",
} as const;

/**
 * Backlog.md 1.16.0 to 1.57.4 wrote a block with these markers when a project was set up for its MCP server.
 * 2.0 has no MCP server, so that block sends agents to tools that no longer exist.
 */
const RETIRED_MCP_MARKERS = {
	start: "<!-- BACKLOG.MD MCP GUIDELINES START -->",
	end: "<!-- BACKLOG.MD MCP GUIDELINES END -->",
} as const;

function hasBacklogGuidelines(content: string): boolean {
	return [MARKERS, RETIRED_MCP_MARKERS].some(({ start }) => new RegExp(`^${RegExp.escape(start)}$`, "m").test(content));
}

const managedAgentInstructions = `${MARKERS.start}
<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->
${CLI_AGENT_NUDGE}
${MARKERS.end}`;

/**
 * Finds whole blocks. A block counts only when its start and end markers each stand on their own line, so marker
 * names quoted in prose stay text. The line break after the end marker is captured, so a removed block takes it along.
 */
function wholeBlockPattern(markers: { start: string; end: string }): RegExp {
	return new RegExp(`^${RegExp.escape(markers.start)}$.*?^${RegExp.escape(markers.end)}$(\\r?\\n)?`, "gms");
}

const managedBlockPattern = wholeBlockPattern(MARKERS);

/** Returns `lfText` with CRLF line endings when `sample` uses them, so a file keeps its line endings. */
function withLineEndingsOf(sample: string, lfText: string): string {
	return sample.includes("\r\n") ? lfText.replaceAll("\n", "\r\n") : lfText;
}

/** The current managed block in place of `block`, followed by the line break that ended `block`. */
function currentBlockReplacing(block: string, lineBreak = ""): string {
	return `${withLineEndingsOf(block, managedAgentInstructions)}${lineBreak}`;
}

function refreshManagedBlock(block: string, lineBreak = ""): string {
	// Preserve incomplete blocks, malformed version lines and local edits to current or newer instructions.
	if (block.includes(MARKERS.start, 1)) return block;
	const version = block.match(/<!-- backlog\.md-instructions-version: (\d+\.\d+\.\d+) -->/)?.[1];
	if (!version && block.includes("backlog.md-instructions-version")) return block;
	if (version && Bun.semver.order(version, CLI_AGENT_NUDGE_VERSION) >= 0) {
		// Native 2.0.0 and 2.0.1 builds rendered the template as HTML under the same version.
		// Only replace that exact generated block, including its markers, to preserve team edits.
		if (version !== "2.0.0" || !block.includes("<h2>")) return block;
		const html = managedAgentInstructions.replace(CLI_AGENT_NUDGE, Bun.markdown.html(CLI_AGENT_NUDGE).trim());
		if (block !== withLineEndingsOf(block, html) + lineBreak) return block;
	}
	return currentBlockReplacing(block, lineBreak);
}

/** Convert the old MCP section in place unless a CLI section already covers it. */
function refreshExistingBlocks(content: string): string {
	let hasCliBlock = content.match(managedBlockPattern) !== null;
	const refreshed = content.replace(managedBlockPattern, refreshManagedBlock);
	return refreshed.replace(wholeBlockPattern(RETIRED_MCP_MARKERS), (block: string, lineBreak = "") => {
		if (block.includes(RETIRED_MCP_MARKERS.start, 1)) return block;
		if (hasCliBlock) return "";
		hasCliBlock = true;
		return currentBlockReplacing(block, lineBreak);
	});
}

/** Only offer installation where a section is missing. Claude Code uses CLAUDE.md when present. */
export function resolveInitAgentInstructionFiles(projectRoot: string): AgentInstructionFile[] {
	return instructionFiles.filter((name) => {
		const path = join(projectRoot, name);
		if (!existsSync(path)) return name === "AGENTS.md";
		try {
			return !hasBacklogGuidelines(readFileSync(path, "utf8"));
		} catch {
			// Don't offer to install into an unreadable file. Refresh checks both files and reports errors.
			return false;
		}
	});
}

function updateInstructionFile(filePath: string, install: boolean): AgentInstructionWriteAction | undefined {
	const newSection = `\n${managedAgentInstructions}\n`;
	if (!existsSync(filePath)) {
		if (!install) return;
		writeFileSync(filePath, newSection, { flag: "wx" });
		return "created";
	}

	const content = readFileSync(filePath, "utf8");
	if (!hasBacklogGuidelines(content)) {
		if (!install) return;
		const separator = content && !content.endsWith("\n") ? "\n" : "";
		appendFileSync(filePath, withLineEndingsOf(content, separator + newSection));
		return "updated";
	}

	const updated = refreshExistingBlocks(content);
	if (updated === content) return "unchanged";
	writeFileSync(filePath, updated);
	return "updated";
}

/** Only CLI init can supply installation targets. All other callers refresh existing sections only. */
export function refreshAgentInstructions(
	projectRoot: string,
	installIn: AgentInstructionFile[] = [],
): AgentInstructionWriteResult[] {
	const results: AgentInstructionWriteResult[] = [];
	for (const fileName of instructionFiles) {
		const filePath = join(projectRoot, fileName);
		const install = installIn.includes(fileName);
		try {
			const action = updateInstructionFile(filePath, install);
			if (action) results.push({ action, fileName, filePath });
		} catch (error) {
			// A broken instruction file must not block a data upgrade or the UI.
			if (install) throw error;
			console.warn(`Could not refresh ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	return results;
}

/** Init can also commit its changes when the project's auto-commit setting is on. */
export async function addAgentInstructions(
	projectRoot: string,
	git?: GitOperations,
	installIn: AgentInstructionFile[] = resolveInitAgentInstructionFiles(projectRoot),
	autoCommit = false,
): Promise<AgentInstructionWriteResult[]> {
	const results = refreshAgentInstructions(projectRoot, installIn);
	const paths = results.filter(({ action }) => action !== "unchanged").map(({ filePath }) => filePath);
	if (git && paths.length > 0 && autoCommit) {
		await git.addFiles(paths);
		await git.commitFiles("Add AI agent instructions", paths);
	}
	return results;
}

export function formatAgentInstructionResults(results: AgentInstructionWriteResult[]): string {
	const labels: Array<[AgentInstructionWriteResult["action"], string]> = [
		["created", "Created"],
		["updated", "Updated"],
		["unchanged", "Unchanged"],
	];

	return labels
		.map(([action, label]) => {
			const fileNames = results.filter((result) => result.action === action).map((result) => result.fileName);
			return fileNames.length > 0 ? `${label}: ${fileNames.join(", ")}` : null;
		})
		.filter((line): line is string => line !== null)
		.join("\n");
}
