import { dirname, resolve } from "node:path";
import { readWorkspaceProjects, type WorkspaceProject } from "../file-system/workspace.ts";
import type { SearchResultType, Task } from "../types/index.ts";
import { createReadinessGraph } from "../utils/readiness.ts";
import type { Core } from "./backlog.ts";
import { SearchIndex, type SearchResultWithReadiness } from "./search-service.ts";
import { loadTaskCorpus, toTaskListItem } from "./task-detail.ts";
import { readWorkspaceCheckout, type UnreadableWorkspaceProject } from "./workspace.ts";
import { openWorkspaceRecords } from "./workspace-records.ts";

export interface WorkspaceSearchOptions {
	query: string;
	/** The result types to return; every type when omitted. */
	types?: SearchResultType[];
	/** The most results to return from each project and from the workspace's own records. */
	limit?: number;
}

/**
 * The matches in one project or in the workspace's own records, in the order `backlog search` gives
 * them for that working copy. Each document's `path` is relative to `docsDirectory`.
 */
export interface StoreMatches {
	results: SearchResultWithReadiness[];
	docsDirectory: string;
}

/** The documents and decisions owned by the workspace, stored next to the workspace file in `path`. */
export type WorkspaceRecordsSearch = { path: string } & (StoreMatches | { error: string });

/** One project of the workspace file, named as `backlog workspace list` names it. */
export type WorkspaceProjectSearch =
	| ({ id: string; name: string; path: string } & StoreMatches)
	| UnreadableWorkspaceProject;

export interface WorkspaceSearch {
	workspace: WorkspaceRecordsSearch;
	/** Every project of the workspace file, in its order. Results are not ranked across projects. */
	projects: WorkspaceProjectSearch[];
}

/**
 * Searches every project of the workspace file and the documents and decisions of the workspace
 * itself. Each one is read as its files are on disk, without writing, creating folders, running Git
 * or reading other branches. One that cannot be read is returned with the reason.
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
		return { path, ...(await searchStore(await openWorkspaceRecords(workspaceFile), [], options)) };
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
	const { id, name, path, core, tasks } = checkout;
	return { id, name, path, ...(await searchStore(core, tasks, options)) };
}

/**
 * Searches one store, given its working-copy tasks, with the index `backlog search` uses. Task results
 * get the readiness verdict `backlog search --json` prints, from the same task corpus that command reads.
 */
async function searchStore(core: Core, tasks: Task[], options: WorkspaceSearchOptions): Promise<StoreMatches> {
	const [documents, decisions, corpus] = await Promise.all([
		core.filesystem.listDocuments(),
		core.filesystem.listDecisions(),
		loadTaskCorpus(core),
	]);
	const readiness = createReadinessGraph(corpus);
	const results = new SearchIndex({ tasks, documents, decisions })
		.search(options)
		.map((result) => (result.type === "task" ? { ...result, task: toTaskListItem(result.task, readiness) } : result));
	return { results, docsDirectory: core.filesystem.docsDir };
}
