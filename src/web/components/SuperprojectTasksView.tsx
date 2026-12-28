import { type ReactNode, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { WorkspaceOverviewTask } from "../../core/workspace";
import { sortWorkspaceRows } from "../../core/workspace-board";
import { countsTask, hasNoMilestone } from "../../core/workspace-milestone-lanes";
import { collectDescendantIds, countLeafReposInSubtree, relativeLineageLabel } from "../../utils/subproject-tree";
import { needsFeedback } from "../../utils/task-questions";
import { isTerminalStatus } from "../../utils/terminal-status";
import { useI18n } from "../contexts/I18nContext";
import { NO_MILESTONE, readTaskFilters, type TaskPageFilters, writeTaskFilters } from "../lib/task-filters";
import { taskMotionKey } from "../lib/task-motion";
import { readRememberedTaskLayout, rememberTaskLayout, type TaskLayout } from "../lib/task-view";
import { useLaneMode } from "../lib/use-lane-mode";
import { useWorkspaceMilestones } from "../lib/use-workspace-milestones";
import { findWorkspaceMilestone, readWorkspaceMilestones, type WorkspaceMilestone } from "../lib/workspace-milestones";
import type { WorkspaceProjectView, WorkspaceTaskRow } from "../lib/workspace-overview";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import { PageHeader } from "./PageHeader";
import { ProjectMark, ProjectName, TaskPrefix } from "./ProjectMark";
import StatusMark from "./StatusMark";
import TaskFlowView from "./TaskFlowView";
import TaskLink from "./TaskLink";
import TaskMotion from "./TaskMotion";
import { FilterButton, MilestoneLanesToggle, TaskLayoutIcon, TaskSortControl, useTaskSort } from "./TaskToolbar";
import { Button, buttonClass, SegmentedControl, SelectPopover } from "./ui";
import WorkspaceBoard from "./WorkspaceBoard";

function SuperprojectFilterToolbar({
	flow,
	search,
	onSearchChange,
	onlyReady,
	onToggleReady,
	onlyWaiting,
	onToggleWaiting,
	projectFilter,
	onProjectChange,
	filterOptions,
	leafCount,
	milestoneControl,
}: {
	flow: boolean;
	search: string;
	onSearchChange: (value: string) => void;
	onlyReady: boolean;
	onToggleReady: () => void;
	onlyWaiting: boolean;
	onToggleWaiting: () => void;
	projectFilter: string;
	onProjectChange: (value: string) => void;
	filterOptions: Array<{ id: string; label: string }>;
	leafCount: number;
	/** The milestone filter, after the project filter. A workspace without milestones has none. */
	milestoneControl: ReactNode;
}) {
	const { t } = useI18n();
	const [open, setOpen] = useState(false);
	const toggles = (
		<>
			<Button
				variant={onlyReady ? "primary" : "secondary"}
				aria-pressed={onlyReady}
				title={t("tasks.readyTooltip")}
				onClick={onToggleReady}
			>
				{t("tasks.ready")}
			</Button>
			<Button
				variant="secondary"
				active={onlyWaiting}
				aria-pressed={onlyWaiting}
				leadingIcon={<OpenQuestionsIcon className="size-3.5" />}
				onClick={onToggleWaiting}
				className={onlyWaiting ? "border-you bg-you/15 text-you hover:bg-you/20" : undefined}
			>
				{t("nav.waitingForYou")}
			</Button>
		</>
	);

	return (
		<div className="flex flex-wrap items-center gap-2">
			<input
				type="search"
				value={search}
				onChange={(event) => onSearchChange(event.target.value)}
				placeholder={t("superproject.filterPlaceholder")}
				aria-label={t("superproject.filterLabel")}
				className="h-8 w-64 rounded-control border border-line bg-surface px-2.5 text-[13px] text-ink placeholder:text-ink-3 focus-ring"
			/>
			{!flow && toggles}
			<SelectPopover
				label={t("superproject.filterBySubproject")}
				value={projectFilter}
				choices={[
					{ value: "", label: t("superproject.allSubprojects", { count: leafCount }), dividerAfter: true },
					...filterOptions.map((option) => ({ value: option.id, label: option.label })),
				]}
				onChange={onProjectChange}
				showCaret
				triggerClassName={buttonClass({ variant: "secondary", className: "text-ink-2" })}
				menuClassName="min-w-52 max-w-80 max-h-64"
			/>
			{milestoneControl}
			{flow && (
				<FilterButton panelId="workspace-task-filters" open={open}
					count={Number(onlyReady) + Number(onlyWaiting)} onToggle={() => setOpen((value) => !value)} />
			)}
			{flow && open && (
				<div id="workspace-task-filters" className="flex basis-full flex-wrap gap-2">{toggles}</div>
			)}
		</div>
	);
}

/** The milestone filter offers the milestones as `backlog milestone list` shows them, active before completed. */
function WorkspaceMilestoneFilter({
	milestones,
	value,
	selected,
	onChange,
}: {
	milestones: WorkspaceMilestone[];
	/** The reference of a milestone, NO_MILESTONE, or "" for all milestones. */
	value: string;
	/** The milestone of `value`. It can be a linked one, which the menu does not offer. */
	selected?: WorkspaceMilestone;
	onChange: (value: string) => void;
}) {
	const { t } = useI18n();
	const toChoice = ({ reference, title, project }: WorkspaceMilestone) => ({
		value: reference,
		label: title,
		badge: project?.name,
	});
	const active = milestones.filter((milestone) => !milestone.isCompleted);
	const completed = milestones.filter((milestone) => milestone.isCompleted);
	return (
		<SelectPopover
			label={t("tasks.filterByMilestone")}
			value={value}
			choices={[
				{ value: "", label: t("nav.allMilestones") },
				{ value: NO_MILESTONE, label: t("tasks.noMilestone"), dividerAfter: true },
				...active.map((milestone, index) => ({
					...toChoice(milestone),
					dividerAfter: completed.length > 0 && index === active.length - 1,
				})),
				...completed.map(toChoice),
				...(selected && !milestones.includes(selected) ? [{ ...toChoice(selected), hidden: true }] : []),
			]}
			onChange={onChange}
			showCaret
			triggerClassName={buttonClass({ variant: "secondary", className: "max-w-72 text-ink-2" })}
			menuClassName="min-w-60 max-w-80 max-h-64"
		>
			{selected?.project && (
				<>
					<span className="min-w-0 truncate">{selected.title}</span>
					<ProjectName project={selected.project} />
				</>
			)}
		</SelectPopover>
	);
}

function AggregatedTaskItem({
	project,
	attribution,
	task,
}: {
	project: WorkspaceProjectView;
	attribution: string;
	task: WorkspaceOverviewTask;
}) {
	const { t } = useI18n();
	return (
		<TaskLink
			task={task}
			overviewProject={project.id}
			data-motion-task={taskMotionKey(task.id, project.id)}
			className="flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-2.5 text-[13px] hover:bg-hover focus-ring @2xl:flex-nowrap @2xl:py-1.5"
		>
			<StatusMark status={task.status} statuses={project.overview?.workflow ?? []} />
			<span className="mr-auto max-w-36 shrink-0 truncate font-mono text-xs font-medium text-ink-3 @2xl:w-20">{task.id}</span>
			<span className="order-last min-w-0 w-full wrap-anywhere font-medium text-ink @2xl:order-none @2xl:flex-1 @2xl:truncate">{task.title}</span>
			{needsFeedback(task) && (
				<span className="inline-flex items-center gap-1 rounded-chip bg-you/12 px-1.5 py-0.5 text-[11px] font-medium text-you">
					<OpenQuestionsIcon className="size-3" />
					{t("superproject.questionBadge")}
				</span>
			)}
			<AcceptanceCriteriaProgress task={task} density="list" />
			<span
				className="order-last inline-flex w-full shrink-0 items-center gap-1.5 text-xs text-ink-2 @2xl:order-none @2xl:w-auto @2xl:max-w-64"
				title={attribution}
			>
				<ProjectMark id={project.id} />
				<span className="min-w-0 wrap-anywhere @2xl:truncate">{attribution}</span>
				{project.overview?.taskPrefix && <TaskPrefix prefix={project.overview.taskPrefix} />}
			</span>
		</TaskLink>
	);
}

export default function SuperprojectTasksView({
	projects,
	scopeId,
}: {
	projects: WorkspaceProjectView[];
	scopeId?: string;
}) {
	const { t } = useI18n();
	const [layout, setLayout] = useState<TaskLayout>(() => readRememberedTaskLayout(undefined, "list"));
	const [searchParams, setSearchParams] = useSearchParams();
	const { search, ready: onlyReady, needsFeedback: onlyWaiting, milestone: milestoneInAddress } = readTaskFilters(
		searchParams,
		{ statuses: [] },
	);
	const changeFilters = (changes: Partial<TaskPageFilters>) =>
		setSearchParams((params) => writeTaskFilters(params, changes), { replace: true });
	const setProjectFilter = (id: string) => {
		const next = new URLSearchParams(searchParams);
		if (id) next.set("projectFilter", id);
		else next.delete("projectFilter");
		setSearchParams(next, { replace: true });
	};
	const [laneMode, changeLaneMode] = useLaneMode(layout);
	const taskSort = useTaskSort(layout);

	const byId = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);

	const activeProjects = useMemo(
		() => projects.filter((project) => !project.error && (!project.isSuperproject || project.hasOwnRecords)),
		[projects],
	);

	const leafRepoCount = useMemo(() => countLeafReposInSubtree(projects, scopeId), [projects, scopeId]);

	const filterOptions = useMemo(
		() =>
			projects
				.filter(
					(project) =>
						!project.error &&
						(project.id !== (scopeId ?? ".") || (project.allTasks?.length ?? 0) > 0 || (project.openTasks ?? 0) > 0),
				)
				.map((project) => ({
					id: project.id,
					label: relativeLineageLabel(project, scopeId, byId),
				})),
		[byId, projects, scopeId],
	);

	const projectFilter = filterOptions.find((option) => option.id === searchParams.get("projectFilter"))?.id ?? "";
	const allowedFilterIds = useMemo(() => {
		if (!projectFilter) return null;
		const descendants = collectDescendantIds(projects, projectFilter);
		descendants.add(projectFilter);
		return descendants;
	}, [projectFilter, projects]);

	const allRows = useMemo<WorkspaceTaskRow[]>(() => {
		const list: WorkspaceTaskRow[] = [];
		for (const project of activeProjects) {
			const overview = project.overview;
			if (!overview) continue;
			const statuses = overview.workflow;
			const inProgressSet = new Set(overview.inProgress.map((item) => item.id));
			for (const task of project.allTasks ?? [...overview.inProgress, ...overview.upNext]) {
				const completed = isTerminalStatus(task.status, statuses);
				const stage: WorkspaceTaskRow["stage"] = completed
					? "completed"
					: inProgressSet.has(task.id)
						? "in_progress"
						: task.isReady
							? "ready"
							: "blocked";
				list.push({ project, task, stage });
			}
		}
		return list;
	}, [activeProjects]);

	const { rows: milestoneRows, error: milestonesError } = useWorkspaceMilestones(projects, scopeId);
	const milestones = useMemo(
		() => readWorkspaceMilestones(milestoneRows ?? [], projects, scopeId),
		[milestoneRows, projects, scopeId],
	);
	const selectedMilestone = findWorkspaceMilestone(milestones, milestoneInAddress, scopeId ?? ".");
	const milestoneFilter = milestoneInAddress === NO_MILESTONE ? NO_MILESTONE : (selectedMilestone?.reference ?? "");
	const hasLanes = layout === "board" && laneMode === "milestone";
	// Until the milestones are loaded, every task would seem to have none. The page works without them, so a failed
	// request must not hide its tasks.
	const isWaitingForMilestones = !milestoneRows && !milestonesError && (milestoneInAddress !== "" || hasLanes);

	const filtered = useMemo(() => {
		if (isWaitingForMilestones) return [];
		const needle = search.trim().toLowerCase();
		return allRows.filter((row) => {
			const { project, task } = row;
			if (selectedMilestone && !countsTask(selectedMilestone, row)) return false;
			if (milestoneFilter === NO_MILESTONE && !hasNoMilestone(milestones.listed, row)) return false;
			if (allowedFilterIds && !allowedFilterIds.has(project.id)) return false;
			if (onlyReady && !task.isReady) return false;
			if (onlyWaiting && !needsFeedback(task)) return false;
			if (!needle) return true;
			const lineage = relativeLineageLabel(project, scopeId, byId);
			const text = `${task.id} ${task.title} ${lineage} ${(task.labels ?? []).join(" ")}`.toLowerCase();
			return text.includes(needle);
		});
	}, [
		allRows,
		allowedFilterIds,
		byId,
		isWaitingForMilestones,
		milestoneFilter,
		milestones,
		onlyReady,
		onlyWaiting,
		scopeId,
		search,
		selectedMilestone,
	]);

	const taskStatuses = useMemo(
		() => new Map(allRows.map(({ project, task }) => [taskMotionKey(task.id, project.id), task.status])),
		[allRows],
	);

	const completedTotal = allRows.filter((row) => row.stage === "completed").length;
	const rawGroups: Array<{ key: WorkspaceTaskRow["stage"]; label: string; rows: WorkspaceTaskRow[] }> = [
		{ key: "in_progress", label: t("superproject.stageInProgress"), rows: filtered.filter((r) => r.stage === "in_progress") },
		{ key: "ready", label: t("superproject.stageReady"), rows: filtered.filter((r) => r.stage === "ready") },
		{ key: "blocked", label: t("superproject.stageBlocked"), rows: filtered.filter((r) => r.stage === "blocked") },
		{ key: "completed", label: t("superproject.stageCompleted"), rows: filtered.filter((r) => r.stage === "completed") },
	];
	const groups = rawGroups.filter((group) => group.rows.length > 0);
	const isFiltered = search.trim() !== "" || onlyReady || onlyWaiting || milestoneFilter !== "";
	// Flow leaves out finished tasks.
	const hasNoMatches = layout === "flow" ? filtered.every((row) => row.stage === "completed") : filtered.length === 0;
	const countLabel =
		filtered.length === allRows.length
			? allRows.length
			: t("common.countOfTotal", { visible: filtered.length, total: allRows.length });

	return (
		<div className="flex min-h-full flex-col">
			<PageHeader
				title={t("nav.allTasks")}
				count={isWaitingForMilestones ? undefined : countLabel}
				progress={allRows.length > 0 ? { done: completedTotal, total: allRows.length } : undefined}
			>
				<div className="flex flex-wrap items-center gap-2">
					<SegmentedControl
						label={t("tasks.layout")}
						value={layout}
						onChange={(next) => {
							rememberTaskLayout(next);
							setLayout(next);
						}}
						options={[
							{ value: "list", label: t("tasks.list"), icon: <TaskLayoutIcon layout="list" /> },
							{ value: "board", label: t("tasks.board"), icon: <TaskLayoutIcon layout="board" /> },
							{ value: "flow", label: t("tasks.flow"), icon: <TaskLayoutIcon layout="flow" /> },
						]}
					/>
					{layout !== "flow" && <TaskSortControl {...taskSort} />}
					{layout === "board" && (
						<MilestoneLanesToggle
							laneMode={laneMode}
							onLaneModeChange={changeLaneMode}
							hasTasksWithMilestones={milestones.listed.some((milestone) => milestone.taskKeys.size > 0)}
						/>
					)}
				</div>
				<SuperprojectFilterToolbar
					flow={layout === "flow"}
					search={search}
					onSearchChange={(search) => changeFilters({ search })}
					onlyReady={onlyReady}
					onToggleReady={() => changeFilters({ ready: !onlyReady })}
					onlyWaiting={onlyWaiting}
					onToggleWaiting={() => changeFilters({ needsFeedback: !onlyWaiting })}
					projectFilter={projectFilter}
					onProjectChange={setProjectFilter}
					filterOptions={filterOptions}
					leafCount={leafRepoCount}
					milestoneControl={
						milestones.listed.length > 0 && (
							<WorkspaceMilestoneFilter
								milestones={milestones.listed}
								value={milestoneFilter}
								selected={selectedMilestone}
								onChange={(milestone) => changeFilters({ milestone })}
							/>
						)
					}
				/>
			</PageHeader>

			<div className="overview-content">
				{layout === "flow" && activeProjects.map((project) => {
					const visibleTasks = filtered.filter((row) => row.project.id === project.id && row.stage !== "completed").map((row) => row.task);
					if (!visibleTasks.length || !project.allTasks) return null;
					return (
						<section key={project.id} className="flex flex-col gap-2">
							<h2 className="section-caption">{relativeLineageLabel(project, scopeId, byId)}</h2>
							<div className="overview-card">
								<TaskFlowView tasks={project.allTasks} visibleTasks={visibleTasks} priorities={project.priorities} project={project.id} />
							</div>
						</section>
					);
				})}
				{layout === "board" && (
					// Hidden rather than removed while nothing matches, so the opened subtasks stay open.
					<div hidden={hasNoMatches}>
						<TaskMotion statuses={taskStatuses}>
							<WorkspaceBoard
								sort={taskSort.sort}
								projects={activeProjects.filter((project) => !allowedFilterIds || allowedFilterIds.has(project.id))}
								rows={allRows}
								visibleRows={filtered}
								isFiltered={isFiltered}
								projectName={(project) => relativeLineageLabel(project, scopeId, byId)}
								laneMode={laneMode}
								milestones={milestones.listed}
								filterKey={
									isFiltered || projectFilter
										? JSON.stringify([search, onlyReady, onlyWaiting, projectFilter, milestoneFilter])
										: ""
								}
								focusMilestone={milestoneFilter !== ""}
							/>
						</TaskMotion>
					</div>
				)}
				{layout === "list" && (
					<TaskMotion statuses={taskStatuses}>
						{groups.map((group) => (
							<section key={group.key} data-motion-slide className="flex flex-col gap-2">
								<h2 className="section-caption flex items-center gap-2">
									<span>{group.label}</span>
									<span className="font-mono text-ink-3">{group.rows.length}</span>
								</h2>
								<div className="overview-card @container divide-y divide-line-soft">
									{sortWorkspaceRows(group.rows, taskSort.sort).map(({ project, task }) => (
										<AggregatedTaskItem
											key={`${project.id}:${task.id}`}
											project={project}
											attribution={relativeLineageLabel(project, scopeId, byId)}
											task={task}
										/>
									))}
								</div>
							</section>
						))}
					</TaskMotion>
				)}
				{hasNoMatches && !isWaitingForMilestones && <p className="text-sm text-ink-3">{t("superproject.noMatchingTasks")}</p>}
			</div>
		</div>
	);
}
