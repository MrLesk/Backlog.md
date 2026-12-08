import { type DragEvent, type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Milestone, MilestoneBucket, Task } from "../../types";
import { NO_MILESTONE_FILTER_LABEL } from "../../utils/milestone-filter.ts";
import { createTaskSearchIndex } from "../../utils/task-search";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTheme } from "../contexts/ThemeContext";
import { APP_PAGES } from "../lib/app-pages";
import { buildMilestoneBuckets, collectArchivedMilestoneKeys, milestoneKey, summarizeMilestoneTasks } from "../utils/milestones";
import ActionsMenu from "./ActionsMenu";
import MermaidMarkdown from "./MermaidMarkdown";
import MilestoneDialog, { DIALOG_FIELD } from "./MilestoneDialog";
import MilestoneProgress from "./MilestoneProgress";
import MilestoneTaskRow, { MilestoneRowNote, type MilestoneTaskDrag } from "./MilestoneTaskRow";
import Modal from "./Modal";
import { PageHeader } from "./PageHeader";
import { RecordIndexHeader } from "./RecordPage";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import { SuccessToast } from "./SuccessToast";
import { QUIET_CONTROL, SECONDARY_BUTTON } from "./TaskPageLayout";
import { TaskLayoutIcon } from "./TaskToolbar";

type RemoveTaskHandling = "clear" | "reassign";

/** The dialog that is open: the one that creates a milestone, or the one that edits a milestone. */
type MilestoneDialogState = { mode: "new" } | { mode: "edit"; bucket: MilestoneBucket };

// A milestone created without a description stores "Milestone: <title>", which only repeats its name.
const ownDescription = (milestone: Milestone | undefined): string => {
	const description = milestone?.description.trim() ?? "";
	return description === `Milestone: ${milestone?.title}` ? "" : description;
};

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
// The key of the Completed milestones group among the open groups, named like core's key for the tasks without a
// milestone ("__none").
const COMPLETED_GROUP_KEY = "__completed";

// An action in the line under a group's rows, such as Show all.
const NOTE_ACTION = "rounded-[4px] font-medium text-ink-2 transition-colors duration-200 hover:text-ink hover:underline focus-ring";
// Remove deletes the milestone's file, so its confirm button has the blocked color of destructive actions.
const DESTRUCTIVE_BUTTON =
	"inline-flex compact-control items-center bg-blocked px-2.5 text-xs font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring disabled:opacity-50";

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
	// The groups a person opened or closed; every other group follows its default. A search lists only the groups with
	// matches, open, so it keeps its own record, which ends with the search.
	const [openByKey, setOpenByKey] = useState<Record<string, boolean>>({});
	const [openInSearchByKey, setOpenInSearchByKey] = useState<Record<string, boolean>>({});
	const [showAllWithoutMilestone, setShowAllWithoutMilestone] = useState(false);
	const completedListId = useId();

	const [draggedTask, setDraggedTask] = useState<Task | null>(null);

	const [success, setSuccess] = useState<string | null>(null);
	// A failed archive or move, under the header until the next action succeeds or the person dismisses it.
	const [pageError, setPageError] = useState<string | null>(null);
	const [archiving, setArchiving] = useState<MilestoneBucket | null>(null);

	const [milestoneDialog, setMilestoneDialog] = useState<MilestoneDialogState | null>(null);
	const [viewingBucket, setViewingBucket] = useState<MilestoneBucket | null>(null);
	// The details dialog's description while a checkbox click in it is saving, so the box shows its new state at once.
	const [savingDescription, setSavingDescription] = useState<string | null>(null);
	const [descriptionError, setDescriptionError] = useState<string | null>(null);
	const { theme } = useTheme();

	const [removingBucket, setRemovingBucket] = useState<MilestoneBucket | null>(null);
	const [removeTaskHandling, setRemoveTaskHandling] = useState<RemoveTaskHandling>("clear");
	const [removeReassignTo, setRemoveReassignTo] = useState("");
	const [removeError, setRemoveError] = useState<string | null>(null);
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
	const buckets = useMemo(
		() => buildMilestoneBuckets(tasks, milestoneEntities, statuses, { archivedMilestoneIds, archivedMilestones }),
		[tasks, milestoneEntities, statuses, archivedMilestoneIds, archivedMilestones],
	);
	// The group without a milestone starts open, and a milestone starts open while it has at most
	// OPEN_MILESTONE_TASK_LIMIT tasks, counted before a search narrows them.
	const defaultOpenByKey = useMemo(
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
	const listsNoMilestoneGroup = isSearchActive ? tasksWithoutMilestone.length > 0 : (noMilestoneBucket?.total ?? 0) > 0;
	const listedActiveMilestones = isSearchActive ? activeMilestones.filter((bucket) => bucket.total > 0) : activeMilestones;
	const listedCompletedMilestones = isSearchActive
		? completedMilestones.filter((bucket) => bucket.total > 0)
		: completedMilestones;
	const showsNoMatches =
		isSearchActive &&
		!listsNoMilestoneGroup &&
		listedActiveMilestones.length === 0 &&
		listedCompletedMilestones.length === 0;

	const changeSearch = (query: string) => {
		setSearchQuery(query);
		if (!query.trim()) setOpenInSearchByKey({});
	};

	// The toggle of a group: open as the person left it, else as its default; while searching, open until closed.
	const groupToggle = (key: string, openByDefault: boolean) => {
		const isOpen = isSearchActive ? (openInSearchByKey[key] ?? true) : (openByKey[key] ?? openByDefault);
		const setOpen = isSearchActive ? setOpenInSearchByKey : setOpenByKey;
		return { isOpen, onToggle: () => setOpen((current) => ({ ...current, [key]: !isOpen })) };
	};

	const milestoneOf = (bucket: MilestoneBucket) =>
		milestoneEntities.find((milestone) => milestoneKey(milestone.id) === milestoneKey(bucket.milestone));

	// A finished action: its message shows for three seconds, and the error of an earlier one goes.
	const showSuccess = (message: string) => {
		setPageError(null);
		setSuccess(message);
	};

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
			setPageError(null);
			await onRefreshData?.();
		} catch (err) {
			setPageError(`Could not move ${task.id} to ${bucket.label}: ${err instanceof Error ? err.message : String(err)}`);
		}
	};

	const createMilestone = async (name: string, dueDate: string) => {
		await apiClient.createMilestone(name, undefined, dueDate || undefined);
		setMilestoneDialog(null);
		showSuccess(`Added milestone "${name}"`);
		await onRefreshData?.();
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

	const updateMilestone = async (bucket: MilestoneBucket, name: string, dueDate: string, description: string) => {
		if (!bucket.milestone) return;
		const milestone = milestoneOf(bucket);
		// Saving the name, due date and description the milestone already has changes nothing, so it sends nothing.
		if (
			name === bucket.label &&
			dueDate === (milestone?.dueDate ?? "") &&
			description === (milestone?.description ?? "")
		) {
			setMilestoneDialog(null);
			return;
		}

		const duplicate = findDuplicateMilestone(name, bucket.milestone);
		if (duplicate) throw new Error(`Milestone "${duplicate.title}" already exists.`);

		await apiClient.updateMilestone(bucket.milestone, name, dueDate || null, description);
		setMilestoneDialog(null);
		showSuccess(bucket.label === name ? `Updated milestone "${name}"` : `Renamed milestone "${bucket.label}" to "${name}"`);
		await onRefreshData?.();
	};

	const showDetails = (bucket: MilestoneBucket | null) => {
		setViewingBucket(bucket);
		setDescriptionError(null);
	};

	const saveDescriptionCheckbox = async (milestone: Milestone, description: string) => {
		// One save at a time: a second click would be computed from a description the server has not stored yet.
		if (savingDescription !== null) return;
		setSavingDescription(description);
		setDescriptionError(null);
		try {
			await apiClient.updateMilestone(milestone.id, milestone.title, undefined, description);
			await onRefreshData?.();
		} catch (err) {
			setDescriptionError(err instanceof Error ? err.message : "Failed to update milestone.");
		} finally {
			setSavingDescription(null);
		}
	};

	const handleArchiveMilestone = async (bucket: MilestoneBucket) => {
		if (!bucket.milestone) return;

		const confirmed = window.confirm(
			`Archive milestone "${bucket.label}"? This moves it to backlog/archive/milestones and hides it from the milestones view.`,
		);
		if (!confirmed) return;

		setArchiving(bucket);
		try {
			await apiClient.archiveMilestone(bucket.milestone);
			showSuccess(`Archived milestone "${bucket.label}"`);
			await onRefreshData?.();
		} catch (err) {
			setPageError(err instanceof Error ? err.message : "Failed to archive milestone.");
		} finally {
			setArchiving(null);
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
		setRemoveError(null);
	};

	const closeRemoveModal = () => {
		setRemovingBucket(null);
		setRemoveTaskHandling("clear");
		setRemoveReassignTo("");
		setRemoveError(null);
	};

	const handleRemoveMilestone = async () => {
		const bucket = removingBucket;
		if (!bucket?.milestone) return;
		const selectedTaskHandling = removeTaskHandling;
		const selectedReassignTo = removeReassignTo.trim();
		if (selectedTaskHandling === "reassign" && !selectedReassignTo) {
			setRemoveError("Choose a milestone to reassign tasks to.");
			return;
		}

		setIsRemoving(true);
		setRemoveError(null);
		try {
			await apiClient.removeMilestone(bucket.milestone, {
				taskHandling: selectedTaskHandling,
				reassignTo: selectedTaskHandling === "reassign" ? selectedReassignTo : undefined,
			});
			closeRemoveModal();
			showSuccess(
				selectedTaskHandling === "reassign"
					? `Removed milestone "${bucket.label}" and reassigned its tasks`
					: `Removed milestone "${bucket.label}" and left its tasks without a milestone`,
			);
			await onRefreshData?.();
		} catch (err) {
			setRemoveError(err instanceof Error ? err.message : "Failed to remove milestone.");
		} finally {
			setIsRemoving(false);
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
		// The task's own milestone is no drop target, as a Board column is none for its own cards.
		const isDragSource = draggedTask !== null && draggedTask.milestone === bucket.milestone;

		return (
			<MilestoneGroup
				key={bucket.key}
				name={bucket.label}
				count={bucket.total}
				{...groupToggle(bucket.key, defaultOpenByKey.get(bucket.key) === true)}
				summary={
					bucket.total > 0 || dueDate ? (
						<MilestoneSummary bucket={bucket} statuses={statuses} dueDate={dueDate} dateFormat={dateFormat} />
					) : undefined
				}
				actions={
					<>
						<button
							type="button"
							aria-label={`${bucket.label} details`}
							onClick={() => showDetails(bucket)}
							className={QUIET_CONTROL}
						>
							Details
						</button>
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
										{ label: "Edit", onSelect: () => setMilestoneDialog({ mode: "edit", bucket }) },
										{ label: "Archive", onSelect: () => void handleArchiveMilestone(bucket) },
										{ label: "Remove", onSelect: () => openRemoveModal(bucket) },
									]}
								/>
							</div>
						)}
					</>
				}
				onDrop={canWrite && !isDragSource ? () => void moveTask(bucket) : undefined}
			>
				{sortedTasks.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth}>{draggedTask ? "Drop here" : "No tasks"}</MilestoneRowNote>
				) : (
					<>
						{sortedTasks.slice(0, MILESTONE_ROW_LIMIT).map(renderRow)}
						{sortedTasks.length > MILESTONE_ROW_LIMIT && (
							<MilestoneRowNote idWidth={idWidth}>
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
		if (!noMilestoneBucket || !listsNoMilestoneGroup) return null;
		const shownTasks = showAllWithoutMilestone
			? tasksWithoutMilestone
			: tasksWithoutMilestone.slice(0, NO_MILESTONE_ROW_LIMIT);

		return (
			<MilestoneGroup
				name={NO_MILESTONE_FILTER_LABEL}
				count={tasksWithoutMilestone.length}
				{...groupToggle(noMilestoneBucket.key, true)}
			>
				{tasksWithoutMilestone.length === 0 ? (
					<MilestoneRowNote idWidth={idWidth}>No active tasks. Completed tasks are hidden.</MilestoneRowNote>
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
									{showAllWithoutMilestone ? "Show less" : `Show all ${tasksWithoutMilestone.length} tasks`}
								</button>
							</MilestoneRowNote>
						)}
					</>
				)}
			</MilestoneGroup>
		);
	};

	const completedToggle = groupToggle(COMPLETED_GROUP_KEY, false);
	const noMilestones = !isSearchActive && milestoneCount === 0;
	const canReassignRemovedMilestone = removeReassignOptions.length > 0;
	const editedBucket = milestoneDialog?.mode === "edit" ? milestoneDialog.bucket : undefined;
	const viewingMilestone = viewingBucket ? milestoneOf(viewingBucket) : undefined;

	return (
		<div className="flex min-h-full flex-col md:h-full">
			{/* Without tasks (an export of milestones only) there is nothing to search, and an export cannot add. */}
			{showTasks ? (
				<RecordIndexHeader
					title={APP_PAGES.milestones.label}
					count={milestoneCount}
					search={{ label: "Search tasks", value: searchQuery, onChange: changeSearch }}
					create={canWrite ? { label: "New milestone", onClick: () => setMilestoneDialog({ mode: "new" }) } : undefined}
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
				{pageError && (
					<div
						role="alert"
						className="flex items-start gap-3 border-b border-line-soft bg-blocked-bg panel-gutter py-2.5 text-sm text-blocked"
					>
						<p className="min-w-0 flex-1 wrap-anywhere">{pageError}</p>
						<button
							type="button"
							onClick={() => setPageError(null)}
							aria-label="Dismiss"
							title="Dismiss"
							className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] transition-colors duration-200 hover:bg-hover focus-ring"
						>
							<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
								<path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
							</svg>
						</button>
					</div>
				)}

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
				) : showsNoMatches ? (
					<div className="panel-gutter py-10 text-center text-sm text-ink-2">
						<p>{`No tasks match "${searchQueryTrimmed}"`}</p>
						<button type="button" onClick={() => changeSearch("")} className={`${QUIET_CONTROL} mt-2`}>
							Clear search
						</button>
					</div>
				) : (
					// relative keeps the rows' screen-reader-only labels inside the list, as in the Tasks list.
					<div className="relative @container">
						{renderNoMilestoneGroup()}
						{listedActiveMilestones.map(renderMilestoneGroup)}
						{listedCompletedMilestones.length > 0 && (
							<div className="border-t border-line-soft first:border-t-0">
								<GroupBar
									name="Completed milestones"
									count={listedCompletedMilestones.length}
									controls={completedListId}
									{...completedToggle}
								/>
								{completedToggle.isOpen && (
									<div id={completedListId} className="border-t border-line-soft">
										{listedCompletedMilestones.map(renderMilestoneGroup)}
									</div>
								)}
							</div>
						)}
					</div>
				)}

				{noMilestones && !noMilestoneBucket?.total && (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">No milestones yet</p>
				)}
			</div>

			{milestoneDialog && (
				<MilestoneDialog
					milestone={
						editedBucket && {
							name: editedBucket.label,
							dueDate: milestoneOf(editedBucket)?.dueDate ?? "",
							description: milestoneOf(editedBucket)?.description ?? "",
						}
					}
					onClose={() => setMilestoneDialog(null)}
					onSave={(name, dueDate, description) =>
						editedBucket ? updateMilestone(editedBucket, name, dueDate, description) : createMilestone(name, dueDate)
					}
				/>
			)}

			{viewingBucket && (
				<Modal
					isOpen
					onClose={() => showDetails(null)}
					title={viewingBucket.label}
					maxWidthClass="max-w-3xl"
					actions={
						canWrite ? (
							<button
								type="button"
								onClick={() => {
									showDetails(null);
									setMilestoneDialog({ mode: "edit", bucket: viewingBucket });
								}}
								className={SECONDARY_BUTTON}
							>
								Edit
							</button>
						) : undefined
					}
				>
					<div className="space-y-4">
						{viewingMilestone?.dueDate && (
							<p className="text-sm text-ink-2">
								Due: <StoredDate value={viewingMilestone?.dueDate ?? ""} dateFormat={dateFormat} />
							</p>
						)}
						{(savingDescription ?? ownDescription(viewingMilestone)) ? (
							<div className="task-markdown" data-color-mode={theme}>
								<MermaidMarkdown
									source={savingDescription ?? ownDescription(viewingMilestone)}
									theme={theme}
									onSourceChange={
										canWrite && viewingMilestone
											? (next) => void saveDescriptionCheckbox(viewingMilestone, next)
											: undefined
									}
								/>
							</div>
						) : (
							<p className="text-sm text-ink-2">No description</p>
						)}
						{descriptionError && <p className="text-xs text-blocked">{descriptionError}</p>}
					</div>
				</Modal>
			)}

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
									setRemoveError(null);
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
									setRemoveError(null);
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
										setRemoveError(null);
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
					{removeError && <p className="text-xs text-blocked">{removeError}</p>}
					<div className="flex justify-end gap-2">
						<button type="button" onClick={closeRemoveModal} className={SECONDARY_BUTTON}>
							Cancel
						</button>
						<button
							type="button"
							onClick={() => void handleRemoveMilestone()}
							disabled={isRemoving || (removeTaskHandling === "reassign" && !removeReassignTo)}
							className={DESTRUCTIVE_BUTTON}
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

interface GroupBarProps {
	/** A milestone's title, "No milestone", or "Completed milestones". */
	name: string;
	count: number;
	isOpen: boolean;
	onToggle: () => void;
	/** The id of the element the bar opens and closes. */
	controls: string;
	/** A milestone's progress, counts per status and due date. */
	summary?: ReactNode;
	/** A milestone's List and Board links and its More actions. */
	actions?: ReactNode;
}

/**
 * The bar of a group, in the look of a status group's bar in the Tasks list: a toggle with the name and the count. A
 * milestone's bar also holds its summary and, after a hairline, its actions. Below md the summary takes a line of its
 * own, starting under the name, so the name keeps its room.
 */
function GroupBar({ name, count, isOpen, onToggle, controls, summary, actions }: GroupBarProps) {
	return (
		<div className="flex min-h-[34px] flex-wrap items-center gap-x-2 bg-surface-2 panel-gutter md:flex-nowrap">
			<h3 className="flex min-h-[34px] min-w-0 flex-1 self-stretch">
				<button
					type="button"
					aria-expanded={isOpen}
					aria-controls={controls}
					onClick={onToggle}
					className="flex w-full min-w-0 items-center gap-2 rounded-[6px] text-left text-sm font-semibold text-ink focus-ring"
				>
					<Chevron isOpen={isOpen} />
					<span className="truncate">{name}</span>
					<span className="font-mono text-[11.5px] font-medium text-ink-3">{count}</span>
				</button>
			</h3>
			{actions && (
				<div className="flex shrink-0 items-center gap-0.5 md:order-last md:ml-1 md:border-l md:border-line md:pl-2">
					{actions}
				</div>
			)}
			{/* 22px: the chevron and the gap before the name. */}
			{summary && <div className="w-full pb-2 pl-[22px] md:w-auto md:pb-0 md:pl-0">{summary}</div>}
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
	/** The milestone's group, with the tasks the search keeps. */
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

/** "Due" and the date, as a row of the Tasks list writes a task's due date. */
function MilestoneDueDate({ dueDate, dateFormat }: { dueDate?: string; dateFormat?: string }) {
	if (!dueDate) return null;
	return (
		<span className="whitespace-nowrap text-xs text-ink-2">
			Due <StoredDate value={dueDate} dateFormat={dateFormat} />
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
