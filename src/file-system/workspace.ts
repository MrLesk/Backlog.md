import { existsSync, statSync } from "node:fs";
import { mkdir, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES } from "../constants/index.ts";
import { withRepositoryReads } from "../git/record-reader.ts";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { FileSystem } from "./operations.ts";

const MAX_WORKSPACE_DEPTH = 16;

export interface WorkspaceAncestor {
	id: string;
	name: string;
}

export interface WorkspaceProject {
	id: string;
	path: string;
	relativePath?: string;
	treePath?: string;
	name?: string;
	parentId?: string;
	domainName?: string;
	ancestors?: WorkspaceAncestor[];
	children?: string[];
	isSuperproject?: boolean;
	hasOwnRecords?: boolean;
	hasGroma?: boolean;
	error?: string;
}

async function directoryIdentity(path: string): Promise<string> {
	try {
		const directory = await stat(path, { bigint: true });
		if (!directory.isDirectory()) throw new Error(`Not a project directory: ${path}`);
		return `${directory.dev}:${directory.ino}`;
	} catch (error) {
		const parent = dirname(path);
		if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === path) throw error;
		return `${await directoryIdentity(parent)}/${basename(path)}`;
	}
}

function slugifyProjectId(raw: string): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^[-_]+|[-_]+$/g, "");
	return cleaned || "project";
}

function formatRelativePath(fromRoot: string, targetPath: string): string {
	const rel = relative(fromRoot, targetPath).replace(/\\/g, "/");
	if (!rel) return ".";
	return rel.startsWith(".") ? rel : `./${rel}`;
}

function detectGromaBundle(projectDir: string): boolean {
	return (
		existsSync(join(projectDir, "groma", "config.json")) ||
		existsSync(join(projectDir, "groma", "index.md")) ||
		existsSync(join(projectDir, ".groma", "config.json")) ||
		existsSync(join(projectDir, ".groma", "index.md"))
	);
}

function detectOwnBacklogRecords(backlogDir: string | null): boolean {
	if (!backlogDir || !existsSync(backlogDir)) return false;
	for (const folder of [
		DEFAULT_DIRECTORIES.TASKS,
		DEFAULT_DIRECTORIES.DOCS,
		DEFAULT_DIRECTORIES.DECISIONS,
		DEFAULT_DIRECTORIES.DRAFTS,
	]) {
		if (existsSync(join(backlogDir, folder))) return true;
	}
	return false;
}

/** Accept either a workspace root directory or its config file path (`backlog/config.yml` or `backlog.config.yml`). */
export function resolveSuperprojectRoot(rootOrConfigPath: string): string {
	const resolved = resolve(rootOrConfigPath);
	try {
		if (statSync(resolved).isDirectory()) return resolved;
	} catch {
		// Fall through when pointing at an uncreated or file path.
	}
	const parent = dirname(resolved);
	if (resolveBacklogDirectory(parent).configPath === resolved) {
		return parent;
	}
	const grandparent = dirname(parent);
	if (resolveBacklogDirectory(grandparent).configPath === resolved) {
		return grandparent;
	}
	return parent;
}

async function resolveProjectTreeForPaths(rootDir: string, topLevelPaths: string[]): Promise<WorkspaceProject[]> {
	if (!topLevelPaths.length) return [];

	const rootResolution = resolveBacklogDirectory(rootDir);
	const rootReal = await realpath(rootDir).catch(() => rootDir);
	const rootDataDir = rootResolution.backlogPath ?? join(rootReal, DEFAULT_DIRECTORIES.BACKLOG);
	const rootIdentity = await directoryIdentity(rootDataDir);

	const results: WorkspaceProject[] = [];
	const usedIds = new Map<string, string>();
	const usedNames = new Map<string, string>();
	const mountedAcrossBranches = new Map<string, WorkspaceProject>();

	const visitProjects = async (
		parentDir: string,
		projectPaths: string[],
		parentEntry: WorkspaceProject | null,
		ancestorIdentities: Set<string>,
		depth: number,
	): Promise<void> => {
		if (depth > MAX_WORKSPACE_DEPTH) return;
		const siblingsByIdentity = new Map<string, WorkspaceProject>();

		for (const rawRelPath of projectPaths) {
			const candidatePath = resolve(parentDir, rawRelPath);
			const id = slugifyProjectId(basename(candidatePath));
			const treePath = parentEntry?.treePath ? `${parentEntry.treePath}/${id}` : id;
			const parentAncestors = parentEntry
				? [...(parentEntry.ancestors ?? []), { id: parentEntry.id, name: parentEntry.name ?? parentEntry.id }]
				: undefined;
			const entry: WorkspaceProject = {
				id,
				path: candidatePath,
				relativePath: formatRelativePath(rootReal, candidatePath),
				treePath,
				...(parentEntry
					? {
							parentId: parentEntry.id,
							domainName: parentEntry.name ?? parentEntry.id,
							ancestors: parentAncestors,
						}
					: {}),
			};

			let realTarget: string;
			try {
				realTarget = await realpath(candidatePath);
				const targetStat = await stat(realTarget);
				if (!targetStat.isDirectory()) {
					entry.error = `Not a project directory: ${candidatePath}`;
					results.push(entry);
					parentEntry?.children?.push(id);
					continue;
				}
				entry.path = realTarget;
				entry.relativePath = formatRelativePath(rootReal, realTarget);
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			const resolution = resolveBacklogDirectory(realTarget);
			const dataDir = resolution.backlogPath ?? realTarget;
			const identity = await directoryIdentity(dataDir);

			if (identity === rootIdentity || ancestorIdentities.has(identity)) {
				entry.error = `Workspace project cycle or storage overlap with "${identity === rootIdentity ? "." : (parentEntry?.id ?? "ancestor")}".`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			const duplicateSibling = siblingsByIdentity.get(identity);
			if (duplicateSibling) {
				duplicateSibling.error ??= `Same project data directory as "${id}".`;
				entry.error = `Same project data directory as "${duplicateSibling.id}".`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}
			siblingsByIdentity.set(identity, entry);

			// Deduplicate diamond mounts to the exact same physical project directory across branches.
			const existingMount = mountedAcrossBranches.get(identity);
			if (existingMount) {
				parentEntry?.children?.push(existingMount.id);
				continue;
			}

			const conflictingIdLocation = usedIds.get(id);
			if (conflictingIdLocation) {
				entry.error = `Duplicate project name "${id}" (already mounted at ${conflictingIdLocation}). Workspace project names must be unique.`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			entry.hasGroma = detectGromaBundle(realTarget);
			if (!resolution.configPath) {
				entry.error = `No Backlog project configuration at ${realTarget}.`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			let childConfig: Awaited<ReturnType<FileSystem["loadConfig"]>>;
			try {
				childConfig = await new FileSystem(realTarget).loadConfig({ useCache: false });
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			if (childConfig?.projectName) {
				entry.name = childConfig.projectName;
				const normalizedName = childConfig.projectName.trim().toLowerCase();
				const conflictingNameLocation = normalizedName ? usedNames.get(normalizedName) : undefined;
				if (conflictingNameLocation) {
					entry.error = `Duplicate project name "${childConfig.projectName}" (already used at ${conflictingNameLocation}). Workspace project names must be unique.`;
					results.push(entry);
					parentEntry?.children?.push(id);
					continue;
				}
				if (normalizedName) {
					usedNames.set(normalizedName, entry.relativePath ?? entry.path);
				}
			}

			usedIds.set(id, entry.relativePath ?? entry.path);
			entry.hasOwnRecords = detectOwnBacklogRecords(resolution.backlogPath);
			mountedAcrossBranches.set(identity, entry);
			results.push(entry);
			parentEntry?.children?.push(id);

			if (childConfig?.projects?.length) {
				entry.isSuperproject = true;
				entry.children = [];
				const nextAncestors = new Set(ancestorIdentities);
				nextAncestors.add(identity);
				await visitProjects(realTarget, childConfig.projects, entry, nextAncestors, depth + 1);
			}
		}
	};

	await visitProjects(rootReal, topLevelPaths, null, new Set([rootIdentity]), 1);
	return results;
}

/** Resolve all configured `projects` recursively from a workspace root or config file. */
export async function resolveSubprojectTree(rootOrConfigPath: string): Promise<WorkspaceProject[]> {
	const rootDir = resolveSuperprojectRoot(rootOrConfigPath);
	const rootResolution = resolveBacklogDirectory(rootDir);
	if (!rootResolution.configPath) {
		throw new Error(`No Backlog configuration found at ${rootDir}.`);
	}
	const rootFs = new FileSystem(rootDir);
	const rootConfig = await rootFs.loadConfig({ useCache: false });
	if (!rootConfig?.projects?.length) {
		return [];
	}
	return await resolveProjectTreeForPaths(rootDir, rootConfig.projects);
}

/** Keep configuration order and limit simultaneous project reads. */
export function mapWorkspaceProjects<T, R>(projects: readonly T[], read: (project: T) => Promise<R>): Promise<R[]> {
	return withRepositoryReads(async () => {
		const results: R[] = [];
		for (let first = 0; first < projects.length; first += 4) {
			results.push(...(await Promise.all(projects.slice(first, first + 4).map((project) => read(project)))));
		}
		return results;
	});
}

export async function readWorkspaceProjects(rootOrConfigPath: string): Promise<WorkspaceProject[]> {
	return await resolveSubprojectTree(rootOrConfigPath);
}

export async function workspaceRecordLocation(rootOrConfigPath: string): Promise<{
	root: string;
	recordsDirectory: string;
	projects: WorkspaceProject[];
}> {
	const root = resolveSuperprojectRoot(rootOrConfigPath);
	const resolution = resolveBacklogDirectory(root);
	const projects = await resolveSubprojectTree(root);
	return {
		root,
		recordsDirectory: resolution.backlogDir ?? DEFAULT_DIRECTORIES.BACKLOG,
		projects,
	};
}

export async function addConfiguredSubprojects(rootDir: string, rawPaths: string[]): Promise<string[]> {
	const resolution = resolveBacklogDirectory(rootDir);
	const fs = new FileSystem(rootDir);
	const existing = await fs.loadConfig({ useCache: false });
	const previousPaths = [...(existing?.projects ?? [])];
	const current = [...previousPaths];
	const seen = new Set(current.map((entry) => entry.replace(/^\.\//, "")));
	const newlyAddedCanonicals = new Set<string>();

	for (const raw of rawPaths) {
		const target = resolve(rootDir, raw);
		const targetStat = await stat(target).catch(() => null);
		if (!targetStat?.isDirectory()) {
			throw new Error(`Project directory not found: ${raw}`);
		}
		if (resolve(target) === resolve(rootDir)) {
			throw new Error("Cannot mount the current workspace into itself.");
		}
		const rel = formatRelativePath(rootDir, target);
		const canonical = rel.replace(/^\.\//, "");
		if (!seen.has(canonical)) {
			seen.add(canonical);
			newlyAddedCanonicals.add(canonical);
			current.push(rel);
		}
	}

	const baselineErrors = new Set(
		(await resolveProjectTreeForPaths(rootDir, previousPaths))
			.filter((entry) => Boolean(entry.error))
			.map((entry) => `${entry.relativePath}:${entry.error}`),
	);
	const preview = await resolveProjectTreeForPaths(rootDir, current);
	for (const item of preview) {
		if (!item.error) continue;
		const sig = `${item.relativePath}:${item.error}`;
		if (baselineErrors.has(sig)) continue;
		if (item.error.startsWith("Duplicate project name") || item.error.startsWith("Same project data directory")) {
			throw new Error(`Cannot add project "${item.relativePath ?? item.id}": ${item.error}`);
		}
		const relCanonical = (item.relativePath ?? "").replace(/^\.\//, "");
		if (newlyAddedCanonicals.has(relCanonical) && item.error.includes("cycle or storage overlap")) {
			throw new Error(`Cannot add project "${item.relativePath ?? item.id}": ${item.error}`);
		}
	}

	if (existing) {
		await fs.saveConfig({ ...existing, projects: current });
		return current;
	}

	const backlogDir = join(rootDir, DEFAULT_DIRECTORIES.BACKLOG);
	await mkdir(backlogDir, { recursive: true });
	const lines = [
		`project_name: ${JSON.stringify(basename(rootDir))}`,
		"projects:",
		...current.map((item) => `  - ${JSON.stringify(item)}`),
		"",
	];
	const configPath = resolution.configPath ?? join(backlogDir, DEFAULT_FILES.CONFIG);
	await writeFile(configPath, lines.join("\n"), "utf8");
	return current;
}

export function normalizeSubprojectSelector(selector: string): string {
	const trimmed = selector.trim().replace(/\\/g, "/");
	return trimmed.replace(/\/+$/g, "").replace(/^\.\//, "");
}

export async function removeConfiguredSubproject(rootDir: string, selector: string): Promise<string[]> {
	const fs = new FileSystem(rootDir);
	const existing = await fs.loadConfig({ useCache: false });
	if (!existing?.projects?.length) {
		throw new Error("No projects are configured in this workspace.");
	}
	const normalizedSelector = normalizeSubprojectSelector(selector);
	const next = existing.projects.filter((entry) => {
		const canonical = entry.replace(/^\.\//, "");
		return (
			canonical !== normalizedSelector && slugifyProjectId(basename(canonical)) !== normalizedSelector.toLowerCase()
		);
	});
	if (next.length === existing.projects.length) {
		throw new Error(`Project "${selector}" is not configured in ${fs.configFilePath}.`);
	}
	await fs.saveConfig({ ...existing, projects: next.length > 0 ? next : undefined });
	return next;
}
