import { useEffect, useState } from "react";
import type { MilestoneRow } from "../../core/milestone-progress.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext.tsx";
import { useWorkspace } from "../contexts/WorkspaceContext.tsx";
import type { WorkspaceProjectView } from "./workspace-overview.ts";

/**
 * The rows of `backlog milestone list` for the open workspace, or undefined until they are loaded. They are read once
 * all projects are loaded and again each time the data of a project was loaded again. Without a change there is no
 * request.
 */
export function useWorkspaceMilestones(projects: WorkspaceProjectView[], scopeId?: string): MilestoneRow[] | undefined {
	const { apiClient } = useBrowserAccess();
	const projectData = useWorkspace()?.projectData;
	const areProjectsLoaded = projects.every((project) => project.error || project.overview);
	const [rows, setRows] = useState<MilestoneRow[]>();

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new projectData means that a task or milestone may have changed.
	useEffect(() => {
		if (!areProjectsLoaded) return;
		let isCurrent = true;
		apiClient.fetchWorkspaceMilestones(scopeId).then(
			(next) => {
				if (isCurrent) setRows(next);
			},
			() => {
				// The page works without milestones, so a failed request must not hide its tasks.
				if (isCurrent) setRows((previous) => previous ?? []);
			},
		);
		return () => {
			isCurrent = false;
		};
	}, [apiClient, scopeId, areProjectsLoaded, projectData]);

	return rows;
}
