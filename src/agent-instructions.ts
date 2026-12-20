/** Only the CLI's explicit init command installs Backlog instructions. */
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { GitOperations } from "./git/operations.ts";
import { CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "./guidelines/index.ts";

/** The files `backlog init` writes the Backlog block into (see `resolveInitAgentInstructionFiles`). */
export type AgentInstructionFile = "AGENTS.md" | "CLAUDE.md";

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
	return new RegExp(`^${RegExp.escape(MARKERS.start)}$`, "m").test(content);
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

/**
 * Leaves at most one current Backlog block among the whole blocks with `markers`: the first becomes the current
 * block in place and later ones are removed. When `fileKeepsBacklogBlock` is true, the file already has the block
 * that stays, so every one is removed.
 */
function keepOneCurrentBlock(
	content: string,
	markers: { start: string; end: string },
	fileKeepsBacklogBlock: boolean,
): string {
	let blockKept = fileKeepsBacklogBlock;
	return content.replace(wholeBlockPattern(markers), (block: string, lineBreak = "") => {
		// A second start marker means the first one has no end marker of its own. Leave both alone.
		if (block.includes(markers.start, 1)) return block;
		if (blockKept) return "";
		blockKept = true;
		return currentBlockReplacing(block, lineBreak);
	});
}

/**
 * Turns a 1.x MCP block into the current Backlog block, in the same place. When the file already holds a Backlog
 * block, that block stays and the MCP block is removed.
 */
function replaceRetiredMcpBlocks(content: string): string {
	const fileHasBacklogBlock = content.match(managedBlockPattern) !== null;
	return keepOneCurrentBlock(content, RETIRED_MCP_MARKERS, fileHasBacklogBlock);
}

/**
 * The files `backlog init` writes the Backlog block into in `projectRoot`:
 * - Always `AGENTS.md`, created if absent.
 * - `CLAUDE.md` too when it exists, because Claude Code prioritizes `CLAUDE.md` over `AGENTS.md`.
 */
export function resolveInitAgentInstructionFiles(projectRoot: string): AgentInstructionFile[] {
	return existsSync(join(projectRoot, "CLAUDE.md")) ? ["AGENTS.md", "CLAUDE.md"] : ["AGENTS.md"];
}

/**
 * Init's merge. Returns the new file text, or null when nothing changes.
 * - Whole Backlog blocks with markers on their own lines become one current block in place. So init never cuts
 *   from a start marker quoted in prose.
 * - A start marker on its own line without a matching end leaves the file as it is.
 * - A file without a standalone start marker gets the block appended.
 */
function mergeGuidelineBlock(existingRaw: string, wrappedBlock: string): string | null {
	const existing = replaceRetiredMcpBlocks(existingRaw);
	let updated: string;
	if (hasBacklogGuidelines(existing)) {
		updated = keepOneCurrentBlock(existing, MARKERS, false);
	} else {
		const separator = existing && !existing.endsWith("\n") ? "\n" : "";
		updated = `${existing}${withLineEndingsOf(existing, `${separator}${wrappedBlock}`)}`;
	}
	return updated === existingRaw ? null : updated;
}

/** Merge the current block into each selected file and optionally commit only changed files. */
export async function addAgentInstructions(
	projectRoot: string,
	git?: GitOperations,
	files: AgentInstructionFile[] = resolveInitAgentInstructionFiles(projectRoot),
	autoCommit = false,
): Promise<AgentInstructionWriteResult[]> {
	const wrappedBlock = `\n${managedAgentInstructions}\n`;
	const paths: string[] = [];
	const results: AgentInstructionWriteResult[] = [];

	for (const name of files) {
		const filePath = join(projectRoot, name);
		const fileExists = existsSync(filePath);
		const action: AgentInstructionWriteAction = fileExists ? "updated" : "created";
		let finalContent = wrappedBlock;

		if (fileExists) {
			// Never overwrite project instructions if we cannot read them.
			const existing = await readFile(filePath, "utf8");
			const merged = mergeGuidelineBlock(existing, wrappedBlock);
			if (merged === null) {
				results.push({ action: "unchanged", fileName: name, filePath });
				continue;
			}
			finalContent = merged;
		}

		await mkdir(dirname(filePath), { recursive: true });
		await Bun.write(filePath, finalContent);
		paths.push(filePath);
		results.push({ action, fileName: name, filePath });
	}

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
