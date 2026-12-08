import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Milestone, Task } from "../../types";
import { collectAvailableLabels } from "../../utils/label-filter.ts";
import { applyTaskFilters, createTaskSearchIndex } from "../../utils/task-search.ts";
import { createTaskHierarchy } from "../../utils/task-subtasks.ts";
import { needsFeedback } from "../../utils/task-questions.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { APP_PAGES } from "../lib/app-pages.ts";
import { createLaneMilestoneResolver, type LaneMode } from "../lib/lanes.ts";
import {
	countActiveFilters,
	isFiltered,
	NO_TASK_FILTERS,
	readTaskFilters,
	type TaskPageFilters,
	toTaskFilterOptions,
	writeTaskFilters,
} from "../lib/task-filters.ts";
import { taskRouteOf } from "../lib/task-links.ts";
import type { TaskNesting } from "../lib/task-nesting.ts";
import { readLaneMode, rememberLaneMode, rememberTaskLayout, type TaskLayout } from "../lib/task-view.ts";
import Board from "./Board";
import CleanupModal from "./CleanupModal";
import EmptyProjectBanner from "./EmptyProjectBanner";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import { PageHeader } from "./PageHeader";
import { SuccessToast } from "./SuccessToast";
import TaskFilterPanel from "./TaskFilterPanel";
import TaskList from "./TaskList";
import TaskToolbar from "./TaskToolbar";
import SelectPopover from "./ui/SelectPopover";

interface TasksPageProps {
	/** Which layout this route shows: /tasks is the list, /board the board. */
	layout: TaskLayout;
	/** Every task the page can show before its filters. */
	tasks: Task[];
	statuses: string[];
	availableLabels: string[];
	/** The milestone IDs the Milestone filter offers. */
	milestones: string[];
	milestoneEntities: Milestone[];
	archivedMilestones: Milestone[];
	availablePriorities?: string[];
	availableTypes: string[];
	isLoading: boolean;
	loadError?: Error | null;
	hideEmptyColumns: boolean;
	dateFormat?: string;
	onOpenTask: (task: Task) => void;
	onNewTask: () => void;
	onRefreshData: () => Promise<void>;
	onTasksUpdated: (tasks: Task[], requestTask: Task) => void;
}

const FILTER_PANEL_ID = "task-filters";

/**
 * The assignees the Assignee filter offers. The filter matches a name in any letter case, as the CLI does, so each
 * name is offered once, spelled as the first task that has it spells it.
 */
function collectAssignees(tasks: Task[]): string[] {
	const namesByKey = new Map<string, string>();
	for (const task of tasks) {
		for (const assignee of task.assignee) {
			const name = assignee.trim();
			if (name && !namesByKey.has(name.toLowerCase())) namesByKey.set(name.toLowerCase(), name);
		}
	}
	return [...namesByKey.values()].sort((left, right) => left.localeCompare(right));
}

/**
 * The Tasks page: one set of filters in the URL and two layouts, List (/tasks) and Board (/board), that show the
 * tasks those filters keep. This component owns the filters and the data flow; TaskList shows the tasks, and Board
 * shows them and moves them.
 */
export default function TasksPage({
	layout,
	tasks,
	statuses,
	availableLabels,
	milestones,
	milestoneEntities,
	archivedMilestones,
	availablePriorities,
	availableTypes,
	isLoading,
	loadError,
	hideEmptyColumns,
	dateFormat,
	onOpenTask,
	onNewTask,
	onRefreshData,
	onTasksUpdated,
}: TasksPageProps) {
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const [searchParams, setSearchParams] = useSearchParams();
	// While a task is open over this page, the address bar belongs to the task: setSearchParams here acts on this page's
	// own location, so a write would replace the task's address and close it. The page tidies its query once it is the
	// page again.
	const isBeneathTask = taskRouteOf(useAddressBarLocation()) !== null;
	const choices = useMemo(
		() => ({ statuses, types: availableTypes, priorities: availablePriorities }),
		[statuses, availableTypes, availablePriorities],
	);
	const filters = useMemo(() => readTaskFilters(searchParams, choices), [searchParams, choices]);
	const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
	const [isCleanupOpen, setIsCleanupOpen] = useState(false);
	const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

	// Writes only the filters a control changed, so an edit made before the configuration has loaded keeps the
	// values that cannot be resolved yet.
	const changeFilters = useCallback(
		(changes: Partial<TaskPageFilters>) =>
			setSearchParams((params) => writeTaskFilters(params, changes), { replace: true }),
		[setSearchParams],
	);

	// A link written by hand or by an older version gets the configured spelling of its statuses, types, projects and
	// priorities, and type, project and priority values that are not configured leave the URL. This waits for a
	// successful load, or every custom value would look unsupported.
	useEffect(() => {
		if (isLoading || loadError || isBeneathTask) return;
		const canonical = writeTaskFilters(searchParams, filters);
		if (canonical.toString() !== searchParams.toString()) setSearchParams(canonical, { replace: true });
	}, [isLoading, loadError, isBeneathTask, searchParams, filters, setSearchParams]);

	useEffect(() => {
		rememberTaskLayout(layout);
	}, [layout]);

	const laneMode = readLaneMode(searchParams);
	useEffect(() => {
		if (layout === "board") rememberLaneMode(laneMode);
	}, [layout, laneMode]);

	const changeLaneMode = (mode: LaneMode) => {
		// Remembered first: "none" leaves the URL without a lane, and readLaneMode then reads the remembered mode.
		rememberLaneMode(mode);
		setSearchParams(
			(params) => {
				const next = new URLSearchParams(params);
				if (mode === "none") next.delete("lane");
				else next.set("lane", mode);
				return next;
			},
			{ replace: true },
		);
	};

	// The shared task search narrows the tasks once, for whichever layout shows them. Its index is built only while
	// there is text to search for.
	const hasSearchText = filters.search.trim() !== "";
	const searchIndex = useMemo(() => (hasSearchText ? createTaskSearchIndex(tasks) : undefined), [hasSearchText, tasks]);
	const allMilestones = useMemo(
		() => [...milestoneEntities, ...archivedMilestones],
		[milestoneEntities, archivedMilestones],
	);
	// Valid while the browser holds every task. If it holds a part, filter on the server, which runs the same function.
	const visibleTasks = useMemo(() => {
		const matches = applyTaskFilters(tasks, toTaskFilterOptions(filters, allMilestones), searchIndex);
		return filters.ready ? matches.filter((task) => "isReady" in task && task.isReady === true) : matches;
	}, [tasks, filters, allMilestones, searchIndex]);

	const assignees = useMemo(() => collectAssignees(tasks), [tasks]);
	const labels = useMemo(() => collectAvailableLabels(tasks, availableLabels), [tasks, availableLabels]);
	const hasTasksWithMilestones = useMemo(() => {
		const laneMilestone = createLaneMilestoneResolver(milestoneEntities, archivedMilestones);
		return tasks.some((task) => Boolean(laneMilestone(task.milestone)));
	}, [tasks, milestoneEntities, archivedMilestones]);
	const filtered = isFiltered(filters);

	// Parents and subtasks, read once per task list: among every task, which markers count, and among the tasks the
	// filters keep, which an opened parent lists.
	const taskHierarchy = useMemo(() => createTaskHierarchy(tasks), [tasks]);
	const visibleTaskHierarchy = useMemo(() => createTaskHierarchy(visibleTasks), [visibleTasks]);
	const nesting = useMemo<TaskNesting>(
		() => ({ all: taskHierarchy, visible: visibleTaskHierarchy, isFiltered: filtered }),
		[taskHierarchy, visibleTaskHierarchy, filtered],
	);
	const showsNoMatches = filtered && !isLoading && visibleTasks.length === 0;
	const showsEmptyOnboarding = !filtered && !isLoading && !loadError && tasks.length === 0;

	const openCleanup = canWrite ? () => setIsCleanupOpen(true) : undefined;
	const handleCleanupSuccess = async (message: string) => {
		setIsCleanupOpen(false);
		setCleanupMessage(message);
		await onRefreshData();
		setTimeout(() => setCleanupMessage(null), 4000);
	};

	const completedCount = useMemo(
		() => tasks.filter((task) => isTerminalStatus(task.status, statuses)).length,
		[tasks, statuses],
	);
	const openQuestionsCount = useMemo(
		() => tasks.filter((task) => needsFeedback(task)).length,
		[tasks],
	);
	const priorityChoices = availablePriorities?.length ? availablePriorities : ["high", "medium", "low"];

	// From md up the head stays in place and only the tasks below it scroll, so keyboard focus can never sit under it.
	return (
		<div className="flex min-h-full flex-col md:h-full">
			<PageHeader
				title={filters.needsFeedback ? t("nav.waitingForYou") : t(APP_PAGES.tasks.labelKey)}
				count={
					isLoading || loadError
						? undefined
						: filtered
							? t("common.countOfTotal", { visible: visibleTasks.length, total: tasks.length })
							: tasks.length
				}
				progress={!isLoading && !loadError && tasks.length > 0 ? { done: completedCount, total: tasks.length } : undefined}
			>
				{/* One block, so the filter panel keeps its own distance below the toolbar. */}
				<div className="flex flex-col gap-2">
					<TaskToolbar
						layout={layout}
						ready={filters.ready}
						onToggleReady={() => changeFilters({ ready: !filters.ready })}
						search={filters.search}
						onSearchChange={(search) => changeFilters({ search })}
						activeFilterCount={countActiveFilters(filters)}
						filterPanelId={FILTER_PANEL_ID}
						isFilterPanelOpen={isFilterPanelOpen}
						onToggleFilterPanel={() => setIsFilterPanelOpen((open) => !open)}
						isFiltered={filtered}
						onClearFilters={() => changeFilters(NO_TASK_FILTERS)}
						laneMode={laneMode}
						onLaneModeChange={changeLaneMode}
						hasTasksWithMilestones={hasTasksWithMilestones}
						onNewTask={canWrite ? onNewTask : undefined}
					/>
					{!isFilterPanelOpen && !isLoading && tasks.length > 0 && (
						<div className="flex flex-wrap items-center gap-1.5">
							{openQuestionsCount > 0 && (
								<button
									type="button"
									aria-pressed={filters.needsFeedback}
									onClick={() => changeFilters({ needsFeedback: !filters.needsFeedback })}
									className={`inline-flex h-6 items-center gap-1 rounded-chip border px-2 text-[11.5px] font-medium transition-colors focus-ring ${
										filters.needsFeedback
											? "border-you bg-you/15 text-you"
											: "border-you/40 bg-you/[0.06] text-you hover:bg-you/12"
									}`}
								>
									<OpenQuestionsIcon className="size-3" />
									<span>{t("tasks.waitingChip", { count: openQuestionsCount })}</span>
								</button>
							)}
							<SelectPopover
								label={t("tasks.quickPriorityFilter")}
								value={filters.priority}
								choices={[
									{ value: "", label: t("tasks.addPriorityFilter"), dividerAfter: true },
									...priorityChoices.map((value) => ({
										value,
										label: t("tasks.priorityChipValue", { value }),
									})),
								]}
								onChange={(priority) => changeFilters({ priority })}
								showCaret={Boolean(filters.priority)}
								triggerClassName={`inline-flex h-6 items-center gap-1 rounded-chip border px-2 text-[11.5px] font-medium transition-colors duration-150 focus-ring ${
									filters.priority
										? "border-ink bg-ink text-on-ink"
										: "border-line bg-surface text-ink-2 hover:bg-hover hover:text-ink"
								}`}
								menuClassName="min-w-40 max-w-64 max-h-56"
							/>
							{assignees.length > 0 && (
								<SelectPopover
									label={t("tasks.quickAssigneeFilter")}
									value={filters.assignee}
									choices={[
										{ value: "", label: t("tasks.addAssigneeFilter"), dividerAfter: true },
										...assignees.map((person) => ({
											value: person,
											label: t("tasks.assigneeChipValue", { value: person }),
										})),
									]}
									onChange={(assignee) => changeFilters({ assignee })}
									showCaret={Boolean(filters.assignee)}
									triggerClassName={`inline-flex h-6 items-center gap-1 rounded-chip border px-2 text-[11.5px] font-medium transition-colors duration-150 focus-ring ${
										filters.assignee
											? "border-ink bg-ink text-on-ink"
											: "border-line bg-surface text-ink-2 hover:bg-hover hover:text-ink"
									}`}
									menuClassName="min-w-44 max-w-64 max-h-56"
								/>
							)}
							{labels.length > 0 && (
								<SelectPopover
									label={t("tasks.quickLabelFilter")}
									value={filters.labels[0] ?? ""}
									choices={[
										{ value: "", label: t("tasks.addLabelFilter"), dividerAfter: true },
										...labels.map((label) => ({
											value: label,
											label: t("tasks.labelChipValue", { value: label }),
										})),
									]}
									onChange={(selectedLabel) =>
										changeFilters({ labels: selectedLabel ? [selectedLabel] : [] })
									}
									showCaret={filters.labels.length > 0}
									triggerClassName={`inline-flex h-6 items-center gap-1 rounded-chip border px-2 text-[11.5px] font-medium transition-colors duration-150 focus-ring ${
										filters.labels.length > 0
											? "border-ink bg-ink text-on-ink"
											: "border-line bg-surface text-ink-2 hover:bg-hover hover:text-ink"
									}`}
									menuClassName="min-w-44 max-w-64 max-h-56"
								/>
							)}
						</div>
					)}
					{isFilterPanelOpen && (
						<TaskFilterPanel
							id={FILTER_PANEL_ID}
							filters={filters}
							onChange={changeFilters}
							statuses={statuses}
							assignees={assignees}
							labels={labels}
							types={availableTypes}
							priorities={availablePriorities}
							milestones={milestones}
							milestoneEntities={milestoneEntities}
						/>
					)}
				</div>
			</PageHeader>

			{/* Keyed by layout, so each layout starts at the top. */}
			<div key={layout} className="flex flex-1 flex-col md:min-h-0 md:overflow-y-auto">
				{loadError ? (
					<div className="panel-gutter py-6">
						<div className="rounded-control border border-line bg-blocked-bg px-6 py-10 text-center" role="alert">
							<p className="font-medium text-blocked">{t("tasks.failedToLoad")}</p>
							<p className="mt-1 text-sm text-blocked">{loadError.message}</p>
							<button
								type="button"
								onClick={() => void onRefreshData()}
								className="mt-4 rounded-control bg-blocked px-3 py-1.5 text-sm font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring"
							>
								{t("common.retry")}
							</button>
						</div>
					</div>
				) : (
					<>
						{showsEmptyOnboarding && <EmptyProjectBanner onCreateTask={canWrite ? onNewTask : undefined} />}
						{showsNoMatches && (
							<p className="panel-gutter py-10 text-center text-sm text-ink-2">{t("tasks.noTasksMatch")}</p>
						)}
						{/* Hidden rather than removed while nothing matches, so groups and lanes keep their open state. */}
						<div hidden={showsNoMatches} className="flex grow flex-col">
							{layout === "list" ? (
								<TaskList
									tasks={visibleTasks}
									nesting={nesting}
									statuses={statuses}
									priorities={availablePriorities}
									finalGroupOpenByDefault={filters.statuses.some((status) => isTerminalStatus(status, statuses))}
									isLoading={isLoading}
									dateFormat={dateFormat}
									showNewestOpenQuestion={filters.needsFeedback}
									onOpenTask={onOpenTask}
									onCleanup={openCleanup}
								/>
							) : (
								<Board
									tasks={tasks}
									visibleTasks={visibleTasks}
									nesting={nesting}
									onOpenTask={onOpenTask}
									onRefreshData={onRefreshData}
									onTasksUpdated={onTasksUpdated}
									statuses={statuses}
									isLoading={isLoading}
									milestoneEntities={milestoneEntities}
									archivedMilestones={archivedMilestones}
									laneMode={laneMode}
									availablePriorities={availablePriorities}
									hideEmptyColumns={hideEmptyColumns}
									dateFormat={dateFormat}
									onCleanup={openCleanup}
								/>
							)}
						</div>
					</>
				)}
			</div>

			{canWrite && (
				<CleanupModal
					isOpen={isCleanupOpen}
					onClose={() => setIsCleanupOpen(false)}
					onSuccess={handleCleanupSuccess}
					dateFormat={dateFormat}
				/>
			)}
			{cleanupMessage && (
				<SuccessToast
					message={cleanupMessage}
					onDismiss={() => setCleanupMessage(null)}
					icon={
						<svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
						</svg>
					}
				/>
			)}
		</div>
	);
}
