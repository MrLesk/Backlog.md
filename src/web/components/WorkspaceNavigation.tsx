import { useLocation } from "react-router-dom";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import type { ReactNode } from "react";
import { useWorkspace } from "../contexts/WorkspaceContext";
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

const sharedRecordPages = [
	{ label: "Workspace docs", path: "/documentation", icon: "M4 2h5l3 3v9H4z M9 2v3h3 M6 8h4 M6 10h4" },
	{ label: "Workspace decisions", path: "/decisions", icon: "m8 2 6 6-6 6-6-6z M5.5 8l1.5 1.5L10.5 6" },
];

interface WorkspaceNavigationProps {
	collapsed: boolean;
	filter: string;
	tasksPath: string;
	children: ReactNode;
}

export default function WorkspaceNavigation({ collapsed, filter, tasksPath, children }: WorkspaceNavigationProps) {
	const workspace = useWorkspace()!;
	const { workspaceRecords } = useBrowserAccess();
	const { pathname } = useLocation();
	const overview = !workspace.selectedId && !workspaceRecords;
	const row = `flex items-center gap-[9px] rounded-control px-2 text-sm text-ink-2 hover:bg-hover hover:text-ink focus-ring lg:text-[13px] ${collapsed ? "min-h-11 justify-center" : "min-h-11 lg:min-h-[30px]"}`;
	const query = filter.trim().toLowerCase();
	const projects = workspace.projects.filter((project) => (project.name ?? project.id).toLowerCase().includes(query));
	return (
		<nav aria-label="Workspace" className={`flex-1 overflow-y-auto ${collapsed ? "px-2" : "px-4 lg:pl-1.5 lg:pr-0.5"}`}>
			<a
				href="/"
				aria-current={overview ? "page" : undefined}
				title="Overview"
				className={row + (overview ? " bg-surface font-medium text-ink ring-1 ring-inset ring-line" : "")}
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
			{sharedRecordPages.map(({ label, path, icon }) => {
				const selected = workspaceRecords && pathname.startsWith(path);
				return (
					<a
						key={path}
						href={"/workspace" + path}
						title={label}
						aria-current={selected ? "page" : undefined}
						className={row + (selected ? " bg-surface font-medium text-ink ring-1 ring-inset ring-line" : "")}
					>
						<svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 fill-none stroke-current" strokeWidth="1.4">
							<path d={icon} />
						</svg>
						<span className={collapsed ? "sr-only" : ""}>{label}</span>
					</a>
				);
			})}
			<h2 className={collapsed ? "sr-only" : "section-caption mb-1 mt-4 px-2"}>Projects</h2>
			{projects.map((project) => {
				const name = project.name ?? project.id;
				const selected = project.id === workspace.selectedId;
				const contents = (
					<>
						<ProjectMark id={project.id} />
						<span className={collapsed ? "sr-only" : "truncate"}>{name}</span>
						{!collapsed && project.openTasks !== undefined && (
							<span className="ml-auto font-mono text-[11.5px] text-ink-3" aria-label={project.openTasks + " open tasks"}>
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
						{selected && (
							<ul aria-label={name + " pages"} className={collapsed ? "mb-1" : "mb-1.5 mt-0.5 ml-[15px] space-y-px border-l border-line pl-2"}>
								{children}
							</ul>
						)}
					</div>
				);
			})}
			{query && !projects.length && <p className="p-2 text-sm text-ink-3">No matching projects</p>}
		</nav>
	);
}
