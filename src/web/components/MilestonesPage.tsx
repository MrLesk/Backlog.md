import { type DragEvent, type ReactNode, useId, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Milestone, MilestoneBucket, Task } from "../../types";
import { writeTaskFilters } from "../lib/task-filters";
import { useTaskTextSearch } from "../lib/use-task-text-search";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useMilestoneActions } from "../hooks/useMilestoneActions";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import {
	buildMilestoneBuckets,
	collectArchivedMilestoneKeys,
	listsNoMilestoneBucket,
	milestoneKey,
} from "../utils/milestones";
import {
	ArchivedMilestoneRow,
	FoldedGroup,
	GroupBar,
	type GroupBarProps,
	MilestoneActionsMenu,
	MilestoneDueDate,
} from "./MilestoneGroups";
import MilestoneProgress from "./MilestoneProgress";
import MilestoneTaskRow, { MilestoneRowNote, type MilestoneTaskDrag } from "./MilestoneTaskRow";
import { PageHeader } from "./PageHeader";
import { RecordIndexHeader } from "./RecordPage";
import StatusMark from "./StatusMark";
import { QUIET_CONTROL } from "./TaskPageLayout";
import { TaskLayoutIcon } from "./TaskToolbar";

interface MilestonesPageProps {
	refreshVersion?: number;
	tasks: Task[];
	statuses: string[];
	/** The configured priorities, highest first, for the priority bars of the rows. */
	priorities?: string[];
	milestoneEntities: Milestone[];
	archivedMilestones: Milestone[];
	onRefreshData?: () => Promise<void>;
	dateFormat?: string;
}

// How many rows a group shows before it offers the rest: a milestone links to its List, the group without a milestone
// shows the rest in place.
const MILESTONE_ROW_LIMIT = 10;
const NO_MILESTONE_ROW_LIMIT = 12;
// A milestone with more tasks than this starts closed.
const OPEN_MILESTONE_TASK_LIMIT = 8;
// The key of the Completed milestones group among the open groups, named like core's key for the tasks without a
// milestone ("__none").
const COMPLETED_GROUP_KEY = "__completed";
const ARCHIVED_GROUP_KEY = "__archived";

// An action in the line under a group's rows, such as Show all.
const NOTE_ACTION = "rounded-[4px] font-medium text-ink-2 transition-colors duration-200 hover:text-ink hover:underline focus-ring";

/**
 * The Milestones page: the tasks of each milestone, and the tasks without one, in groups that look like the status
 * groups of the Tasks list. A task moves to another milestone by dragging its row onto that milestone's group. Each
 * milestone links to its task layouts on the Tasks page; Edit, Archive and Remove are in its More actions menu.
 */
export default function MilestonesPage({
	tasks,
	refreshVersion = 0,
	statuses,
	priorities,
	milestoneEntities,
	archivedMilestones,
	onRefreshData,
	dateFormat,
}: MilestonesPageProps) {
	const { apiClient, canWrite, sections } = useBrowserAccess();
	const { t, tPlural } = useI18n();
	const showTasks = sections.tasks;
	const [params, setParams] = useSearchParams();
	const searchQuery = params.get("search") ?? "";
	// The groups a person opened or closed; every other group follows its default. A search lists only the groups with
	// matches, open, so it keeps its own record, which ends with the search.
	const [openByKey, setOpenByKey] = useState<Record<string, boolean>>({});
	const [openInSearchByKey, setOpenInSearchByKey] = useState<Record<string, boolean>>({});
	const [showAllWithoutMilestone, setShowAllWithoutMilestone] = useState(false);
	const [draggedTask, setDraggedTask] = useState<Task | null>(null);
	const actions = useMilestoneActions({ apiClient, milestones: milestoneEntities, onChanged: onRefreshData });

	const archivedMilestoneIds = useMemo(
		() => collectArchivedMilestoneKeys(archivedMilestones, milestoneEntities),
		[archivedMilestones, milestoneEntities],
	);
	const buckets = useMemo(
		() => buildMilestoneBuckets(tasks, milestoneEntities, statuses, { archivedMilestoneIds, archivedMilestones }),
		[tasks, milestoneEntities, statuses, archivedMilestoneIds, archivedMilestones],
	);
	const searchQueryTrimmed = searchQuery.trim();
	const isSearchActive = showTasks && searchQueryTrimmed.length > 0;
	const search = useTaskTextSearch(tasks, isSearchActive ? searchQueryTrimmed : "", "active", refreshVersion);
	const visibleBuckets = useMemo(() => {
		if (!isSearchActive) {
			return buckets;
		}

		// Search narrows the rows. The totals, status counts and progress still describe the whole milestone.
		const matchedTaskIds = new Set(search.matches.map((task) => task.id));
		return buckets.map((bucket) => ({
			...bucket,
			tasks: bucket.tasks.filter((task) => matchedTaskIds.has(task.id)),
		}));
	}, [buckets, isSearchActive, search.matches]);

	// Separate buckets into categories and sort by ID ascending
	const { noMilestoneBucket, activeMilestones, completedMilestones } = useMemo(() => {
		// Sort milestones by ID ascending (oldest first - preserves the natural phase/sequence order)
		const sortByIdAsc = (a: MilestoneBucket, b: MilestoneBucket) => {
			const aMilestone = a.milestone ?? "";
			const bMilestone = b.milestone ?? "";
			const aMatch = aMilestone.match(/^m-(\d+)/);
			const bMatch = bMilestone.match(/^m-(\d+)/);
			const aNum = aMatch?.[1] ? Number.parseInt(aMatch[1], 10) : Number.MAX_SAFE_INTEGER;
			const bNum = bMatch?.[1] ? Number.parseInt(bMatch[1], 10) : Number.MAX_SAFE_INTEGER;
			return aNum - bNum;
		};

		const noMilestone = visibleBuckets.find((b) => b.isNoMilestone);
		const activeWithTasks = visibleBuckets.filter((b) => !b.isNoMilestone && !b.isCompleted && b.total > 0);
		const empty = visibleBuckets.filter((b) => !b.isNoMilestone && !b.isCompleted && b.total === 0);
		const completed = visibleBuckets.filter((b) => !b.isNoMilestone && b.isCompleted);

		// Sort each group by ID ascending, then combine (active with tasks first, then empty)
		const sortedActive = [...activeWithTasks].sort(sortByIdAsc);
		const sortedEmpty = [...empty].sort(sortByIdAsc);
		const sortedCompleted = [...completed].sort(sortByIdAsc);

		return {
			noMilestoneBucket: noMilestone,
			activeMilestones: [...sortedActive, ...sortedEmpty],
			completedMilestones: sortedCompleted,
		};
	}, [visibleBuckets]);
	const milestoneCount = activeMilestones.length + completedMilestones.length;
	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the titles of every group, as in the
	// Tasks list.
	const idWidth = `${Math.max(0, ...visibleBuckets.flatMap((bucket) => bucket.tasks.map((task) => task.id.length)))}ch`;

	// Tasks still to do first, then the newest first.
	const sortForGroup = (bucketTasks: Task[]) => {
		return bucketTasks.slice().sort((a, b) => {
			const aDone = isTerminalStatus(a.status, statuses);
			const bDone = isTerminalStatus(b.status, statuses);
			if (aDone !== bDone) return aDone ? 1 : -1;
			const aDate = a.createdDate ?? "";
			const bDate = b.createdDate ?? "";
			return bDate.localeCompare(aDate);
		});
	};

	// The group without a milestone lists the tasks that are not done; its empty line says that the done ones are hidden.
	const tasksWithoutMilestone = sortForGroup(
		(noMilestoneBucket?.tasks ?? []).filter((task) => !isTerminalStatus(task.status, statuses)),
	);
	// A search lists only the groups with matches.
	const listsNoMilestoneGroup = isSearchActive ? tasksWithoutMilestone.length > 0 : listsNoMilestoneBucket(noMilestoneBucket);
	const listedActiveMilestones = isSearchActive ? activeMilestones.filter((bucket) => bucket.tasks.length > 0) : activeMilestones;
	const listedCompletedMilestones = isSearchActive
		? completedMilestones.filter((bucket) => bucket.tasks.length > 0)
		: completedMilestones;
	const showsNoMatches =
		isSearchActive &&
		!listsNoMilestoneGroup &&
		listedActiveMilestones.length === 0 &&
		listedCompletedMilestones.length === 0;

	const changeSearch = (query: string) => {
		setParams((current) => writeTaskFilters(current, { search: query }), { replace: true });
		setOpenInSearchByKey({});
	};

	// The toggle of a group: open as the person left it, else as its default; while searching, open until closed.
	const groupToggle = (key: string, openByDefault: boolean) => {
		const isOpen = isSearchActive ? (openInSearchByKey[key] ?? true) : (openByKey[key] ?? openByDefault);
		const setOpen = isSearchActive ? setOpenInSearchByKey : setOpenByKey;
		return { isOpen, onToggle: () => setOpen((current) => ({ ...current, [key]: !isOpen })) };
	};

	const milestoneOf = (bucket: MilestoneBucket) =>
		milestoneEntities.find((milestone) => milestoneKey(milestone.id) === milestoneKey(bucket.milestone));

	// Dragging a row onto a milestone's group moves its task to that milestone.
	const taskDrag: MilestoneTaskDrag | undefined = canWrite
		? { start: (task) => setDraggedTask(task), end: () => setDraggedTask(null) }
		: undefined;

	const moveTask = async (bucket: MilestoneBucket) => {
		const task = draggedTask;
		setDraggedTask(null);
		if (!task) return;

		try {
			await apiClient.updateTask(task.id, { milestone: bucket.milestone });
			actions.showError(null);
			await onRefreshData?.();
		} catch (err) {
			actions.showError(`Could not move ${task.id} to ${bucket.label}: ${err instanceof Error ? err.message : String(err)}`);
		}
	};

	const renderRow = (task: Task) => (
		<MilestoneTaskRow
			key={task.id}
			task={task}
			statuses={statuses}
			priorities={priorities}
			idWidth={idWidth}
			drag={taskDrag}
		/>
	);

	const renderMilestoneGroup = (bucket: MilestoneBucket) => {
		const milestoneId = bucket.milestone ?? "";
		const listAddress = `/tasks?milestone=${encodeURIComponent(milestoneId)}`;
		const sortedTasks = sortForGroup(bucket.tasks);
		const dueDate = milestoneOf(bucket)?.dueDate;
		const milestone = { id: milestoneId, title: bucket.label, dueDate };
		// The task's own milestone is no drop target, as a Board column is none for its own cards.
		const isDragSource = draggedTask !== null && draggedTask.milestone === bucket.milestone;

		return (
			<MilestoneGroup
				key={bucket.key}
				name={bucket.label}
				count={isSearchActive ? tPlural(bucket.tasks.length, "milestones.matchOne", "milestones.matchOther") : bucket.total}
				{...groupToggle(bucket.key, bucket.total <= OPEN_MILESTONE_TASK_LIMIT)}
				summary={
					bucket.total > 0 || dueDate ? (
						<MilestoneSummary bucket={bucket} statuses={statuses} dueDate={dueDate} dateFormat={dateFormat} />
					) : undefined
				}
				actions={
					<>
						<Link to={listAddress} className={QUIET_CONTROL}>
							<TaskLayoutIcon layout="list" />
							{t("tasks.list")}
						</Link>
						<Link to={`/board?lane=milestone&milestone=${encodeURIComponent(milestoneId)}`} className={QUIET_CONTROL}>
							<TaskLayoutIcon layout="board" />
							{t("tasks.board")}
						</Link>
						<Link to={`/flow?milestone=${encodeURIComponent(milestoneId)}`} className={QUIET_CONTROL}>
							<TaskLayoutIcon layout="flow" />
							{t("tasks.flow")}
						</Link>
						<MilestoneActionsMenu
							milestone={milestone}
							actions={actions}
							onEdit={() => actions.openEdit(milestone)}
						/>
					</>
				}
				onDrop={canWrite && !isDragSource ? () => void moveTask(bucket) : undefined}
			>
				{sortedTasks.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth}>{draggedTask ? t("milestones.dropHere") : t("milestones.noTasks")}</MilestoneRowNote>
				) : (
					<>
						{sortedTasks.slice(0, MILESTONE_ROW_LIMIT).map(renderRow)}
						{sortedTasks.length > MILESTONE_ROW_LIMIT && (
							<MilestoneRowNote idWidth={idWidth}>
								<Link to={listAddress} className={NOTE_ACTION}>
									{t("milestones.viewAllTasks", { count: sortedTasks.length })}
								</Link>
							</MilestoneRowNote>
						)}
					</>
				)}
			</MilestoneGroup>
		);
	};

	const renderNoMilestoneGroup = () => {
		if (!noMilestoneBucket || !listsNoMilestoneGroup) return null;
		const shownTasks = showAllWithoutMilestone
			? tasksWithoutMilestone
			: tasksWithoutMilestone.slice(0, NO_MILESTONE_ROW_LIMIT);

		return (
			<MilestoneGroup
				name={t("tasks.noMilestone")}
				count={tasksWithoutMilestone.length}
				{...groupToggle(noMilestoneBucket.key, true)}
			>
				{tasksWithoutMilestone.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth}>{t("milestones.noActiveTasks")}</MilestoneRowNote>
				) : (
					<>
						{shownTasks.map(renderRow)}
						{tasksWithoutMilestone.length > NO_MILESTONE_ROW_LIMIT && (
							<MilestoneRowNote idWidth={idWidth}>
								<button
									type="button"
									onClick={() => setShowAllWithoutMilestone((showAll) => !showAll)}
									className={NOTE_ACTION}
								>
									{showAllWithoutMilestone
										? t("milestones.showLess")
										: t("milestones.showAllTasks", { count: tasksWithoutMilestone.length })}
								</button>
							</MilestoneRowNote>
						)}
					</>
				)}
			</MilestoneGroup>
		);
	};

	const showsArchivedMilestones = !isSearchActive && archivedMilestones.length > 0;
	const noMilestones = !isSearchActive && milestoneCount === 0 && archivedMilestones.length === 0;
	const milestonesTitle = localizedAppPage(APP_PAGES.milestones, t).label;

	return (
		<div className="flex min-h-full flex-col md:h-full">
			{/* Without tasks (an export of milestones only) there is nothing to search, and an export cannot add. */}
			{showTasks ? (
				<RecordIndexHeader
					title={milestonesTitle}
					count={milestoneCount}
					search={{ label: t("tasks.searchTasks"), value: searchQuery, onChange: changeSearch }}
					create={canWrite ? { label: t("milestones.newMilestone"), onClick: () => actions.openNew() } : undefined}
				/>
			) : (
				<PageHeader title={milestonesTitle} count={milestoneCount} />
			)}

			{/* From md up the header stays in place and only the groups below it scroll, as on the Tasks page. */}
			<div className="flex-1 md:min-h-0 md:overflow-y-auto">
				{actions.notices}

				{!showTasks ? (
					// An export without tasks lists each milestone with its due date.
					<ul role="list">
						{activeMilestones.map((bucket) => (
							<li
								key={bucket.key}
								className="flex min-h-[34px] flex-wrap items-center gap-x-3 border-t border-line-soft panel-gutter py-1.5 first:border-t-0"
							>
								<h3 className="min-w-0 text-sm font-semibold text-ink wrap-anywhere">{bucket.label}</h3>
								<MilestoneDueDate dueDate={milestoneOf(bucket)?.dueDate} dateFormat={dateFormat} />
							</li>
						))}
					</ul>
				) : search.error ? (
					<p role="alert">{search.error.message}</p>
				) : search.loading ? null : showsNoMatches ? (
					<div className="panel-gutter py-10 text-center text-sm text-ink-2">
						<p>{t("milestones.noTasksMatchSearch", { query: searchQueryTrimmed })}</p>
						<button type="button" onClick={() => changeSearch("")} className={`${QUIET_CONTROL} mt-2`}>
							{t("milestones.clearSearch")}
						</button>
					</div>
				) : (
					// relative keeps the rows' screen-reader-only labels inside the list, as in the Tasks list.
					<div className="relative @container">
						{renderNoMilestoneGroup()}
						{listedActiveMilestones.map(renderMilestoneGroup)}
						{listedCompletedMilestones.length > 0 && (
							<FoldedGroup
								name={t("milestones.completedMilestones")}
								count={listedCompletedMilestones.length}
								{...groupToggle(COMPLETED_GROUP_KEY, false)}
							>
								{listedCompletedMilestones.map(renderMilestoneGroup)}
							</FoldedGroup>
						)}
						{showsArchivedMilestones && (
							<FoldedGroup
								name={t("milestones.archivedMilestones")}
								count={archivedMilestones.length}
								{...groupToggle(ARCHIVED_GROUP_KEY, false)}
							>
								<ul role="list">
									{archivedMilestones.map((milestone) => (
										<ArchivedMilestoneRow
											key={milestone.id}
											milestone={milestone}
											actions={actions}
											dateFormat={dateFormat}
										/>
									))}
								</ul>
							</FoldedGroup>
						)}
					</div>
				)}

				{noMilestones && !noMilestoneBucket?.total && (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">{t("milestones.noMilestones")}</p>
				)}
			</div>

			{actions.dialogs}
		</div>
	);
}

interface MilestoneGroupProps extends Omit<GroupBarProps, "controls"> {
	/** Moves the dragged task to the group's milestone; absent where nothing can be dropped on the group. */
	onDrop?: () => void;
	/** The rows and the line under them. */
	children: ReactNode;
}

/**
 * One group of the page: its bar and, while open, its rows. While a row is dragged over a group that takes drops, the
 * group shows the Board's drop look, a teal dashed line inside its edge, drawn over the bar so a closed group shows it too.
 */
function MilestoneGroup({ onDrop, children, ...bar }: MilestoneGroupProps) {
	const rowsId = useId();
	// Set while a row is dragged over the group, as a Board column keeps it.
	const [isDragOver, setIsDragOver] = useState(false);
	const dropEvents = onDrop && {
		onDragOver: (event: DragEvent) => {
			event.preventDefault();
			event.dataTransfer.dropEffect = "move";
			setIsDragOver(true);
		},
		onDragLeave: (event: DragEvent) => {
			// Moving from one row of the group to another leaves an element inside the group, which is not leaving it.
			if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragOver(false);
		},
		onDrop: (event: DragEvent) => {
			event.preventDefault();
			setIsDragOver(false);
			onDrop();
		},
	};

	return (
		<div
			{...dropEvents}
			className={`border-t border-line-soft first:border-t-0 ${isDragOver ? "outline-2 -outline-offset-2 outline-dashed outline-accent-strong" : ""}`}
		>
			<GroupBar {...bar} controls={rowsId} />
			{bar.isOpen && (
				<ul id={rowsId} role="list">
					{children}
				</ul>
			)}
		</div>
	);
}

interface MilestoneSummaryProps {
	/** Counts and progress always come from all tasks in the milestone. */
	bucket: MilestoneBucket;
	statuses: string[];
	dueDate?: string;
	dateFormat?: string;
}

/** A milestone's progress, how many of its tasks are in each configured status, and its due date. */
function MilestoneSummary({ bucket, statuses, dueDate, dateFormat }: MilestoneSummaryProps) {
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
			{bucket.total > 0 && (
				<>
					<MilestoneProgress progress={bucket.progress} />
					<span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
						{statuses.map((status) => {
							const count = bucket.statusCounts[status] ?? 0;
							if (count === 0) return null;
							return (
								<span
									key={status}
									title={`${count} ${status}`}
									className="inline-flex items-center gap-1 font-mono text-[11.5px] font-medium text-ink-2"
								>
									<StatusMark status={status} statuses={statuses} decorative />
									{count}
									<span className="sr-only"> {status}</span>
								</span>
							);
						})}
					</span>
				</>
			)}
			<MilestoneDueDate dueDate={dueDate} dateFormat={dateFormat} />
		</div>
	);
}
