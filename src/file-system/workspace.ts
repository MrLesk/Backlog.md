import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parse } from "yaml";

export const DEFAULT_WORKSPACE_FILE = "backlog-workspace.yml";

export interface WorkspaceProject {
	id: string;
	path: string;
	name?: string;
	error?: string;
}

/** Read the explicit project roots once, before opening any Core. Two aliases must never select the same checkout. */
export async function readWorkspaceProjects(filePath: string): Promise<WorkspaceProject[]> {
	const contents = await readFile(filePath, "utf8");
	let document: unknown;
	try {
		document = parse(contents, { mapAsMap: true });
	} catch (error) {
		throw new Error(`Invalid workspace file ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
	}
	const entries: unknown = document instanceof Map ? document.get("projects") : undefined;
	if (!(entries instanceof Map)) {
		throw new Error(`Invalid workspace file ${filePath}: expected a projects mapping with one key per project.`);
	}

	const projects: WorkspaceProject[] = [];
	const roots = new Map<string, WorkspaceProject>();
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

		try {
			project.path = await realpath(project.path);
			if (!(await stat(project.path)).isDirectory()) {
				project.error = "The project path is not a directory.";
				continue;
			}
		} catch (error) {
			project.error = error instanceof Error ? error.message : String(error);
			continue;
		}

		const first = roots.get(project.path);
		if (first) {
			first.error ??= `Same project directory as "${id}".`;
			project.error = `Same project directory as "${first.id}".`;
		} else {
			roots.set(project.path, project);
		}
	}
	return projects;
}
