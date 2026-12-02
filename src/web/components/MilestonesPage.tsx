import { type DragEvent, type FormEvent, type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Milestone, MilestoneBucket, Task } from "../../types";
import { createTaskSearchIndex } from "../../utils/task-search";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { buildMilestoneBuckets, collectArchivedMilestoneKeys, milestoneKey, summarizeMilestoneTasks } from "../utils/milestones";
import ActionsMenu from "./ActionsMenu";
import MilestoneProgress from "./MilestoneProgress";
import MilestoneTaskRow, { MilestoneRowNote, type MilestoneTaskDrag } from "./MilestoneTaskRow";
import Modal from "./Modal";
import { PageHeader } from "./PageHeader";
import { RecordIndexHeader } from "./RecordPage";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import { SuccessToast } from "./SuccessToast";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";
import { TaskLayoutIcon } from "./TaskToolbar";

type RemoveTaskHandling = "clear" | "reassign";

interface MilestonesPageProps {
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

// The quiet controls of the page: a milestone's List and Board, and Clear search. They look like Expand in the head of a
// task panel.
const QUIET_CONTROL =
	"inline-flex compact-control items-center gap-1 px-1.5 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring";
// An action in the line under a group's rows, such as Show all.
const NOTE_ACTION = "rounded-[4px] font-medium text-ink-2 transition-colors duration-200 hover:text-ink hover:underline focus-ring";
const DIALOG_FIELD = "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink focus-ring";

/**
 * The Milestones page: the tasks of each milestone, and the tasks without one, in groups that look like the status
 * groups of the Tasks list. A task moves to another milestone by dragging its row onto that milestone's group. Each
 * milestone links to its List and Board on the Tasks page; Edit, Archive and Remove are in its More actions menu.
 */
export default function MilestonesPage({
	tasks,
	statuses,
	priorities,
	milestoneEntities,
	archivedMilestones,
	onRefreshData,
	dateFormat,
}: MilestonesPageProps) {
	const { apiClient, canWrite, sections } = useBrowserAccess();
	const showTasks = sections.tasks;
	const [searchQuery, setSearchQuery] = useState("");
	// Only the groups a person opened or closed are recorded; every other group follows its default.
	const [openByKey, setOpenByKey] = useState<Record<string, boolean>>({});
	const [showAllWithoutMilestone, setShowAllWithoutMilestone] = useState(false);
	const [showCompleted, setShowCompleted] = useState(false);
	const completedListId = useId();

	const [draggedTask, setDraggedTask] = useState<Task | null>(null);
	const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

	const [success, setSuccess] = useState<string | null>(null);
	const [archiving, setArchiving] = useState<MilestoneBucket | null>(null);
	const [archiveError, setArchiveError] = useState<string | null>(null);

	// One dialog is open at a time, so the three share their error line.
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [showAddModal, setShowAddModal] = useState(false);
	const [newMilestone, setNewMilestone] = useState("");
	const [newMilestoneDueDate, setNewMilestoneDueDate] = useState("");
	const [isAdding, setIsAdding] = useState(false);

	const [editingBucket, setEditingBucket] = useState<MilestoneBucket | null>(null);
	const [editMilestoneName, setEditMilestoneName] = useState("");
	const [editMilestoneDueDate, setEditMilestoneDueDate] = useState("");
	const [isUpdating, setIsUpdating] = useState(false);

	const [removingBucket, setRemovingBucket] = useState<MilestoneBucket | null>(null);
	const [removeTaskHandling, setRemoveTaskHandling] = useState<RemoveTaskHandling>("clear");
	const [removeReassignTo, setRemoveReassignTo] = useState("");
	const [isRemoving, setIsRemoving] = useState(false);

	useEffect(() => {
		if (!success) return;
		const timer = setTimeout(() => setSuccess(null), 3000);
		return () => clearTimeout(timer);
	}, [success]);

	const archivedMilestoneIds = useMemo(
		() => collectArchivedMilestoneKeys(archivedMilestones, milestoneEntities),
		[archivedMilestones, milestoneEntities],
	);
	const allMilestoneEntities = useMemo(
		() => [...milestoneEntities, ...archivedMilestones],
		[milestoneEntities, archivedMilestones],
	);
	const buckets = useMemo(
		() => buildMilestoneBuckets(tasks, milestoneEntities, statuses, { archivedMilestoneIds, archivedMilestones }),
		[tasks, milestoneEntities, statuses, archivedMilestoneIds, archivedMilestones],
	);
	// The groups nobody has opened or closed: the group without a milestone starts open, and a milestone starts open
	// while it has at most OPEN_MILESTONE_TASK_LIMIT tasks, counted before the search narrows them.
	const startsOpen = useMemo(
		() =>
			new Map(buckets.map((bucket) => [bucket.key, bucket.isNoMilestone || bucket.total <= OPEN_MILESTONE_TASK_LIMIT])),
		[buckets],
	);
	const searchQueryTrimmed = searchQuery.trim();
	const isSearchActive = showTasks && searchQueryTrimmed.length > 0;
	const visibleBuckets = useMemo(() => {
		if (!isSearchActive) {
			return buckets;
		}

		// The shared task index, so a query means here what it means in the CLI, the TUI, and the
		// rest of the web. The buckets are already loaded, so this filters them in place.
		const matchedTaskIds = new Set(
			createTaskSearchIndex(buckets.flatMap((bucket) => bucket.tasks))
				.search({ query: searchQueryTrimmed })
				.map((task) => task.id),
		);

		return buckets.map((bucket) => {
			const filteredTasks = bucket.tasks.filter((task) => matchedTaskIds.has(task.id));
			return { ...bucket, tasks: filteredTasks, ...summarizeMilestoneTasks(filteredTasks, statuses) };
		});
	}, [buckets, isSearchActive, searchQueryTrimmed, statuses]);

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
	const removeReassignOptions = useMemo(() => {
		const currentMilestoneId = removingBucket?.milestone;
		return milestoneEntities.filter(
			(milestone) => !currentMilestoneId || milestoneKey(milestone.id) !== milestoneKey(currentMilestoneId),
		);
	}, [milestoneEntities, removingBucket]);
	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the titles of every group, as in the
	// Tasks list.
	const idWidth = `${Math.max(0, ...visibleBuckets.flatMap((bucket) => bucket.tasks.map((task) => task.id.length)))}ch`;

	const isGroupOpen = (bucket: MilestoneBucket) => openByKey[bucket.key] ?? (startsOpen.get(bucket.key) === true);
	const toggleGroup = (bucket: MilestoneBucket) =>
		setOpenByKey((current) => ({ ...current, [bucket.key]: !isGroupOpen(bucket) }));
	const dueDateOf = (bucket: MilestoneBucket) =>
		allMilestoneEntities.find((milestone) => milestoneKey(milestone.id) === milestoneKey(bucket.milestone ?? ""))
			?.dueDate;

	// Dragging a row onto a milestone's group moves its task to that milestone.
	const taskDrag: MilestoneTaskDrag | undefined = canWrite
		? {
				start: (task) => setDraggedTask(task),
				end: () => {
					setDraggedTask(null);
					setDropTargetKey(null);
				},
			}
		: undefined;

	const handleDrop = async (event: DragEvent, bucket: MilestoneBucket) => {
		event.preventDefault();
		setDropTargetKey(null);
		const task = draggedTask;
		setDraggedTask(null);
		// A drop on the task's own milestone changes nothing, so it sends nothing.
		if (!task || task.milestone === bucket.milestone) return;

		try {
			await apiClient.updateTask(task.id, { milestone: bucket.milestone });
			await onRefreshData?.();
		} catch (err) {
			console.error("Failed to update task milestone:", err);
		}
	};

	const dragOverGroup = (event: DragEvent, bucket: MilestoneBucket) => {
		event.preventDefault();
		event.dataTransfer.dropEffect = "move";
		setDropTargetKey(bucket.key);
	};

	// Moving from one row of a group to another leaves an element inside the group, which is not leaving the group.
	const leaveGroup = (event: DragEvent) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTargetKey(null);
	};

	// What makes a milestone's group a drop target, as a Board column is one.
	const dropOnto = (bucket: MilestoneBucket): GroupDrop | undefined => {
		if (!canWrite) return undefined;
		return {
			isTarget: dropTargetKey === bucket.key,
			onDragOver: (event) => dragOverGroup(event, bucket),
			onDragLeave: leaveGroup,
			onDrop: (event) => void handleDrop(event, bucket),
		};
	};

	const closeAddModal = () => {
		setShowAddModal(false);
		setNewMilestone("");
		setNewMilestoneDueDate("");
		setDialogError(null);
	};

	const handleAddMilestone = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const value = newMilestone.trim();
		if (!value) {
			setDialogError("Milestone name cannot be empty.");
			return;
		}

		setIsAdding(true);
		setDialogError(null);
		try {
			await apiClient.createMilestone(value, undefined, newMilestoneDueDate || undefined);
			closeAddModal();
			setSuccess(`Added milestone "${value}"`);
			await onRefreshData?.();
		} catch (err) {
			console.error("Failed to add milestone:", err);
			setDialogError(err instanceof Error ? err.message : "Failed to add milestone.");
		} finally {
			setIsAdding(false);
		}
	};

	const handleArchiveMilestone = async (bucket: MilestoneBucket) => {
		if (!bucket.milestone) return;

		const label = bucket.label || bucket.milestone;
		const confirmed = window.confirm(
			`Archive milestone "${label}"? This moves it to backlog/archive/milestones and hides it from the milestones view.`,
		);
		if (!confirmed) return;

		setArchiving(bucket);
		setArchiveError(null);
		try {
			await apiClient.archiveMilestone(bucket.milestone);
			setSuccess(`Archived milestone "${label}"`);
			await onRefreshData?.();
		} catch (err) {
			console.error("Failed to archive milestone:", err);
			setArchiveError(err instanceof Error ? err.message : "Failed to archive milestone.");
		} finally {
			setArchiving(null);
		}
	};

	const findDuplicateMilestone = (title: string, currentMilestoneId?: string): Milestone | undefined => {
		const titleKey = milestoneKey(title);
		if (!titleKey) return undefined;
		return milestoneEntities.find((milestone) => {
			if (currentMilestoneId && milestoneKey(milestone.id) === milestoneKey(currentMilestoneId)) {
				return false;
			}
			return milestoneKey(milestone.title) === titleKey || milestoneKey(milestone.id) === titleKey;
		});
	};

	const findActiveMilestone = (bucket: MilestoneBucket) =>
		milestoneEntities.find((candidate) => milestoneKey(candidate.id) === milestoneKey(bucket.milestone));

	const openEditModal = (bucket: MilestoneBucket) => {
		if (!bucket.milestone) return;
		setEditingBucket(bucket);
		setEditMilestoneName(bucket.label || bucket.milestone);
		setEditMilestoneDueDate(findActiveMilestone(bucket)?.dueDate ?? "");
		setDialogError(null);
	};

	const closeEditModal = () => {
		setEditingBucket(null);
		setEditMilestoneName("");
		setEditMilestoneDueDate("");
		setDialogError(null);
	};

	const handleUpdateMilestone = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const bucket = editingBucket;
		if (!bucket?.milestone) return;

		const value = editMilestoneName.trim();
		if (!value) {
			setDialogError("Milestone name cannot be empty.");
			return;
		}

		const previousLabel = bucket.label || bucket.milestone;
		const dueDate = editMilestoneDueDate || null;
		// Saving the name and due date the milestone already has changes nothing, so it sends nothing.
		if (value === previousLabel && dueDate === (findActiveMilestone(bucket)?.dueDate || null)) {
			closeEditModal();
			return;
		}

		const duplicate = findDuplicateMilestone(value, bucket.milestone);
		if (duplicate) {
			setDialogError(`Milestone "${duplicate.title}" already exists.`);
			return;
		}

		setIsUpdating(true);
		setDialogError(null);
		try {
			await apiClient.updateMilestone(bucket.milestone, value, dueDate);
			closeEditModal();
			setSuccess(previousLabel === value ? `Updated milestone "${value}"` : `Renamed milestone "${previousLabel}" to "${value}"`);
			await onRefreshData?.();
		} catch (err) {
			console.error("Failed to update milestone:", err);
			setDialogError(err instanceof Error ? err.message : "Failed to update milestone.");
		} finally {
			setIsUpdating(false);
		}
	};

	const openRemoveModal = (bucket: MilestoneBucket) => {
		if (!bucket.milestone) return;
		const fallbackMilestone = milestoneEntities.find(
			(milestone) => milestoneKey(milestone.id) !== milestoneKey(bucket.milestone),
		);
		setRemovingBucket(bucket);
		setRemoveTaskHandling("clear");
		setRemoveReassignTo(fallbackMilestone?.id ?? "");
		setDialogError(null);
	};

	const closeRemoveModal = () => {
		setRemovingBucket(null);
		setRemoveTaskHandling("clear");
		setRemoveReassignTo("");
		setDialogError(null);
	};

	const handleRemoveMilestone = async () => {
		const bucket = removingBucket;
		if (!bucket?.milestone) return;
		const selectedTaskHandling = removeTaskHandling;
		const selectedReassignTo = removeReassignTo.trim();
		if (selectedTaskHandling === "reassign" && !selectedReassignTo) {
			setDialogError("Choose a milestone to reassign tasks to.");
			return;
		}

		const label = bucket.label || bucket.milestone;
		setIsRemoving(true);
		setDialogError(null);
		try {
			await apiClient.removeMilestone(bucket.milestone, {
				taskHandling: selectedTaskHandling,
				reassignTo: selectedTaskHandling === "reassign" ? selectedReassignTo : undefined,
			});
			closeRemoveModal();
			setSuccess(
				selectedTaskHandling === "reassign"
					? `Removed milestone "${label}" and reassigned its tasks`
					: `Removed milestone "${label}" and left its tasks without a milestone`,
			);
			await onRefreshData?.();
		} catch (err) {
			console.error("Failed to remove milestone:", err);
			setDialogError(err instanceof Error ? err.message : "Failed to remove milestone.");
		} finally {
			setIsRemoving(false);
		}
	};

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
	const hasGripColumn = taskDrag !== undefined;

	const renderMilestoneGroup = (bucket: MilestoneBucket) => {
		const milestoneId = bucket.milestone ?? "";
		const listAddress = `/tasks?milestone=${encodeURIComponent(milestoneId)}`;
		const sortedTasks = sortForGroup(bucket.tasks);

		return (
			<MilestoneGroup
				key={bucket.key}
				name={bucket.label}
				count={bucket.total}
				isOpen={isGroupOpen(bucket)}
				onToggle={() => toggleGroup(bucket)}
				summary={
					<MilestoneSummary bucket={bucket} statuses={statuses} dueDate={dueDateOf(bucket)} dateFormat={dateFormat} />
				}
				actions={
					<>
						<Link to={listAddress} className={QUIET_CONTROL}>
							<TaskLayoutIcon layout="list" />
							List
						</Link>
						<Link to={`/board?lane=milestone&milestone=${encodeURIComponent(milestoneId)}`} className={QUIET_CONTROL}>
							<TaskLayoutIcon layout="board" />
							Board
						</Link>
						{canWrite && (
							<div className="relative">
								<ActionsMenu
									label="More actions"
									disabled={archiving?.key === bucket.key}
									menuClassName="absolute right-0 top-full mt-1 w-max min-w-40"
									actions={[
										{ label: "Edit", onSelect: () => openEditModal(bucket) },
										{ label: "Archive", onSelect: () => void handleArchiveMilestone(bucket) },
										{ label: "Remove", onSelect: () => openRemoveModal(bucket) },
									]}
								/>
							</div>
						)}
					</>
				}
				drop={dropOnto(bucket)}
			>
				{sortedTasks.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth} hasGripColumn={hasGripColumn}>
						{draggedTask ? "Drop here" : "No tasks"}
					</MilestoneRowNote>
				) : (
					<>
						{sortedTasks.slice(0, MILESTONE_ROW_LIMIT).map(renderRow)}
						{sortedTasks.length > MILESTONE_ROW_LIMIT && (
							<MilestoneRowNote idWidth={idWidth} hasGripColumn={hasGripColumn}>
								<Link to={listAddress} className={NOTE_ACTION}>
									View all {sortedTasks.length} tasks
								</Link>
							</MilestoneRowNote>
						)}
					</>
				)}
			</MilestoneGroup>
		);
	};

	const renderNoMilestoneGroup = () => {
		if (!noMilestoneBucket || (!isSearchActive && noMilestoneBucket.total === 0)) return null;

		// The group lists the tasks that are not done; its empty line says that the done ones are hidden.
		const activeTasks = sortForGroup(noMilestoneBucket.tasks.filter((task) => !isTerminalStatus(task.status, statuses)));
		const shownTasks = showAllWithoutMilestone ? activeTasks : activeTasks.slice(0, NO_MILESTONE_ROW_LIMIT);

		return (
			<MilestoneGroup
				name="No milestone"
				count={activeTasks.length}
				isOpen={isGroupOpen(noMilestoneBucket)}
				onToggle={() => toggleGroup(noMilestoneBucket)}
			>
				{activeTasks.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth} hasGripColumn={hasGripColumn}>
						{isSearchActive ? "No matching tasks" : "No active tasks. Completed tasks are hidden."}
					</MilestoneRowNote>
				) : (
					<>
						{shownTasks.map(renderRow)}
						{activeTasks.length > NO_MILESTONE_ROW_LIMIT && (
							<MilestoneRowNote idWidth={idWidth} hasGripColumn={hasGripColumn}>
								<button type="button" onClick={() => setShowAllWithoutMilestone((showAll) => !showAll)} className={NOTE_ACTION}>
									{showAllWithoutMilestone ? "Show less" : `Show all ${activeTasks.length} tasks`}
								</button>
							</MilestoneRowNote>
						)}
					</>
				)}
			</MilestoneGroup>
		);
	};

	const hasSearchMatches = visibleBuckets.some((bucket) => bucket.total > 0);
	const showSearchNoMatchHint = isSearchActive && !hasSearchMatches;
	const noMilestones = !isSearchActive && milestoneCount === 0;
	const canReassignRemovedMilestone = removeReassignOptions.length > 0;

	return (
		<div className="flex min-h-full flex-col md:h-full">
			{/* Without tasks (an export of milestones only) there is nothing to search, and an export cannot add. */}
			{showTasks ? (
				<RecordIndexHeader
					title={APP_PAGES.milestones.label}
					count={milestoneCount}
					search={{ label: "Search tasks", value: searchQuery, onChange: setSearchQuery }}
					create={canWrite ? { label: "New milestone", onClick: () => setShowAddModal(true) } : undefined}
				/>
			) : (
				<PageHeader title={APP_PAGES.milestones.label} count={milestoneCount} />
			)}

			{/* From md up the header stays in place and only the groups below it scroll, as on the Tasks page. */}
			<div className="flex-1 md:min-h-0 md:overflow-y-auto">
				{archiving && (
					<p role="status" className="border-b border-line-soft panel-gutter py-2.5 text-sm text-ink-2">
						{`Archiving "${archiving.label}"…`}
					</p>
				)}
				{archiveError && (
					<p role="alert" className="border-b border-line-soft panel-gutter py-2.5 text-sm text-blocked">
						{archiveError}
					</p>
				)}
				{showSearchNoMatchHint && (
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft panel-gutter py-2.5 text-sm text-ink-2">
						<p>{`No tasks match "${searchQueryTrimmed}"`}</p>
						<button type="button" onClick={() => setSearchQuery("")} className={QUIET_CONTROL}>
							Clear search
						</button>
					</div>
				)}

				{showTasks ? (
					// relative keeps the rows' screen-reader-only labels inside the list, as in the Tasks list.
					<div className="relative @container">
						{renderNoMilestoneGroup()}
						{activeMilestones.map(renderMilestoneGroup)}
						{completedMilestones.length > 0 && (
							<>
								<h2 className="flex h-[34px] items-center border-t border-line-soft panel-gutter first:border-t-0">
									{isSearchActive ? (
										<span className="section-caption flex items-center gap-2">
											Completed milestones
											<span className="tracking-normal">{completedMilestones.length}</span>
										</span>
									) : (
										<button
											type="button"
											aria-expanded={showCompleted}
											aria-controls={completedListId}
											onClick={() => setShowCompleted((open) => !open)}
											className="section-caption flex items-center gap-2 rounded-[4px] transition-colors duration-200 hover:text-ink focus-ring"
										>
											<Chevron isOpen={showCompleted} />
											Completed milestones
											<span className="tracking-normal">{completedMilestones.length}</span>
										</button>
									)}
								</h2>
								{(isSearchActive || showCompleted) && (
									<div id={completedListId}>{completedMilestones.map(renderMilestoneGroup)}</div>
								)}
							</>
						)}
					</div>
				) : (
					// An export without tasks lists each milestone with its due date.
					<ul role="list">
						{activeMilestones.map((bucket) => (
							<li
								key={bucket.key}
								className="flex min-h-[34px] flex-wrap items-center gap-x-3 border-t border-line-soft panel-gutter py-1.5 first:border-t-0"
							>
								<h3 className="min-w-0 text-sm font-semibold text-ink wrap-anywhere">{bucket.label}</h3>
								<MilestoneDueDate dueDate={dueDateOf(bucket)} dateFormat={dateFormat} />
							</li>
						))}
					</ul>
				)}

				{noMilestones && !noMilestoneBucket?.total && (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">No milestones yet</p>
				)}
			</div>

			<Modal isOpen={canWrite && showAddModal} onClose={closeAddModal} title="New milestone" maxWidthClass="max-w-md">
				<form onSubmit={handleAddMilestone} className="space-y-4">
					<div className="space-y-2">
						<label htmlFor="new-milestone-name" className="text-sm font-medium text-ink">
							Milestone name
						</label>
						<input
							id="new-milestone-name"
							type="text"
							value={newMilestone}
							onChange={(event) => {
								setNewMilestone(event.target.value);
								setDialogError(null);
							}}
							placeholder="e.g. Release 1.0"
							autoFocus
							className={DIALOG_FIELD}
						/>
						{dialogError && <p className="text-xs text-blocked">{dialogError}</p>}
					</div>
					<div className="space-y-2">
						<label htmlFor="new-milestone-due-date" className="text-sm font-medium text-ink">
							Due
						</label>
						<input
							id="new-milestone-due-date"
							type="date"
							value={newMilestoneDueDate}
							onChange={(event) => setNewMilestoneDueDate(event.target.value)}
							className={DIALOG_FIELD}
						/>
					</div>
					<div className="flex justify-end gap-2">
						<button type="button" onClick={closeAddModal} className={SECONDARY_BUTTON}>
							Cancel
						</button>
						<button type="submit" disabled={isAdding || !newMilestone.trim()} className={PRIMARY_BUTTON}>
							{isAdding ? "Saving..." : "Create"}
						</button>
					</div>
				</form>
			</Modal>

			<Modal isOpen={canWrite && editingBucket !== null} onClose={closeEditModal} title="Edit milestone" maxWidthClass="max-w-md">
				<form onSubmit={handleUpdateMilestone} className="space-y-4">
					<div className="space-y-2">
						<label htmlFor="edit-milestone-name" className="text-sm font-medium text-ink">
							Milestone name
						</label>
						<input
							id="edit-milestone-name"
							type="text"
							value={editMilestoneName}
							onInput={(event) => {
								setEditMilestoneName((event.target as HTMLInputElement).value);
								setDialogError(null);
							}}
							autoFocus
							className={DIALOG_FIELD}
						/>
						<p className="text-xs text-ink-3">Renaming updates local tasks that reference this milestone.</p>
						{dialogError && <p className="text-xs text-blocked">{dialogError}</p>}
					</div>
					<div className="space-y-2">
						<label htmlFor="edit-milestone-due-date" className="text-sm font-medium text-ink">
							Due
						</label>
						<input
							id="edit-milestone-due-date"
							type="date"
							value={editMilestoneDueDate}
							onChange={(event) => setEditMilestoneDueDate(event.target.value)}
							className={DIALOG_FIELD}
						/>
					</div>
					<div className="flex justify-end gap-2">
						<button type="button" onClick={closeEditModal} className={SECONDARY_BUTTON}>
							Cancel
						</button>
						<button type="submit" disabled={isUpdating || !editMilestoneName.trim()} className={PRIMARY_BUTTON}>
							{isUpdating ? "Saving..." : "Save"}
						</button>
					</div>
				</form>
			</Modal>

			<Modal isOpen={canWrite && removingBucket !== null} onClose={closeRemoveModal} title="Remove milestone" maxWidthClass="max-w-md">
				<div className="space-y-4">
					<p className="text-sm text-ink-2">{`Choose what happens to the tasks of "${removingBucket?.label ?? ""}".`}</p>
					<div className="space-y-3">
						<label className="flex cursor-pointer items-start gap-3 rounded-control border border-line px-3 py-3 text-sm text-ink-2">
							<input
								type="radio"
								name="remove-milestone-task-handling"
								value="clear"
								checked={removeTaskHandling === "clear"}
								onChange={() => {
									setRemoveTaskHandling("clear");
									setDialogError(null);
								}}
								className="accent-ink focus-ring mt-0.5"
							/>
							<span>
								<span className="block font-medium text-ink">Leave tasks without a milestone</span>
								<span className="block text-xs text-ink-3">Clear this milestone from matching local tasks.</span>
							</span>
						</label>
						<label className="flex cursor-pointer items-start gap-3 rounded-control border border-line px-3 py-3 text-sm text-ink-2">
							<input
								type="radio"
								name="remove-milestone-task-handling"
								value="reassign"
								checked={removeTaskHandling === "reassign"}
								disabled={!canReassignRemovedMilestone}
								onChange={() => {
									setRemoveTaskHandling("reassign");
									setDialogError(null);
								}}
								className="accent-ink focus-ring mt-0.5"
							/>
							<span className="flex-1">
								<span className="block font-medium text-ink">Reassign tasks</span>
								<span className="block text-xs text-ink-3">Move matching local tasks to another milestone.</span>
								<select
									value={removeReassignTo}
									onChange={(event) => {
										setRemoveReassignTo(event.target.value);
										setDialogError(null);
									}}
									disabled={removeTaskHandling !== "reassign" || !canReassignRemovedMilestone}
									className={`${DIALOG_FIELD} mt-2 disabled:opacity-60`}
								>
									{removeReassignOptions.map((milestone) => (
										<option key={milestone.id} value={milestone.id}>
											{milestone.title}
										</option>
									))}
								</select>
							</span>
						</label>
					</div>
					{dialogError && <p className="text-xs text-blocked">{dialogError}</p>}
					<div className="flex justify-end gap-2">
						<button type="button" onClick={closeRemoveModal} className={SECONDARY_BUTTON}>
							Cancel
						</button>
						<button
							type="button"
							onClick={() => void handleRemoveMilestone()}
							disabled={isRemoving || (removeTaskHandling === "reassign" && !removeReassignTo)}
							className={PRIMARY_BUTTON}
						>
							{isRemoving ? "Removing..." : "Remove milestone"}
						</button>
					</div>
				</div>
			</Modal>

			{success && <SuccessToast message={success} onDismiss={() => setSuccess(null)} />}
		</div>
	);
}

/** What makes a group a drop target for the rows dragged onto it. */
interface GroupDrop {
	isTarget: boolean;
	onDragOver: (event: DragEvent) => void;
	onDragLeave: (event: DragEvent) => void;
	onDrop: (event: DragEvent) => void;
}

interface MilestoneGroupProps {
	/** A milestone's title, or "No milestone". */
	name: string;
	/** How many of the group's tasks it lists, after the search. */
	count: number;
	isOpen: boolean;
	onToggle: () => void;
	/** A milestone's due date, counts per status and progress. */
	summary?: ReactNode;
	/** A milestone's List and Board links and its More actions. */
	actions?: ReactNode;
	/** Present where a task can be dropped on the group to move it to the group's milestone. */
	drop?: GroupDrop;
	/** The rows and the line under them. */
	children: ReactNode;
}

/**
 * One group of the page in the look of a status group of the Tasks list: a header that opens and closes the rows, with
 * the name and the count. A milestone's header also holds its summary and its actions; below sm the summary takes a
 * second line, so nothing is cut off on a phone. The group under a dragged row gets the drop look of a Board column.
 */
function MilestoneGroup({ name, count, isOpen, onToggle, summary, actions, drop, children }: MilestoneGroupProps) {
	const rowsId = useId();
	return (
		<div
			onDragOver={drop?.onDragOver}
			onDragLeave={drop?.onDragLeave}
			onDrop={drop?.onDrop}
			className={`border-t border-line-soft transition-colors duration-200 first:border-t-0 ${drop?.isTarget ? "bg-hover" : ""}`}
		>
			<div className="flex min-h-[34px] flex-wrap items-center gap-x-2 bg-surface-2 panel-gutter sm:flex-nowrap">
				<h3 className="flex min-h-[34px] min-w-0 flex-1 self-stretch">
					<button
						type="button"
						aria-expanded={isOpen}
						aria-controls={rowsId}
						onClick={onToggle}
						className="flex w-full min-w-0 items-center gap-2 rounded-[6px] text-left text-sm font-semibold text-ink focus-ring"
					>
						<Chevron isOpen={isOpen} />
						<span className="truncate">{name}</span>
						<span className="font-mono text-[11.5px] font-medium text-ink-3">{count}</span>
					</button>
				</h3>
				{actions && <div className="flex shrink-0 items-center gap-0.5 sm:order-last">{actions}</div>}
				{/* Hidden while the summary has nothing to show: a milestone without tasks and without a due date. */}
				{summary && <div className="w-full pb-2 empty:hidden sm:w-auto sm:pb-0">{summary}</div>}
			</div>
			{isOpen && (
				<ul id={rowsId} role="list">
					{children}
				</ul>
			)}
		</div>
	);
}

interface MilestoneSummaryProps {
	/** The milestone's group, with the tasks the search keeps. */
	bucket: MilestoneBucket;
	statuses: string[];
	dueDate?: string;
	dateFormat?: string;
}

/** A milestone's due date, how many of its tasks are in each configured status, and its progress. */
function MilestoneSummary({ bucket, statuses, dueDate, dateFormat }: MilestoneSummaryProps) {
	if (!dueDate && bucket.total === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
			<MilestoneDueDate dueDate={dueDate} dateFormat={dateFormat} />
			{bucket.total > 0 && (
				<>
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
					<MilestoneProgress progress={bucket.progress} />
				</>
			)}
		</div>
	);
}

function MilestoneDueDate({ dueDate, dateFormat }: { dueDate?: string; dateFormat?: string }) {
	if (!dueDate) return null;
	return (
		<span className="whitespace-nowrap text-xs text-ink-2">
			Due: <StoredDate value={dueDate} dateFormat={dateFormat} />
		</span>
	);
}

function Chevron({ isOpen }: { isOpen: boolean }) {
	return (
		<svg
			viewBox="0 0 16 16"
			className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? "" : "-rotate-90"}`}
			aria-hidden="true"
		>
			<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}
