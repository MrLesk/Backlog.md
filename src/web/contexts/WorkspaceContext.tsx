import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";
import type { WorkspaceProject } from "../../file-system/workspace";
import { useBrowserAccess } from "./BrowserAccessContext";
import { useBrowserConnection } from "../hooks/useBrowserConnection";
import {
	labelWorkspaceProjects,
	readWorkspaceProject,
	type WorkspaceProjectView,
	type WorkspaceViewMode,
} from "../lib/workspace-overview";

interface WorkspaceState {
	projects: WorkspaceProjectView[];
	projectsWithRoot: WorkspaceProjectView[];
	selectedId?: string;
	scopeId?: string;
	hasArchitecture?: boolean;
	rootName?: string;
	refreshAll: () => void;
}
const WorkspaceContext = createContext<WorkspaceState | null>(null);
export const useWorkspace = () => useContext(WorkspaceContext);

/** The Overview router serves every checkout, so links in its task editor include the owning project explicitly.
 * A project page's router already supplies that prefix through its basename. */
export function useOverviewTaskProject() {
	const workspace = useWorkspace();
	const { projectId } = useBrowserAccess();
	return workspace && !workspace.selectedId ? projectId : undefined;
}

/** A notification from one project only reloads that project's data. */
function ProjectSubscription({
	project,
	mode,
	externalRevision,
	publish,
}: {
	project: WorkspaceProject;
	mode: WorkspaceViewMode;
	externalRevision: number;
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
	}, [project, mode, publish, revision, externalRevision]);
	return null;
}

export function WorkspaceProvider({
	projects,
	selectedId,
	scopeId,
	hasArchitecture,
	rootName,
	showOverview = selectedId === undefined,
	children,
}: {
	projects: WorkspaceProject[];
	selectedId?: string;
	scopeId?: string;
	hasArchitecture?: boolean;
	rootName?: string;
	showOverview?: boolean;
	children: ReactNode;
}) {
	const [views, setViews] = useState(new Map<string, WorkspaceProjectView>());
	const [externalRevision, refreshAll] = useReducer((value) => value + 1, 0);
	const publish = useCallback((view: WorkspaceProjectView) => {
		setViews((current) => new Map(current).set(view.id, view));
	}, []);
	// The root owns tasks like any other project, but is not a child in the navigation tree.
	const subscriptions = useMemo<WorkspaceProject[]>(() => {
		if (!rootName) return projects;
		return [{ id: ".", path: ".", name: rootName, isSuperproject: true, hasOwnRecords: true }, ...projects];
	}, [projects, rootName]);
	const projectsWithRoot = labelWorkspaceProjects(subscriptions.map((project) => views.get(project.id) ?? project));
	return (
		<WorkspaceContext.Provider
			value={{
				selectedId,
				scopeId,
				hasArchitecture,
				rootName,
				refreshAll,
				projects: projectsWithRoot.filter((project) => project.id !== "."),
				projectsWithRoot,
			}}
		>
			{subscriptions
				.filter((project) => !project.error)
				.map((project) => (
					<ProjectSubscription
						key={project.id}
						project={project}
						mode={showOverview ? "overview" : project.id === selectedId ? "selected" : "sidebar"}
						externalRevision={externalRevision}
						publish={publish}
					/>
				))}
			{children}
		</WorkspaceContext.Provider>
	);
}
