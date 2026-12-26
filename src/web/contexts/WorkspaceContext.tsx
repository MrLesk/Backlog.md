import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import type { WorkspaceProject } from "../../file-system/workspace";
import { findProjectByLinkName } from "../../utils/record-reference";
import { fetchBrowserWorkspace } from "../lib/workspace";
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
	/** Goes up each time the data of a project was loaded, for data that is read from several projects. */
	dataRevision: number;
	/** Whether the project that the name in a link means can be opened, such as `web` in `web::doc-1`. */
	canOpenLinkedProject: (name: string) => boolean;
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
	updateMembership,
	publish,
}: {
	project: WorkspaceProject;
	mode: WorkspaceViewMode;
	externalRevision: number;
	updateMembership: () => void;
	publish: (view: WorkspaceProjectView) => void;
}) {
	const [revision, refresh] = useReducer((value) => value + 1, 0);
	useBrowserConnection({
		enabled: true,
		projectId: project.id,
		overview: true,
		onMessage: (event) => {
			if (event === "config-updated") updateMembership();
			if (typeof event === "string" && event.endsWith("-updated")) refresh();
		},
		onDisconnect: () => {},
		onReconnect: () => {
			updateMembership();
			refresh();
		},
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
	projects: initialProjects,
	selectedId,
	scopeId,
	hasArchitecture: initialArchitecture,
	rootName: initialRootName,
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
	const [{ projects, rootName, hasArchitecture }, setWorkspace] = useState({
		projects: initialProjects,
		rootName: initialRootName,
		hasArchitecture: initialArchitecture,
	});
	const [views, setViews] = useState(new Map<string, WorkspaceProjectView>());
	const checking = useRef(false);
	const updateMembership = useCallback(async () => {
		if (checking.current) return;
		checking.current = true;
		try {
			const next = await fetchBrowserWorkspace();
			if (next.mode !== "workspace") return;
			setWorkspace((previous) => {
				// Reuse unchanged entries so their subscriptions stay connected.
				const previousById = new Map(previous.projects.map((entry) => [entry.id, entry]));
				const entries = next.projects.map((entry) => {
					const old = previousById.get(entry.id);
					return old && JSON.stringify(old) === JSON.stringify(entry) ? old : entry;
				});
				const unchanged =
					entries.length === previous.projects.length &&
					entries.every((entry, index) => entry === previous.projects[index]) &&
					previous.rootName === next.rootName &&
					previous.hasArchitecture === next.hasArchitecture;
				if (unchanged) return previous;
				return { projects: entries, rootName: next.rootName, hasArchitecture: next.hasArchitecture };
			});
		} catch {
			// Keep the last complete workspace until it reconnects.
		} finally {
			checking.current = false;
		}
	}, []);
	useEffect(() => {
		window.addEventListener("focus", updateMembership);
		// A newly available checkout has no socket yet.
		const timer = setInterval(updateMembership, 5000);
		return () => {
			window.removeEventListener("focus", updateMembership);
			clearInterval(timer);
		};
	}, [updateMembership]);
	const [externalRevision, refreshAll] = useReducer((value) => value + 1, 0);
	const [dataRevision, increaseDataRevision] = useReducer((value) => value + 1, 0);
	const publish = useCallback((view: WorkspaceProjectView) => {
		setViews((current) => new Map(current).set(view.id, view));
		increaseDataRevision();
	}, []);
	// The root owns tasks like any other project, but is not a child in the navigation tree.
	const subscriptions = useMemo<WorkspaceProject[]>(() => {
		if (!rootName) return projects;
		return [{ id: ".", path: ".", name: rootName, isSuperproject: true, hasOwnRecords: true }, ...projects];
	}, [projects, rootName]);
	const projectsWithRoot = labelWorkspaceProjects(
		subscriptions.map((project) => {
			const view = views.get(project.id);
			return !project.error && view?.path === project.path ? { ...view, ...project } : project;
		}),
	);
	// Not from `projectsWithRoot`: there, a project also has an error after one failed load of its data.
	function canOpenLinkedProject(name: string): boolean {
		if (name === ".") return true;
		const project = findProjectByLinkName(projects, name);
		return project !== undefined && !project.error;
	}
	return (
		<WorkspaceContext.Provider
			value={{
				selectedId,
				scopeId,
				hasArchitecture,
				rootName,
				refreshAll,
				dataRevision,
				canOpenLinkedProject,
				projects: projectsWithRoot.filter((project) => project.id !== "."),
				projectsWithRoot,
			}}
		>
			{subscriptions
				.filter((project) => !project.error)
				.map((project) => (
					<ProjectSubscription
						key={`${project.id}/${project.path}`}
						project={project}
						mode={showOverview ? "overview" : project.id === selectedId ? "selected" : "sidebar"}
						externalRevision={externalRevision}
						updateMembership={updateMembership}
						publish={publish}
					/>
				))}
			{children}
		</WorkspaceContext.Provider>
	);
}
