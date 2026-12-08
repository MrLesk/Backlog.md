import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { WorkspaceProject } from "../file-system/workspace";
import App from "./App";
import WorkspacePage from "./components/WorkspacePage";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import { ApiClient } from "./lib/api";
import { browserSnapshot } from "./lib/browser-snapshot";
import { readTaskRouteState } from "./lib/task-links";
import { fetchBrowserWorkspace, projectIdFromPath, projectPageBase } from "./lib/workspace";

interface WorkspaceRouteSelection {
	overview: boolean;
	workspaceRecords: boolean;
	scopeId?: string;
	selectedId?: string;
}

function resolveSuperprojectSubPath(path: string, projectId: string): WorkspaceRouteSelection | null {
	const base = projectPageBase(projectId);
	const subPath = path === base ? "/" : path.startsWith(`${base}/`) ? path.slice(base.length) : "/";
	if (
		subPath === "/" ||
		subPath === "/tasks" ||
		subPath.startsWith("/tasks/") ||
		subPath === "/architecture" ||
		subPath === "/statistics"
	) {
		return { overview: true, workspaceRecords: false, scopeId: projectId };
	}
	if (
		subPath === "/documentation" ||
		subPath.startsWith("/documentation/") ||
		subPath === "/decisions" ||
		subPath.startsWith("/decisions/")
	) {
		return { overview: true, workspaceRecords: true, scopeId: projectId };
	}
	return null;
}

function resolveWorkspaceRoute(
	path: string,
	projects: readonly WorkspaceProject[],
	historyState: unknown,
): WorkspaceRouteSelection {
	if (path.startsWith("/workspace/")) {
		return { overview: true, workspaceRecords: true };
	}
	const selectedId = projectIdFromPath(path);
	if (!selectedId) {
		return { overview: true, workspaceRecords: false };
	}
	const entry = projects.find((item) => item.id === selectedId);
	if (entry?.isSuperproject) {
		const scoped = resolveSuperprojectSubPath(path, selectedId);
		if (scoped) return scoped;
	}
	if (readTaskRouteState(historyState).fromOverview) {
		return { overview: true, workspaceRecords: false };
	}
	return { overview: false, workspaceRecords: false, selectedId };
}

const root = createRoot(document.getElementById("root") as HTMLElement);
async function openPage() {
	const path = window.location.pathname;
	const selectedId = projectIdFromPath(path);
	const workspaceRecords = path.startsWith("/workspace/");
	const workspaceTopLevel =
		path === "/" || path === "/tasks" || path === "/architecture" || path === "/statistics";
	if (!browserSnapshot && (workspaceTopLevel || selectedId || workspaceRecords)) {
		const workspace = await fetchBrowserWorkspace();
		if (workspace.mode === "workspace") {
			const route = resolveWorkspaceRoute(path, workspace.projects, window.history.state?.usr);
			if (route.selectedId) {
				await new ApiClient({ projectId: route.selectedId }).openProject();
			}
			return (
				<WorkspaceProvider
					projects={workspace.projects}
					selectedId={route.selectedId}
					scopeId={route.scopeId}
					hasArchitecture={workspace.hasArchitecture}
					rootName={workspace.rootName}
					showOverview={route.overview && !route.workspaceRecords}
				>
					{route.overview ? (
						<WorkspacePage workspaceRecords={route.workspaceRecords} scopeId={route.scopeId} />
					) : (
						<App hasArchitecture={workspace.hasArchitecture} />
					)}
				</WorkspaceProvider>
			);
		}
		return <App hasArchitecture={workspace.hasArchitecture} />;
	}
	if (!browserSnapshot) {
		const workspace = await fetchBrowserWorkspace().catch(() => null);
		return <App hasArchitecture={workspace?.hasArchitecture} />;
	}
	return <App />;
}
void openPage().then(
	(page) => root.render(<StrictMode>{page}</StrictMode>),
	(error) =>
		root.render(
			<main className="p-8" role="alert">
				{error.message}
			</main>,
		),
);
