import { createContext, type ReactNode, useCallback, useContext, useEffect, useReducer, useState } from "react";
import type { WorkspaceProject } from "../../file-system/workspace";
import { useBrowserConnection } from "../hooks/useBrowserConnection";
import {
	labelWorkspaceProjects,
	readWorkspaceProject,
	type WorkspaceProjectView,
	type WorkspaceViewMode,
} from "../lib/workspace-overview";

interface WorkspaceState {
	projects: WorkspaceProjectView[];
	selectedId?: string;
}
const WorkspaceContext = createContext<WorkspaceState | null>(null);
export const useWorkspace = () => useContext(WorkspaceContext);

/** A notification from one project only reloads that project's data. */
function ProjectSubscription({
	project,
	mode,
	publish,
}: {
	project: WorkspaceProject;
	mode: WorkspaceViewMode;
	publish: (view: WorkspaceProjectView) => void;
}) {
	const [revision, refresh] = useReducer((value) => value + 1, 0);
	useBrowserConnection({
		enabled: true,
		projectId: project.id,
		overview: true,
		onMessage: (event) => {
			if (typeof event === "string" && event.endsWith("-updated")) refresh();
		},
		onDisconnect: () => {},
		onReconnect: refresh,
	});
	useEffect(() => {
		let current = true;
		readWorkspaceProject(project, mode).then(
			(view) => {
				if (current) publish(view);
			},
			(error) => {
				if (current) publish({ ...project, error: error instanceof Error ? error.message : String(error) });
			},
		);
		return () => {
			current = false;
		};
	}, [project, mode, publish, revision]);
	return null;
}

export function WorkspaceProvider({
	projects,
	selectedId,
	children,
}: {
	projects: WorkspaceProject[];
	selectedId?: string;
	children: ReactNode;
}) {
	const [views, setViews] = useState(new Map<string, WorkspaceProjectView>());
	const publish = useCallback((view: WorkspaceProjectView) => {
		setViews((current) => new Map(current).set(view.id, view));
	}, []);
	return (
		<WorkspaceContext.Provider
			value={{
				selectedId,
				projects: labelWorkspaceProjects(projects.map((project) => views.get(project.id) ?? project)),
			}}
		>
			{projects
				.filter((project) => !project.error)
				.map((project) => (
					<ProjectSubscription
						key={project.id}
						project={project}
						mode={selectedId === undefined ? "overview" : project.id === selectedId ? "selected" : "sidebar"}
						publish={publish}
					/>
				))}
			{children}
		</WorkspaceContext.Provider>
	);
}
