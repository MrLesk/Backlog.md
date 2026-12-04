import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { workspaceFileAt } from "../file-system/workspace-location.ts";
import { resolveBacklogDirectory } from "./backlog-directory.ts";

/**
 * Check if a file exists
 */
async function fileExists(path: string): Promise<boolean> {
	try {
		const s = await stat(path);
		return s.isFile();
	} catch {
		return false;
	}
}

export type BacklogContext = { kind: "project"; root: string } | { kind: "workspace"; file: string };

/** A project owns its descendants, even when a workspace in a parent folder lists it. */
export async function backlogContextAt(directory: string): Promise<BacklogContext | null> {
	if (resolveBacklogDirectory(directory).configPath || (await fileExists(join(directory, "backlog.json")))) {
		return { kind: "project", root: directory };
	}
	const file = workspaceFileAt(directory);
	return file ? { kind: "workspace", file } : null;
}

export async function findBacklogContext(startDir: string, workspaceFile?: string): Promise<BacklogContext | null> {
	if (workspaceFile !== undefined) return { kind: "workspace", file: resolve(startDir, workspaceFile) };
	let current = startDir;
	while (true) {
		const context = await backlogContextAt(current);
		if (context) return context;
		const parent = dirname(current);
		if (current === parent) break;
		current = parent;
	}

	// Git may point at a work tree outside the directory ancestry (for example with GIT_WORK_TREE).
	try {
		const result = await $`git rev-parse --show-toplevel`.cwd(startDir).quiet();
		const root = result.stdout.toString().trim();
		if (root) return await backlogContextAt(root);
	} catch {
		// A Backlog directory does not require Git.
	}
	return null;
}

export async function findBacklogRoot(startDir: string): Promise<string | null> {
	const context = await findBacklogContext(startDir);
	return context?.kind === "project" ? context.root : null;
}

// Cache for the project root within a single CLI execution
let cachedProjectRoot: string | null | undefined;

/**
 * Gets the Backlog.md project root, with caching for performance.
 * Call clearProjectRootCache() to reset the cache if needed.
 */
export async function getProjectRoot(startDir: string): Promise<string | null> {
	if (cachedProjectRoot !== undefined) {
		return cachedProjectRoot;
	}

	cachedProjectRoot = await findBacklogRoot(startDir);
	return cachedProjectRoot;
}

/**
 * Clears the cached project root. Useful for testing.
 */
export function clearProjectRootCache(): void {
	cachedProjectRoot = undefined;
}
