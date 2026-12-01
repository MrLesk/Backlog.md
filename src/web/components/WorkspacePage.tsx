import { useEffect, useRef, useState } from "react";
import { BrowserRouter, useLocation, useNavigate } from "react-router-dom";
import { AppContent } from "../App";
import { BrowserAccessProvider, useBrowserAccess } from "../contexts/BrowserAccessContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { type ReportDependencyCleanup, useDependencyCleanupNotice } from "../hooks/useDependencyCleanupNotice";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { overviewTaskProject, readTaskRouteState, type TaskPresentation, taskRouteOf } from "../lib/task-links";
import { TaskPageLayer } from "./Layout";
import { useCloseTaskRoute } from "./TaskLink";
import TaskPageLayout from "./TaskPageLayout";
import TaskRouteNotice from "./TaskRouteNotice";
import BrowserFrame from "./BrowserFrame";
import SideNavigation from "./SideNavigation";
import ThemeToggle from "./ThemeToggle";
import WorkspaceOverview from "./WorkspaceOverview";
import WorkspaceRecords from "./WorkspaceRecords";

export default function WorkspacePage({ workspaceRecords = false }: { workspaceRecords?: boolean }) {
	return (
		<BrowserRouter basename={workspaceRecords ? "/workspace" : undefined} useTransitions={false}>
			<ThemeProvider>
				<BrowserAccessProvider workspaceRecords={workspaceRecords}>
					<OverviewScreen />
				</BrowserAccessProvider>
			</ThemeProvider>
		</BrowserRouter>
	);
}

/** Preparing a checkout is an explicit open, separate from the Overview's read-only subscriptions. */
function OverviewTask({ id, presentation, onClose, onDependencyCleanup }: {
	id: string;
	presentation: TaskPresentation;
	onClose: () => void;
	onDependencyCleanup: ReportDependencyCleanup;
}) {
	const { apiClient } = useBrowserAccess();
	const opening = useRef<Promise<void> | null>(null);
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		let mounted = true;
		opening.current ??= apiClient.openProject();
		opening.current.then(
			() => { if (mounted) setReady(true); },
			(reason) => { if (mounted) setError(reason instanceof Error ? reason.message : String(reason)); },
		);
		return () => { mounted = false; };
	}, [apiClient]);
	if (error) return <TaskRouteNotice message={error} onDismiss={onClose} />;
	if (!ready) return <TaskPageLayout taskId={id} presentation={presentation} onClose={onClose} />;
	return <AppContent overviewTask onDependencyCleanup={onDependencyCleanup} />;
}

function OverviewScreen() {
	const { onDependencyCleanup, toast } = useDependencyCleanupNotice();
	const { projects } = useWorkspace()!;
	const location = useLocation();
	const navigate = useNavigate();
	const { workspaceRecords } = useBrowserAccess();
	const route = workspaceRecords ? null : taskRouteOf(location);
	const selectedId = route ? overviewTaskProject(location) : undefined;
	const project = selectedId ? projects.find((entry) => entry.id === selectedId) : undefined;
	const error = route && !project
		? (selectedId ? `Workspace project "${selectedId}" was not found.` : "This task link needs a workspace project.")
		: readTaskRouteState(location.state).taskRouteError;
	const closeSelection = useCloseTaskRoute(selectedId);
	const dismissNotice = () => {
		if (route) closeSelection();
		else navigate(location, { replace: true, state: null });
	};
	return (
		<BrowserFrame
			navigation={(drawer) => <SideNavigation {...drawer} />}
			header={(openMenu) => (
				<header className="panel-gutter flex min-h-[57px] shrink-0 items-center gap-2.5 border-b border-line-soft">
					{openMenu && (
						<button
							type="button"
							aria-label="Open navigation"
							aria-controls="backlog-navigation"
							aria-haspopup="dialog"
							onClick={openMenu}
							className="size-11 rounded-control hover:bg-hover focus-ring"
						>
							<svg
								aria-hidden="true"
								viewBox="0 0 24 24"
								className="mx-auto size-6 fill-none stroke-current"
								strokeWidth="2"
							>
								<path d="M3 6h18M3 12h18M3 18h18" />
							</svg>
						</button>
					)}
					<h1 className="text-[22px] font-semibold leading-tight">{workspaceRecords ? "Workspace" : "Overview"}</h1>
					{!workspaceRecords && <span className="font-mono text-[13px] text-ink-3">
						{projects.length} {projects.length === 1 ? "project" : "projects"}
					</span>}
					<div className="ml-auto">
						<ThemeToggle />
					</div>
				</header>
			)}
		>
			{/* Focusable like the main of a project page: closing a task returns focus here when the entry that opened it
			    has gone, as answering the last open question of a Waiting for you entry does. */}
			<main tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col focus-ring">
				<div inert={Boolean(project && route)} className="min-h-0 flex-1 overflow-auto">
					{workspaceRecords ? <WorkspaceRecords /> : <WorkspaceOverview projects={projects} />}
				</div>
				{project && route && (
					<TaskPageLayer presentation={route.presentation}>
						<BrowserAccessProvider key={project.id} projectId={project.id}>
							<OverviewTask id={route.taskId} presentation={route.presentation} onClose={closeSelection} onDependencyCleanup={onDependencyCleanup} />
						</BrowserAccessProvider>
					</TaskPageLayer>
				)}
			</main>
			{error && <TaskRouteNotice message={error} onDismiss={dismissNotice} />}
			{toast}
		</BrowserFrame>
	);
}
