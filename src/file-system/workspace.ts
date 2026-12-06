import { readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { parse } from "yaml";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";

export const DEFAULT_WORKSPACE_FILE = "backlog-workspace.yml";

export interface WorkspaceProject {
	id: string;
	path: string;
	name?: string;
	error?: string;
}

/** A new project can already have a configuration while its data folder has yet to be created. */
async function directoryIdentity(path: string): Promise<string> {
	try {
		const directory = await stat(path, { bigint: true });
		if (!directory.isDirectory()) throw new Error(`Not a project directory: ${path}`);
		// On a case-insensitive volume realpath can preserve two spellings of the same directory.
		return `${directory.dev}:${directory.ino}`;
	} catch (error) {
		const parent = dirname(path);
		if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === path) throw error;
		// Anchor the missing part at its existing parent, including when that parent is a symlink.
		return `${await directoryIdentity(parent)}/${basename(path)}`;
	}
}

/** Read the explicit project roots once, before opening any Core. Two aliases must never select the same checkout. */
export async function readWorkspaceProjects(filePath: string): Promise<WorkspaceProject[]> {
	const contents = await readFile(filePath, "utf8");
	let document: unknown;
	try {
		// The workspace has only text keys and values. Keep plain keys like 123 and true as written.
		document = parse(contents, { mapAsMap: true, schema: "failsafe" });
	} catch (error) {
		throw new Error(`Invalid workspace file ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
	}
	const entries: unknown = document instanceof Map ? document.get("projects") : undefined;
	if (!(entries instanceof Map)) {
		throw new Error(`Invalid workspace file ${filePath}: expected a projects mapping with one key per project.`);
	}

	const projects: WorkspaceProject[] = [];
	const projectDirectories = new Map<string, WorkspaceProject>();
	for (const [id, entry] of entries) {
		if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
			throw new Error(
				`Invalid workspace file ${filePath}: project keys must start with a letter or digit and contain only letters, digits, underscores or hyphens.`,
			);
		}
		const path: unknown = entry instanceof Map ? entry.get("path") : undefined;
		const name: unknown = entry instanceof Map ? entry.get("name") : undefined;
		if (typeof path !== "string" || !path.trim()) {
			throw new Error(`Invalid workspace file ${filePath}: project "${id}" needs a path.`);
		}
		if (name !== undefined && (typeof name !== "string" || !name.trim())) {
			throw new Error(`Invalid workspace file ${filePath}: the name for project "${id}" must be a non-empty string.`);
		}
		const project: WorkspaceProject = { id, path: resolve(dirname(filePath), path) };
		if (typeof name === "string") project.name = name;
		projects.push(project);

		let identity: string;
		try {
			project.path = await realpath(project.path);
			// Two different checkout roots may configure the same Backlog folder. That is one set of records.
			const dataDirectory = resolveBacklogDirectory(project.path).backlogPath ?? project.path;
			identity = await directoryIdentity(dataDirectory);
		} catch (error) {
			project.error = error instanceof Error ? error.message : String(error);
			continue;
		}

		const first = projectDirectories.get(identity);
		if (first) {
			first.error ??= `Same project data directory as "${id}".`;
			project.error = `Same project data directory as "${first.id}".`;
		} else {
			projectDirectories.set(identity, project);
		}
	}
	return projects;
}
