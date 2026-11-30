import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import WorkspacePage from "./components/WorkspacePage";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import { ApiClient } from "./lib/api";
import { browserSnapshot } from "./lib/browser-snapshot";
import { fetchBrowserWorkspace, projectIdFromPath } from "./lib/workspace";

const root = createRoot(document.getElementById("root") as HTMLElement);
async function openPage() {
	const path = window.location.pathname;
	const selectedId = browserSnapshot ? undefined : projectIdFromPath(path);
	if (selectedId) await new ApiClient({ projectId: selectedId }).openProject();
	if (!browserSnapshot && (path === "/" || selectedId)) {
		const workspace = await fetchBrowserWorkspace();
		if (workspace.mode === "workspace") {
			// Back and Forward can leave this project's router after a same-tab link from Overview.
			window.addEventListener("popstate", (event) => {
				if (projectIdFromPath(window.location.pathname) === selectedId) return;
				event.stopImmediatePropagation();
				window.location.reload();
			});

			return (
				<WorkspaceProvider projects={workspace.projects} selectedId={selectedId}>
					{selectedId ? <App /> : <WorkspacePage />}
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
