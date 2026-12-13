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

function hasBacklogGuidelines(content: string): boolean {
	return content.includes(MARKERS.start);
}

const managedAgentInstructions = `${MARKERS.start}
<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->
${CLI_AGENT_NUDGE}
${MARKERS.end}`;

const managedBlockPattern = new RegExp(`^${RegExp.escape(MARKERS.start)}$.*?^${RegExp.escape(MARKERS.end)}$`, "gms");

function refreshManagedBlock(block: string): string {
	if (block.includes(MARKERS.start, 1)) return block;
	// Older installations may predate the version marker. Leave malformed markers alone.
	const version = block.match(/<!-- backlog\.md-instructions-version: (\d+\.\d+\.\d+) -->/)?.[1];
	if (!version && block.includes("backlog.md-instructions-version")) return block;
	if (version && Bun.semver.order(version, CLI_AGENT_NUDGE_VERSION) >= 0) return block;
	return block.includes("\r\n") ? managedAgentInstructions.replaceAll("\n", "\r\n") : managedAgentInstructions;
}

/** Startup only updates existing registrations. Only init can add a block or create a file. */
export async function refreshAgentInstructions(projectRoot: string): Promise<void> {
	for (const name of resolveInitAgentInstructionFiles(projectRoot)) {
		const file = join(projectRoot, name);
		try {
			const content = await readFile(file, "utf8");
			const updated = content.replace(managedBlockPattern, refreshManagedBlock);
			if (updated !== content) await writeFile(file, updated);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
				console.warn(`Could not refresh Backlog instructions in ${file}:`, error);
			}
		}
	}
}

function stripGuidelineSection(content: string): { content: string; removed: boolean; firstIndex?: number } {
	const { start, end } = MARKERS;
	let removed = false;
	let result = content;
	let firstIndex: number | undefined;

	while (true) {
		const startIndex = result.indexOf(start);
		if (startIndex === -1) {
			break;
		}

		const endIndex = result.indexOf(end, startIndex);
		if (endIndex === -1) {
			break;
		}

		let removalStart = startIndex;
		while (removalStart > 0 && (result[removalStart - 1] === " " || result[removalStart - 1] === "\t")) {
			removalStart -= 1;
		}
		if (removalStart > 0 && result[removalStart - 1] === "\n") {
			removalStart -= 1;
			if (removalStart > 0 && result[removalStart - 1] === "\r") {
				removalStart -= 1;
			}
		} else if (removalStart > 0 && result[removalStart - 1] === "\r") {
			removalStart -= 1;
		}

		let removalEnd = endIndex + end.length;
		if (removalEnd < result.length && result[removalEnd] === "\r") {
			removalEnd += 1;
		}
		if (removalEnd < result.length && result[removalEnd] === "\n") {
			removalEnd += 1;
		}

		if (firstIndex === undefined) {
			firstIndex = removalStart;
		}
		result = result.slice(0, removalStart) + result.slice(removalEnd);
		removed = true;
	}

	return { content: result, removed, firstIndex };
}

/**
 * Resolves which agent instruction files Backlog.md manages in `projectRoot`:
 * - Always writes or updates `AGENTS.md` (creating it if absent).
 * - When `CLAUDE.md` exists, also updates `CLAUDE.md` because Claude Code prioritizes `CLAUDE.md` over `AGENTS.md`.
 */
export function resolveInitAgentInstructionFiles(projectRoot: string): AgentInstructionFile[] {
	return existsSync(join(projectRoot, "CLAUDE.md")) ? ["AGENTS.md", "CLAUDE.md"] : ["AGENTS.md"];
}

function mergeGuidelineBlock(existingRaw: string, wrappedBlock: string): string | null {
	const stripped = stripGuidelineSection(existingRaw);
	if (stripped.removed) {
		const insertAt = stripped.firstIndex ?? stripped.content.length;
		const before = stripped.content.slice(0, insertAt);
		const after = stripped.content.slice(insertAt);
		const updated = `${before}${wrappedBlock}${after}`;
		return updated === existingRaw ? null : updated;
	}
	if (hasBacklogGuidelines(existingRaw)) {
		return null;
	}
	const prefix = existingRaw && !existingRaw.endsWith("\n") ? `${existingRaw}\n` : existingRaw;
	return `${prefix}${wrappedBlock}`;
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
