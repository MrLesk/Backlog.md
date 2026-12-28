import blessed, { box } from "neo-neo-bblessed";
import {
	type BoardLayout,
	buildKanbanStatusGroups,
	generateKanbanBoardWithMetadata,
	generateMilestoneGroupedBoard,
} from "../board.ts";
import { type Core, createRuntimeCore } from "../core/backlog.ts";
import { buildMilestoneLanes, createLaneKeyResolver } from "../core/milestone-lanes.ts";
import { needsCompletionOverride, TaskCompletionConflict } from "../core/task-completion.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import type { LabelMatchMode, Milestone, Task, TaskCreateInput } from "../types/index.ts";
import { copyToClipboard } from "../utils/clipboard.ts";
import { areLabelSelectionsEqual, collectAvailableLabels } from "../utils/label-filter.ts";
import { createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import { getPriorityOptions } from "../utils/priority-config.ts";
import { needsFeedback } from "../utils/task-questions.ts";
import { applyTaskFilters, createTaskSearchIndex } from "../utils/task-search.ts";
import { sortTasks, type TaskViewSort } from "../utils/task-sorting.ts";
import { createTaskHierarchy } from "../utils/task-subtasks.ts";
import { getTaskTypeValues, resolveTaskTypeValues } from "../utils/task-type-config.ts";
import { sameTaskContent } from "../utils/task-watcher.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { bindClickableFooterBox } from "./components/action-bar.ts";
import { type BoardColumn, createBoardColumn, orderColumnTasks, selectedRowStyle } from "./components/board-column.ts";
import {
	type BoardView,
	createLaneBoard,
	type LaneBoardColumn,
	type LaneBoardContent,
	type TaskPosition,
} from "./components/board-lanes.ts";
import { openConfirmPopup } from "./components/confirm-popup.ts";
import { createFilterHeader, type FilterHeader, type FilterState } from "./components/filter-header.ts";
import {
	type FilterPopupChoice,
	openSharedTaskFilterPicker,
	openSingleSelectFilterPopup,
	type SharedFilterPickerResult,
} from "./components/filter-popup.ts";
import type { BoundaryNavigationKey } from "./components/generic-list.ts";
import { openHelpPopup } from "./components/help-popup.ts";
import { canReadTaskArchitecture, openTaskArchitecture } from "./components/task-architecture.ts";
import { openTaskComposer, type TaskComposerOptions } from "./components/task-composer.ts";
import { openTaskFlow } from "./components/task-flow.ts";
import { hasRelations, relationPreview, type TaskOutline } from "./components/task-outline.ts";
import { openTaskYankPopup } from "./components/task-yank-popup.ts";
import {
	type FooterHitZone,
	formatFooterContent,
	getBoardFooterContent,
	parseFooterHitZones,
} from "./footer-content.ts";
import { archiveTaskFromTui, formatArchiveNotice, formatEditTaskOutcomeNotice } from "./task-lifecycle.ts";
import { createTaskRowFormatter } from "./task-row.ts";
import { createTaskSort } from "./task-sort.ts";
import {
	browseTaskOutline,
	createTaskPopup,
	resolveListBoundaryNavigation,
	resolveSearchExitTargetIndex,
} from "./task-viewer-with-search.ts";
import { getTuiTheme } from "./theme.ts";
import { type BoxInterface, createScreen, formatTuiTitle, type ListInterface, type ScreenInterface } from "./tui.ts";
import { createScopedKeyBinder, type MountedTabController } from "./views/view-types.ts";

export interface BoardMountedController extends MountedTabController {
	getSelectedTask(): Task | undefined;
}

export type ColumnData = {
	status: string;
	tasks: Task[];
};

type BoardSharedFilters = {
	searchQuery: string;
	needsFeedback?: boolean;
	excludeStatus?: string[];
	typeFilter?: string[];
	priorityFilter: string;
	labelFilter: string[];
	milestoneFilter: string;
	limit?: number;
};

function applyBoardFilterPick(
	sharedFilters: BoardSharedFilters & { labelMatch?: LabelMatchMode },
	header: FilterHeader,
	picked: SharedFilterPickerResult,
): boolean {
	if (picked.kind === "cancelled" || picked.kind === "status") return false;
	if (picked.kind === "type") {
		sharedFilters.typeFilter = picked.values;
		header.setFilters({ taskTypes: picked.values });
		return true;
	}
	if (picked.kind === "labels") {
		sharedFilters.labelFilter = picked.values;
		sharedFilters.labelMatch = "any";
		header.setFilters({ labels: picked.values });
		return true;
	}
	if (picked.kind === "priority") {
		sharedFilters.priorityFilter = picked.value;
		header.setFilters({ priority: picked.value });
		return true;
	}
	sharedFilters.milestoneFilter = picked.value;
	header.setFilters({ milestone: picked.value });
	return true;
}

export function hasMoveBlockingBoardFilters(filters: BoardSharedFilters): boolean {
	return Boolean(
		filters.searchQuery.trim() ||
			filters.needsFeedback ||
			(filters.typeFilter?.length ?? 0) > 0 ||
			filters.priorityFilter ||
			filters.labelFilter.length > 0 ||
			filters.milestoneFilter ||
			filters.limit !== undefined,
	);
}

type ColumnView = BoardColumn & ColumnData;

/** The columns or the lanes of this board. A move starts at the selected position. */
interface ProjectBoardView extends BoardView<Task> {
	getSelectedPosition(): TaskPosition | undefined;
	/** Gives the keys to the board. Selects the task with this ID if the board shows it. */
	focus(taskId?: string): void;
}

export function prepareBoardColumns(
	tasks: Task[],
	configuredStatuses: string[],
	columnOrder = configuredStatuses,
	sort: TaskViewSort = "default",
): ColumnData[] {
	const { orderedStatuses, groupedTasks } = buildKanbanStatusGroups(tasks, columnOrder);

	return orderedStatuses.map((status) => {
		const items = groupedTasks.get(status) ?? [];
		const orderedTasks =
			sort === "default"
				? orderColumnTasks(items, isTerminalStatus(status, configuredStatuses))
				: sortTasks(items, sort);
		return { status, tasks: orderedTasks };
	});
}

/**
 * Board columns to render: with `hideEmptyColumns` enabled, columns without tasks are
 * dropped. A move keeps every column so all drop targets stay reachable, and a board
 * where every column is empty keeps them all so the board never renders blank.
 */
export function filterVisibleColumns(data: ColumnData[], hideEmptyColumns: boolean, isMoving: boolean): ColumnData[] {
	if (!hideEmptyColumns || isMoving) {
		return data;
	}
	const nonEmpty = data.filter((column) => column.tasks.length > 0);
	return nonEmpty.length > 0 ? nonEmpty : data;
}

export function shouldRebuildColumns(current: ColumnData[], next: ColumnData[]): boolean {
	if (current.length !== next.length) {
		return true;
	}
	for (let index = 0; index < next.length; index += 1) {
		const nextColumn = next[index];
		if (!nextColumn) return true;
		const prevColumn = current[index];
		if (!prevColumn) return true;
		if (prevColumn.status !== nextColumn.status) return true;
		if (prevColumn.tasks.length !== nextColumn.tasks.length) return true;
		for (let taskIdx = 0; taskIdx < nextColumn.tasks.length; taskIdx += 1) {
			const prevTask = prevColumn.tasks[taskIdx];
			const nextTask = nextColumn.tasks[taskIdx];
			if (!prevTask || !nextTask) {
				return true;
			}
			if (prevTask.id !== nextTask.id) {
				return true;
			}
		}
	}
	return false;
}

export function upsertBoardTask(tasks: readonly Task[], task: Task): Task[] {
	const existingIndex = tasks.findIndex((candidate) => candidate.id === task.id);
	if (existingIndex === -1) return [...tasks, task];
	const next = [...tasks];
	next[existingIndex] = task;
	return next;
}

function areBoardTaskCollectionsEqual(current: readonly Task[], next: readonly Task[]): boolean {
	if (current.length !== next.length) return false;
	return current.every((task, index) => JSON.stringify(task) === JSON.stringify(next[index]));
}

export function getCreatedTaskBoardOutcome(
	task: Task,
	visible: boolean,
): { focusTaskId?: string; message: string; tone: "green" | "yellow" } {
	if (task.status.trim().toLowerCase() === "draft") {
		return {
			message: `Created ${task.id} as a draft. Drafts are not shown on the task board.`,
			tone: "yellow",
		};
	}
	if (!visible) {
		return {
			message: `Created ${task.id}, but it is hidden by the current board filters.`,
			tone: "yellow",
		};
	}
	return { focusTaskId: task.id, message: `Created ${task.id}.`, tone: "green" };
}

/**
 * Render tasks in an interactive TUI when stdout is a TTY.
 * Falls back to plain-text board when not in a terminal
 * (e.g. piping output to a file or running in CI).
 */
export async function renderBoardTui(
	initialTasks: Task[],
	statuses: string[],
	_layout: BoardLayout,
	_maxColumnWidth: number,
	options?: {
		/** Core instance the board mutates through. Falls back to the runtime working directory. */
		core?: Core;
		onTaskSelect?: (task: Task) => void;
		onTabPress?: () => Promise<void>;
		onStatisticsPress?: () => Promise<void>;
		projectBadge?: string;
		superprojectSwitcher?: {
			currentId: string;
			loadChoices: () => Promise<FilterPopupChoice[]>;
		};
		onSwitchSubproject?: (nextProjectId: string) => void;
		subscribeUpdates?: (update: (nextTasks: Task[], nextStatuses: string[]) => void) => void;
		filters?: {
			searchQuery: string;
			needsFeedback?: boolean;
			excludeStatus?: string[];
			typeFilter?: string[];
			priorityFilter: string;
			labelFilter: string[];
			labelMatch?: LabelMatchMode;
			milestoneFilter: string;
			limit?: number;
		};
		availableLabels?: string[];
		availableMilestones?: string[];
		priorities?: string[];
		/** The `--sort` value of the task list this board was opened from. It orders the tasks a limit keeps. */
		sort?: string;
		types?: string[];
		onFilterChange?: (filters: {
			searchQuery: string;
			needsFeedback?: boolean;
			excludeStatus?: string[];
			typeFilter: string[];
			priorityFilter: string;
			labelFilter: string[];
			labelMatch?: LabelMatchMode;
			milestoneFilter: string;
			limit?: number;
		}) => void;
		/** Whether the board starts with milestone lanes. */
		milestoneMode?: boolean;
		onMilestoneModeChange?: (isOn: boolean) => void;
		milestoneEntities?: Milestone[];
		archivedMilestones?: Milestone[];
		startupWarning?: string;
		dateFormat?: string;
		hideEmptyColumns?: boolean;
		projectName?: string;
		createTask?: (input: TaskCreateInput) => Promise<Task>;
		screen?: ScreenInterface;
		parent?: BoxInterface;
		embedded?: boolean;
		isOverlayOpen?: () => boolean;
		initialSelectedTaskId?: string;
		onQuit?: () => void;
		onMounted?: (controller: BoardMountedController) => void;
		taskComposer?: (options: TaskComposerOptions) => Promise<Task | null>;
	},
): Promise<void> {
	if (!options?.screen && !process.stdout.isTTY) {
		const projectName = options?.projectName?.trim() || "Project";
		// The piped board is the same view, so it hides the same columns the TUI hides.
		// Milestone lanes filter on the same board-wide emptiness the browser lanes use.
		const visibleStatuses = options?.hideEmptyColumns
			? filterVisibleColumns(prepareBoardColumns(initialTasks, statuses), true, false).map((column) => column.status)
			: statuses;
		if (options?.milestoneMode) {
			console.log(
				generateMilestoneGroupedBoard(initialTasks, visibleStatuses, options.milestoneEntities ?? [], projectName),
			);
		} else {
			console.log(generateKanbanBoardWithMetadata(initialTasks, visibleStatuses, projectName));
		}
		return;
	}

	const initialColumns = prepareBoardColumns(initialTasks, statuses);
	if (initialColumns.length === 0 && !options?.embedded) {
		console.log("No tasks available for the Kanban board.");
		return;
	}

	await new Promise<void>((resolve) => {
		const isEmbedded = Boolean(options?.embedded);
		const isExternalOverlayOpen = () => Boolean(options?.isOverlayOpen?.());
		const screen = options?.screen ?? createScreen({ title: formatTuiTitle("Board", options?.projectName) });
		const keys = createScopedKeyBinder(screen, () => isExternalOverlayOpen() || Boolean(filterHeader?.isSearching()));
		const container = box({
			parent: options?.parent ?? screen,
			width: "100%",
			height: "100%",
			style: { bg: "default" },
		}) as BoxInterface;
		const boardArea = box({
			parent: container,
			top: 0,
			left: 0,
			width: "100%",
			height: "100%-1",
			style: { bg: "default" },
		}) as BoxInterface;

		let currentTasks = initialTasks;
		let columns: ColumnView[] = [];
		let currentColumnsData: ColumnData[] = [];
		let configuredWorkflowStatuses = [...statuses];
		let outline: TaskOutline;
		let cardHeight = 1;
		let currentStatuses = initialColumns.map((column) => column.status);
		const boardSort = createTaskSort(options?.core?.filesystem.rootDir ?? process.cwd(), "board");
		const prepareCurrentColumns = (tasks: Task[], sort: TaskViewSort = "default") =>
			prepareBoardColumns(tasks, configuredWorkflowStatuses, currentStatuses, sort);
		let hideEmptyColumns = options?.hideEmptyColumns ?? false;
		let pendingSettingWrite: Promise<void> | null = null;
		let currentCol = 0;
		let popupOpen = false;
		// The task popup renders a snapshot, so the board remembers which task it shows and
		// what that task's content looked like to keep it in step with later updates.
		let openPopup: { task: Task; terminal: boolean; relations: string; close: () => void } | null = null;
		const closeOpenPopup = () => {
			openPopup?.close();
			openPopup = null;
			popupOpen = false;
		};
		let popupSyncPending = false;
		let currentFocus: "board" | "filters" = "board";
		let filterPopupOpen = false;
		let modalOpen = false;
		let taskCreationOpen = false;
		let taskCreationPendingUpdate = false;
		let pendingSearchWrap: "to-first" | "to-last" | null = null;
		let renderingView = false;
		let fallbackCore: Core | null = null;
		// Board mutations reuse the caller's Core so every surface reads the same project root.
		const getCore = async (): Promise<Core> => {
			if (options?.core) return options.core;
			fallbackCore ??= await createRuntimeCore({ enableWatchers: true });
			return fallbackCore;
		};
		const configuredTaskTypes = getTaskTypeValues(options?.types);
		const sharedFilters = {
			searchQuery: options?.filters?.searchQuery ?? "",
			needsFeedback: options?.filters?.needsFeedback ?? false,
			excludeStatus: [...(options?.filters?.excludeStatus ?? [])],
			typeFilter: resolveTaskTypeValues(options?.filters?.typeFilter ?? [], configuredTaskTypes).values,
			priorityFilter: options?.filters?.priorityFilter ?? "",
			labelFilter: [...(options?.filters?.labelFilter ?? [])],
			labelMatch: options?.filters?.labelMatch ?? "any",
			milestoneFilter: options?.filters?.milestoneFilter ?? "",
			limit: options?.filters?.limit,
		};
		const runWithModalGuard = async <T>(operation: () => Promise<T>): Promise<T> => {
			modalOpen = true;
			try {
				return await operation();
			} finally {
				modalOpen = false;
				// A task update that arrived while the dialog held the screen was deferred.
				if (popupSyncPending) {
					popupSyncPending = false;
					void syncOpenPopup();
				}
			}
		};
		let configuredLabels = collectAvailableLabels(initialTasks, options?.availableLabels ?? []);
		const priorityOptions = getPriorityOptions(options?.priorities);
		let availableMilestones = [...(options?.availableMilestones ?? [])];
		const milestones = options?.milestoneEntities ?? [];
		const archivedMilestones = options?.archivedMilestones ?? [];
		const laneKeyOf = createLaneKeyResolver(milestones, archivedMilestones);
		const resolveMilestoneLabel = createMilestoneFilterValueResolver(milestones, archivedMilestones);
		availableMilestones = Array.from(
			new Set([
				...availableMilestones,
				...initialTasks
					.map((task) => task.milestone?.trim())
					.filter((milestone): milestone is string => Boolean(milestone && milestone.length > 0))
					.map((milestone) => resolveMilestoneLabel(milestone)),
			]),
		).sort((a, b) => a.localeCompare(b));

		let filterHeader: FilterHeader | null = null;
		const hasActiveSharedFilters = () =>
			Boolean(
				sharedFilters.searchQuery.trim() ||
					sharedFilters.needsFeedback ||
					sharedFilters.excludeStatus.length > 0 ||
					sharedFilters.typeFilter.length > 0 ||
					sharedFilters.priorityFilter ||
					sharedFilters.labelFilter.length > 0 ||
					sharedFilters.milestoneFilter ||
					sharedFilters.limit !== undefined,
			);
		const hasMoveBlockingSharedFilters = () => hasMoveBlockingBoardFilters(sharedFilters);
		const emitFilterChange = () => {
			options?.onFilterChange?.({
				searchQuery: sharedFilters.searchQuery,
				needsFeedback: sharedFilters.needsFeedback,
				excludeStatus: [...sharedFilters.excludeStatus],
				typeFilter: [...sharedFilters.typeFilter],
				priorityFilter: sharedFilters.priorityFilter,
				labelFilter: [...sharedFilters.labelFilter],
				labelMatch: sharedFilters.labelMatch,
				milestoneFilter: sharedFilters.milestoneFilter,
				limit: sharedFilters.limit,
			});
		};
		const getFilteredTasks = (): Task[] => {
			let filteredTasks: Task[];
			if (!hasActiveSharedFilters()) {
				filteredTasks = [...currentTasks];
			} else {
				const searchIndex = createTaskSearchIndex(currentTasks);
				filteredTasks = applyTaskFilters(
					currentTasks,
					{
						query: sharedFilters.searchQuery,
						needsFeedback: sharedFilters.needsFeedback,
						excludeStatus: sharedFilters.excludeStatus,
						type: sharedFilters.typeFilter,
						priority: sharedFilters.priorityFilter || undefined,
						labels: sharedFilters.labelFilter,
						labelMatch: sharedFilters.labelMatch,
						milestone: sharedFilters.milestoneFilter || undefined,
						resolveMilestoneLabel,
					},
					searchIndex,
				);
			}
			// A limit keeps the tasks the task list shows for it: the first ones of the sorted list.
			return sharedFilters.limit !== undefined
				? sortTasks(filteredTasks, options?.sort, options?.priorities).slice(0, sharedFilters.limit)
				: filteredTasks;
		};

		// Move mode state
		type MoveOperation = {
			taskId: string;
			/** Where the grabbed task was when the move started. */
			origin: TaskPosition;
			/** Where the previewed tasks go. Its index does not count the previewed tasks themselves. */
			target: TaskPosition;
			/** Tasks recruited into the move set with M; never contains the grabbed task. */
			selectedIds: string[];
			/**
			 * Recruitment highlight walked with Shift+Up/Down. While set, recruited tasks stay
			 * in place and the preview shows only the grabbed task's ghost; a plain arrow
			 * collapses it back to the ghost and previews the whole set as one block.
			 */
			highlightTaskId: string | null;
		};
		let moveOp: MoveOperation | null = null;

		/** Every task the operation moves on confirm: the grabbed task plus the recruited set. */
		const getMoveSetIds = (operation: MoveOperation): string[] => [operation.taskId, ...operation.selectedIds];
		/** The tasks that the board marks as moving. Empty without a move. */
		const getMarkedIds = (): ReadonlySet<string> => new Set(moveOp ? getMoveSetIds(moveOp) : []);

		/**
		 * Tasks removed from their columns by the current preview. While the recruitment
		 * highlight is active only the grabbed task lifts out; once it collapses the whole
		 * set previews as a block at the target position.
		 */
		const getPreviewMovingIds = (operation: MoveOperation): string[] =>
			operation.highlightTaskId ? [operation.taskId] : getMoveSetIds(operation);

		/**
		 * Re-anchor an insertion index when the set of lifted-out tasks changes: the index
		 * follows the first task at or below it that both views share, so the ghost stays
		 * visually put when recruits collapse into or pop out of the preview.
		 */
		const mapInsertionIndex = (fromBase: string[], toBase: string[], index: number): number => {
			for (let i = Math.max(0, index); i < fromBase.length; i++) {
				const anchor = fromBase[i];
				if (anchor === undefined) break;
				const position = toBase.indexOf(anchor);
				if (position !== -1) return position;
			}
			return toBase.length;
		};

		/** The tasks among which a move finds its place: a whole column, or with milestone lanes one lane in the column. */
		const getTasksAt = (columns: ColumnData[], { status, lane }: TaskPosition): Task[] => {
			const tasks = columns.find((column) => column.status === status)?.tasks ?? [];
			return lane ? tasks.filter((task) => laneKeyOf(task) === lane.key) : tasks;
		};

		/** The real task ids at the target minus `excludeIds`: the base the ghost inserts into. */
		const getInsertionBase = (target: TaskPosition, excludeIds: string[]): string[] => {
			const excluded = new Set(excludeIds);
			const tasks = getTasksAt(prepareCurrentColumns(getFilteredTasks()), target);
			return tasks.filter((task) => !excluded.has(task.id)).map((task) => task.id);
		};

		/** Mutate the move selection/highlight while keeping the target anchored to the same spot. */
		const updateMoveSelection = (operation: MoveOperation, mutate: () => void): void => {
			const { target } = operation;
			const before = getInsertionBase(target, getPreviewMovingIds(operation));
			mutate();
			const after = getInsertionBase(target, getPreviewMovingIds(operation));
			operation.target = { ...target, index: mapInsertionIndex(before, after, target.index) };
		};

		/**
		 * A plain arrow while the recruitment highlight is active collapses it back to the
		 * ghost, switching the preview to the whole set landing as one block. Returns true
		 * when the keypress was consumed by the collapse.
		 */
		const collapseHighlight = (): boolean => {
			if (!moveOp?.highlightTaskId) return false;
			const operation = moveOp;
			updateMoveSelection(operation, () => {
				operation.highlightTaskId = null;
			});
			renderView();
			return true;
		};

		/** Previews the whole move set at another position. An index after the last task there means the end. */
		const previewMoveAt = (target: TaskPosition) => {
			if (!moveOp) return;
			moveOp.highlightTaskId = null;
			const end = getInsertionBase(target, getMoveSetIds(moveOp)).length;
			moveOp.target = { ...target, index: Math.min(target.index, end) };
			renderView();
		};

		/** Up, Down and the wheel: past the first or last task, the move goes on in the open lane above or below. */
		const stepMove = (direction: -1 | 1) => {
			if (!moveOp || movePending || collapseHighlight()) return;
			const { target } = moveOp;
			const end = getInsertionBase(target, getPreviewMovingIds(moveOp)).length;
			const index = Math.min(target.index, end) + direction;
			if (index >= 0 && index <= end) {
				previewMoveAt({ ...target, index });
				return;
			}
			const lane = target.lane && laneBoard.findOpenLaneBeside(target.lane, direction);
			if (lane) previewMoveAt({ ...target, lane, index: direction === 1 ? 0 : Number.POSITIVE_INFINITY });
		};

		/** Left and Right: to the column beside, in the same lane. */
		const moveToColumnBeside = (direction: -1 | 1) => {
			if (!moveOp || movePending || collapseHighlight()) return;
			const status = currentStatuses[currentStatuses.indexOf(moveOp.target.status) + direction];
			if (status) previewMoveAt({ ...moveOp.target, status });
		};

		/** A click during a move chooses the position. A click on the grabbed task confirms it. */
		const clickDuringMove = (position: TaskPosition, task: Task | undefined) => {
			if (!moveOp) return;
			if (task?.id === moveOp.taskId) {
				void performTaskMove();
				return;
			}
			previewMoveAt(position);
		};

		const footerBox = box({
			parent: container,
			bottom: 0,
			left: 0,
			height: 1,
			width: "100%",
			tags: true,
			mouse: true,
			wrap: true,
			style: { bg: "default" },
			content: "",
		}) as BoxInterface;
		let footerZones: FooterHitZone[] = [];
		let transientFooterContent: string | null = null;
		let footerRestoreTimer: ReturnType<typeof setTimeout> | null = null;
		const clearFooterTimer = () => {
			if (!footerRestoreTimer) return;
			clearTimeout(footerRestoreTimer);
			footerRestoreTimer = null;
		};
		const getTerminalWidth = () => (typeof screen.width === "number" ? screen.width : 80);
		const getFooterHeight = () => (typeof footerBox.height === "number" ? footerBox.height : 1);
		const setFooterContent = (content: string) => {
			const formatted = formatFooterContent(content, getTerminalWidth());
			footerBox.height = formatted.height;
			footerBox.setContent(formatted.content);
			footerZones = transientFooterContent ? [] : parseFooterHitZones(formatted.content);
		};
		bindClickableFooterBox(footerBox, screen, () => footerZones);

		const clearColumns = () => {
			for (const column of columns) {
				column.box.destroy();
			}
			columns = [];
			currentColumnsData = [];
		};

		const columnWidthFor = (count: number) => Math.max(1, Math.floor(100 / Math.max(1, count)));

		const getSelectedRowIndex = (column: ColumnView): number => {
			const selected = column.list.selected ?? 0;
			return Math.max(0, Math.min(selected, Math.max(0, column.tasks.length - 1)));
		};

		const selectColumnRow = (column: ColumnView, index: number, active: boolean) => {
			if (column.tasks.length === 0) return;
			const nextIndex = Math.max(0, Math.min(index, column.tasks.length - 1));
			column.list.select(nextIndex);
			setColumnActiveState(column, active);
			if (active && !renderingView) updateFooter();
		};

		/** `tasks` are all tasks of a column. Their IDs line up. */
		const createCardFormatter = (tasks: Task[], width: number) =>
			createTaskRowFormatter(tasks, {
				view: "board",
				width,
				cardHeight,
				...outline,
				dateFormat: options?.dateFormat,
			});

		const getFormattedItems = (tasks: Task[], taskList: ListInterface) => {
			const width = typeof taskList.width === "number" ? taskList.width : getTerminalWidth();
			const formatRow = createCardFormatter(tasks, width);
			const marked = getMarkedIds();
			return tasks.map((task) => formatRow(task, marked.has(task.id)));
		};

		const showColumnTasks = (column: ColumnView) => {
			column.setRows(getFormattedItems(column.tasks, column.list));
			column.setTitle(column.status, column.tasks.length, isTerminalStatus(column.status, configuredWorkflowStatuses));
		};

		const canUseBoardMouse = (): boolean =>
			!renderingView && !movePending && !popupOpen && !filterPopupOpen && !modalOpen && !isExternalOverlayOpen();

		/** Call it after the keys or the mouse selected something on the board, also when the filters had the keys before. */
		const showBoardHasKeys = () => {
			currentFocus = "board";
			filterHeader?.setBorderColor(getTuiTheme().borderMuted);
			updateFooter();
			if (!renderingView) screen.render();
		};

		const createColumnViews = (data: ColumnData[]) => {
			clearColumns();
			const widthPercent = columnWidthFor(data.length);
			data.forEach((columnData, idx) => {
				const left = idx * widthPercent;
				const isLast = idx === data.length - 1;
				const width = isLast ? `${Math.max(0, 100 - left)}%` : `${widthPercent}%`;
				const column: ColumnView = {
					...createBoardColumn({ parent: boardArea, left: `${left}%`, width, rowHeight: cardHeight, topPadding: 1 }),
					...columnData,
				};
				const { box: columnBox, list: taskList } = column;
				showColumnTasks(column);
				columns.push(column);

				columnBox.on("click", () => {
					if (!canUseBoardMouse()) return;
					if (moveOp) {
						collapseHighlight();
						if (moveOp.target.status !== column.status) previewMoveAt({ ...moveOp.target, status: column.status });
						return;
					}
					if (column.tasks.length === 0 || currentCol !== idx || currentFocus !== "board") {
						focusColumn(idx);
					}
				});

				const activateColumn = () => {
					if (popupOpen || filterPopupOpen || modalOpen || isExternalOverlayOpen()) return;
					if (currentCol !== idx) {
						setColumnActiveState(columns[currentCol], false);
						currentCol = idx;
					}
					setColumnActiveState(column, true);
					showBoardHasKeys();
				};
				taskList.on("focus", activateColumn);

				// The list updates its selection before both events. Only a row click can activate a task.
				const onWheel = () => {
					if (!canUseBoardMouse() || column.tasks.length === 0) return;
					if (moveOp) previewMoveAt({ status: column.status, index: getSelectedRowIndex(column) });
					else activateColumn();
				};
				taskList.on("element wheelup", onWheel);
				taskList.on("element wheeldown", onWheel);
				taskList.on("element click", (item: unknown) => {
					if (!canUseBoardMouse()) return;
					const rowIndex = getSelectedRowIndex(column);
					if (item !== taskList.items[rowIndex]) return;
					const task = column.tasks[rowIndex];
					if (!task) return;
					if (moveOp) {
						clickDuringMove({ status: column.status, index: rowIndex }, task);
						return;
					}
					activateColumn();
					options?.onTaskSelect?.(task);
					void openTaskPopup(task);
				});
			});
		};

		const setColumnActiveState = (column: ColumnView | undefined, active: boolean) => {
			column?.setActive(active, selectedRowStyle(moveOp !== null));
		};

		const focusColumn = (idx: number, preferredRow?: number, activate = true) => {
			if (activate && (popupOpen || modalOpen || isExternalOverlayOpen())) return;
			if (idx < 0 || idx >= columns.length) return;
			const previous = columns[currentCol];
			setColumnActiveState(previous, false);

			currentCol = idx;
			const current = columns[currentCol];
			if (!current) return;

			const total = current.tasks.length;
			if (total > 0) {
				const previousSelected = typeof previous?.list.selected === "number" ? previous.list.selected : 0;
				const target = preferredRow !== undefined ? preferredRow : Math.min(previousSelected, total - 1);
				selectColumnRow(current, target, activate);
			}

			if (activate) {
				current.list.focus();
				setColumnActiveState(current, true);
				currentFocus = "board";
			} else {
				setColumnActiveState(current, false);
			}
			if (!renderingView) screen.render();
		};

		const restoreSelection = (taskId?: string, activate = currentFocus !== "filters" && !popupOpen && !modalOpen) => {
			if (columns.length === 0) return;
			if (taskId) {
				for (let colIdx = 0; colIdx < columns.length; colIdx += 1) {
					const column = columns[colIdx];
					if (!column) continue;
					const taskIndex = column.tasks.findIndex((task) => task.id === taskId);
					if (taskIndex !== -1) {
						focusColumn(colIdx, taskIndex, activate);
						return;
					}
				}
			}
			const safeIndex = Math.min(columns.length - 1, Math.max(0, currentCol));
			focusColumn(safeIndex, undefined, activate);
		};

		const applyColumnData = (data: ColumnData[], selectedTaskId?: string) => {
			currentColumnsData = data;
			data.forEach((columnData, idx) => {
				const column = columns[idx];
				if (!column) return;
				column.status = columnData.status;
				column.tasks = columnData.tasks;
				showColumnTasks(column);
			});
			restoreSelection(selectedTaskId);
		};

		const rebuildColumns = (data: ColumnData[], selectedTaskId?: string) => {
			createColumnViews(data);
			currentColumnsData = data;
			restoreSelection(selectedTaskId);
		};

		const selectRow = (index: number) => {
			const column = columns[currentCol];
			if (column) selectColumnRow(column, index, true);
		};
		const columnsView: ProjectBoardView = {
			getSelectedCard() {
				const column = columns[currentCol];
				return column?.tasks[column.list.selected ?? 0];
			},
			getSelectedPosition() {
				const column = columns[currentCol];
				if (!column || column.tasks.length === 0) return undefined;
				return { status: column.status, index: column.list.selected ?? 0 };
			},
			getStops() {
				const column = columns[currentCol];
				return { selected: column?.list.selected ?? 0, total: column?.tasks.length ?? 0 };
			},
			selectStop: selectRow,
			selectPage(direction) {
				const column = columns[currentCol];
				if (column) selectRow((column.list.selected ?? 0) + direction * column.pageSize());
			},
			selectBeside: (direction) => focusColumn(currentCol + direction),
			focus: (taskId) => restoreSelection(taskId, true),
			blur: () => setColumnActiveState(columns[currentCol], false),
		};
		const laneBoard = createLaneBoard({
			parent: boardArea,
			idOf: (task: Task) => task.id,
			canUseMouse: canUseBoardMouse,
			onSelect: showBoardHasKeys,
			onCardClick: (task) => {
				options?.onTaskSelect?.(task);
				void openTaskPopup(task);
			},
		});
		/** What the lanes show in place of `data`, the columns of the board without lanes. */
		const getLaneContent = (data: ColumnData[], filteredTasks: Task[]): LaneBoardContent<Task> => {
			// The lanes count the tasks where they were before a move, so a move takes no lane off the board.
			const savedTasks = prepareCurrentColumns(filteredTasks).flatMap((column) => column.tasks);
			const savedTasksByLane = Map.groupBy(savedTasks, laneKeyOf);
			const columns = data.map(({ status, tasks }): LaneBoardColumn<Task> => {
				const tasksByLane = Map.groupBy(tasks, laneKeyOf);
				return {
					title: status,
					completed: isTerminalStatus(status, configuredWorkflowStatuses),
					cardCount: tasks.length,
					lanes: new Map([...tasksByLane].map(([laneKey, cards]) => [laneKey, [{ cards }]])),
					createFormatter: (width) => createCardFormatter(tasks, width),
				};
			});
			return {
				lanes: buildMilestoneLanes(currentTasks, configuredWorkflowStatuses, milestones, archivedMilestones),
				countVisible: (laneKey) => savedTasksByLane.get(laneKey)?.length ?? 0,
				columns,
				filterKey: hasActiveSharedFilters() ? JSON.stringify(sharedFilters) : "",
				focusMilestone: Boolean(sharedFilters.milestoneFilter),
				cardHeight,
				move: moveOp ? { ids: getMarkedIds(), onClick: clickDuringMove, onWheel: stepMove } : undefined,
			};
		};
		let areLanesOn = options?.milestoneMode ?? false;
		const currentView = (): ProjectBoardView => (areLanesOn ? laneBoard : columnsView);
		const getSelectedTask = () => currentView().getSelectedCard();

		/** Gives the keys to the board, for example after a popup. Selects the task with this ID if the board shows it. */
		const focusBoard = (taskId?: string) => {
			if (popupOpen || modalOpen || isExternalOverlayOpen()) return;
			currentView().focus(taskId);
		};

		// Pure function to calculate the projected board state
		const getProjectedColumns = (allTasks: Task[], operation: MoveOperation | null): ColumnData[] => {
			if (!operation) {
				return prepareCurrentColumns(allTasks, boardSort.order);
			}

			const movingTask = allTasks.find((t) => t.id === operation.taskId);
			if (!movingTask) {
				return prepareCurrentColumns(allTasks);
			}

			// 1. Lift the previewed tasks out of their columns, keeping board display order
			//    so a collapsed set lands as one block in the order it appears on the board.
			const movingIds = new Set(getPreviewMovingIds(operation));
			const blockTasks: Task[] = [];
			for (const column of prepareCurrentColumns(allTasks)) {
				for (const task of column.tasks) {
					if (movingIds.has(task.id)) blockTasks.push(task);
				}
			}

			// 2. Prepare columns without the moving tasks
			const columns = prepareCurrentColumns(allTasks.filter((t) => !movingIds.has(t.id)));

			// 3. Insert the moving block above the task that has the target index now, or at the end
			const { target } = operation;
			const targetColumn = columns.find((c) => c.status === target.status);
			if (targetColumn) {
				// Create "ghost" tasks with updated status, and with the milestone that puts them in the target lane
				const ghostTasks = blockTasks.map((task) => ({
					...task,
					status: target.status,
					milestone: target.lane ? target.lane.milestone?.id : task.milestone,
				}));

				const taskBelow = getTasksAt(columns, target)[target.index];
				const insertAt = taskBelow ? targetColumn.tasks.indexOf(taskBelow) : targetColumn.tasks.length;
				targetColumn.tasks.splice(insertAt, 0, ...ghostTasks);
			}

			return columns;
		};

		const openFilterPicker = async (filterId: "type" | "priority" | "milestone" | "labels") => {
			if (filterPopupOpen || modalOpen || isExternalOverlayOpen() || moveOp || !filterHeader) {
				return;
			}
			filterPopupOpen = true;
			try {
				const picked = await openSharedTaskFilterPicker({
					screen,
					field: filterId,
					taskTypes: configuredTaskTypes,
					selectedTypes: sharedFilters.typeFilter,
					priorities: priorityOptions,
					selectedPriority: sharedFilters.priorityFilter,
					milestones: availableMilestones,
					selectedMilestone: sharedFilters.milestoneFilter,
					labels: configuredLabels,
					selectedLabels: sharedFilters.labelFilter,
				});
				if (!applyBoardFilterPick(sharedFilters, filterHeader, picked)) return;
				emitFilterChange();
				renderView();
			} finally {
				filterPopupOpen = false;
				filterHeader.focus(filterId);
				screen.render();
			}
		};

		filterHeader = createFilterHeader({
			parent: container,
			statuses: [],
			availableLabels: configuredLabels,
			availableMilestones,
			projectBadge: options?.projectBadge,
			visibleFilters: ["search", "type", "priority", "milestone", "labels"],
			initialFilters: {
				search: sharedFilters.searchQuery,
				taskTypes: sharedFilters.typeFilter,
				priority: sharedFilters.priorityFilter,
				labels: sharedFilters.labelFilter,
				milestone: sharedFilters.milestoneFilter,
			},
			onFilterChange: (filters: FilterState) => {
				const labelsChanged = !areLabelSelectionsEqual(sharedFilters.labelFilter, filters.labels);
				sharedFilters.searchQuery = filters.search;
				sharedFilters.typeFilter = filters.taskTypes;
				sharedFilters.priorityFilter = filters.priority;
				sharedFilters.labelFilter = filters.labels;
				if (labelsChanged) {
					sharedFilters.labelMatch = "any";
				}
				sharedFilters.milestoneFilter = filters.milestone;
				emitFilterChange();
				renderView();
			},
			onFilterPickerOpen: (filterId) => {
				if (filterId === "status") {
					return;
				}
				void openFilterPicker(filterId);
			},
		});
		filterHeader.setFocusChangeHandler((focus) => {
			if (focus !== null) {
				currentFocus = "filters";
				currentView().blur();
				updateFooter();
				screen.render();
			}
		});
		filterHeader.setExitRequestHandler((direction) => {
			const { selected, total } = currentView().getStops();
			const targetIndex = resolveSearchExitTargetIndex(direction, pendingSearchWrap, total, selected);
			pendingSearchWrap = null;
			if (targetIndex !== undefined) currentView().selectStop(targetIndex);
			focusBoard();
			updateFooter();
		});
		const syncBoardAreaLayout = () => {
			const headerHeight = filterHeader?.getHeight() ?? 0;
			boardArea.top = headerHeight;
			boardArea.height = `100%-${headerHeight + getFooterHeight()}`;
		};
		syncBoardAreaLayout();

		const updateFooter = () => {
			if (transientFooterContent) {
				setFooterContent(transientFooterContent);
				syncBoardAreaLayout();
				return;
			}
			if (currentFocus === "filters") {
				const filterFocus = filterHeader?.getCurrentFocus();
				if (filterFocus === "search") {
					setFooterContent(
						" {cyan-fg}[←/→]{/}Cursor (edge=Prev/Next) | {cyan-fg}[↑/↓]{/}Back to Board | {cyan-fg}[Esc]{/}Cancel | {gray-fg}(Live search){/}",
					);
					syncBoardAreaLayout();
					return;
				}
				setFooterContent(" {cyan-fg}[Enter/Space]{/}Open Picker | {cyan-fg}[←/→]{/}Prev/Next | {cyan-fg}[Esc]{/}Back");
				syncBoardAreaLayout();
				return;
			}
			if (moveOp) {
				setFooterContent(
					` {green-fg}MOVE MODE${boardSort.order === "default" ? "" : " · Default order"}{/} | {cyan-fg}[←→]{/}Change Column | {cyan-fg}[↑↓]{/}Reorder | {cyan-fg}[Shift+↑↓]{/}Highlight | {cyan-fg}[Shift+M]{/}Select | {cyan-fg}[Enter]{/}Confirm | {cyan-fg}[Esc]{/}Cancel`,
				);
			} else {
				const selected = getSelectedTask();
				const base = getBoardFooterContent({
					sortLabel: boardSort.shortcutLabel,
					hasSelection: selected !== undefined,
					hasLaneLine: areLanesOn && laneBoard.getSelectedLine() !== undefined,
					hasOutline: selected && hasRelations(selected, outline),
					hasRepoSwitcher: Boolean(options?.superprojectSwitcher),
					hasStats: Boolean(options?.onStatisticsPress),
					waitingCount: currentTasks.filter(needsFeedback).length,
					isWaitingFilterOn: sharedFilters.needsFeedback,
				});
				setFooterContent(hasActiveSharedFilters() ? ` {yellow-fg}Filtered{/} |${base}` : base);
			}
			syncBoardAreaLayout();
		};

		const showTransientFooter = (message: string, durationMs = 3000, renderImmediately = true) => {
			transientFooterContent = message;
			clearFooterTimer();
			updateFooter();
			if (renderImmediately) screen.render();
			footerRestoreTimer = setTimeout(() => {
				transientFooterContent = null;
				footerRestoreTimer = null;
				updateFooter();
				screen.render();
			}, durationMs);
		};

		/**
		 * Tear the board down, optionally handing off to another view before resolving.
		 * First request wins: while a pending write delays the close, further exit actions
		 * (e.g. Tab then q) join the same closing promise instead of running a second
		 * teardown or replacing the first request's handoff.
		 */
		let closingBoard: Promise<void> | null = null;
		let handleResize: (() => void) | null = null;
		const teardownWidgets = () => {
			clearFooterTimer();
			closeOpenPopup();
			keys.unbindAll();
			if (handleResize) {
				screen.removeListener?.("resize", handleResize);
				handleResize = null;
			}
			clearColumns();
			filterHeader?.destroy();
			footerBox.destroy();
			boardArea.destroy();
			container.destroy();
		};
		const closeBoard = (beforeResolve?: () => Promise<unknown>): Promise<void> => {
			closingBoard ??= (async () => {
				// A Shift+H write can still be in flight, and the caller may exit the process
				// as soon as the board resolves, which would drop the setting.
				if (pendingSettingWrite) await pendingSettingWrite;
				// Same for a confirmed move: quitting right after Enter must not let the
				// process exit before the write the user confirmed has persisted.
				if (pendingMoveWrite) await pendingMoveWrite;
				if (isEmbedded) {
					teardownWidgets();
				} else {
					clearFooterTimer();
					keys.unbindAll();
					if (handleResize) {
						screen.removeListener?.("resize", handleResize);
						handleResize = null;
					}
					screen.destroy();
				}
				await beforeResolve?.();
				resolve();
			})();
			return closingBoard;
		};

		const renderView = (preferredTaskId?: string) => {
			renderingView = true;
			try {
				outline = { hierarchy: createTaskHierarchy(currentTasks), statuses: configuredWorkflowStatuses };
				const nextCardHeight = getTerminalWidth() <= 100 ? 2 : 1;
				const heightChanged = nextCardHeight !== cardHeight;
				cardHeight = nextCardHeight;
				const filteredTasks = getFilteredTasks();
				const projectedData = getProjectedColumns(filteredTasks, moveOp);
				// Track every projected status, not only the rendered ones, so hiding empty
				// columns cannot narrow the move targets or the next projection.
				if (projectedData.length > 0) {
					currentStatuses = projectedData.map((column) => column.status);
				}
				const visibleData = filterVisibleColumns(projectedData, hideEmptyColumns, Boolean(moveOp));
				const dataForColumns =
					visibleData.length > 0 ? visibleData : [{ status: currentStatuses[0] ?? "No Status", tasks: [] }];

				// If we are moving, we want to select the recruitment highlight when it is
				// active, and the moving task's ghost otherwise
				const selectedId =
					preferredTaskId ?? (moveOp ? (moveOp.highlightTaskId ?? moveOp.taskId) : getSelectedTask()?.id);

				laneBoard.box.hidden = !areLanesOn;
				if (areLanesOn) {
					clearColumns();
					laneBoard.update(getLaneContent(dataForColumns, filteredTasks), selectedId);
					if (currentFocus === "board") focusBoard();
				} else if (heightChanged || shouldRebuildColumns(currentColumnsData, dataForColumns)) {
					rebuildColumns(dataForColumns, selectedId);
				} else {
					applyColumnData(dataForColumns, selectedId);
				}

				updateFooter();
			} finally {
				renderingView = false;
			}
			// Changed files or a search can take the lane off the board. A move never ends where the user cannot see it.
			if (moveOp?.target.lane && !movePending && !laneBoard.isLaneOpen(moveOp.target.lane)) {
				cancelMove();
				showTransientFooter(" {yellow-fg}Move cancelled: the milestone lane is no longer shown.{/}");
				return;
			}
			screen.render();
		};

		renderView(options?.initialSelectedTaskId);
		if (!options?.initialSelectedTaskId) {
			const firstColumn = columns[0];
			if (firstColumn) {
				currentCol = 0;
				if (firstColumn.tasks.length > 0) {
					selectColumnRow(firstColumn, 0, true);
				}
				setColumnActiveState(firstColumn, true);
				firstColumn.list.focus();
			}
		}

		if (options?.startupWarning) {
			showTransientFooter(` {yellow-fg}${options.startupWarning}{/}`, 15000);
		}

		const updateBoard = (nextTasks: Task[], nextStatuses: string[]) => {
			const tasksChanged = !areBoardTaskCollectionsEqual(currentTasks, nextTasks);
			const statusesChanged =
				nextStatuses.length > 0 &&
				(nextStatuses.length !== configuredWorkflowStatuses.length ||
					nextStatuses.some((status, index) => status !== configuredWorkflowStatuses[index]));
			if (!tasksChanged && !statusesChanged) return;

			// Update source of truth
			currentTasks = nextTasks;
			// Only update statuses if they changed (rare in TUI)
			if (nextStatuses.length > 0) {
				configuredWorkflowStatuses = [...nextStatuses];
				currentStatuses = nextStatuses;
			}
			configuredLabels = collectAvailableLabels(currentTasks, options?.availableLabels ?? []);
			availableMilestones = Array.from(
				new Set([
					...(options?.availableMilestones ?? []),
					...currentTasks
						.map((task) => task.milestone?.trim())
						.filter((milestone): milestone is string => Boolean(milestone && milestone.length > 0))
						.map((milestone) => resolveMilestoneLabel(milestone)),
				]),
			).sort((a, b) => a.localeCompare(b));

			if (taskCreationOpen) {
				taskCreationPendingUpdate = true;
				return;
			}
			renderView();
			if (openPopup) void syncOpenPopup();
		};

		options?.subscribeUpdates?.(updateBoard);

		handleResize = () => {
			filterHeader?.rebuild();
			syncBoardAreaLayout();
			renderView();
		};
		screen.on("resize", handleResize);

		keys.bind(["/", "C-f"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			pendingSearchWrap = null;
			filterHeader?.focus("search");
			updateFooter();
		});

		keys.bind(["z", "Z", "S-z"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp || currentFocus === "filters") return;
			const changed = await runWithModalGuard(() => boardSort.choose(screen));
			if (changed) renderView();
			focusBoard();
		});

		keys.bind(["n", "N", "S-n"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp || currentFocus === "filters") return;
			taskCreationOpen = true;
			let task: Task | null = null;
			let creationError: unknown;
			let hadPendingUpdate = false;
			try {
				task = await runWithModalGuard(() =>
					(options?.taskComposer ?? openTaskComposer)({
						screen,
						statuses: configuredWorkflowStatuses,
						types: options?.types,
						priorities: options?.priorities,
						persist: async (input) => {
							if (options?.createTask) return options.createTask(input);
							const core = await getCore();
							const config = await core.fs.loadConfig();
							return (await core.createTaskFromInput(input, config?.autoCommit ?? false)).task;
						},
					}),
				);
			} catch (error) {
				creationError = error;
			} finally {
				taskCreationOpen = false;
				hadPendingUpdate = taskCreationPendingUpdate;
				taskCreationPendingUpdate = false;
			}

			if (creationError) {
				const message = creationError instanceof Error ? creationError.message : "Unknown error";
				showTransientFooter(` {red-fg}Error opening task composer: ${message}{/}`, 3000, false);
				if (hadPendingUpdate) renderView();
				else screen.render();
				return;
			}
			if (!task) {
				if (hadPendingUpdate) renderView();
				else focusBoard();
				return;
			}

			const draft = task.status.trim().toLowerCase() === "draft";
			if (!draft) currentTasks = upsertBoardTask(currentTasks, task);
			const visible = !draft && getFilteredTasks().some((candidate) => candidate.id === task.id);
			const outcome = getCreatedTaskBoardOutcome(task, visible);
			showTransientFooter(` {${outcome.tone}-fg}${outcome.message}{/}`, 6000, false);
			renderView(outcome.focusTaskId);
		});

		keys.bind(["u", "U"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp || currentFocus === "filters") return;
			sharedFilters.needsFeedback = !sharedFilters.needsFeedback;
			emitFilterChange();
			renderView();
		});

		keys.bind(["p", "P"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			void openFilterPicker("priority");
		});

		keys.bind(["t", "T"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			void openFilterPicker("type");
		});

		keys.bind(["f", "F"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			void openFilterPicker("labels");
		});

		keys.bind(["i", "I"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			void openFilterPicker("milestone");
		});

		keys.bind(["left", "h"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			if (moveOp) moveToColumnBeside(-1);
			else currentView().selectBeside(-1);
		});

		keys.bind(["right", "l"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			if (moveOp) moveToColumnBeside(1);
			else currentView().selectBeside(1);
		});

		const moveBoardSelection = (direction: "up" | "down", key: BoundaryNavigationKey) => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;

			if (moveOp) {
				stepMove(direction === "up" ? -1 : 1);
				return;
			}

			const { selected, total } = currentView().getStops();
			const navigation = resolveListBoundaryNavigation(direction, selected, total, key);
			if (navigation === "stay") return;
			if (navigation === "search") {
				if (total === 0) {
					// An empty column has no row to return to, so leaving search selects nothing.
					pendingSearchWrap = null;
				} else {
					pendingSearchWrap = direction === "up" ? "to-last" : "to-first";
				}
				filterHeader?.focus("search");
				updateFooter();
				screen.render();
				return;
			}
			currentView().selectStop(direction === "up" ? selected - 1 : selected + 1);
			screen.render();
		};

		keys.bind(["up"], () => moveBoardSelection("up", "arrow"));
		keys.bind(["k"], () => moveBoardSelection("up", "vim"));
		keys.bind(["down"], () => moveBoardSelection("down", "arrow"));
		keys.bind(["j"], () => moveBoardSelection("down", "vim"));

		const isBoardNavigationBlocked = () =>
			popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters" || Boolean(moveOp);

		keys.bind(["pageup", "C-u"], () => {
			if (isBoardNavigationBlocked()) return;
			currentView().selectPage(-1);
			screen.render();
		});

		keys.bind(["pagedown", "C-d"], () => {
			if (isBoardNavigationBlocked()) return;
			currentView().selectPage(1);
			screen.render();
		});

		keys.bind(["home"], () => {
			if (isBoardNavigationBlocked()) return;
			currentView().selectStop(0);
			screen.render();
		});

		keys.bind(["end"], () => {
			if (isBoardNavigationBlocked()) return;
			const view = currentView();
			view.selectStop(view.getStops().total - 1);
			screen.render();
		});

		keys.bind(["g", "G", "S-g"], () => {
			if (isBoardNavigationBlocked()) return;
			const taskId = areLanesOn ? laneBoard.getLastSelectedCardId() : getSelectedTask()?.id;
			areLanesOn = !areLanesOn;
			options?.onMilestoneModeChange?.(areLanesOn);
			renderView(taskId);
		});

		const openTaskEditor = async (task: Task) => {
			try {
				const core = await getCore();
				const result = await runWithModalGuard(() =>
					core.editTaskInTui(task.id, screen, task, (message) =>
						openConfirmPopup({ screen, title: "Confirm task change", message: blessed.helpers.escape(message) }),
					),
				);
				const notice = formatEditTaskOutcomeNotice(task, result);
				if (result.reason) {
					showTransientFooter(notice);
					return;
				}

				if (result.task) {
					const editedTask = result.task;
					const nextTasks = currentTasks.map((existingTask) => {
						const matchesByFile =
							editedTask.filePath !== undefined &&
							existingTask.filePath !== undefined &&
							existingTask.filePath === editedTask.filePath;
						return existingTask.id === task.id || matchesByFile ? editedTask : existingTask;
					});
					updateBoard(nextTasks, []);
				}

				renderView();
				showTransientFooter(notice);
			} catch (_error) {
				showTransientFooter(" {red-fg}Failed to open editor.{/}");
			}
		};

		/** The archive key, pressed on a column row or inside the task popup. */
		const archiveFromBoard = async (task: Task): Promise<void> => {
			const result = await archiveTaskFromTui(await getCore(), task, (popup) =>
				runWithModalGuard(() => openConfirmPopup({ screen, ...popup })),
			);
			if (result.archived) {
				currentTasks = currentTasks.filter((t) => t.id !== task.id);
				// The task's own popup has nothing left to show.
				if (openPopup?.task.id === task.id) closeOpenPopup();
				renderView();
			}
			const notice = formatArchiveNotice(task, result);
			if (notice) showTransientFooter(notice);
		};

		/** Shift+Y, pressed on a column row or inside the task popup. */
		const openYankMenu = async (task: Task): Promise<void> => {
			if (modalOpen) return;
			await runWithModalGuard(async () =>
				openTaskYankPopup({
					screen,
					core: await getCore(),
					task,
					onFeedback: (message, success) => showTransientFooter(` {${success ? "green" : "red"}-fg}${message}{/}`),
				}),
			);
		};

		const openTaskPopup = async (task: Task): Promise<void> => {
			popupOpen = true;
			const displayed = structuredClone(task);
			const terminal = isTerminalStatus(task.status, configuredWorkflowStatuses);
			const dismissFromPopup = () => {
				closeOpenPopup();
				focusBoard(task.id);
			};

			const files = options?.core?.filesystem;
			const detail = options?.core && task.milestone ? await loadTaskDetail(options.core, task) : task;
			const popup = await createTaskPopup(screen, detail, {
				outline,
				onArchitecture:
					files && canReadTaskArchitecture(files, task)
						? () => runWithModalGuard(() => openTaskArchitecture(screen, files, task))
						: undefined,
				dateFormat: options?.dateFormat,
				configuredPriorities: options?.priorities,
				configuredStatuses: configuredWorkflowStatuses,
				onDismiss: dismissFromPopup,
			});
			if (!popup) {
				popupOpen = false;
				openPopup = null;
				return;
			}

			const { contentArea, close } = popup;
			openPopup = { task: displayed, terminal, relations: relationPreview(displayed, outline).join("\n"), close };

			contentArea.key(["e", "E", "S-e"], async () => {
				await openTaskEditor(task);
			});

			contentArea.key(["y"], async () => {
				const success = await copyToClipboard(task.id, screen);
				if (success) {
					showTransientFooter(` {green-fg}Copied ${task.id} to clipboard{/}`);
				} else {
					showTransientFooter(" {red-fg}Failed to copy to clipboard{/}");
				}
			});

			contentArea.key(["S-y"], async () => {
				await openYankMenu(task);
			});

			contentArea.key(["a", "A"], async () => {
				await archiveFromBoard(task);
			});

			screen.render();
		};

		/**
		 * Bring an open task popup back in step with the board's tasks: rebuild it when its
		 * task changed, close it with a notice when the task left the board.
		 */
		const syncOpenPopup = async (): Promise<void> => {
			const current = openPopup;
			if (!current) return;
			// A confirmation dialog is stacked on the popup and owns the keyboard; rebuilding
			// underneath it would steal focus and leave the dialog unanswerable.
			if (modalOpen) {
				popupSyncPending = true;
				return;
			}
			const nextTask = currentTasks.find((candidate) => candidate.id === current.task.id);
			if (!nextTask) {
				closeOpenPopup();
				focusBoard();
				showTransientFooter(` {yellow-fg}${current.task.id} is no longer on the board; its details closed.{/}`, 6000);
				return;
			}
			// Rebuilding only on a content change keeps the watcher echo of an in-popup edit invisible.
			const terminal = isTerminalStatus(nextTask.status, configuredWorkflowStatuses);
			const relations = relationPreview(nextTask, outline).join("\n");
			if (terminal === current.terminal && relations === current.relations && sameTaskContent(current.task, nextTask))
				return;
			closeOpenPopup();
			await openTaskPopup(nextTask);
			// The board may have moved on again while the popup was rebuilding.
			await syncOpenPopup();
		};

		keys.bind(["o", "O"], async () => {
			if (filterPopupOpen || modalOpen || currentFocus === "filters" || moveOp) return;
			const task = openPopup?.task ?? getSelectedTask();
			if (!task || !hasRelations(task, outline)) return;
			const previous = screen.focused;
			await runWithModalGuard(() =>
				browseTaskOutline(screen, task, {
					outline,
					dateFormat: options?.dateFormat,
					configuredPriorities: options?.priorities,
				}),
			);
			if (openPopup) previous?.focus();
			else focusBoard();
		});

		// Program normalizes carriage return to enter and line feed to linefeed.
		keys.bind(["enter", "linefeed"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;

			// In move mode, Enter confirms the move
			if (moveOp) {
				await performTaskMove();
				return;
			}

			if (areLanesOn && laneBoard.toggleSelectedLine()) return;
			const task = getSelectedTask();
			if (task) await openTaskPopup(task);
		});

		keys.bind(["e", "E", "S-e"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			const task = getSelectedTask();
			if (task) await openTaskEditor(task);
		});

		// A second Enter while the confirm is writing must not start a second move.
		let movePending = false;
		// The confirmed write in flight; closeBoard awaits it (like pendingSettingWrite)
		// because the caller may process.exit as soon as the board resolves.
		let pendingMoveWrite: Promise<void> | null = null;
		/** Mark a confirm write as in flight; the returned settle runs in its finally. */
		const beginMoveWrite = (): (() => void) => {
			movePending = true;
			let settle: () => void = () => {};
			pendingMoveWrite = new Promise<void>((resolve) => {
				settle = resolve;
			});
			return settle;
		};

		// Ask once for the selection, before a batch can move any of the cards.
		const confirmCompletion = async (ids: string[], targetStatus: string): Promise<boolean | null> => {
			const moving = new Set(ids);
			const needsConfirmation = currentTasks.some(
				(task) =>
					moving.has(task.id) && needsCompletionOverride(task, targetStatus, configuredWorkflowStatuses, task.status),
			);
			if (!needsConfirmation) return false;
			const confirmed = await runWithModalGuard(() =>
				openConfirmPopup({
					screen,
					title: "Confirm completion",
					message: "Some acceptance criteria or Definition of Done items are unchecked. Finish anyway?",
				}),
			);
			if (confirmed) return true;
			moveOp = null;
			renderView();
			return null;
		};

		/**
		 * The placement that a confirm saves. Take it before any await: a watcher update replacing currentTasks while
		 * the write is being prepared must affect the board, never the move the user confirmed.
		 */
		const getConfirmedPlacement = (operation: MoveOperation) => {
			const { status, lane } = operation.target;
			const tasksAtTarget = getTasksAt(getProjectedColumns(currentTasks, operation), operation.target);
			return {
				targetStatus: status,
				// Null names the lane of the tasks without a milestone. Core decides which moved tasks change theirs.
				targetMilestone: lane && (lane.milestone?.id ?? null),
				orderedTaskIds: tasksAtTarget.map((task) => task.id),
			};
		};

		/** Confirm a move with recruited tasks: the whole set lands as one block at the preview position. */
		const performSetMove = async () => {
			if (!moveOp || movePending) return;
			const operation = moveOp;
			const placement = getConfirmedPlacement(operation);
			const { orderedTaskIds, targetStatus } = placement;
			const taskIds = getMoveSetIds(operation);

			// The column left the board during the move.
			if (orderedTaskIds.length === 0) {
				moveOp = null;
				renderView();
				return;
			}

			// No-op guard: the set already sits exactly where the preview lands it.
			const realTasks = getTasksAt(prepareCurrentColumns(currentTasks), operation.target);
			const realIds = realTasks.map((task) => task.id);
			if (realIds.length === orderedTaskIds.length && realIds.every((id, index) => id === orderedTaskIds[index])) {
				moveOp = null;
				renderView();
				return;
			}

			const settleMoveWrite = beginMoveWrite();
			try {
				const force = await confirmCompletion(taskIds, targetStatus);
				if (force === null) return;
				const core = await getCore();
				const config = await core.fs.loadConfig();

				const { movedTasks, changedTasks, failures } = await core.moveTasksToStatus({
					...placement,
					taskIds,
					force,
					autoCommit: config?.autoCommit ?? false,
				});

				// Update local state with all moved and changed tasks (includes ordinal updates)
				const changedTasksMap = new Map(changedTasks.map((t) => [t.id, t]));
				for (const task of movedTasks) changedTasksMap.set(task.id, task);
				currentTasks = currentTasks.map((t) => changedTasksMap.get(t.id) ?? t);

				moveOp = null;
				renderView();

				if (failures.length > 0) {
					const details = failures.map((failure) => `${failure.taskId}: ${failure.reason}`).join("; ");
					showTransientFooter(` {red-fg}Could not move ${failures.length} of the selected tasks: ${details}{/}`, 6000);
				}
			} catch (error) {
				// On error, cancel the move and restore original positions
				if (error instanceof TaskCompletionConflict) showTransientFooter(blessed.helpers.escape(error.message));
				else if (process.env.DEBUG) console.error("Move failed:", error);
				moveOp = null;
				renderView();
			} finally {
				movePending = false;
				settleMoveWrite();
			}
		};

		const performTaskMove = async () => {
			if (!moveOp || movePending) return;

			// A confirm while the recruitment highlight is active first collapses it and
			// renders the block preview, so the user always sees the exact order that a
			// second confirm will persist - the projection is the single source of truth.
			if (moveOp.selectedIds.length > 0 && moveOp.highlightTaskId) {
				collapseHighlight();
				return;
			}

			if (moveOp.selectedIds.length > 0) {
				await performSetMove();
				return;
			}

			// Check if any actual change occurred
			const { taskId, origin, target } = moveOp;
			const noChange =
				target.status === origin.status && target.lane?.key === origin.lane?.key && target.index === origin.index;

			if (noChange) {
				// No change, just exit move mode
				moveOp = null;
				renderView();
				return;
			}

			const placement = getConfirmedPlacement(moveOp);
			// The column left the board during the move.
			if (placement.orderedTaskIds.length === 0) {
				moveOp = null;
				renderView();
				return;
			}

			const settleMoveWrite = beginMoveWrite();
			try {
				const force = await confirmCompletion([taskId], placement.targetStatus);
				if (force === null) return;
				const core = await getCore();
				const config = await core.fs.loadConfig();

				// Persist the move using core API
				const { updatedTask, changedTasks } = await core.reorderTask({
					...placement,
					taskId,
					force,
					autoCommit: config?.autoCommit ?? false,
				});

				// Update local state with all changed tasks (includes ordinal updates)
				const changedTasksMap = new Map(changedTasks.map((t) => [t.id, t]));
				changedTasksMap.set(updatedTask.id, updatedTask);
				currentTasks = currentTasks.map((t) => changedTasksMap.get(t.id) ?? t);

				// Exit move mode
				moveOp = null;

				// Render with updated local state
				renderView();
			} catch (error) {
				// On error, cancel the move and restore original position
				if (error instanceof TaskCompletionConflict) showTransientFooter(blessed.helpers.escape(error.message));
				else if (process.env.DEBUG) console.error("Move failed:", error);
				moveOp = null;
				renderView();
			} finally {
				movePending = false;
				settleMoveWrite();
			}
		};
		const cancelMove = () => {
			// Once the confirm write is in flight the move can no longer be called off, so a
			// late Escape must not make the board look canceled while the write still lands.
			if (!moveOp || movePending) return;

			// Exit move mode - pure state reset, with the grabbed task selected in its old place
			const { taskId } = moveOp;
			moveOp = null;

			renderView(taskId);
		};

		const enterMoveMode = () => {
			if (hasMoveBlockingSharedFilters()) {
				showTransientFooter(" {yellow-fg}Clear filters before moving tasks.{/}");
				return;
			}

			const task = getSelectedTask();
			const position = currentView().getSelectedPosition();
			if (!task || !position) return;

			// Prevent move mode for cross-branch tasks
			if (task.branch) {
				showTransientFooter(` {red-fg}Cannot move task from branch "${task.branch}".{/}`);
				return;
			}

			// A move previews and saves the manual order. Start on the same card in that order.
			let origin = position;
			if (boardSort.order !== "default") {
				const manualTasks = getTasksAt(prepareCurrentColumns(getFilteredTasks()), position);
				origin = { ...position, index: manualTasks.findIndex((item) => item.id === task.id) };
			}
			moveOp = {
				taskId: task.id,
				origin,
				target: origin,
				selectedIds: [],
				highlightTaskId: null,
			};

			renderView();
		};

		/**
		 * Shift+Up/Down walk the recruitment highlight through the tasks at the target
		 * without moving the grabbed task. While the highlight is active, recruited tasks
		 * stay in their original places and the preview shows only the grabbed task's ghost.
		 */
		const walkRecruitHighlight = (direction: "up" | "down") => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			// The move set and target freeze once the confirm write is in flight.
			if (!moveOp || movePending) return;
			const operation = moveOp;

			// While the preview shows the collapsed block, the ghost index counts a column
			// without the whole set; re-anchor it against the recruitment view (recruits back
			// in place) before walking. Committed only if the walk actually highlights a task.
			const recruitIndex =
				!operation.highlightTaskId && operation.selectedIds.length > 0
					? mapInsertionIndex(
							getInsertionBase(operation.target, getMoveSetIds(operation)),
							getInsertionBase(operation.target, [operation.taskId]),
							operation.target.index,
						)
					: operation.target.index;

			// Recruitment-view rows at the target: the tasks there without the grabbed task,
			// with its ghost spliced back in at the target position.
			const rows = getInsertionBase(operation.target, [operation.taskId]);
			const ghostIndex = Math.max(0, Math.min(recruitIndex, rows.length));
			rows.splice(ghostIndex, 0, operation.taskId);

			const from = operation.highlightTaskId ? rows.indexOf(operation.highlightTaskId) : ghostIndex;
			const step = direction === "down" ? 1 : -1;
			let next = (from === -1 ? ghostIndex : from) + step;
			// The ghost row is the grabbed task itself; the highlight walks past it.
			while (rows[next] === operation.taskId) next += step;
			const nextId = rows[next];
			if (nextId === undefined) return;

			operation.highlightTaskId = nextId;
			operation.target = { ...operation.target, index: recruitIndex };
			renderView();
		};

		keys.bind(["S-up"], () => walkRecruitHighlight("up"));
		keys.bind(["S-down"], () => walkRecruitHighlight("down"));

		/**
		 * M toggles a task in or out of the move set. It acts on the recruitment highlight
		 * when one is active; without one (terminals where shift-arrows never arrive), it
		 * recruits the nearest unrecruited task below the grabbed row (above at the bottom
		 * of a column). The fallback skips tasks already in the set (the collapsed block
		 * keeps recruits adjacent to the grabbed task, so pointing at the nearest neighbor
		 * would only ever toggle the first recruit off), which keeps repeated M presses
		 * growing the set and the flow fully usable with plain arrows and M alone;
		 * un-recruiting needs the shift-arrow highlight or Esc.
		 */
		const toggleRecruitSelection = () => {
			// The move set and target freeze once the confirm write is in flight.
			if (!moveOp || movePending) return;
			const operation = moveOp;

			let candidateId: string | undefined;
			if (operation.highlightTaskId) {
				candidateId = operation.highlightTaskId;
			} else {
				const rows = getTasksAt(getProjectedColumns(getFilteredTasks(), operation), operation.target);
				const grabbedRow = rows.findIndex((task) => task.id === operation.taskId);
				if (grabbedRow !== -1) {
					const recruited = new Set(operation.selectedIds);
					// Cross-branch tasks can never join the set, so the walk skips them the same
					// way it skips recruits: a read-only neighbor must not dead-end the fallback.
					const nearestRecruitable = (from: number, step: number): string | undefined => {
						for (let index = from; index >= 0 && index < rows.length; index += step) {
							const row = rows[index];
							if (row && row.id !== operation.taskId && !recruited.has(row.id) && !row.branch) return row.id;
						}
						return undefined;
					};
					candidateId = nearestRecruitable(grabbedRow + 1, 1) ?? nearestRecruitable(grabbedRow - 1, -1);
				}
			}
			const targetId = candidateId;
			if (!targetId || targetId === operation.taskId) {
				showTransientFooter(" {yellow-fg}No task to select here.{/}");
				return;
			}

			// Cross-branch tasks cannot move, so they cannot be recruited either
			const targetTask = currentTasks.find((task) => task.id === targetId);
			if (targetTask?.branch) {
				showTransientFooter(` {red-fg}Cannot move task from branch "${targetTask.branch}".{/}`);
				return;
			}

			updateMoveSelection(operation, () => {
				operation.selectedIds = operation.selectedIds.includes(targetId)
					? operation.selectedIds.filter((id) => id !== targetId)
					: [...operation.selectedIds, targetId];
			});
			renderView();
		};

		keys.bind(["m"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			if (!moveOp) {
				enterMoveMode();
			} else {
				// Confirm move (same as Enter in move mode)
				await performTaskMove();
			}
		});

		keys.bind(["M", "S-m"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			if (!moveOp) {
				enterMoveMode();
			} else {
				toggleRecruitSelection();
			}
		});

		if (!isEmbedded) {
			keys.bind(["tab"], async () => {
				if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
				const task = getSelectedTask();
				if (task) options?.onTaskSelect?.(task);

				if (options?.onTabPress) {
					await closeBoard(options.onTabPress);
				}
			});
		}

		if (options?.superprojectSwitcher) {
			const switcher = options.superprojectSwitcher;
			keys.bind(["r", "R"], async () => {
				if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
				filterPopupOpen = true;
				try {
					const choices = await switcher.loadChoices();
					const chosen = await openSingleSelectFilterPopup({
						screen,
						title: "Switch Project",
						choices,
						selectedValue: switcher.currentId,
					});
					if (chosen && chosen !== switcher.currentId) {
						filterPopupOpen = false;
						if (isEmbedded) {
							options?.onSwitchSubproject?.(chosen);
						} else {
							await closeBoard(async () => {
								options?.onSwitchSubproject?.(chosen);
							});
						}
						return;
					}
				} finally {
					filterPopupOpen = false;
					screen.render();
				}
			});
		}

		if (options?.onStatisticsPress) {
			const openStats = options.onStatisticsPress;
			keys.bind(["s", "S"], async () => {
				if (popupOpen || filterPopupOpen || modalOpen || moveOp || currentFocus === "filters") return;
				if (isEmbedded) {
					await openStats();
				} else {
					await closeBoard(openStats);
				}
			});
		}

		keys.bind(["v", "V"], async () => {
			if (isBoardNavigationBlocked()) return;
			const chosen = await runWithModalGuard(async () => openTaskFlow(screen, await getCore(), getFilteredTasks()));
			if (chosen) await openTaskPopup(chosen);
		});

		keys.bind(["?"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || moveOp) return;
			await runWithModalGuard(() => openHelpPopup(screen, isEmbedded ? "shell" : "board"));
		});

		keys.bind(["y"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters") return;
			const task = getSelectedTask();
			if (!task) return;

			const success = await copyToClipboard(task.id, screen);
			if (success) {
				showTransientFooter(` {green-fg}Copied ${task.id} to clipboard{/}`);
			} else {
				showTransientFooter(" {red-fg}Failed to copy to clipboard{/}");
			}
		});

		keys.bind(["S-y"], async () => {
			if (isBoardNavigationBlocked()) return;
			const task = getSelectedTask();
			if (task) await openYankMenu(task);
		});

		keys.bind(["a", "A"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters" || moveOp) return;
			const task = getSelectedTask();
			if (!task) return;

			await archiveFromBoard(task);
		});

		const toggleHideEmptyColumns = async () => {
			const previous = hideEmptyColumns;
			hideEmptyColumns = !hideEmptyColumns;
			renderView();

			try {
				const core = await getCore();
				const config = await core.fs.loadConfig();
				if (!config) {
					throw new Error("No config found");
				}
				await core.fs.saveConfig({ ...config, hideEmptyColumns });
			} catch (error) {
				hideEmptyColumns = previous;
				renderView();
				showTransientFooter(
					` {red-fg}Error saving hide empty columns setting: ${error instanceof Error ? error.message : "Unknown error"}{/}`,
				);
				return;
			}
			showTransientFooter(
				hideEmptyColumns ? " {green-fg}Hiding empty columns{/}" : " {green-fg}Showing empty columns{/}",
			);
		};

		// Shift+H writes the shared hideEmptyColumns setting, so the board, the browser
		// board and `backlog config` all read the same preference.
		keys.bind(["S-h"], () => {
			if (popupOpen || filterPopupOpen || modalOpen || currentFocus === "filters" || moveOp) return;
			// Ignore toggles while a write is in flight: overlapping load/save
			// cycles would write back stale config snapshots (lost updates).
			if (pendingSettingWrite) return;
			pendingSettingWrite = toggleHideEmptyColumns()
				// The toggle reports its own failures; this only keeps the exit path awaitable.
				.catch(() => {})
				.finally(() => {
					pendingSettingWrite = null;
				});
		});

		keys.bind(["q", "C-c"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen) return;
			if (isEmbedded && options?.onQuit) {
				await closeBoard();
				options.onQuit();
				return;
			}
			await closeBoard();
		});

		keys.bind(["escape"], async () => {
			if (popupOpen || filterPopupOpen || modalOpen) return;
			if (currentFocus === "filters") {
				focusBoard();
				updateFooter();
				return;
			}
			// In move mode, ESC cancels and restores original position
			if (moveOp) {
				cancelMove();
				return;
			}

			if (!popupOpen && !isEmbedded) {
				await closeBoard();
			}
		});

		options?.onMounted?.({
			bindsHelpAndQuit: true,
			isModalActive: () => popupOpen || filterPopupOpen || modalOpen || Boolean(moveOp) || currentFocus === "filters",
			focus: () => focusBoard(),
			onResize: () => handleResize?.(),
			getSelectedTask,
			destroy: () => {
				void closeBoard();
			},
		});

		screen.render();
	});
}
