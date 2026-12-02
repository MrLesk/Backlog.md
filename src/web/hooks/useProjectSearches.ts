import { useCallback, useRef } from "react";
import type { SearchResult } from "../../types";
import { ApiClient, type BrowserSearchOptions } from "../lib/api";
import type { WorkspaceProjectView } from "../lib/workspace-overview";

/**
 * One project's answer to a search of the workspace: its results with its statuses, for their marks, or why it was not
 * searched.
 */
export type ProjectAnswer =
	| { projectId: string; results: SearchResult[]; statuses: string[] }
	| { projectId: string; error: string };

/**
 * The search dialog's search of a workspace: each project with its own search, the request its pages send to
 * `/projects/<key>/api/search`, so a project's results are the ones its own pages find. The searches start at once and
 * come back together, one answer for each project, in the order of `projects`.
 *
 * Each project's statuses, for the marks of its tasks, are read with its first search and kept while the dialog stays
 * open. A read that fails is not kept, so the next search reads them again.
 *
 * The function it returns stays the same while the dialog is open, so the dialog's search, which depends on it, runs
 * again only when the text changes.
 */
export function useProjectSearches() {
	const statusReads = useRef(new Map<string, Promise<string[]>>());
	return useCallback(async (projects: WorkspaceProjectView[], request: BrowserSearchOptions) => {
		const statusesOf = (projectId: string): Promise<string[]> => {
			const kept = statusReads.current.get(projectId);
			if (kept) return kept;
			const read = new ApiClient({ projectId }).fetchStatuses();
			statusReads.current.set(projectId, read);
			// Forgets a failed read. The search that awaits `read` still gets the failure.
			read.catch(() => statusReads.current.delete(projectId));
			return read;
		};
		return await Promise.all(projects.map((project) => searchProject(project, request, statusesOf)));
	}, []);
}

/**
 * One project's answer. A project the browser could not open is not searched, and answers with the reason the
 * workspace's list gives. A search or a statuses read that fails makes the project answer with its reason. The search
 * is one request: a failed one is not repeated, so a failing project answers at once.
 */
async function searchProject(
	project: WorkspaceProjectView,
	request: BrowserSearchOptions,
	statusesOf: (projectId: string) => Promise<string[]>,
): Promise<ProjectAnswer> {
	if (project.error) return { projectId: project.id, error: project.error };
	try {
		const search = new ApiClient({ projectId: project.id, retries: 0 }).search(request);
		const [results, statuses] = await Promise.all([search, statusesOf(project.id)]);
		return { projectId: project.id, results, statuses };
	} catch (error) {
		return { projectId: project.id, error: error instanceof Error ? error.message : String(error) };
	}
}
