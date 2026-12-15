/**
 * The managed Backlog block in AGENTS.md and CLAUDE.md. This file alone knows its markers, the 1.x MCP markers it
 * replaces, and how a block is found, written and refreshed. Other code calls `addAgentInstructions` (backlog init)
 * or `refreshAgentInstructions` (a UI start and `backlog mcp`) and never matches markers itself.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { GitOperations } from "./git/operations.ts";
import { CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "./guidelines/index.ts";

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
	return content.includes(MARKERS.start);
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
	if (block.includes(MARKERS.start, 1)) return block;
	// Older installations may predate the version marker. Leave malformed markers alone.
	const version = block.match(/<!-- backlog\.md-instructions-version: (\d+\.\d+\.\d+) -->/)?.[1];
	if (!version && block.includes("backlog.md-instructions-version")) return block;
	if (version && Bun.semver.order(version, CLI_AGENT_NUDGE_VERSION) >= 0) return block;
	return currentBlockReplacing(block, lineBreak);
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
 * block, that block stays and the MCP block is removed. Both the refresh and init run this first.
 */
function replaceRetiredMcpBlocks(content: string): string {
	const fileHasBacklogBlock = content.match(managedBlockPattern) !== null;
	return keepOneCurrentBlock(content, RETIRED_MCP_MARKERS, fileHasBacklogBlock);
}

export interface AgentInstructionRefreshResult {
	/** Absolute paths of the files whose older Backlog section or 1.x MCP block was replaced. */
	updated: string[];
	/** Files that exist but could not be read or written, with the error message. */
	failed: Array<{ filePath: string; reason: string }>;
}

/**
 * Replaces 1.x MCP blocks and older or unversioned Backlog sections in the AGENTS.md and CLAUDE.md of
 * `projectRoot` (see `replaceRetiredMcpBlocks` and `refreshManagedBlock`). It only updates blocks that exist:
 * only `backlog init` adds a section or creates a file, so removing the section opts a file out until the
 * next `backlog init`.
 * Prints nothing; the caller reports the result.
 */
export async function refreshAgentInstructions(projectRoot: string): Promise<AgentInstructionRefreshResult> {
	const result: AgentInstructionRefreshResult = { updated: [], failed: [] };
	for (const name of resolveInitAgentInstructionFiles(projectRoot)) {
		const filePath = join(projectRoot, name);
		try {
			const content = await readFile(filePath, "utf8");
			const refreshed = replaceRetiredMcpBlocks(content).replace(managedBlockPattern, refreshManagedBlock);
			if (refreshed === content) continue;
			await writeFile(filePath, refreshed);
			result.updated.push(filePath);
		} catch (error) {
			// A missing AGENTS.md is not a failure: the refresh never creates one.
			if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
			result.failed.push({ filePath, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	return result;
}

/**
 * Resolves which agent instruction files Backlog.md manages in `projectRoot`:
 * - Always writes or updates `AGENTS.md` (creating it if absent).
 * - When `CLAUDE.md` exists, also updates `CLAUDE.md` because Claude Code prioritizes `CLAUDE.md` over `AGENTS.md`.
 */
export function resolveInitAgentInstructionFiles(projectRoot: string): AgentInstructionFile[] {
	return existsSync(join(projectRoot, "CLAUDE.md")) ? ["AGENTS.md", "CLAUDE.md"] : ["AGENTS.md"];
}

/**
 * Init's merge. Returns the new file text, or null when nothing changes.
 * - Whole Backlog blocks, by the refresh's own-line rule, become one current block in place. So init never cuts
 *   from a start marker quoted in prose.
 * - A start marker without a whole block (quoted in prose, or missing its end marker) leaves the file as it is.
 * - A file without any start marker gets the block appended.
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
			try {
				const existingRaw =
					process.platform === "win32" ? readFileSync(filePath, "utf-8") : await Bun.file(filePath).text();
				const merged = mergeGuidelineBlock(existingRaw, wrappedBlock);
				if (merged === null) {
					results.push({ action: "unchanged", fileName: name, filePath });
					continue;
				}
				finalContent = merged;
			} catch (error) {
				console.error(`Error reading existing file ${filePath}:`, error);
			}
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
