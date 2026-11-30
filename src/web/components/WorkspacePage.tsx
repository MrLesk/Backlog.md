import { BrowserRouter } from "react-router-dom";
import { ThemeProvider } from "../contexts/ThemeContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import BrowserFrame from "./BrowserFrame";
import SideNavigation from "./SideNavigation";
import ThemeToggle from "./ThemeToggle";
import WorkspaceOverview from "./WorkspaceOverview";

export default function WorkspacePage() {
	const { projects } = useWorkspace()!;
	return (
		<BrowserRouter>
			<ThemeProvider>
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
							<h1 className="text-[22px] font-semibold leading-tight">Overview</h1>
							<span className="font-mono text-[13px] text-ink-3">
								{projects.length} {projects.length === 1 ? "project" : "projects"}
							</span>
							<div className="ml-auto">
								<ThemeToggle />
							</div>
						</header>
					)}
				>
					<main className="min-h-0 flex-1 overflow-auto">
						<WorkspaceOverview projects={projects} />
					</main>
				</BrowserFrame>
			</ThemeProvider>
		</BrowserRouter>
	);
}
