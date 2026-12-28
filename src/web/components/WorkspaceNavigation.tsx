import { type ReactNode, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { subtreeProjectsOfScope } from "../../utils/subproject-tree";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import type { TranslationKey } from "../i18n";
import { rememberedTaskFilters, workspaceScope } from "../lib/view-preferences";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { ProjectMark } from "./ProjectMark";
import { MilestoneIcon } from "./ui/icons";

const recordPages: Array<{ labelKey: TranslationKey; path: string; icon: string }> = [
	{ labelKey: "nav.allDocs", path: "/documentation", icon: "M4 2h5l3 3v9H4z M9 2v3h3 M6 8h4 M6 10h4" },
	{ labelKey: "nav.allDecisions", path: "/decisions", icon: "m8 2 6 6-6 6-6-6z M5.5 8l1.5 1.5L10.5 6" },
];

/** Docs and decisions share a router only within the current workspace or superproject. */
function WorkspaceRecordLink({
	scopeId,
	path,
	title,
	className,
	activeClassName,
	children,
}: {
	scopeId?: string;
	path: string;
	title?: string;
	className: string;
	activeClassName: string;
	children: ReactNode;
}) {
	const { workspaceRecords, projectId } = useBrowserAccess();
	if (!workspaceRecords || projectId !== scopeId) {
		const base = scopeId ? projectPageBase(scopeId) : "/workspace";
		return <a href={base + path} title={title} className={className}>{children}</a>;
	}

	return (
		<NavLink
			to={path}
			title={title}
			className={({ isActive }) => className + (isActive ? activeClassName : "")}
		>
			{children}
		</NavLink>
	);
}

function SuperprojectHeaderRow({
	project,
	name,
	collapsed,
	isScoped,
	isGroupClosed,
	subtreeOpen,
	rowClass,
	activeRowClass,
	onToggleGroup,
}: {
	project: WorkspaceProjectView;
	name: string;
	collapsed: boolean;
	isScoped: boolean;
	isGroupClosed: boolean;
	subtreeOpen: number;
	rowClass: string;
	activeRowClass: string;
	onToggleGroup: () => void;
}) {
	const { t } = useI18n();
	const chevronRotation = isGroupClosed ? "-rotate-90" : "";
	const linkTitle = project.relativePath ? `${name} (${project.relativePath})` : name;
	const linkClass = `${rowClass} min-w-0 flex-1${isScoped ? activeRowClass : ""}`;

	return (
		<div className="flex items-center gap-0.5">
			{!collapsed && (
				<button
					type="button"
					aria-label={name}
					aria-expanded={!isGroupClosed}
					onClick={onToggleGroup}
					className="flex size-6 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-hover hover:text-ink focus-ring"
				>
					<svg
						aria-hidden="true"
						viewBox="0 0 12 12"
						className={`size-2.5 transition-transform ${chevronRotation}`}
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
					>
						<path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
					</svg>
				</button>
			)}
			<a href={projectPageBase(project.id)} title={linkTitle} className={linkClass}>
				<ProjectMark id={project.id} />
				<span className={collapsed ? "sr-only" : "truncate font-medium"}>{name}</span>
				{!collapsed && (
					<span
						className="ml-auto font-mono text-[11.5px] text-ink-3"
						aria-label={t("nav.openTasksCount", { count: subtreeOpen })}
					>
						{subtreeOpen}
					</span>
				)}
			</a>
		</div>
	);
}

function sumSubtreeOpenTasks(projects: readonly WorkspaceProjectView[], scopeId?: string): number {
	const subtree = subtreeProjectsOfScope(projects, scopeId);
	return subtree.reduce(
		(sum, item) => (!item.isSuperproject || item.hasOwnRecords ? sum + (item.openTasks ?? 0) : sum),
		0,
	);
}

function ScopedSuperprojectLinks({
	scopeId,
	scopeName,
	openTasks,
	hasGroma,
	workspaceRecords,
	pathname,
}: {
	scopeId: string;
	scopeName: string;
	openTasks: number;
	hasGroma: boolean;
	workspaceRecords: boolean;
	pathname: string;
}) {
	const { t } = useI18n();
	const base = projectPageBase(scopeId);
	const inScopeOverview = !workspaceRecords && (pathname === base || pathname === `${base}/`);
	const inScopeTasks = !workspaceRecords && pathname === `${base}/tasks`;
	const inScopeMilestones = !workspaceRecords && pathname === `${base}/milestones`;
	const inScopeArch = !workspaceRecords && pathname === `${base}/architecture`;
	const inScopeStats = !workspaceRecords && pathname === `${base}/statistics`;
	const subRow =
		"flex min-h-7 items-center gap-2 rounded-control px-2 text-[12.5px] text-ink-2 hover:bg-hover hover:text-ink focus-ring";
	const activeSubRow = " bg-surface font-medium text-ink ring-1 ring-inset ring-line";

	return (
		<ul
			aria-label={t("nav.projectPages", { name: scopeName })}
			className="mb-1.5 mt-0.5 ml-[15px] space-y-px border-l border-line pl-2"
		>
			<li>
				<a
					href={base}
					aria-current={inScopeOverview ? "page" : undefined}
					className={subRow + (inScopeOverview ? activeSubRow : "")}
				>
					<span>{t("nav.overview")}</span>
				</a>
			</li>
			<li>
				<a
					href={`${base}/tasks${rememberedTaskFilters(workspaceScope(scopeId))}`}
					aria-current={inScopeTasks ? "page" : undefined}
					className={subRow + (inScopeTasks ? activeSubRow : "")}
				>
					<span>{t("nav.allTasks")}</span>
					{openTasks > 0 && <span className="ml-auto font-mono text-[11px] text-ink-3">{openTasks}</span>}
				</a>
			</li>
			<li>
				<a
					href={`${base}/milestones`}
					aria-current={inScopeMilestones ? "page" : undefined}
					className={subRow + (inScopeMilestones ? activeSubRow : "")}
				>
					<span>{t("nav.allMilestones")}</span>
				</a>
			</li>
			{recordPages.map(({ labelKey, path }) => (
				<li key={path}>
					<WorkspaceRecordLink scopeId={scopeId} path={path} className={subRow} activeClassName={activeSubRow}>
						<span>{t(labelKey)}</span>
					</WorkspaceRecordLink>
				</li>
			))}
			{hasGroma && (
				<li>
					<a
						href={`${base}/architecture`}
						aria-current={inScopeArch ? "page" : undefined}
						className={subRow + (inScopeArch ? activeSubRow : "")}
					>
						<span>{t("nav.architecture")}</span>
					</a>
				</li>
			)}
			<li>
				<a
					href={`${base}/statistics`}
					aria-current={inScopeStats ? "page" : undefined}
					className={subRow + (inScopeStats ? activeSubRow : "")}
				>
					<span>{t("nav.statistics")}</span>
				</a>
			</li>
		</ul>
	);
}

interface WorkspaceNavigationProps {
	collapsed: boolean;
	children: ReactNode;
}

export default function WorkspaceNavigation({ collapsed, children }: WorkspaceNavigationProps) {
	const workspace = useWorkspace()!;
	const { canWrite, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const { pathname } = useLocation();
	const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

	const inTopOverview = !workspace.selectedId && !workspace.scopeId && !workspaceRecords && pathname === "/";
	const inAllTasks = !workspace.selectedId && !workspace.scopeId && !workspaceRecords && pathname === "/tasks";
	const inAllMilestones =
		!workspace.selectedId && !workspace.scopeId && !workspaceRecords && pathname === "/milestones";
	const inArchitecture =
		!workspace.selectedId && !workspace.scopeId && !workspaceRecords && pathname === "/architecture";
	const inStatistics =
		!workspace.selectedId && !workspace.scopeId && !workspaceRecords && pathname === "/statistics";

	const row = `flex items-center gap-[9px] rounded-control px-2 text-sm text-ink-2 hover:bg-hover hover:text-ink focus-ring lg:text-[13px] ${collapsed ? "min-h-11 justify-center" : "min-h-11 lg:min-h-[30px]"}`;
	const activeRow = " bg-surface font-medium text-ink ring-1 ring-inset ring-line";

	const totalOpenTasks = sumSubtreeOpenTasks(workspace.projectsWithRoot);

	const byId = new Map(workspace.projects.map((project) => [project.id, project]));
	const topLevelProjects = workspace.projects.filter((project) => !project.parentId || !byId.has(project.parentId));

	function renderSuperprojectNode(
		project: WorkspaceProjectView,
		childNodes: WorkspaceProjectView[],
		depth: number,
	): ReactNode {
		const name = project.name ?? project.id;
		const isScoped = workspace.scopeId === project.id;
		const isGroupClosed = Boolean(collapsedGroups[project.id]);
		const subtreeOpen = sumSubtreeOpenTasks(workspace.projects, project.id);
		const hasScopedArch = canWrite;

		return (
			<div key={project.id} className={depth === 0 ? "mt-2 first:mt-0" : "mt-0.5"}>
				<SuperprojectHeaderRow
					project={project}
					name={name}
					collapsed={collapsed}
					isScoped={isScoped}
					isGroupClosed={isGroupClosed}
					subtreeOpen={subtreeOpen}
					rowClass={row}
					activeRowClass={activeRow}
					onToggleGroup={() =>
						setCollapsedGroups((prev) => ({
							...prev,
							[project.id]: !prev[project.id],
						}))
					}
				/>
				{isScoped && !collapsed && (
					<ScopedSuperprojectLinks
						scopeId={project.id}
						scopeName={name}
						openTasks={subtreeOpen}
						hasGroma={hasScopedArch}
						workspaceRecords={workspaceRecords}
						pathname={pathname}
					/>
				)}
				{!isGroupClosed && !collapsed && childNodes.length > 0 && (
					<div className="mt-0.5 ml-3 space-y-px border-l border-line-soft pl-1.5">
						{childNodes.map((child) => renderProjectNode(child, depth + 1))}
					</div>
				)}
			</div>
		);
	}

	function renderProjectNode(project: WorkspaceProjectView, depth = 0): ReactNode {
		const childNodes = (project.children ?? [])
			.map((childId) => byId.get(childId))
			.filter((item): item is WorkspaceProjectView => item !== undefined);
		if (project.isSuperproject && childNodes.length > 0) {
			return renderSuperprojectNode(project, childNodes, depth);
		}
		const name = project.name ?? project.id;

		const selected = project.id === workspace.selectedId;
		const contents = (
			<>
				<ProjectMark id={project.id} />
				<span className={collapsed ? "sr-only" : "truncate"}>{name}</span>
				{!collapsed && project.openTasks !== undefined && (
					<span className="ml-auto font-mono text-[11.5px] text-ink-3" aria-label={t("nav.openTasksCount", { count: project.openTasks })}>
						{project.openTasks}
					</span>
				)}
			</>
		);

		return (
			<div key={project.id} className={depth > 0 && !collapsed ? "pl-0.5" : undefined}>
				{project.error ? (
					<span title={project.error} className="flex min-h-8 items-center gap-2 px-2 text-sm text-ink-3 lg:text-[13px]">
						{contents}
					</span>
				) : (
					<a
						href={projectPageBase(project.id)}
						title={project.relativePath ? `${name} (${project.relativePath})` : name}
						className={row + (selected ? " font-semibold text-ink" : "")}
					>
						{contents}
					</a>
				)}
				{selected && (
					<ul
						aria-label={t("nav.projectPages", { name })}
						className={collapsed ? "mb-1" : "mb-1.5 mt-0.5 ml-[15px] space-y-px border-l border-line pl-2"}
					>
						{children}
					</ul>
				)}
				{childNodes.length > 0 && !collapsed && (
					<div className="mt-0.5 ml-3 space-y-px border-l border-line-soft pl-1.5">
						{childNodes.map((child) => renderProjectNode(child, depth + 1))}
					</div>
				)}
			</div>
		);
	}

	return (
		<nav aria-label={t("common.workspace")} className={`flex-1 overflow-y-auto ${collapsed ? "px-2" : "px-4 lg:pl-1.5 lg:pr-0.5"}`}>
			<a
				href="/"
				aria-current={inTopOverview ? "page" : undefined}
				title={t("nav.overview")}
				className={row + (inTopOverview ? activeRow : "")}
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
				<span className={collapsed ? "sr-only" : ""}>{t("nav.overview")}</span>
			</a>

			<a
				href={`/tasks${rememberedTaskFilters(workspaceScope())}`}
				aria-current={inAllTasks ? "page" : undefined}
				title={t("nav.allTasks")}
				className={row + (inAllTasks ? activeRow : "")}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 16 16"
					className="size-4 shrink-0 fill-none stroke-current"
					strokeWidth="1.4"
				>
					<path d="M2.5 4h11M2.5 8h11M2.5 12h7" strokeLinecap="round" />
				</svg>
				<span className={collapsed ? "sr-only" : ""}>{t("nav.allTasks")}</span>
				{!collapsed && totalOpenTasks > 0 && (
					<span className="ml-auto font-mono text-[11.5px] text-ink-3">{totalOpenTasks}</span>
				)}
			</a>

			<a
				href="/milestones"
				aria-current={inAllMilestones ? "page" : undefined}
				title={t("nav.allMilestones")}
				className={row + (inAllMilestones ? activeRow : "")}
			>
				<MilestoneIcon />
				<span className={collapsed ? "sr-only" : ""}>{t("nav.allMilestones")}</span>
			</a>

			{recordPages.map(({ labelKey, path, icon }) => {
				const label = t(labelKey);
				return (
					<WorkspaceRecordLink key={path} path={path} title={label} className={row} activeClassName={activeRow}>
						<svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 fill-none stroke-current" strokeWidth="1.4">
							<path d={icon} />
						</svg>
						<span className={collapsed ? "sr-only" : ""}>{label}</span>
					</WorkspaceRecordLink>
				);
			})}

			{canWrite && (
				<a
					href="/architecture"
					aria-current={inArchitecture ? "page" : undefined}
					title={t("nav.architecture")}
					className={row + (inArchitecture ? activeRow : "")}
				>
					<svg
						aria-hidden="true"
						viewBox="0 0 16 16"
						className="size-4 shrink-0 fill-none stroke-current"
						strokeWidth="1.4"
					>
						<rect x="2" y="2" width="4.5" height="3.5" rx="0.8" />
						<rect x="9.5" y="2" width="4.5" height="3.5" rx="0.8" />
						<rect x="5.75" y="10.5" width="4.5" height="3.5" rx="0.8" />
						<path d="M4.25 5.5V8h7.5V5.5M8 8v2.5" strokeLinecap="round" strokeLinejoin="round" />
					</svg>
					<span className={collapsed ? "sr-only" : ""}>{t("nav.architecture")}</span>
				</a>
			)}

			<a
				href="/statistics"
				aria-current={inStatistics ? "page" : undefined}
				title={t("nav.statistics")}
				className={row + (inStatistics ? activeRow : "")}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 24 24"
					className="size-4 shrink-0 fill-none stroke-current"
					strokeWidth="2"
				>
					<path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
				</svg>
				<span className={collapsed ? "sr-only" : ""}>{t("nav.statistics")}</span>
			</a>

			<h2 className={collapsed ? "sr-only" : "section-caption mb-1 mt-4 px-2"}>{t("nav.projects")}</h2>
			{topLevelProjects.map((project) => renderProjectNode(project))}
		</nav>
	);
}
