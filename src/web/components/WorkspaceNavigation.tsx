import { NavLink, useLocation } from "react-router-dom";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { APP_PAGES } from "../lib/app-pages";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS, taskLayoutOfPath } from "../lib/task-view";
import { projectPageBase } from "../lib/workspace";
import { workspaceProjectColor } from "../lib/workspace-overview";

export function ProjectMark({ id }: { id: string }) {
	return (
		<span
			aria-hidden="true"
			className="mx-[3.5px] inline-block size-[9px] shrink-0 rounded-[3px]"
			style={{ backgroundColor: workspaceProjectColor(id) }}
		/>
	);
}

const row = "flex min-h-11 items-center gap-2 rounded-control px-2 text-sm hover:bg-hover focus-ring lg:min-h-8";
export default function WorkspaceNavigation({ collapsed, filter }: { collapsed: boolean; filter: string }) {
	const workspace = useWorkspace()!;
	const location = useLocation();
	const tasksPath = TASK_LAYOUT_PATHS[taskLayoutOfPath(location.pathname) ?? readRememberedTaskLayout()];
	const pages = [
		{ ...APP_PAGES.tasks, path: tasksPath },
		APP_PAGES.milestones,
		APP_PAGES.drafts,
		{ ...APP_PAGES.documents, label: "Docs" },
		APP_PAGES.decisions,
		APP_PAGES.statistics,
		APP_PAGES.settings,
	];
	const query = filter.trim().toLowerCase();
	const projects = workspace.projects.filter((project) => (project.name ?? project.id).toLowerCase().includes(query));
	return (
		<nav aria-label="Workspace" className="flex-1 overflow-y-auto px-2">
			<a
				href="/"
				aria-current={!workspace.selectedId ? "page" : undefined}
				title="Overview"
				className={row + (!workspace.selectedId ? " bg-surface-2 font-semibold" : "")}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 16 16"
					className="size-4 shrink-0 fill-none stroke-current"
					strokeWidth="1.4"
				>
					<rect x="2" y="2" width="4.5" height="4.5" rx="1" />
					<rect x="9" y="2" width="4.5" height="4.5" rx="1" />
					<rect x="2" y="9" width="4.5" height="4.5" rx="1" />
					<rect x="9" y="9" width="4.5" height="4.5" rx="1" />
				</svg>
				<span className={collapsed ? "sr-only" : ""}>Overview</span>
			</a>
			<h2 className={collapsed ? "sr-only" : "section-caption mb-1 mt-4 px-2"}>Projects</h2>
			{projects.map((project) => {
				const name = project.name ?? project.id;
				const selected = project.id === workspace.selectedId;
				const contents = (
					<>
						<ProjectMark id={project.id} />
						<span className={collapsed ? "sr-only" : "truncate"}>{name}</span>
						{!collapsed && project.openTasks !== undefined && (
							<span className="ml-auto font-mono text-xs text-ink-3" aria-label={project.openTasks + " open tasks"}>
								{project.openTasks}
							</span>
						)}
					</>
				);
				return (
					<div key={project.id}>
						{project.error ? (
							<span title={project.error} className="flex min-h-8 items-center gap-2 px-2 text-ink-3">
								{contents}
							</span>
						) : (
							<a
								href={projectPageBase(project.id) + tasksPath}
								title={name}
								className={row + (selected ? " font-semibold" : "")}
							>
								{contents}
							</a>
						)}
						{selected && !collapsed && (
							<ul aria-label={name + " pages"} className="ml-4 border-l border-line pl-2">
								{pages.map((page) => (
									<li key={page.path}>
										<NavLink
											to={page.path}
											className={({ isActive }) =>
												row + (isActive ? " bg-surface-2 font-semibold text-ink" : " text-ink-2")
											}
										>
											{page.label}
										</NavLink>
									</li>
								))}
							</ul>
						)}
					</div>
				);
			})}
			{query && !projects.length && <p className="p-2 text-sm text-ink-3">No matching projects</p>}
		</nav>
	);
}
