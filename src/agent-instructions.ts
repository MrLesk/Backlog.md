/**
 * The managed Backlog block in agent instruction files. This file alone knows its markers, the 1.x MCP markers it
 * replaces, which files hold the block, and how a block is found, written and refreshed. The first 2.0
 * instruction block in AGENTS.md also records a completed project upgrade.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { GitOperations } from "./git/operations.ts";
import { CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "./guidelines/index.ts";

/** The files `backlog init` writes the Backlog block into (see `resolveInitAgentInstructionFiles`). */
export type AgentInstructionFile = "AGENTS.md" | "CLAUDE.md";

/**
 * Backlog.md 1.x could also write its block into these files. Every moment that refreshes the block in AGENTS.md and
 * CLAUDE.md refreshes these files too, `backlog init` included, and always with the refresh's rules:
 * - a missing file is not created, and a file without a block gets none;
 * - a file that cannot be read or written is a warning, never an error;
 * - `backlog init` never commits them, because people often keep these files out of git or link them from elsewhere.
 * This list is the only place to add such a file.
 */
const UPDATE_ONLY_INSTRUCTION_FILES = ["GEMINI.md", ".github/copilot-instructions.md"];

export type AgentInstructionWriteAction = "created" | "updated" | "unchanged";

export interface AgentInstructionWriteResult {
	action: AgentInstructionWriteAction;
	/** The file's path relative to the project root, as the init summary names it. */
	fileName: string;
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

function instructionVersion(block: string): string | undefined {
	return block.match(/<!-- backlog\.md-instructions-version: (\d+\.\d+\.\d+) -->/)?.[1];
}

function refreshManagedBlock(block: string, lineBreak = ""): string {
	if (block.includes(MARKERS.start, 1)) return block;
	// Older installations may predate the version marker. Leave malformed markers alone.
	const version = instructionVersion(block);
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

/** A 1.x MCP installation can have no block at all. Only a managed 2.x or newer block
 * proves that the project has already crossed the 2.0 data boundary. */
export async function planV1InstructionUpgrade(projectRoot: string) {
	const path = join(projectRoot, "AGENTS.md");
	let before: string | undefined;
	try {
		before = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	const content = before ?? "";
	for (const block of content.match(managedBlockPattern) ?? []) {
		const version = instructionVersion(block);
		if (version && Bun.semver.order(version, "2.0.0") >= 0) return;
	}
	const refreshed = replaceRetiredMcpBlocks(content).replace(managedBlockPattern, refreshManagedBlock);
	const after = hasBacklogGuidelines(refreshed)
		? refreshed
		: mergeGuidelineBlock(content, `\n${managedAgentInstructions}\n`);
	return { path, before, after };
}

/**
 * Replaces 1.x MCP blocks and older or unversioned Backlog sections in one file (see `replaceRetiredMcpBlocks`
 * and `refreshManagedBlock`), and returns whether the file changed. It only updates blocks that exist: it never
 * adds a block, and a missing file stays missing. Any other read or write error is thrown.
 */
async function refreshBlocksInFile(filePath: string): Promise<boolean> {
	let content: string;
	try {
		content = await readFile(filePath, "utf8");
	} catch (error) {
		// ENOTDIR: a folder on the path is a file, as when `.github` is a file, so this file cannot exist either.
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || code === "ENOTDIR") return false;
		throw error;
	}
	const refreshed = replaceRetiredMcpBlocks(content).replace(managedBlockPattern, refreshManagedBlock);
	if (refreshed === content) return false;
	await writeFile(filePath, refreshed);
	return true;
}

export interface AgentInstructionRefreshResult {
	/** Absolute paths of the files whose older Backlog section or 1.x MCP block was replaced. */
	updated: string[];
	/** Files that exist but could not be read or written, with the error message. */
	failed: Array<{ filePath: string; reason: string }>;
}

/** The warning for a file the refresh could not update. Every moment that refreshes prints its failures with it. */
export function refreshFailureWarning(shownPath: string, reason: string): string {
	return `Could not update Backlog instructions in ${shownPath}: ${reason}`;
}

/**
 * Refreshes the blocks in the files `fileNames` of `projectRoot` (see `refreshBlocksInFile`). A file that cannot be
 * read or written goes to `failed` and the other files are still refreshed.
 */
async function refreshFiles(projectRoot: string, fileNames: string[]): Promise<AgentInstructionRefreshResult> {
	const result: AgentInstructionRefreshResult = { updated: [], failed: [] };
	for (const name of fileNames) {
		const filePath = join(projectRoot, name);
		try {
			if (await refreshBlocksInFile(filePath)) result.updated.push(filePath);
		} catch (error) {
			result.failed.push({ filePath, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	return result;
}

/**
 * Refreshes the blocks in every instruction file of `projectRoot`: the files `backlog init` writes and the
 * update-only files. Only init and the one-time 1.x upgrade can add a missing section.
 * Prints nothing; the caller reports the result.
 */
export async function refreshAgentInstructions(projectRoot: string): Promise<AgentInstructionRefreshResult> {
	return refreshFiles(projectRoot, [
		...resolveInitAgentInstructionFiles(projectRoot),
		...UPDATE_ONLY_INSTRUCTION_FILES,
	]);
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
 * - Whole Backlog blocks, by the refresh's own-line rule, become one current block in place. So init never cuts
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

/**
 * `backlog init`'s instruction step, shared by the CLI and the web setup screen. Writes the current block into
 * `files`, creating AGENTS.md when it is missing (see `mergeGuidelineBlock`), and with `autoCommit` commits the
 * ones it changed. Then it refreshes the update-only files as a UI start does: they are never committed, and a
 * file it cannot update is printed as a warning (see UPDATE_ONLY_INSTRUCTION_FILES).
 * Returns one result per file in `files`, plus one per update-only file it changed.
 */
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

	// After the commit, so the update-only files are never part of it.
	const updateOnly = await refreshFiles(projectRoot, UPDATE_ONLY_INSTRUCTION_FILES);
	for (const filePath of updateOnly.updated) {
		results.push({ action: "updated", fileName: relative(projectRoot, filePath), filePath });
	}
	for (const { filePath, reason } of updateOnly.failed) {
		console.warn(refreshFailureWarning(relative(projectRoot, filePath), reason));
	}

	return results;
}
