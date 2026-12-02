import { dirname, resolve } from "node:path";
import { readWorkspaceProjects, type WorkspaceProject } from "../file-system/workspace.ts";
import type { SearchFilters, SearchResultType, Task } from "../types/index.ts";
import { formatDuplicateTaskIdWarning } from "../utils/duplicate-detection.ts";
import type { Core } from "./backlog.ts";
import { findLocalDuplicateTaskIds } from "./duplicate-task-repair.ts";
import { loadSearchResultsWithReadiness, SearchIndex, type SearchResultWithReadiness } from "./search-service.ts";
import { readWorkspaceCheckout, type UnreadableWorkspaceProject } from "./workspace.ts";
import { openWorkspaceRecords } from "./workspace-records.ts";

export interface WorkspaceSearchOptions {
	query: string;
	/** The result types to return; every type when omitted. */
	types?: SearchResultType[];
	/** The most results to return from each project and from the workspace's own records. */
	limit?: number;
	/**
	 * Task filters, such as a status, applied in each project as `backlog search` applies them in one. The browser's
	 * search dialog sends them; `backlog workspace search` has no options for them.
	 */
	filters?: SearchFilters;
}

/**
 * The matches in one Backlog folder, a project's or the workspace's own, in the order `backlog search`
 * gives them for that working copy. Each document's `path` is relative to `docsDir`.
 */
export interface FolderMatches {
	results: SearchResultWithReadiness[];
	docsDir: string;
}

/** The documents and decisions owned by the workspace, stored next to the workspace file in `path`. */
export type WorkspaceRecordsSearch = { path: string } & (FolderMatches | { error: string });

/**
 * One project of the workspace file, named as `backlog workspace list` names it, with its configured statuses in
 * workflow order: the browser draws the status of each task result against them.
 */
export type WorkspaceProjectSearch =
	| ({ id: string; name: string; path: string; statuses: string[] } & FolderMatches)
	| UnreadableWorkspaceProject;

export interface WorkspaceSearch {
	workspace: WorkspaceRecordsSearch;
	/** Every project of the workspace file, in its order. Results are not ranked across projects. */
	projects: WorkspaceProjectSearch[];
}

/**
 * Searches every project of the workspace file and the documents and decisions of the workspace
 * itself. Each one is read as its files are on disk, without writing, creating folders, running Git
 * or reading other branches. A project that cannot be read, or whose task files claim one ID twice,
 * is returned with the reason instead of results.
 */
export async function searchWorkspace(
	workspaceFile: string,
	options: WorkspaceSearchOptions,
): Promise<WorkspaceSearch> {
	const projects = await readWorkspaceProjects(workspaceFile);
	const [workspace, projectSearches] = await Promise.all([
		searchWorkspaceRecords(workspaceFile, options),
		Promise.all(projects.map((project) => searchProject(project, options))),
	]);
	return { workspace, projects: projectSearches };
}

async function searchWorkspaceRecords(
	workspaceFile: string,
	options: WorkspaceSearchOptions,
): Promise<WorkspaceRecordsSearch> {
	const path = dirname(resolve(workspaceFile));
	try {
		// A workspace owns documents and decisions, never tasks.
		return { path, ...(await searchFolder(await openWorkspaceRecords(workspaceFile), [], options)) };
	} catch (error) {
		return { path, error: error instanceof Error ? error.message : String(error) };
	}
}

async function searchProject(
	project: WorkspaceProject,
	options: WorkspaceSearchOptions,
): Promise<WorkspaceProjectSearch> {
	const checkout = await readWorkspaceCheckout(project);
	if ("error" in checkout) return checkout;
	const { id, name, path, config, core, tasks } = checkout;
	// Results hand out task IDs. While two files claim one ID, the project gets the warning
	// `backlog search` prints instead, so no caller passes on an ID the next command refuses.
	const duplicates = await findLocalDuplicateTaskIds(core);
	if (duplicates.length > 0) return { id, name, path, error: formatDuplicateTaskIdWarning(duplicates) };
	return { id, name, path, statuses: config.statuses, ...(await searchFolder(core, tasks, options)) };
}

/**
 * Searches the Backlog folder of `core`, given its working-copy tasks, with the index `backlog search`
 * uses. Task results get the readiness verdict `backlog search --json` prints.
 */
async function searchFolder(core: Core, tasks: Task[], options: WorkspaceSearchOptions): Promise<FolderMatches> {
	const [documents, decisions] = await Promise.all([core.filesystem.listDocuments(), core.filesystem.listDecisions()]);
	const results = new SearchIndex({ tasks, documents, decisions }).search(options);
	return { results: await loadSearchResultsWithReadiness(core, results), docsDir: core.filesystem.docsDir };
}
