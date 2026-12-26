import { useEffect, useReducer, useState } from "react";
import type { ArchivedMilestoneRow, MilestoneRow } from "../../core/milestone-progress.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext.tsx";
import { useWorkspace } from "../contexts/WorkspaceContext.tsx";
import type { WorkspaceProjectView } from "./workspace-overview.ts";

interface WorkspaceMilestoneRows {
	/** The rows of `backlog milestone list` for the open workspace, or undefined until they are loaded. */
	rows?: MilestoneRow[];
	/** The rows of `backlog milestone list --archived`, for a page that asks for them. */
	archivedRows?: ArchivedMilestoneRow[];
	/** Link choices for the milestone form of a nested workspace. */
	projectPaths?: string[];
	/** Why the last request failed. The rows are still those of the request before. */
	error?: Error;
}

interface WorkspaceMilestonesRead extends WorkspaceMilestoneRows {
	/** Reads the rows again, after a failed request or after the page changed a milestone. */
	reload: () => void;
}

/**
 * Reads the milestones of the open workspace and keeps them up to date.
 *
 * The server counts the tasks that it read for the last overview of each project. It does not look for newer ones. So
 * the rows must be read after the overviews: once all projects are loaded, and again after each later load of a project.
 * A request at the same time as an overview would get old counts.
 */
export function useWorkspaceMilestones(
	projects: WorkspaceProjectView[],
	scopeId?: string,
	{ withArchived = false } = {},
): WorkspaceMilestonesRead {
	const { apiClient } = useBrowserAccess();
	const dataRevision = useWorkspace()?.dataRevision;
	const areProjectsLoaded = projects.every((project) => project.error || project.overview);
	const [milestones, setMilestones] = useState<WorkspaceMilestoneRows>({});
	const [reloadCount, reload] = useReducer((count: number) => count + 1, 0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new dataRevision means that a task or milestone may have changed, and reload asks for a new request.
	useEffect(() => {
		if (!areProjectsLoaded) return;
		let isCurrent = true;
		Promise.all([
			apiClient.fetchWorkspaceMilestones(scopeId),
			withArchived ? apiClient.fetchArchivedWorkspaceMilestones(scopeId) : undefined,
			withArchived && scopeId ? apiClient.fetchMilestoneProjectPaths(scopeId) : undefined,
		]).then(
			([rows, archivedRows, projectPaths]) => {
				if (isCurrent) setMilestones({ rows, archivedRows, projectPaths });
			},
			(cause) => {
				const error = cause instanceof Error ? cause : new Error(String(cause));
				if (isCurrent) setMilestones((previous) => ({ ...previous, error }));
			},
		);
		return () => {
			isCurrent = false;
		};
	}, [apiClient, scopeId, withArchived, areProjectsLoaded, dataRevision, reloadCount]);

	return { ...milestones, reload };
}
