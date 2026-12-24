import { useEffect, useRef, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
	countLeafReposInSubtree,
	descendantProjectsOfScope,
	sessionScopeBreadcrumbs,
	subtreeProjectsOfScope,
} from "../../utils/subproject-tree";
import { AppContent } from "../App";
import { AddressBarLocationProvider } from "../contexts/AddressBarLocationContext";
import { BrowserAccessProvider, useBrowserAccess } from "../contexts/BrowserAccessContext";
import { I18nProvider, useI18n } from "../contexts/I18nContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { type ReportDependencyCleanup, useDependencyCleanupNotice } from "../hooks/useDependencyCleanupNotice";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { overviewTaskProject, pageBeneath, readTaskRouteState, type TaskPresentation, taskRouteOf } from "../lib/task-links";
import { readActivePanelRecord } from "../lib/record-panel";
import { projectPageBase } from "../lib/workspace";
import { TaskPageLayer } from "./Layout";
import RecordInspectPanel from "./RecordInspectPanel";
import { ProjectMark } from "./ProjectMark";
import { useCloseTaskRoute } from "./TaskLink";
import TaskPageLayout from "./TaskPageLayout";
import TaskRouteNotice from "./TaskRouteNotice";
import BrowserFrame from "./BrowserFrame";
import ArchitecturePage from "./ArchitecturePage";
import { PageHeader } from "./PageHeader";
import SideNavigation from "./SideNavigation";
import Statistics from "./Statistics";
import SuperprojectTasksView from "./SuperprojectTasksView";
import WorkspaceOverview from "./WorkspaceOverview";
import WorkspaceRecords from "./WorkspaceRecords";

function ScopeBreadcrumbBar({
	scopeId,
	subTabSuffix,
}: {
	scopeId?: string;
	subTabSuffix: "" | "/tasks" | "/architecture" | "/statistics";
}) {
	const { t } = useI18n();
	const { projects, rootName } = useWorkspace()!;
	const trail = sessionScopeBreadcrumbs(projects, rootName ?? t("nav.overview"), scopeId);
	if (trail.length <= 1) return null;

	return (
		<nav
			aria-label={t("common.breadcrumb")}
			className="flex items-center gap-1.5 border-b border-line-soft bg-surface/50 px-5 py-1.5 text-xs text-ink-2"
		>
			{trail.map((crumb, index) => {
				const isCurrent = index === trail.length - 1;
				const targetHref =
					crumb.href === "/"
						? subTabSuffix || "/"
						: `${crumb.href}${subTabSuffix}`;
				return (
					<span key={crumb.id ?? "root"} className="inline-flex min-w-0 items-center gap-1.5">
						{index > 0 && <span aria-hidden="true" className="text-ink-3">/</span>}
						{isCurrent ? (
							<span aria-current="page" className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink">
								{crumb.id && <ProjectMark id={crumb.id} />}
								<span className="truncate">{crumb.name}</span>
							</span>
						) : (
							<a href={targetHref} className="truncate rounded-control hover:text-ink hover:underline focus-ring">
								{crumb.name}
							</a>
						)}
					</span>
				);
			})}
		</nav>
	);
}

export default function WorkspacePage({
	workspaceRecords = false,
	scopeId,
}: {
	workspaceRecords?: boolean;
	scopeId?: string;
}) {
	const routerBase = workspaceRecords ? (scopeId ? projectPageBase(scopeId) : "/workspace") : undefined;
	return (
		<BrowserRouter basename={routerBase} useTransitions={false}>
			<I18nProvider>
				<ThemeProvider>
					<BrowserAccessProvider
						workspaceRecords={workspaceRecords}
						projectId={workspaceRecords ? scopeId : undefined}
					>
						<AddressBarLocationProvider>
							<OverviewScreen scopeId={scopeId} />
						</AddressBarLocationProvider>
					</BrowserAccessProvider>
				</ThemeProvider>
			</I18nProvider>
		</BrowserRouter>
	);
}

/** Preparing a checkout is an explicit open, separate from the Overview's read-only subscriptions. */
function OverviewTask({ id, presentation, onClose, onDependencyCleanup }: {
	id: string;
	presentation: TaskPresentation;
	onClose: () => void;
	onDependencyCleanup: ReportDependencyCleanup;
}) {
	const { apiClient } = useBrowserAccess();
	const opening = useRef<Promise<void> | null>(null);
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		let mounted = true;
		opening.current ??= apiClient.openProject();
		opening.current.then(
			() => { if (mounted) setReady(true); },
			(reason) => { if (mounted) setError(reason instanceof Error ? reason.message : String(reason)); },
		);
		return () => { mounted = false; };
	}, [apiClient]);
	if (error) return <TaskRouteNotice message={error} onDismiss={onClose} />;
	if (!ready) return <TaskPageLayout taskId={id} presentation={presentation} onClose={onClose} />;
	return <AppContent overviewTask onDependencyCleanup={onDependencyCleanup} />;
}

function OverviewScreen({ scopeId }: { scopeId?: string }) {
	const { onDependencyCleanup, toast } = useDependencyCleanupNotice();
	const { t, tPlural } = useI18n();
	const { projects, projectsWithRoot, rootName } = useWorkspace()!;
	const location = useLocation();
	const navigate = useNavigate();
	const { workspaceRecords } = useBrowserAccess();
	const panel = readActivePanelRecord(location);
	const hasOverlayPanel = panel?.kind === "doc" || panel?.kind === "decision";
	const route = workspaceRecords ? null : taskRouteOf(location);
	const selectedId = route ? overviewTaskProject(location) : undefined;
	const hasValidOwner = projectsWithRoot.some((entry) => entry.id === selectedId);
	const error = route && !hasValidOwner
		? (selectedId ? t("overview.projectNotFound", { id: selectedId }) : t("overview.taskLinkNeedsProject"))
		: readTaskRouteState(location.state).taskRouteError;
	const closeSelection = useCloseTaskRoute(selectedId);
	const dismissNotice = () => {
		if (route) closeSelection();
		else navigate(location, { replace: true, state: null });
	};
	const scopeEntry = projectsWithRoot.find((entry) => entry.id === (scopeId ?? "."));
	const scopeBase = scopeId ? projectPageBase(scopeId) : "";
	const page = route ? pageBeneath(location, selectedId) : location;
	const isAllTasks = !workspaceRecords && page.pathname === `${scopeBase}/tasks`;
	const isArchitecture = !workspaceRecords && page.pathname === `${scopeBase}/architecture`;
	const isStatistics = !workspaceRecords && page.pathname === `${scopeBase}/statistics`;
	const subTabSuffix: "" | "/tasks" | "/architecture" | "/statistics" = isAllTasks
		? "/tasks"
		: isArchitecture
			? "/architecture"
			: isStatistics
				? "/statistics"
				: "";
	const scopedDescendants = descendantProjectsOfScope(projects, scopeId);
	const scopedSubtree = subtreeProjectsOfScope(projectsWithRoot, scopeId);
	const leafCount = countLeafReposInSubtree(projects, scopeId);
	const headerName = scopeEntry ? (scopeEntry.name ?? scopeEntry.id) : rootName;
	return (
		<BrowserFrame navigation={(drawer) => <SideNavigation {...drawer} />}>
			<main tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col focus-ring">
				<div inert={Boolean((hasValidOwner && route) || hasOverlayPanel)} className="flex min-h-0 flex-1 flex-col">
					<ScopeBreadcrumbBar scopeId={scopeId} subTabSuffix={subTabSuffix} />
					{!workspaceRecords && !isAllTasks && !isArchitecture && !isStatistics && (
						<PageHeader
							title={headerName ? t("nav.namedOverview", { name: headerName }) : t("nav.overview")}
							count={tPlural(leafCount, "overview.projectOne", "overview.projectOther")}
						/>
					)}
					<div className="min-h-0 flex-1 overflow-auto">
						{workspaceRecords ? (
							<WorkspaceRecords onDependencyCleanup={onDependencyCleanup} />
						) : isAllTasks ? (
							<Routes location={page}>
								<Route path="*" element={<SuperprojectTasksView projects={scopedSubtree} scopeId={scopeId} />} />
							</Routes>
						) : isArchitecture ? (
							<ArchitecturePage projectId={scopeId} />
						) : isStatistics ? (
							<Statistics
								workspaceMode
								scopeId={scopeId}
								statuses={["To Do", "In Progress", "Done"]}
								headerTitle={headerName ? t("stats.namedTitle", { name: headerName }) : t("nav.statistics")}
								headerCount={tPlural(leafCount, "overview.projectOne", "overview.projectOther")}
							/>
						) : (
							<WorkspaceOverview
								projects={scopedDescendants}
								scopeEntry={scopeEntry}
								scopeId={scopeId}
							/>
						)}
					</div>
				</div>
				<TaskPageLayer
					open={Boolean(hasValidOwner && route)}
					presentation={route?.presentation ?? "panel"}
					inert={hasOverlayPanel}
				>
					{hasValidOwner && route && (
						<BrowserAccessProvider
							key={selectedId}
							projectId={selectedId}
						>
							<OverviewTask
								id={route.taskId}
								presentation={route.presentation}
								onClose={closeSelection}
								onDependencyCleanup={onDependencyCleanup}
							/>
						</BrowserAccessProvider>
					)}
				</TaskPageLayer>
				<RecordInspectPanel />
			</main>
			{error && <TaskRouteNotice message={error} onDismiss={dismissNotice} />}
			{toast}
		</BrowserFrame>
	);
}
