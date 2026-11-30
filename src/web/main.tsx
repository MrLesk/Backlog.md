import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import WorkspacePage from "./components/WorkspacePage";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import { ApiClient } from "./lib/api";
import { browserSnapshot } from "./lib/browser-snapshot";
import { readTaskRouteState } from "./lib/task-links";
import { fetchBrowserWorkspace, projectIdFromPath } from "./lib/workspace";

const root = createRoot(document.getElementById("root") as HTMLElement);
async function openPage() {
	const path = window.location.pathname;
	const selectedId = projectIdFromPath(path);
	const workspaceRecords = path.startsWith("/workspace/");
	if (!browserSnapshot && (path === "/" || selectedId || workspaceRecords)) {
		const workspace = await fetchBrowserWorkspace();
		if (workspace.mode === "workspace") {
			const overview = !selectedId || readTaskRouteState(window.history.state?.usr).fromOverview;
			if (selectedId && !overview) await new ApiClient({ projectId: selectedId }).openProject();
			return (
				<WorkspaceProvider
					projects={workspace.projects}
					selectedId={overview ? undefined : selectedId}
					showOverview={overview && !workspaceRecords}
				>
					{overview ? <WorkspacePage workspaceRecords={workspaceRecords} /> : <App />}
				</WorkspaceProvider>
			);
		}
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
