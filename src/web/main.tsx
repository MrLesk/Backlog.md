import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { browserSnapshot } from "./lib/browser-snapshot";
import { fetchBrowserWorkspace, projectPageBase } from "./lib/workspace";

const root = createRoot(document.getElementById("root") as HTMLElement);

async function openPage() {
	if (!browserSnapshot && window.location.pathname === "/") {
		const workspace = await fetchBrowserWorkspace();
		if (workspace.mode === "workspace") {
			return (
				<main className="mx-auto max-w-3xl p-8 text-ink">
					<h1 className="mb-4 text-2xl font-semibold">Projects</h1>
					<ul className="space-y-2">
						{workspace.projects.map(project => (
							<li key={project.id}>
								{project.error
									? <span>{project.name ?? project.id} — {project.error}</span>
									: <a className="text-accent-text underline focus-ring" href={projectPageBase(project.id)}>{project.name ?? project.id}</a>}
							</li>
						))}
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
