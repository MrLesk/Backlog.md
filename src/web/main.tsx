import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ApiClient } from "./lib/api";
import { browserSnapshot } from "./lib/browser-snapshot";
import { fetchBrowserWorkspace, projectIdFromPath, projectPageBase } from "./lib/workspace";

const root = createRoot(document.getElementById("root") as HTMLElement);

async function openPage() {
	const projectId = browserSnapshot ? undefined : projectIdFromPath(window.location.pathname);
	if (projectId) await new ApiClient({ projectId }).openProject();
	if (!browserSnapshot && window.location.pathname === "/") {
		const workspace = await fetchBrowserWorkspace();
		if (workspace.mode === "workspace") {
			return (
				<main className="mx-auto max-w-3xl p-8 text-ink">
					<h1 className="mb-4 text-2xl font-semibold">Projects</h1>
					<ul className="space-y-2">
						{workspace.projects.map(project => {
							const label = project.name ?? project.projectName ?? project.id;
							return (
								<li key={project.id}>
									{project.error
										? <span>{label} — {project.error}</span>
										: <a className="text-accent-text underline focus-ring" href={projectPageBase(project.id)}>{label}</a>}
								</li>
							);
						})}
					</ul>
				</main>
			);
		}
	}
	return <App />;
}

void openPage().then(
	page => root.render(<StrictMode>{page}</StrictMode>),
	error => root.render(<main className="p-8" role="alert">{error.message}</main>),
);
