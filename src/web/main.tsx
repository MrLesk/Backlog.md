import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { WorkspaceProject } from "../file-system/workspace";
import App from "./App";
import WorkspacePage from "./components/WorkspacePage";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import { ApiClient } from "./lib/api";
import { browserSnapshot } from "./lib/browser-snapshot";
import { readTaskRouteState } from "./lib/task-links";
import { browserView, openBrowserView, workspaceScope } from "./lib/view-preferences";
import { fetchBrowserWorkspace, projectIdFromPath, projectPageBase, workspaceRouterOf } from "./lib/workspace";

interface WorkspaceRouteSelection {
	overview: boolean;
	workspaceRecords: boolean;
	scopeId?: string;
	selectedId?: string;
}

/** A parent project has the workspace pages of its scope. Its other addresses are its own project pages. */
function resolveSuperprojectSubPath(path: string, projectId: string): WorkspaceRouteSelection | null {
	const base = projectPageBase(projectId);
	// The server also serves the parent's Overview at `${base}/`. The parent's own task page opens over its workspace pages.
	const router =
		path === `${base}/` || path.startsWith(`${base}/tasks/`) ? "overview" : workspaceRouterOf(path, projectId);
	if (!router) return null;
	return { overview: true, workspaceRecords: router === "records", scopeId: projectId };
}

function resolveWorkspaceRoute(
	path: string,
	projects: readonly WorkspaceProject[],
	historyState: unknown,
): WorkspaceRouteSelection {
	const rootRouter = workspaceRouterOf(path);
	if (rootRouter) return { overview: true, workspaceRecords: rootRouter === "records" };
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
	if (browserSnapshot) return <App />;
	const entry = window.location.pathname;
	const workspace = await fetchBrowserWorkspace().catch((error) => {
		if (workspaceRouterOf(entry) || projectIdFromPath(entry)) throw error;
		return null;
	});
	if (workspace) openBrowserView(workspace);
	const path = window.location.pathname;
	if (workspace?.mode === "workspace" && (workspaceRouterOf(path) || projectIdFromPath(path))) {
		const route = resolveWorkspaceRoute(path, workspace.projects, window.history.state?.usr);
		// An expanded task can have a member's address while All tasks is still the page beneath it.
		browserView.scope = route.selectedId ? projectPageBase(route.selectedId) : workspaceScope(route.scopeId);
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
	return <App hasArchitecture={workspace?.hasArchitecture} />;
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
