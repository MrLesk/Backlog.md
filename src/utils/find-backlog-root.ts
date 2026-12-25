import { existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { FileSystem } from "../file-system/operations.ts";
import { resolveBacklogDirectory } from "./backlog-directory.ts";

export const BACKLOG_FORCE_PROJECT_ROOT_ENV = "BACKLOG_FORCE_PROJECT_ROOT";

async function fileExists(path: string): Promise<boolean> {
	try {
		const s = await stat(path);
		return s.isFile();
	} catch {
		return false;
	}
}

export type BacklogContext = { kind: "project"; root: string } | { kind: "workspace"; root: string; file: string };

type PrepareProject = (root: string) => Promise<void>;

/** A project or workspace owns its descendants; projects configured in config.yml enter workspace mode. */
async function backlogContextAt(directory: string, prepare?: PrepareProject): Promise<BacklogContext | null> {
	const resolution = resolveBacklogDirectory(directory);
	if (resolution.configPath) {
		// During a 1.x upgrade several commands may be waiting for the same project.
		// Read `projects` only after that wait, when it can no longer mean task categories.
		await prepare?.(directory);
		const config = await new FileSystem(directory).loadConfig({ useCache: false });
		if (config?.projects?.length && process.env[BACKLOG_FORCE_PROJECT_ROOT_ENV] !== "1") {
			return { kind: "workspace", root: directory, file: resolution.configPath };
		}
		return { kind: "project", root: directory };
	}
	if (await fileExists(join(directory, "backlog.json"))) {
		return { kind: "project", root: directory };
	}
	return null;
}

export async function findBacklogContext(startDir: string, prepare?: PrepareProject): Promise<BacklogContext | null> {
	const home = resolve(homedir());
	let current = resolve(startDir);
	while (true) {
		const context = await backlogContextAt(current, prepare);
		if (context) return context;
		// Stop at an uninitialized Git repository or submodule boundary so foreign repos never leak into parent superprojects.
		if (existsSync(join(current, ".git"))) return null;
		const parent = dirname(current);
		if (current === parent || parent === home) break;
		current = parent;
	}

	if (process.env.GIT_WORK_TREE) {
		try {
			const result = await $`git rev-parse --show-toplevel`.cwd(startDir).quiet();
			const root = result.stdout.toString().trim();
			if (root) return await backlogContextAt(root, prepare);
		} catch {
			// Ignore Git lookup errors outside worktrees.
		}
	}
	return null;
}

export async function findBacklogRoot(startDir: string): Promise<string | null> {
	const context = await findBacklogContext(startDir);
	return context?.kind === "project" ? context.root : null;
}

let cachedProjectRoot: string | null | undefined;

export async function getProjectRoot(startDir: string): Promise<string | null> {
	if (cachedProjectRoot !== undefined) {
		return cachedProjectRoot;
	}
	cachedProjectRoot = await findBacklogRoot(startDir);
	return cachedProjectRoot;
}

export function clearProjectRootCache(): void {
	cachedProjectRoot = undefined;
}
