import { readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { parse } from "yaml";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import {
	hasAutomaticProjectDirectory,
	normalizeProjectBacklogDirectory,
	resolveBacklogDirectory,
} from "../utils/backlog-directory.ts";
import { isWithin } from "../utils/path-within.ts";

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
export async function readWorkspaceFile(
	filePath: string,
): Promise<{ projects: WorkspaceProject[]; recordsDirectory: string }> {
	const contents = await readFile(filePath, "utf8");
	let document: unknown;
	try {
		// The workspace has only text keys and values. Keep plain keys like 123 and true as written.
		document = parse(contents, { mapAsMap: true, schema: "failsafe" });
	} catch (error) {
		throw new Error(`Invalid workspace file ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
	}
	if (!(document instanceof Map) || !(document.get("projects") instanceof Map)) {
		throw new Error(`Invalid workspace file ${filePath}: expected a projects mapping with one key per project.`);
	}

	const entries: Map<unknown, unknown> = document.get("projects");
	const configuredDirectory = document.get("backlog_directory");
	const recordsDirectory =
		configuredDirectory === undefined
			? DEFAULT_DIRECTORIES.BACKLOG
			: typeof configuredDirectory === "string" &&
				normalizeProjectBacklogDirectory(configuredDirectory.replace(/\\/g, "/"));
	if (!recordsDirectory)
		throw new Error(
			`Invalid workspace file ${filePath}: backlog_directory must be a folder relative to the workspace file.`,
		);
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
	return { projects, recordsDirectory };
}

export async function readWorkspaceProjects(filePath: string): Promise<WorkspaceProject[]> {
	return (await readWorkspaceFile(filePath)).projects;
}

/** Resolve existing ancestors too: the first save can create the configured records folder. */
async function canonicalFolder(path: string): Promise<string> {
	try {
		return await realpath(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT" || dirname(path) === path) throw error;
		return join(await canonicalFolder(dirname(path)), basename(path));
	}
}

const recordFolders = [
	"",
	DEFAULT_DIRECTORIES.DOCS,
	DEFAULT_DIRECTORIES.DECISIONS,
	DEFAULT_DIRECTORIES.ARCHIVE_DOCS,
	DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS,
];

/** A records folder can be a symlink even when the data root is a distinct ordinary directory. */
async function recordLocations(data: string) {
	return await Promise.all(
		recordFolders.map(async (folder) => {
			const path = await canonicalFolder(join(data, folder));
			return { path, identity: await directoryIdentity(path) };
		}),
	);
}

/** Workspace storage must never expose or accept writes to member records through another scope. */
export async function workspaceRecordLocation(file: string) {
	const { projects, recordsDirectory } = await readWorkspaceFile(file);
	const root = dirname(resolve(file));
	const workspace = await recordLocations(join(root, recordsDirectory));
	const roots = new Set([root, ...projects.map((project) => project.path)]);
	for (const projectRoot of roots) {
		const project = resolveBacklogDirectory(projectRoot);
		// Creating backlog/ or .backlog/ next to a root config with no explicit choice can bind the project to it.
		const dataFolders = hasAutomaticProjectDirectory(projectRoot)
			? [join(projectRoot, DEFAULT_DIRECTORIES.BACKLOG), join(projectRoot, DEFAULT_DIRECTORIES.HIDDEN_BACKLOG)]
			: project.configPath && project.backlogPath
				? [project.backlogPath]
				: [];
		for (const dataFolder of dataFolders) {
			const projectFolders = await recordLocations(dataFolder);
			for (const data of projectFolders) {
				if (
					workspace.some(
						(store) =>
							store.identity === data.identity || isWithin(data.path, store.path) || isWithin(store.path, data.path),
					)
				) {
					throw new Error(
						`Workspace records overlap project storage at ${data.path}. Set backlog_directory in ${file} to a separate folder.`,
					);
				}
			}
		}
	}
	return { root, recordsDirectory, projects };
}
