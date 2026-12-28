/* Task viewer with search/filter header UI */

import { dirname } from "node:path";
import { stdout as output } from "node:process";
import blessed, { box, line, scrollabletext, visibleWidth } from "neo-neo-bblessed";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import { type Core, createRuntimeCore } from "../core/backlog.ts";
import {
	loadTaskDetail,
	type TaskCorpus,
	type TaskDetail,
	taskDependencyGraph,
	taskReadiness,
	toTaskDetail,
	withReadiness,
} from "../core/task-detail.ts";
import { isUrlReference } from "../core/task-references.ts";
import { formatDependencyGraphLines, formatDependencyNodeTuiLabel } from "../formatters/dependency-graph-text.ts";
import {
	buildAcceptanceCriteriaItems,
	buildDefinitionOfDoneItems,
	formatDateForDisplay,
	formatTaskPlainText,
} from "../formatters/task-plain-text.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import { isReadOnlyTask, type LabelMatchMode, type Milestone, type Task } from "../types/index.ts";
import { copyToClipboard } from "../utils/clipboard.ts";
import { areLabelSelectionsEqual, collectAvailableLabels } from "../utils/label-filter.ts";
import {
	createMilestoneFilterValueResolver,
	type MilestoneFilterValueResolver,
	NO_MILESTONE_FILTER_LABEL,
	NO_MILESTONE_FILTER_VALUE,
} from "../utils/milestone-filter.ts";
import { hasAnyPrefix, isDraftId } from "../utils/prefix-config.ts";
import { formatPriorityLabel, getPriorityOptions, normalizePriorityValue } from "../utils/priority-config.ts";
import { formatReadinessBlockers } from "../utils/readiness.ts";
import { canonicalTaskId, taskIdsEqual } from "../utils/task-id.ts";
import { formatVacatedIdCleanupMessage } from "../utils/task-links.ts";
import { needsFeedback } from "../utils/task-questions.ts";
import { applyTaskFilters, createTaskSearchIndex } from "../utils/task-search.ts";
import { sectionTasks, sortTasks } from "../utils/task-sorting.ts";
import { createTaskHierarchy } from "../utils/task-subtasks.ts";
import { getTaskTypeValues, resolveTaskTypeValues } from "../utils/task-type-config.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { formatChecklistItem } from "./checklist.ts";
import { transformCodePaths } from "./code-path.ts";
import {
	bindClickableFooterBox,
	createInlineActionStrip,
	type InlineActionPill,
	type InlineActionStrip,
} from "./components/action-bar.ts";
import { openConfirmPopup } from "./components/confirm-popup.ts";
import {
	createFilterHeader,
	type FilterControlId,
	type FilterHeader,
	type FilterState,
} from "./components/filter-header.ts";
import {
	type FilterPopupChoice,
	openSharedTaskFilterPicker,
	openSingleSelectFilterPopup,
	type SharedFilterPickerResult,
} from "./components/filter-popup.ts";
import { type BoundaryNavigationKey, createGenericList, type GenericList } from "./components/generic-list.ts";
import { openHelpPopup } from "./components/help-popup.ts";
import { canReadTaskArchitecture, openTaskArchitecture } from "./components/task-architecture.ts";
import { addTaskComment } from "./components/task-comment.ts";
import { openTaskComposer } from "./components/task-composer.ts";
import { openTaskFlow } from "./components/task-flow.ts";
import { hasRelations, openTaskOutline, relationPreview, type TaskOutline } from "./components/task-outline.ts";
import { editTaskQuestions } from "./components/task-questions.ts";
import { openTaskYankPopup } from "./components/task-yank-popup.ts";
import {
	type FooterHitZone,
	formatFooterContent,
	getTaskListFooterContent,
	parseFooterHitZones,
} from "./footer-content.ts";
import { formatHeading } from "./heading.ts";
import { createLoadingScreen } from "./loading.ts";
import { formatPriorityMarker } from "./priority-marker.ts";
import { formatColoredStatus } from "./status-icon.ts";
import {
	archiveTaskFromTui,
	formatArchiveNotice,
	formatEditTaskOutcomeNotice,
	formatReadOnlyNotice,
} from "./task-lifecycle.ts";
import { createTaskRowFormatter } from "./task-row.ts";
import { createTaskSort } from "./task-sort.ts";
import { formatTaskTypeBadge } from "./task-type.ts";
import { getTuiTheme, ROUNDED_BORDER } from "./theme.ts";
import {
	addScrollKeys,
	type BoxInterface,
	createScreen,
	formatTuiTitle,
	type LineInterface,
	type MouseEventData,
	type ScreenInterface,
	type ScrollableTextInterface,
} from "./tui.ts";
import { createScopedKeyBinder, type MountedTabController } from "./views/view-types.ts";

function addArchitectureButton(parent: BoxInterface, open: () => void, right = 1): BoxInterface {
	const label = typeof parent.width === "number" && parent.width < 40 ? " [Ctrl+G] " : " [Ctrl+G]Architecture ";
	const button = box({
		parent,
		content: label,
		top: -1,
		right,
		width: label.length,
		height: 1,
		mouse: true,
		autoFocus: false,
		style: { inverse: true, bold: true },
	}) as BoxInterface;
	button.on("click", open);
	return button;
}

interface TaskListFilterDraft {
	statusFilter: string[];
	taskTypeFilter: string[];
	labelFilter: string[];
	labelMatch: LabelMatchMode;
	priorityFilter: string;
	milestoneFilter: string;
}

function applyTaskListFilterPick(
	draft: TaskListFilterDraft,
	header: FilterHeader,
	picked: SharedFilterPickerResult,
): boolean {
	if (picked.kind === "cancelled") return false;
	switch (picked.kind) {
		case "status":
			draft.statusFilter = picked.values;
			header.setFilters({ status: picked.values });
			return true;
		case "type":
			draft.taskTypeFilter = picked.values;
			header.setFilters({ taskTypes: picked.values });
			return true;
		case "labels":
			draft.labelFilter = picked.values;
			draft.labelMatch = "any";
			header.setFilters({ labels: picked.values });
			return true;
		case "priority":
			draft.priorityFilter = picked.value;
			header.setFilters({ priority: picked.value });
			return true;
		case "milestone":
			draft.milestoneFilter = picked.value;
			header.setFilters({ milestone: picked.value });
			return true;
	}
}

export interface TasksMountedController extends MountedTabController {
	getSelectedTask(): Task | undefined;
}

export function buildTaskViewerMilestoneFilterModel(
	activeMilestones: Milestone[],
	archivedMilestones: Milestone[] = [],
): {
	availableMilestoneTitles: string[];
	resolveMilestoneLabel: MilestoneFilterValueResolver;
} {
	return {
		availableMilestoneTitles: activeMilestones.map((milestone) => milestone.title),
		resolveMilestoneLabel: createMilestoneFilterValueResolver(activeMilestones, archivedMilestones),
	};
}

export type TaskListBoundaryDirection = "up" | "down";
export type PendingSearchWrap = "to-first" | "to-last" | null;
type PaneFocus = "list" | "detail";

/** What vertical navigation should do next: keep moving, hand focus to search, or stay put. */
export type ListBoundaryNavigation = "move" | "search" | "stay";

/**
 * Resolves vertical navigation in the task list and in board columns. Arrow keys hand focus
 * to the search input at a boundary (and from an empty list), while vim keys stay inside the
 * list so j/k never leave it.
 */
export function resolveListBoundaryNavigation(
	direction: TaskListBoundaryDirection,
	selectedIndex: number,
	totalTasks: number,
	key: BoundaryNavigationKey,
): ListBoundaryNavigation {
	const atBoundary = totalTasks <= 0 || (direction === "up" ? selectedIndex <= 0 : selectedIndex >= totalTasks - 1);
	if (!atBoundary) {
		return "move";
	}
	return key === "arrow" ? "search" : "stay";
}

/** The detail pane hands focus back to search only when the up arrow is pressed at the top. */
export function shouldMoveFromDetailBoundaryToSearch(scrollOffset: number, key: BoundaryNavigationKey): boolean {
	return key === "arrow" && scrollOffset <= 0;
}

export function resolveSearchExitTargetIndex(
	direction: "up" | "down" | "escape",
	pendingWrap: PendingSearchWrap,
	totalTasks: number,
	currentIndex: number | undefined,
): number | undefined {
	if (totalTasks <= 0) {
		return undefined;
	}
	if (direction === "up" && pendingWrap === "to-last") {
		return totalTasks - 1;
	}
	if (direction === "down" && pendingWrap === "to-first") {
		return 0;
	}
	return currentIndex;
}

export function resolveFilterExitPane(
	preferredPane: PaneFocus,
	hasTaskList: boolean,
	hasDetailPane: boolean,
): PaneFocus | null {
	if (preferredPane === "detail" && hasDetailPane) {
		return "detail";
	}
	if (hasTaskList) {
		return "list";
	}
	if (hasDetailPane) {
		return "detail";
	}
	return null;
}

export function resolveTaskListSelection<T>(
	items: readonly T[],
	selectedIndex: number | number[] | undefined,
	fallback: T | null = null,
): T | null {
	const index = Array.isArray(selectedIndex) ? selectedIndex[0] : selectedIndex;
	if (typeof index !== "number") {
		return fallback;
	}
	return items[index] ?? fallback;
}

/**
 * Merge the unfiltered readiness snapshot with the live display copies into the corpus the
 * dependency graph and readiness resolve against.
 *
 * Live copies win over the snapshot so status edits made in this session count. The merge works on
 * claimant groups rather than single records: an identity that either side holds more than once
 * keeps every claimant, so the shared record index still reports it ambiguous exactly as the CLI
 * does, instead of this merge quietly electing a winner.
 */
export function mergeDependencyCorpusTasks(snapshot: Task[], liveTasks: Task[]): Task[] {
	const groupById = (tasks: Task[]) => {
		const groups = new Map<string, Task[]>();
		for (const task of tasks) {
			const key = canonicalTaskId(task.id);
			const group = groups.get(key);
			if (group) group.push(task);
			else groups.set(key, [task]);
		}
		return groups;
	};

	const groups = groupById(snapshot);
	for (const [key, liveClaimants] of groupById(liveTasks)) {
		const snapshotClaimants = groups.get(key);
		// A live copy cannot be attributed to either claimant of a contested identity, so the
		// snapshot's ambiguity stands until the view reloads.
		if (snapshotClaimants && snapshotClaimants.length > 1) continue;
		groups.set(key, liveClaimants);
	}
	return [...groups.values()].flat();
}

/**
 * Display task details with search/filter header UI
 */
/**
 * Persistent one-line warning bar rendered above the help bar. Used for
 * data-integrity alerts (e.g. duplicate task IDs) that must stay visible
 * instead of expiring like transient help messages.
 */
export function createStartupWarningBar(parent: BoxInterface, message: string): BoxInterface {
	return box({
		parent,
		bottom: 1,
		left: 0,
		width: "100%",
		height: 1,
		tags: true,
		wrap: false,
		content: ` {yellow-fg}${message}{/}`,
	});
}

export async function viewTaskEnhanced(
	task: Task,
	options: {
		tasks?: Task[];
		core?: Core;
		/** Screen to draw on. Tests pass their own; by default the viewer creates one. */
		screen?: ScreenInterface;
		title?: string;
		filterDescription?: string;
		searchQuery?: string;
		statusFilter?: string | string[];
		excludeStatus?: string[];
		typeFilter?: string[];
		priorityFilter?: string;
		milestoneFilter?: string;
		labelFilter?: string[];
		labelMatch?: LabelMatchMode;
		readyFilter?: boolean;
		needsFeedbackFilter?: boolean;
		/** Unfiltered corpus for dependency readiness; defaults to the tasks being displayed. */
		readinessTasks?: Task[];
		limit?: number;
		/** Kept by the shell while visiting another tab. */
		listSort?: ReturnType<typeof createTaskSort>;
		/** Start on the first listed row instead of on `task`, for a list opened without a chosen task. */
		startOnFirstRow?: boolean;
		startWithDetailFocus?: boolean;
		startWithSearchFocus?: boolean;
		startupWarning?: string;
		parent?: BoxInterface;
		embedded?: boolean;
		isOverlayOpen?: () => boolean;
		onQuit?: () => void;
		onMounted?: (controller: TasksMountedController) => void;
		subscribeUpdates?: (
			update: (
				nextTasks: Task[],
				nextStatuses: string[],
				nextLabels: string[],
				nextSelectedTask?: Task,
				readinessTasks?: Task[],
			) => void,
		) => void;
		onTaskChange?: (task: Task) => void;
		onTabPress?: () => Promise<void>;
		projectBadge?: string;
		superprojectSwitcher?: {
			currentId: string;
			loadChoices: () => Promise<FilterPopupChoice[]>;
		};
		onSwitchSubproject?: (nextProjectId: string) => void;
		exitOnQuit?: boolean;
		onFilterChange?: (filters: {
			needsFeedback: boolean;
			searchQuery: string;
			statusFilter: string[];
			excludeStatus: string[];
			typeFilter: string[];
			priorityFilter: string;
			labelFilter: string[];
			labelMatch?: LabelMatchMode;
			milestoneFilter: string;
		}) => void;
	} = {},
): Promise<void> {
	if (!options.screen && output.isTTY === false) {
		console.log(formatTaskPlainText(await loadTaskDetail(options.core ?? (await createRuntimeCore()), task)));
		return;
	}

	// Reuse the caller's Core so every surface reads the same project root.
	const core = options.core || (await createRuntimeCore({ enableWatchers: true }));
	const listSort = options.listSort ?? createTaskSort(core.filesystem.rootDir, "list");

	// Show loading screen while loading tasks (can be slow with cross-branch loading)
	let allTasks: Task[];
	let statuses: string[];
	let labels: string[];
	let priorityOptions = getPriorityOptions();
	let configuredTaskTypes = getTaskTypeValues();
	let availableLabels: string[] = [];
	let contentStore: Awaited<ReturnType<typeof core.getContentStore>> | null = null;
	const [milestoneEntities, archivedMilestones] = await Promise.all([
		core.filesystem.listMilestones(),
		core.filesystem.listArchivedMilestones(),
	]);
	const { availableMilestoneTitles, resolveMilestoneLabel } = buildTaskViewerMilestoneFilterModel(
		milestoneEntities,
		archivedMilestones,
	);

	let dateFormat: string | undefined;
	let projectName: string | undefined;

	if (options.tasks) {
		// Tasks already provided - no ContentStore loading
		allTasks = options.tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
		const config = await core.filesystem.loadConfig();
		statuses = config?.statuses ?? [...DEFAULT_STATUSES];
		labels = config?.labels || [];
		priorityOptions = getPriorityOptions(config);
		configuredTaskTypes = getTaskTypeValues(config);
		dateFormat = config?.dateFormat;
		projectName = config?.projectName;
	} else {
		// Need to load tasks - show loading screen
		const loadingScreen = await createLoadingScreen("Loading tasks");
		try {
			loadingScreen?.update("Loading configuration...");
			const config = await core.filesystem.loadConfig();
			statuses = config?.statuses ?? [...DEFAULT_STATUSES];
			labels = config?.labels || [];
			priorityOptions = getPriorityOptions(config);
			configuredTaskTypes = getTaskTypeValues(config);
			dateFormat = config?.dateFormat;
			projectName = config?.projectName;

			loadingScreen?.update("Loading tasks from branches...");
			contentStore = await core.getContentStore();

			loadingScreen?.update("Preparing task list...");
			const tasks = await core.queryTasks();
			allTasks = tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
		} finally {
			await loadingScreen?.close();
		}
	}

	// One shared index over the loaded corpus, however that corpus arrived. Searching exactly the
	// tasks this list renders is what keeps its results identical to the other surfaces'.
	let taskSearchIndex = createTaskSearchIndex(allTasks);
	const priorityOrder = priorityOptions.map((priority) => priority.value);

	// Collect available labels from config, tasks, and CLI-provided filters.
	availableLabels = collectAvailableLabels(allTasks, [...labels, ...(options.labelFilter ?? [])]);

	// Dependency readiness must resolve against the whole corpus, not the filtered display list, so
	// it uses the unfiltered snapshot when the caller narrowed what is shown. Both sides stay
	// mutable because archiving a task from this view moves it between them.
	let readinessSnapshot = options.readinessTasks ? [...options.readinessTasks] : null;
	const readinessStore = contentStore ?? (await core.getContentStore());
	const readinessArchivedTasks = readinessStore.getTaskCorpusSnapshot().archivedTasks;
	// The corpus that both readiness and the dependency graph resolve against, so the two never
	// disagree about which records this view can see.
	const resolveDependencyCorpus = (): TaskCorpus => {
		let tasks = allTasks;
		if (readinessSnapshot) {
			tasks = mergeDependencyCorpusTasks(readinessSnapshot, allTasks);
		}
		const ambiguousIds = readinessStore.getTaskCorpusSnapshot().identityIndex?.getContestedIds();
		return { tasks, archivedTasks: readinessArchivedTasks, statuses, ambiguousIds };
	};

	// State for filtering - normalize filters to match configured values
	let searchQuery = options.searchQuery || "";
	let needsFeedbackFilter = options.needsFeedbackFilter ?? false;

	// Keep the requested statuses that match configured ones (case-insensitive), in config order
	let statusFilter: string[] = [];
	if (options.statusFilter && options.statusFilter.length > 0) {
		const requested = new Set(
			(Array.isArray(options.statusFilter) ? options.statusFilter : [options.statusFilter]).map((status) =>
				status.trim().toLowerCase(),
			),
		);
		statusFilter = statuses.filter((status) => requested.has(status.toLowerCase()));
	}
	const excludeStatusFilter = [...(options.excludeStatus ?? [])];

	let taskTypeFilter = resolveTaskTypeValues(options.typeFilter ?? [], configuredTaskTypes).values;
	let priorityFilter = normalizePriorityValue(options.priorityFilter) || "";
	let labelFilter: string[] = [];
	let milestoneFilter = options.milestoneFilter || "";
	let labelMatch: LabelMatchMode = options.labelMatch ?? "any";
	const taskLimit = options.limit;

	if (options.labelFilter && options.labelFilter.length > 0) {
		const availableSet = new Set(availableLabels.map((label) => label.toLowerCase()));
		labelFilter = options.labelFilter.filter((label) => availableSet.has(label.toLowerCase()));
	}

	// Filters must run on the first render even when returning to a chosen task from the board.
	// Keep that task if visible, otherwise select the first matching row.
	const filtersActive = Boolean(
		searchQuery ||
			statusFilter.length > 0 ||
			excludeStatusFilter.length > 0 ||
			taskTypeFilter.length > 0 ||
			priorityFilter ||
			labelFilter.length > 0 ||
			milestoneFilter ||
			options.readyFilter ||
			needsFeedbackFilter ||
			taskLimit !== undefined,
	);
	let startOnFirstRow = options.startOnFirstRow ?? filtersActive;

	let outline: TaskOutline = { hierarchy: createTaskHierarchy(allTasks), statuses };

	// Find the initial selected task
	let currentSelectedTask = task;
	let noResultsMessage: string | null = null;

	const isEmbedded = Boolean(options.embedded);
	const isExternalOverlayOpen = () => Boolean(options.isOverlayOpen?.());
	const theme = getTuiTheme();
	const screenTitle = formatTuiTitle(options.title || "Tasks", projectName);
	const screen = options.screen ?? createScreen({ title: screenTitle });
	const keys = createScopedKeyBinder(screen, () => isExternalOverlayOpen() || Boolean(filterHeader?.isSearching()));

	const container = box({
		parent: options.parent ?? screen,
		width: "100%",
		height: "100%",
		style: { bg: "default" },
	}) as BoxInterface;

	// State for tracking focus
	let currentFocus: "filters" | "list" | "detail" = "list";
	let filterPopupOpen = false;
	let modalOpen = false;
	let pendingSearchWrap: PendingSearchWrap = null;
	let filterExitPane: PaneFocus = "list";

	// Create filter header component
	let filterHeader: FilterHeader;

	const openFilterPicker = async (filterId: Exclude<FilterControlId, "search">) => {
		if (filterPopupOpen || modalOpen || isExternalOverlayOpen()) {
			return;
		}
		filterPopupOpen = true;

		try {
			const picked = await openSharedTaskFilterPicker({
				screen,
				field: filterId,
				statuses,
				selectedStatuses: statusFilter,
				taskTypes: configuredTaskTypes,
				selectedTypes: taskTypeFilter,
				priorities: priorityOptions,
				selectedPriority: priorityFilter,
				milestones: availableMilestoneTitles,
				selectedMilestone: milestoneFilter,
				labels: availableLabels,
				selectedLabels: labelFilter,
			});
			const draft: TaskListFilterDraft = {
				statusFilter,
				taskTypeFilter,
				labelFilter,
				labelMatch,
				priorityFilter,
				milestoneFilter,
			};
			if (!applyTaskListFilterPick(draft, filterHeader, picked)) return;
			statusFilter = draft.statusFilter;
			taskTypeFilter = draft.taskTypeFilter;
			labelFilter = draft.labelFilter;
			labelMatch = draft.labelMatch;
			priorityFilter = draft.priorityFilter;
			milestoneFilter = draft.milestoneFilter;
			applyFilters();
			notifyFilterChange();
		} finally {
			filterPopupOpen = false;
			filterHeader.focus(filterId);
			screen.render();
		}
	};

	filterHeader = createFilterHeader({
		parent: container,
		statuses,
		availableLabels,
		availableMilestones: availableMilestoneTitles,
		projectBadge: options.projectBadge,
		visibleFilters: ["search", "status", "type", "priority", "milestone", "labels"],
		initialFilters: {
			search: searchQuery,
			status: statusFilter,
			taskTypes: taskTypeFilter,
			priority: priorityFilter,
			labels: labelFilter,
			milestone: milestoneFilter,
		},
		onFilterChange: (filters: FilterState) => {
			const labelsChanged = !areLabelSelectionsEqual(labelFilter, filters.labels);
			searchQuery = filters.search;
			statusFilter = filters.status;
			taskTypeFilter = filters.taskTypes;
			priorityFilter = filters.priority;
			labelFilter = filters.labels;
			if (labelsChanged) {
				labelMatch = "any";
			}
			milestoneFilter = filters.milestone;
			applyFilters();
			notifyFilterChange();
		},
		onFilterPickerOpen: (filterId) => {
			void openFilterPicker(filterId);
		},
	});

	// Handle focus changes from filter header
	filterHeader.setFocusChangeHandler((focus) => {
		if (focus !== null) {
			if (currentFocus !== "filters") {
				filterExitPane = currentFocus === "detail" ? "detail" : "list";
			}
			currentFocus = "filters";
			setActivePane("none");
			updateHelpBar();
		}
	});
	filterHeader.setExitRequestHandler((direction) => {
		filterHeader.setBorderColor(theme.borderMuted);
		const targetPane = resolveFilterExitPane(filterExitPane, Boolean(taskList), Boolean(descriptionBox));
		if (targetPane === "list" && taskList) {
			const selected = taskList.getSelectedIndex();
			const currentIndex = Array.isArray(selected) ? selected[0] : selected;
			const targetIndex = resolveSearchExitTargetIndex(
				direction,
				pendingSearchWrap,
				filteredTasks.length,
				currentIndex,
			);
			focusTaskList(targetIndex);
		} else if (targetPane === "detail" && descriptionBox) {
			focusDetailPane();
		}
		pendingSearchWrap = null;
	});

	const getHeaderHeight = () => filterHeader.getHeight();

	const taskListPane = box({
		parent: container,
		top: getHeaderHeight(),
		left: 0,
		width: "40%",
		height: `100%-${getHeaderHeight() + 1}`,
		border: ROUNDED_BORDER,
		style: { bg: "default", border: { fg: theme.borderMuted } },
		// renderFilteredRows replaces the total with the number of matching rows.
		label: `\u00A0Tasks (${allTasks.length})\u00A0`,
	}) as BoxInterface;

	const detailPane = box({
		parent: container,
		top: getHeaderHeight(),
		left: "40%",
		right: 0,
		height: `100%-${getHeaderHeight() + 1}`,
		border: ROUNDED_BORDER,
		style: { bg: "default", border: { fg: theme.borderMuted } },
		label: "\u00A0Details\u00A0",
	}) as BoxInterface;

	const helpBar = box({
		parent: container,
		bottom: 0,
		left: 0,
		width: "100%",
		height: 1,
		tags: true,
		mouse: true,
		wrap: true,
		style: { bg: "default" },
		content: "",
	}) as BoxInterface;
	let helpZones: FooterHitZone[] = [];
	const warningBar = options.startupWarning ? createStartupWarningBar(container, options.startupWarning) : null;
	let transientHelpContent: string | null = null;
	let helpRestoreTimer: ReturnType<typeof setTimeout> | null = null;

	function showTransientHelp(message: string, durationMs = 3000) {
		transientHelpContent = message;
		if (helpRestoreTimer) {
			clearTimeout(helpRestoreTimer);
			helpRestoreTimer = null;
		}
		updateHelpBar();
		helpRestoreTimer = setTimeout(() => {
			transientHelpContent = null;
			helpRestoreTimer = null;
			updateHelpBar();
		}, durationMs);
	}

	function getTerminalWidth(): number {
		return typeof screen.width === "number" ? screen.width : 80;
	}

	function syncPaneLayout() {
		const headerHeight = filterHeader.getHeight();
		const helpHeight = typeof helpBar.height === "number" ? helpBar.height : 1;
		let footerHeight = helpHeight;
		if (warningBar) {
			warningBar.bottom = helpHeight;
			footerHeight += 1;
		}
		taskListPane.top = headerHeight;
		taskListPane.height = `100%-${headerHeight + footerHeight}`;
		detailPane.top = headerHeight;
		detailPane.height = `100%-${headerHeight + footerHeight}`;
	}

	function setHelpBarContent(content: string) {
		const formatted = formatFooterContent(content, getTerminalWidth());
		helpBar.height = formatted.height;
		helpBar.setContent(formatted.content);
		helpZones = transientHelpContent ? [] : parseFooterHitZones(formatted.content);
		syncPaneLayout();
	}
	bindClickableFooterBox(helpBar, screen, () => helpZones);

	function setActivePane(active: "list" | "detail" | "none") {
		const currentTheme = getTuiTheme();
		const listBorder = taskListPane.style as { border?: { fg?: string } };
		const detailBorder = detailPane.style as { border?: { fg?: string } };
		if (listBorder.border)
			listBorder.border.fg = active === "list" ? currentTheme.borderFocus : currentTheme.borderMuted;
		if (detailBorder.border) {
			detailBorder.border.fg = active === "detail" ? currentTheme.borderFocus : currentTheme.borderMuted;
		}
	}

	function focusTaskList(targetIndex?: number): void {
		if (isExternalOverlayOpen()) return;
		if (!taskList) {
			focusDetailPane();
			return;
		}
		currentFocus = "list";
		setActivePane("list");
		if (typeof targetIndex === "number") {
			taskList.setSelectedIndex(targetIndex);
		}
		taskList.focus();
		updateHelpBar();
		screen.render();
	}

	function focusDetailPane(): void {
		if (!descriptionBox || isExternalOverlayOpen()) return;
		currentFocus = "detail";
		setActivePane("detail");
		descriptionBox.focus();
		updateHelpBar();
		screen.render();
	}

	// Helper to notify filter changes
	function notifyFilterChange() {
		if (options.onFilterChange) {
			options.onFilterChange({
				needsFeedback: needsFeedbackFilter,
				searchQuery,
				statusFilter,
				excludeStatus: excludeStatusFilter,
				typeFilter: taskTypeFilter,
				priorityFilter,
				labelFilter,
				labelMatch,
				milestoneFilter,
			});
		}
	}

	// The rows of the list: the tasks `task list --plain` prints for the same filters, sort and
	// limit, in the order it prints them. Every render of the list takes its rows from here.
	function listRows(): Task[] {
		// An unset filter contributes no check, so this covers the no-filters case too.
		const nextFilteredTasks = applyTaskFilters(
			allTasks,
			{
				query: searchQuery,
				needsFeedback: needsFeedbackFilter,
				status: statusFilter.length > 0 ? [...statusFilter] : undefined,
				excludeStatus: excludeStatusFilter,
				type: taskTypeFilter,
				priority: priorityFilter || undefined,
				labels: labelFilter,
				labelMatch,
				milestone: milestoneFilter || undefined,
				resolveMilestoneLabel,
			},
			taskSearchIndex,
		);
		// Readiness is derived over the filtered list in one pass against the whole corpus, so a
		// dependency the other filters hid still decides the verdict.
		const readyFilteredTasks = options.readyFilter
			? withReadiness(nextFilteredTasks, resolveDependencyCorpus()).filter((task) => task.isReady)
			: nextFilteredTasks;
		// Sorted, cut by the limit, then section after section.
		const sortedTasks = sortTasks(readyFilteredTasks, listSort.field, priorityOrder);
		const limitedTasks = taskLimit !== undefined ? sortedTasks.slice(0, taskLimit) : sortedTasks;
		return sectionTasks(limitedTasks, listSort.field, statuses).flatMap((section) => section.tasks);
	}

	function taskRowFormatter() {
		const paneWidth = typeof taskListPane.width === "number" ? taskListPane.width : getTerminalWidth();
		return createTaskRowFormatter(filteredTasks, {
			view: "list",
			hierarchy: outline.hierarchy,
			width: paneWidth - 4,
			dateFormat,
			statuses,
			priorities: priorityOrder,
		});
	}

	// Recomputes the rows and refreshes the task list, keeping the selection on the same task. When
	// that task is no longer among the rows, the selection moves to the first row.
	function applyFilters() {
		outline = { hierarchy: createTaskHierarchy(allTasks), statuses };
		filteredTasks = listRows();
		formatRow = taskRowFormatter();
		renderFilteredRows();
		updateHelpBar();
	}

	function renderFilteredRows() {
		// Update the task list label
		if (taskListPane.setLabel) {
			taskListPane.setLabel(
				`\u00A0${needsFeedbackFilter ? "Waiting for you" : "Tasks"} (${filteredTasks.length})\u00A0`,
			);
		}

		if (filteredTasks.length === 0) {
			replaceTaskList();
			const activeFilters: string[] = needsFeedbackFilter ? ["Waiting for you"] : [];
			const trimmedQuery = searchQuery.trim();
			if (trimmedQuery) {
				activeFilters.push(`Search: {cyan-fg}${trimmedQuery}{/}`);
			}
			if (statusFilter.length > 0) {
				activeFilters.push(`Status: {cyan-fg}${statusFilter.join(", ")}{/}`);
			}
			if (excludeStatusFilter.length > 0) {
				activeFilters.push(`Exclude status: {cyan-fg}${excludeStatusFilter.join(", ")}{/}`);
			}
			if (taskTypeFilter.length > 0) {
				activeFilters.push(`Type: {magenta-fg}${taskTypeFilter.join(", ")}{/}`);
			}
			if (priorityFilter) {
				activeFilters.push(`Priority: {cyan-fg}${priorityFilter}{/}`);
			}
			if (labelFilter.length > 0) {
				activeFilters.push(`Labels: {yellow-fg}${labelFilter.join(", ")}{/}`);
			}
			if (milestoneFilter) {
				const milestoneFilterLabel =
					milestoneFilter === NO_MILESTONE_FILTER_VALUE ? NO_MILESTONE_FILTER_LABEL : milestoneFilter;
				activeFilters.push(`Milestone: {magenta-fg}${milestoneFilterLabel}{/}`);
			}
			let listPaneMessage: string;
			if (activeFilters.length > 0) {
				noResultsMessage = `{bold}No tasks match your current filters{/bold}\n${activeFilters.map((f) => ` • ${f}`).join("\n")}\n\n{gray-fg}Try adjusting the search or clearing filters.{/}`;
				listPaneMessage = `{bold}No matching tasks{/bold}\n\n${activeFilters.map((f) => ` • ${f}`).join("\n")}`;
			} else {
				noResultsMessage =
					"{bold}No tasks available{/bold}\n{gray-fg}Create a task with {cyan-fg}backlog task create{/cyan-fg}.{/}";
				listPaneMessage = "{bold}No tasks available{/bold}";
			}
			showListEmptyState(listPaneMessage);
			refreshDetailPane();
			screen.render();
			return;
		}

		noResultsMessage = null;
		hideListEmptyState();

		const listController = replaceTaskList();
		if (listController) {
			const forceFirst = startOnFirstRow;
			let desiredIndex = filteredTasks.findIndex((t) => t.id === currentSelectedTask.id);
			if (forceFirst || desiredIndex < 0) {
				desiredIndex = 0;
			}
			const desiredTask = filteredTasks[desiredIndex];
			if (desiredTask && desiredTask.id !== currentSelectedTask.id) {
				currentSelectedTask = desiredTask;
				options.onTaskChange?.(currentSelectedTask);
			}
			const currentIndexRaw = listController.getSelectedIndex();
			const currentIndex = Array.isArray(currentIndexRaw) ? (currentIndexRaw[0] ?? 0) : currentIndexRaw;
			if (forceFirst || currentIndex !== desiredIndex) {
				listController.setSelectedIndex(desiredIndex);
			}
			startOnFirstRow = false;
		}

		// Ensure detail pane is refreshed when transitioning from no-results to results
		refreshDetailPane();
		screen.render();
	}

	// Task list component
	let taskList: GenericList<Task> | null = null;
	let listEmptyStateBox: BoxInterface | null = null;

	function showListEmptyState(message: string) {
		if (listEmptyStateBox) {
			listEmptyStateBox.destroy();
		}
		listEmptyStateBox = box({
			parent: taskListPane,
			top: 1,
			left: 1,
			width: "100%-4",
			height: "100%-3",
			content: message,
			tags: true,
			style: { fg: "gray" },
		});
	}

	function hideListEmptyState() {
		if (listEmptyStateBox) {
			listEmptyStateBox.destroy();
			listEmptyStateBox = null;
		}
	}

	// The live list already holds complete rows. Keep this selection on its
	// captured revision until the watcher publishes the next list.
	function applySelection(selectedTask: Task | null) {
		if (!selectedTask || selectedTask.id === currentSelectedTask.id) return;
		currentSelectedTask = selectedTask;
		options.onTaskChange?.(currentSelectedTask);
		refreshDetailPane();
		screen.render();
	}

	// To rebuild the list call replaceTaskList() instead: it also keeps focus and removes the list this replaces.
	function createTaskList(): GenericList<Task> {
		const initialIndex = Math.max(
			0,
			filteredTasks.findIndex((t) => t.id === currentSelectedTask.id),
		);

		const list = createGenericList<Task>({
			parent: taskListPane,
			title: "",
			items: filteredTasks,
			selectedIndex: initialIndex,
			border: false,
			scrollbar: false,
			top: 1,
			left: 1,
			width: "100%-4",
			height: "100%-3",
			itemRenderer: (task: Task) => formatRow(task),
			onSelect: (selected: Task | Task[]) => {
				const selectedTask = Array.isArray(selected) ? selected[0] : selected;
				applySelection(selectedTask || null);
			},
			onHighlight: applySelection,
			onBoundaryNavigation: (direction, selectedIndex, total, key) => {
				const navigation = resolveListBoundaryNavigation(direction, selectedIndex, total, key);
				if (navigation === "move") {
					return false;
				}
				if (navigation === "search") {
					pendingSearchWrap = direction === "up" ? "to-last" : "to-first";
					filterHeader.focus("search");
				}
				// "stay" consumes the key so vim navigation neither wraps nor leaves the list.
				return true;
			},
			showHelp: false,
		});

		// Focus handler for task list
		const listBox = list.getListBox();
		listBox.on("focus", () => {
			currentFocus = "list";
			setActivePane("list");
			screen.render();
			updateHelpBar();
		});
		listBox.on("blur", () => {
			setActivePane("none");
			screen.render();
		});
		listBox.key(["right", "l"], () => {
			focusDetailPane();
			return false;
		});

		return list;
	}

	/**
	 * Swaps the list widget for one built from the current `filteredTasks`, or for none when there
	 * is nothing to list. Every list rebuild goes through here so the list keeps keyboard focus.
	 *
	 * blessed gives the focus of a destroyed widget to whichever widget held it before (the search
	 * input, or nothing at all), never to the widget built in its place. So the replacement takes
	 * focus first, through the same focusTaskList() every other path uses, and only then is the
	 * old widget destroyed.
	 */
	function replaceTaskList(): GenericList<Task> | null {
		const previousList = taskList;
		const listHadFocus = previousList !== null && screen.focused === previousList.getListBox();
		taskList = filteredTasks.length > 0 ? createTaskList() : null;
		if (listHadFocus) {
			// With no list left, focusTaskList() moves to the detail pane.
			focusTaskList();
		}
		previousList?.destroy();
		return taskList;
	}

	// Detail pane widgets, replaced together by refreshDetailPane()
	let headerDetailBox: BoxInterface | undefined;
	let architectureButton: BoxInterface | undefined;
	let detailActionStrip: InlineActionStrip | undefined;
	let divider: LineInterface | undefined;
	let descriptionBox: ScrollableTextInterface | undefined;

	/**
	 * Rebuilds the detail pane for the current selection. It keeps keyboard focus the same way
	 * replaceTaskList() does: the new widgets take focus before the old ones are destroyed.
	 */
	function refreshDetailPane() {
		const previousWidgets = [headerDetailBox, architectureButton, detailActionStrip, divider, descriptionBox];
		const detailHadFocus = descriptionBox !== undefined && screen.focused === descriptionBox;
		buildDetailPane();
		if (detailHadFocus) {
			focusDetailPane();
		}
		for (const widget of previousWidgets) {
			widget?.destroy();
		}
	}

	// The board snapshot does not contain drafts or the selected branch's own revisions.
	// Wait for those records before displaying their dependency graph.
	let loadedDetails: { task: Task; detail?: TaskDetail } | undefined;
	function selectedTaskDetail(): Task | TaskDetail {
		const selected = currentSelectedTask;
		if (!selected.fieldSources?.content && !selected.dependencies.some(isDraftId)) {
			loadedDetails = undefined;
			return toTaskDetail(selected, resolveDependencyCorpus(), { milestones: milestoneEntities, archivedMilestones });
		}
		if (loadedDetails?.task === selected) return loadedDetails.detail ?? selected;
		loadedDetails = { task: selected };
		void loadTaskDetail(core, selected).then(
			(detail) => {
				if (viewerClosed || currentSelectedTask !== selected || loadedDetails?.task !== selected) return;
				loadedDetails.detail = detail;
				refreshDetailPane();
				screen.render();
			},
			(error) => {
				if (viewerClosed || currentSelectedTask !== selected) return;
				const message = error instanceof Error ? error.message : String(error);
				showTransientHelp(` {red-fg}${blessed.helpers.escape(message)}{/}`);
			},
		);
		return selected;
	}

	// Call refreshDetailPane() instead: it also removes the widgets these replace.
	function buildDetailPane() {
		const configureDetailBox = (boxInstance: ScrollableTextInterface) => {
			descriptionBox = boxInstance;
			const scrollable = boxInstance as unknown as {
				scroll?: (offset: number) => void;
				setScroll?: (offset: number) => void;
				setScrollPerc?: (perc: number) => void;
				getScroll?: () => number;
			};

			const pageAmount = () => {
				const height = typeof boxInstance.height === "number" ? boxInstance.height : 0;
				return height > 0 ? Math.max(1, height - 3) : 0;
			};

			// Returning true leaves the key to the built-in scroll handling, which is clamped at the top.
			const moveUpFromDetail = (key: BoundaryNavigationKey) => {
				if (!shouldMoveFromDetailBoundaryToSearch(scrollable.getScroll?.() ?? 0, key)) {
					return true;
				}
				pendingSearchWrap = null;
				filterHeader.focus("search");
				return false;
			};

			boxInstance.key(["up"], () => moveUpFromDetail("arrow"));
			boxInstance.key(["k"], () => moveUpFromDetail("vim"));

			boxInstance.key(["pageup", "b"], () => {
				const delta = pageAmount();
				if (delta > 0) {
					scrollable.scroll?.(-delta);
					screen.render();
				}
				return false;
			});
			boxInstance.key(["pagedown", "space"], () => {
				const delta = pageAmount();
				if (delta > 0) {
					scrollable.scroll?.(delta);
					screen.render();
				}
				return false;
			});
			boxInstance.key(["home", "g"], () => {
				scrollable.setScroll?.(0);
				screen.render();
				return false;
			});
			boxInstance.key(["end", "G"], () => {
				scrollable.setScrollPerc?.(100);
				screen.render();
				return false;
			});
			boxInstance.on("focus", () => {
				currentFocus = "detail";
				setActivePane("detail");
				updateHelpBar();
				screen.render();
			});
			boxInstance.on("blur", () => {
				if (currentFocus !== "detail") {
					setActivePane(currentFocus === "list" ? "list" : "none");
					screen.render();
				}
			});
			boxInstance.key(["left", "h"], () => {
				focusTaskList();
				return false;
			});
			boxInstance.key(["escape"], () => {
				focusTaskList();
				return false;
			});
		};

		if (noResultsMessage) {
			screen.title = screenTitle;

			headerDetailBox = box({
				parent: detailPane,
				top: 0,
				left: 1,
				right: 1,
				height: "shrink",
				tags: true,
				wrap: true,
				scrollable: false,
				padding: { left: 1, right: 1 },
				content: "{bold}No tasks to display{/bold}",
			});

			descriptionBox = undefined;
			architectureButton = undefined;
			detailActionStrip = undefined;
			divider = undefined;
			const messageBox = scrollabletext({
				parent: detailPane,
				top: (typeof headerDetailBox?.bottom === "number" ? headerDetailBox.bottom : 0) + 1,
				left: 1,
				right: 1,
				bottom: 1,
				keys: true,
				vi: true,
				mouse: true,
				tags: true,
				wrap: true,
				padding: { left: 1, right: 1, top: 0, bottom: 0 },
				content: noResultsMessage,
			});

			configureDetailBox(messageBox);
			screen.render();
			return;
		}

		screen.title = formatTuiTitle(`Task ${currentSelectedTask.id} - ${currentSelectedTask.title}`, projectName);

		architectureButton = canReadTaskArchitecture(core.filesystem, currentSelectedTask)
			? addArchitectureButton(detailPane, handleArchitecture)
			: undefined;
		detailActionStrip = createInlineActionStrip({
			parent: detailPane,
			left: 2,
			right: 2,
		});
		const readOnly = isReadOnlyTask(currentSelectedTask);
		const actionPills: InlineActionPill[] = [];
		if (typeof core.createTaskFromInput === "function") {
			actionPills.push({ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreateTask() });
		}
		if (!readOnly) {
			actionPills.push({
				id: "edit",
				shortcut: "E",
				label: "Edit",
				active: true,
				onPress: () => void openCurrentTaskInEditor(),
			});
			actionPills.push({
				id: "questions",
				shortcut: "W",
				label: "Questions",
				onPress: () => void handleDiscussion("questions"),
			});
			actionPills.push({
				id: "comment",
				shortcut: "C",
				label: "Comment",
				onPress: () => void handleDiscussion("comment"),
			});
			if (typeof core.demoteTask === "function" && currentSelectedTask.status.trim().toLowerCase() !== "draft") {
				actionPills.push({
					id: "demote",
					shortcut: "Shift+D",
					label: "Demote",
					tone: "waiting",
					onPress: () => void handleDemoteTask(),
				});
			}
			actionPills.push({
				id: "archive",
				shortcut: "A",
				label: "Archive",
				tone: "waiting",
				onPress: () => void archiveCurrentTask(currentSelectedTask),
			});
		}
		actionPills.push({ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() });
		detailActionStrip.update(actionPills);

		const detail = createTaskDetailView(
			detailPane,
			selectedTaskDetail(),
			{
				outline,
				dateFormat,
				configuredPriorities: priorityOrder,
				configuredStatuses: statuses,
			},
			detailActionStrip.box,
		);
		headerDetailBox = detail.header;
		divider = detail.divider;
		configureDetailBox(detail.body);
	}

	// Dynamic help bar content
	function updateHelpBar() {
		if (transientHelpContent) {
			setHelpBarContent(transientHelpContent);
			screen.render();
			return;
		}

		let content = "";

		const hasSelection = noResultsMessage === null;
		const filterFocus = filterHeader.getCurrentFocus();
		if (currentFocus === "filters" && filterFocus) {
			if (filterFocus === "search") {
				content =
					" {cyan-fg}[←/→]{/}Cursor (edge=Prev/Next) | {cyan-fg}[↑/↓]{/}Back to Tasks | {cyan-fg}[Esc]{/}Cancel | {gray-fg}(Live search){/}";
			} else {
				content = " {cyan-fg}[Enter/Space]{/}Open Picker | {cyan-fg}[←/→]{/}Prev/Next | {cyan-fg}[Esc]{/}Back";
			}
		} else if (currentFocus === "detail" && hasSelection) {
			content =
				" {cyan-fg}[Tab]{/}View | {cyan-fg}[←]{/}List | {cyan-fg}[↑↓]{/}Scroll | {cyan-fg}[E]{/}Edit | {cyan-fg}[W]{/}Questions | {cyan-fg}[C]{/}Comment | {cyan-fg}[Y]{/}Yank | {cyan-fg}[?]{/}Help | {cyan-fg}[q]{/}Quit";
		} else {
			content = getTaskListFooterContent({
				sortLabel: listSort.shortcutLabel,
				hasSelection,
				hasRepoSwitcher: Boolean(options.superprojectSwitcher),
				waitingCount: allTasks.filter(needsFeedback).length,
				isWaitingFilterOn: needsFeedbackFilter,
			});
		}

		setHelpBarContent(content);
		screen.render();
	}

	const openCurrentTaskInEditor = async () => {
		if (filterPopupOpen || currentFocus === "filters" || noResultsMessage) {
			return;
		}
		const selectedTask = currentSelectedTask;

		try {
			const result = await runWithModalGuard(() =>
				core.editTaskInTui(selectedTask.id, screen, selectedTask, (message) =>
					openConfirmPopup({ screen, title: "Confirm task change", message: blessed.helpers.escape(message) }),
				),
			);
			const notice = formatEditTaskOutcomeNotice(selectedTask, result);
			if (result.reason) {
				showTransientHelp(notice);
				return;
			}

			if (result.task) {
				const index = allTasks.findIndex(
					(taskItem) =>
						(result.task?.filePath !== undefined &&
							taskItem.filePath !== undefined &&
							taskItem.filePath === result.task.filePath) ||
						taskItem.id === result.task?.id,
				);
				if (index >= 0) {
					allTasks[index] = result.task;
				}
				if (currentSelectedTask.id === selectedTask.id) {
					currentSelectedTask = result.task;
					options.onTaskChange?.(currentSelectedTask);
				}
				taskSearchIndex = createTaskSearchIndex(allTasks);
			}

			applyFilters();
			showTransientHelp(notice);
		} catch (_error) {
			showTransientHelp(" {red-fg}Failed to open editor.{/}");
		}
	};

	const getCurrentShortcutTask = (): Task | null => {
		if (noResultsMessage) {
			return null;
		}
		return resolveTaskListSelection(filteredTasks, taskList?.getSelectedIndex(), currentSelectedTask);
	};

	const removeTaskFromCurrentView = (taskId: string) => {
		const currentIndex = filteredTasks.findIndex((taskItem) => taskItem.id === taskId);
		const remainingFilteredTasks = filteredTasks.filter((taskItem) => taskItem.id !== taskId);
		const nextIndex = Math.min(Math.max(currentIndex, 0), remainingFilteredTasks.length - 1);
		const nextTask = remainingFilteredTasks[nextIndex] ?? null;

		allTasks = allTasks.filter((taskItem) => taskItem.id !== taskId);
		taskSearchIndex = createTaskSearchIndex(allTasks);
		if (nextTask) {
			currentSelectedTask = nextTask;
			options.onTaskChange?.(currentSelectedTask);
		}
		applyFilters();
	};

	const runWithModalGuard = async <T>(operation: () => Promise<T>): Promise<T> => {
		modalOpen = true;
		try {
			return await operation();
		} finally {
			modalOpen = false;
		}
	};

	const archiveCurrentTask = async (task: Task) => {
		const result = await archiveTaskFromTui(core, task, (popup) =>
			runWithModalGuard(() => openConfirmPopup({ screen, ...popup })),
		);
		if (result.archived) {
			// The record leaves the active graph and joins the archived one, where the tasks that
			// depend on it keep resolving it.
			readinessSnapshot = readinessSnapshot?.filter((candidate) => !taskIdsEqual(candidate.id, task.id)) ?? null;
			readinessArchivedTasks.push(task);
			removeTaskFromCurrentView(task.id);
		}
		const notice = formatArchiveNotice(task, result);
		if (notice) showTransientHelp(notice);
	};

	const handleArchitecture = async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters" || noResultsMessage) return;
		const target = currentFocus === "detail" ? currentSelectedTask : getCurrentShortcutTask();
		if (!target || !canReadTaskArchitecture(core.filesystem, target)) return;
		await runWithModalGuard(() => openTaskArchitecture(screen, core.filesystem, target));
	};

	const handleDiscussion = async (action: "questions" | "comment") => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters" || noResultsMessage) return;
		const targetTask = currentFocus === "detail" ? currentSelectedTask : getCurrentShortcutTask();
		if (!targetTask) return;
		if (isReadOnlyTask(targetTask)) {
			showTransientHelp(formatReadOnlyNotice(targetTask));
			return;
		}
		const returnPane = currentFocus;
		try {
			const updated = await runWithModalGuard(async () => {
				if (targetTask.filePath && dirname(targetTask.filePath) === (await core.filesystem.getDraftsDir())) {
					throw new Error("Task discussion is available after draft promotion.");
				}
				return action === "comment"
					? addTaskComment(screen, core, targetTask)
					: editTaskQuestions(screen, core, targetTask);
			});
			if (updated) {
				const index = allTasks.findIndex((entry) => entry.id === targetTask.id);
				if (index >= 0) allTasks[index] = updated;
				if (currentSelectedTask.id === targetTask.id) {
					currentSelectedTask = updated;
					options.onTaskChange?.(currentSelectedTask);
				}
				taskSearchIndex = createTaskSearchIndex(allTasks);
				applyFilters();
			}
		} catch (error) {
			showTransientHelp(
				` {red-fg}${blessed.helpers.escape(error instanceof Error ? error.message : String(error))}{/}`,
			);
		} finally {
			if (returnPane === "list") focusTaskList();
			else focusDetailPane();
		}
	};

	const handleYank = async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		const targetTask = getCurrentShortcutTask();
		if (!targetTask) return;
		const success = await copyToClipboard(targetTask.id, screen);
		if (success) {
			showTransientHelp(` {green-fg}Copied ${targetTask.id} to clipboard{/}`);
		} else {
			showTransientHelp(" {red-fg}Failed to copy to clipboard{/}");
		}
	};

	const handleYankMenu = async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		const targetTask = getCurrentShortcutTask();
		if (!targetTask) return;
		await runWithModalGuard(() =>
			openTaskYankPopup({
				screen,
				core,
				task: targetTask,
				onFeedback: (message, success) => showTransientHelp(` {${success ? "green" : "red"}-fg}${message}{/}`),
			}),
		);
	};

	const handleCreateTask = async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters" || typeof core.createTaskFromInput !== "function") {
			return;
		}
		const returnPane = currentFocus;
		try {
			const created = await runWithModalGuard(() =>
				openTaskComposer({
					screen,
					statuses,
					types: configuredTaskTypes,
					priorities: priorityOrder,
					persist: async (input) => {
						const cfg = await core.filesystem.loadConfig();
						return (await core.createTaskFromInput(input, cfg?.autoCommit ?? false)).task;
					},
				}),
			);
			if (!created) return;
			if (created.status.trim().toLowerCase() === "draft") {
				showTransientHelp(` {yellow-fg}Created ${created.id} as a draft.{/}`);
				return;
			}
			allTasks = [...allTasks, created];
			taskSearchIndex = createTaskSearchIndex(allTasks);
			currentSelectedTask = created;
			options.onTaskChange?.(currentSelectedTask);
			applyFilters();
			showTransientHelp(` {green-fg}Created ${created.id}.{/}`);
		} catch (error) {
			showTransientHelp(
				` {red-fg}${blessed.helpers.escape(error instanceof Error ? error.message : String(error))}{/}`,
			);
		} finally {
			if (returnPane === "detail") focusDetailPane();
			else focusTaskList();
		}
	};

	const handleDemoteTask = async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters" || typeof core.demoteTask !== "function") return;
		const targetTask = getCurrentShortcutTask();
		if (!targetTask || targetTask.status.trim().toLowerCase() === "draft") return;
		if (isReadOnlyTask(targetTask)) {
			showTransientHelp(formatReadOnlyNotice(targetTask));
			return;
		}
		const ok = await runWithModalGuard(() =>
			openConfirmPopup({
				screen,
				title: "Demote Task to Draft",
				message: `Move "${targetTask.id} - ${targetTask.title}" back to Drafts?`,
			}),
		);
		if (!ok) return;
		try {
			const demotion = await core.demoteTask(targetTask.id);
			if (!demotion) {
				showTransientHelp(` {red-fg}Could not demote ${targetTask.id}.{/}`);
				return;
			}
			readinessSnapshot = readinessSnapshot?.filter((candidate) => !taskIdsEqual(candidate.id, targetTask.id)) ?? null;
			removeTaskFromCurrentView(targetTask.id);
			// The footer puts each " | " segment on its own row when the line does not fit.
			const cleanup = formatVacatedIdCleanupMessage(targetTask.id, demotion);
			const cleanupNotice = cleanup ? ` | ${blessed.helpers.escape(cleanup).split("\n").join(" | ")}` : "";
			showTransientHelp(` {green-fg}Demoted ${targetTask.id} to Drafts.{/}${cleanupNotice}`);
		} catch (error) {
			showTransientHelp(
				` {red-fg}${blessed.helpers.escape(error instanceof Error ? error.message : String(error))}{/}`,
			);
		}
	};

	let resolveViewerPromise: (() => void) | null = null;
	let viewerClosed = false;
	const handleResize = () => {
		filterHeader.rebuild();
		formatRow = taskRowFormatter();
		taskList?.updateItems(filteredTasks);
		updateHelpBar();
	};
	screen.on("resize", handleResize);

	const teardownViewer = (destroyScreen: boolean) => {
		if (viewerClosed) return;
		viewerClosed = true;
		if (helpRestoreTimer) {
			clearTimeout(helpRestoreTimer);
			helpRestoreTimer = null;
		}
		keys.unbindAll();
		screen.removeListener?.("resize", handleResize);
		contentStore?.dispose();
		detailActionStrip?.destroy();
		taskList?.destroy();
		filterHeader.destroy();
		if (destroyScreen) {
			screen.destroy();
		} else {
			container.destroy();
		}
		resolveViewerPromise?.();
	};

	keys.bind(["/", "C-f"], () => {
		if (modalOpen) return;
		pendingSearchWrap = null;
		filterHeader.focus("search");
	});

	keys.bind(["o", "O"], async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters" || noResultsMessage) return;
		if (!hasRelations(currentSelectedTask, outline)) return;
		const returnPane = currentFocus;
		setHelpBarContent(" {cyan-fg}[↑↓]{/}Select | {cyan-fg}[Enter]{/}Open | {cyan-fg}[Esc]{/}Back");
		await runWithModalGuard(() =>
			browseTaskOutline(
				screen,
				currentSelectedTask,
				{ outline, dateFormat, configuredPriorities: priorityOrder },
				detailPane,
			),
		);
		if (returnPane === "list") focusTaskList();
		else focusDetailPane();
	});

	keys.bind(["n", "N"], () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		void handleCreateTask();
	});

	keys.bind(["z", "Z", "S-z"], async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		const changed = await runWithModalGuard(() => listSort.choose(screen));
		if (changed) applyFilters();
		if (currentFocus === "list") focusTaskList();
		else focusDetailPane();
	});

	keys.bind(["s", "S"], () => {
		if (modalOpen) return;
		void openFilterPicker("status");
	});

	keys.bind(["t", "T"], () => {
		if (modalOpen || filterPopupOpen) return;
		void openFilterPicker("type");
	});

	keys.bind(["p", "P"], () => {
		if (modalOpen) return;
		void openFilterPicker("priority");
	});

	keys.bind(["l", "L"], () => {
		if (modalOpen) return;
		void openFilterPicker("labels");
	});

	keys.bind(["i", "I"], () => {
		if (modalOpen) return;
		void openFilterPicker("milestone");
	});

	keys.bind(["e", "E", "S-e"], () => {
		if (modalOpen) return;
		void openCurrentTaskInEditor();
	});

	keys.bind(["u", "U"], () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		needsFeedbackFilter = !needsFeedbackFilter;
		applyFilters();
		notifyFilterChange();
	});

	keys.bind(["v", "V"], async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		const chosen = await runWithModalGuard(() => openTaskFlow(screen, core, filteredTasks));
		if (!chosen) return;
		const index = filteredTasks.findIndex((task) => task.id === chosen.id);
		if (index < 0) {
			// Outside blockers have no matching list row. Keep shortcuts on the original selection.
			await runWithModalGuard(async () => {
				const dismissed = Promise.withResolvers<void>();
				const popup = await createTaskPopup(screen, await loadTaskDetail(core, chosen), {
					configuredPriorities: priorityOrder,
					configuredStatuses: statuses,
					dateFormat,
					onDismiss: dismissed.resolve,
				});
				if (!popup) return;
				await dismissed.promise;
				popup.close();
			});
			focusTaskList();
			return;
		}
		focusTaskList(index);
		focusDetailPane();
	});

	keys.bind(["C-g"], () => void handleArchitecture());
	keys.bind(["w", "W"], () => void handleDiscussion("questions"));
	keys.bind(["c", "C"], () => void handleDiscussion("comment"));
	keys.bind(["y"], () => void handleYank());
	keys.bind(["S-y"], () => void handleYankMenu());
	keys.bind(["D", "S-d"], () => void handleDemoteTask());

	keys.bind(["a", "A"], async () => {
		if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
		const targetTask = getCurrentShortcutTask();
		if (!targetTask) return;
		await archiveCurrentTask(targetTask);
	});

	keys.bind(["?"], async () => {
		if (modalOpen || filterPopupOpen) return;
		await runWithModalGuard(() => openHelpPopup(screen, isEmbedded ? "shell" : "task-list"));
	});

	keys.bind(["escape"], () => {
		if (modalOpen || filterPopupOpen) {
			return;
		}
		if (currentFocus === "filters") {
			filterHeader.setBorderColor(theme.borderMuted);
			const targetPane = resolveFilterExitPane(filterExitPane, Boolean(taskList), Boolean(descriptionBox));
			if (targetPane === "list" && taskList) {
				focusTaskList();
			} else if (targetPane === "detail" && descriptionBox) {
				focusDetailPane();
			}
		} else if (currentFocus !== "list") {
			if (taskList) {
				focusTaskList();
			}
		} else if (!isEmbedded) {
			teardownViewer(true);
			if (options.exitOnQuit !== false) process.exit(0);
		}
	});

	if (options.superprojectSwitcher) {
		const switcher = options.superprojectSwitcher;
		keys.bind(["r", "R"], async () => {
			if (modalOpen || filterPopupOpen || currentFocus === "filters") return;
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
					options.onSwitchSubproject?.(chosen);
					if (!isEmbedded) {
						teardownViewer(true);
					}
					return;
				}
			} finally {
				filterPopupOpen = false;
				screen.render();
			}
		});
	}

	if (!isEmbedded && options.onTabPress) {
		keys.bind(["tab"], async () => {
			if (modalOpen || filterPopupOpen || currentFocus === "filters") {
				return;
			}
			if (currentFocus === "list" || currentFocus === "detail") {
				await options.onTabPress?.();
				teardownViewer(true);
			}
		});
	}

	keys.bind(["q", "C-c"], () => {
		if (modalOpen || filterPopupOpen) {
			return;
		}
		if (isEmbedded) {
			teardownViewer(false);
			options.onQuit?.();
			return;
		}
		teardownViewer(true);
		if (options.exitOnQuit !== false) process.exit(0);
	});

	// The rows the list shows. applyFilters() replaces them whenever the tasks or the filters change.
	let filteredTasks = listRows();
	let formatRow = taskRowFormatter();

	// A list opened on a chosen task keeps showing that task's details even when the list has no
	// rows (a draft opened in a project without tasks, for example). Otherwise it starts on its
	// first row.
	if (startOnFirstRow || filtersActive) {
		renderFilteredRows();
	} else {
		taskList = createTaskList();
		refreshDetailPane();
	}
	options.subscribeUpdates?.((nextTasks, nextStatuses, nextLabels, nextSelectedTask, readinessTasks) => {
		if (readinessTasks) readinessSnapshot = readinessTasks;
		allTasks = nextTasks;
		statuses = nextStatuses;
		labels = nextLabels;
		availableLabels = collectAvailableLabels(allTasks, labels);
		taskSearchIndex = createTaskSearchIndex(allTasks);

		const previousTaskId = currentSelectedTask.id;
		const currentTask =
			allTasks.find((candidate) => candidate.id === nextSelectedTask?.id) ??
			allTasks.find((candidate) => candidate.id === currentSelectedTask.id) ??
			allTasks[0];
		if (currentTask) {
			currentSelectedTask = currentTask;
			if (currentSelectedTask.id !== previousTaskId) options.onTaskChange?.(currentSelectedTask);
		}
		applyFilters();
	});

	if (options.startWithSearchFocus) {
		filterHeader.focus("search");
	} else if (options.startWithDetailFocus) {
		focusDetailPane();
	} else {
		focusTaskList();
	}

	options.onMounted?.({
		bindsHelpAndQuit: true,
		isModalActive: () => modalOpen || filterPopupOpen || currentFocus === "filters",
		focus: () => {
			if (currentFocus === "detail" && descriptionBox) focusDetailPane();
			else focusTaskList();
		},
		onResize: () => handleResize(),
		getSelectedTask: () => getCurrentShortcutTask() ?? currentSelectedTask,
		destroy: () => teardownViewer(false),
	});

	screen.render();

	return new Promise<void>((resolve) => {
		resolveViewerPromise = resolve;
		if (viewerClosed) {
			resolve();
			return;
		}
		screen.on("destroy", () => {
			if (helpRestoreTimer) {
				clearTimeout(helpRestoreTimer);
				helpRestoreTimer = null;
			}
			keys.unbindAll();
			contentStore?.dispose();
			resolve();
		});
	});
}

interface TaskDetailContentOptions {
	outline?: TaskOutline;
	configuredStatuses?: readonly string[];
	dateFormat?: string;
	/** The configured priorities, highest first. The priority marker takes its direction from them. */
	configuredPriorities?: readonly string[];
	onDismiss?: () => void;
}

const DETAIL_FIELD_WIDTH = 28;
const DETAIL_GAP = 4;

function formatDetailPairs(task: Task, { dateFormat, configuredPriorities }: TaskDetailContentOptions, width: number) {
	const rows: string[] = [];
	function pair(left?: string, right?: string) {
		if (left && right && width >= 2 * DETAIL_FIELD_WIDTH + DETAIL_GAP) {
			const leftWidth = visibleWidth(left);
			if (leftWidth <= DETAIL_FIELD_WIDTH && visibleWidth(right) <= DETAIL_FIELD_WIDTH) {
				rows.push(left + " ".repeat(DETAIL_FIELD_WIDTH - leftWidth + DETAIL_GAP) + right);
				return;
			}
		}
		if (left) rows.push(left);
		if (right) rows.push(right);
	}

	const created = `{bold}Created:{/bold} ${formatDateForDisplay(task.createdDate, { dateFormat })}`;
	const updated =
		task.updatedDate && task.updatedDate !== task.createdDate
			? `{bold}Updated:{/bold} ${formatDateForDisplay(task.updatedDate, { dateFormat })}`
			: undefined;
	const due = task.dueDate ? `{bold}Due:{/bold} ${formatDateForDisplay(task.dueDate, { dateFormat })}` : undefined;
	pair(created, updated ?? due);
	if (updated && due) rows.push(due);

	let priority: string | undefined;
	if (task.priority) {
		const marker = formatPriorityMarker(task.priority, configuredPriorities);
		priority = `{bold}Priority:{/bold} ${formatPriorityLabel(task.priority)}${marker ? ` ${marker}` : ""}`;
	}
	pair(priority, task.type ? `{bold}Type:{/bold} ${formatTaskTypeBadge(task.type)}` : undefined);

	const assignees = task.assignee?.map((a) => (a.startsWith("@") ? a : `@${a}`)).join(", ");
	const labels = task.labels?.map((label) => `{yellow-fg}[${label}]{/}`).join(" ");
	pair(
		assignees ? `{bold}Assignee:{/bold} {cyan-fg}${assignees}{/}` : undefined,
		labels ? `{bold}Labels:{/bold} ${labels}` : undefined,
	);
	return rows;
}

function generateDetailContent(record: Task | TaskDetail, options: TaskDetailContentOptions) {
	const task = taskWithDetails(record);
	const { dateFormat } = options;
	const headerContent = [
		` ${formatColoredStatus(task.status, isTerminalStatus(task.status, options.configuredStatuses ?? DEFAULT_STATUSES))} {bold}{blue-fg}${task.id}{/blue-fg}{/bold} - ${task.title}`,
	];

	// Add cross-branch indicator if task is from another branch
	const isCrossBranch = Boolean((task as Task & { branch?: string }).branch);
	if (isCrossBranch) {
		const branchName = (task as Task & { branch?: string }).branch;
		headerContent.push(
			` {yellow-fg}⚠ Read-only:{/} This task exists in branch {green-fg}${branchName}{/}. Switch to that branch to edit it.`,
		);
	}

	if (task.source === "archived") {
		headerContent.push(" {yellow-fg}⚠ Read-only:{/} This task is archived.");
	}

	const bodyContent: string[] = [];
	if (task.reporter) {
		const reporterText = task.reporter.startsWith("@") ? task.reporter : `@${task.reporter}`;
		bodyContent.push(`{bold}Reporter:{/bold} {cyan-fg}${reporterText}{/}`);
	}
	if (task.milestone) {
		const milestoneLabel = ("resolvedMilestone" in record && record.resolvedMilestone?.title) || task.milestone;
		bodyContent.push(`{bold}Milestone:{/bold} {magenta-fg}${milestoneLabel}{/}`);
	}
	if (task.parentTaskId && !options.outline?.hierarchy.parentOf(task)) {
		const parentLabel = task.parentTaskTitle ? `${task.parentTaskId} - ${task.parentTaskTitle}` : task.parentTaskId;
		bodyContent.push(`{bold}Parent:{/bold} {blue-fg}${parentLabel}{/}`);
	}
	if (task.subtasks?.length && !options.outline?.hierarchy.subtasksOf(task).length) {
		bodyContent.push(`{bold}Subtasks:{/bold} ${task.subtasks.length} task${task.subtasks.length > 1 ? "s" : ""}`);
	}
	if (task.dependencies?.length) {
		// The Dependency Graph section below names the same dependencies and resolves them, so the
		// raw ID list is not repeated here. Readiness stays: it is a verdict, not a restatement.
		// It is rendered only when the caller was handed a detail read that carries it: a caller
		// without one (the board quick-look popup) gets no readiness line rather than a guess.
		const readiness = taskReadiness(task);
		if (readiness) {
			if (readiness.isReady) {
				bodyContent.push("{bold}Readiness:{/bold} {green-fg}✓ Ready to start{/}");
			} else if (readiness.isBlocked) {
				// Single-width glyphs only: blessed miscounts East Asian Wide characters and leaves
				// stale cells behind when the detail pane re-renders a shorter line.
				bodyContent.push(`{bold}Readiness:{/bold} {yellow-fg}● ${formatReadinessBlockers(readiness)}{/}`);
			}
		}
	}
	if (task.modifiedFiles?.length) {
		bodyContent.push(`{bold}Modified files:{/bold} ${task.modifiedFiles.join(", ")}`);
	}

	bodyContent.push("");
	const relations = options.outline ? relationPreview(task, options.outline) : [];
	if (relations.length) bodyContent.push(...relations, "");

	// Directly below the details block and above the description, the same relative position the
	// canonical CLI plain output uses. This builder is not shared with the plain formatter, so the
	// order is kept deliberately in step rather than inherited.
	const dependencyGraph = taskDependencyGraph(task);
	const dependencyGraphLines = dependencyGraph
		? formatDependencyGraphLines(dependencyGraph, { formatLabel: formatDependencyNodeTuiLabel })
		: [];
	if (dependencyGraphLines.length > 0) {
		bodyContent.push(formatHeading("Dependency Graph", 2));
		bodyContent.push(dependencyGraphLines.join("\n"));
		bodyContent.push("");
	}

	bodyContent.push(formatHeading("Description", 2));
	const descriptionText = task.description?.trim();
	const descriptionContent = descriptionText
		? transformCodePaths(descriptionText)
		: "{gray-fg}No description provided{/}";
	bodyContent.push(descriptionContent);
	bodyContent.push("");

	if (task.references?.length) {
		bodyContent.push(formatHeading("References", 2));
		const formattedRefs = task.references.map((ref) => {
			// Color URLs differently from everything else
			if (isUrlReference(ref)) {
				return `  {cyan-fg}${ref}{/}`;
			}
			return `  {yellow-fg}${ref}{/}`;
		});
		bodyContent.push(formattedRefs.join("\n"));
		bodyContent.push("");
	}

	if (task.documentation?.length) {
		bodyContent.push(formatHeading("Documentation", 2));
		const formattedDocs = task.documentation.map((doc) => {
			if (doc.startsWith("http://") || doc.startsWith("https://")) {
				return `  {cyan-fg}${doc}{/}`;
			}
			return `  {yellow-fg}${doc}{/}`;
		});
		bodyContent.push(formattedDocs.join("\n"));
		bodyContent.push("");
	}

	bodyContent.push(formatHeading("Acceptance Criteria", 2));
	const checklistItems = buildAcceptanceCriteriaItems(task);
	if (checklistItems.length > 0) {
		const formattedCriteria = checklistItems.map((item) =>
			formatChecklistItem(
				{
					text: transformCodePaths(item.text),
					checked: item.checked,
				},
				{
					padding: " ",
					checkedSymbol: "{green-fg}✓{/}",
					uncheckedSymbol: "{gray-fg}○{/}",
				},
			),
		);
		bodyContent.push(formattedCriteria.join("\n"));
	} else {
		bodyContent.push("{gray-fg}No acceptance criteria defined{/}");
	}
	bodyContent.push("");

	bodyContent.push(formatHeading("Definition of Done", 2));
	const definitionItems = buildDefinitionOfDoneItems(task);
	if (definitionItems.length > 0) {
		const formattedDefinition = definitionItems.map((item) =>
			formatChecklistItem(
				{
					text: transformCodePaths(item.text),
					checked: item.checked,
				},
				{
					padding: " ",
					checkedSymbol: "{green-fg}✓{/}",
					uncheckedSymbol: "{gray-fg}○{/}",
				},
			),
		);
		bodyContent.push(formattedDefinition.join("\n"));
	} else {
		bodyContent.push("{gray-fg}No Definition of Done items defined{/}");
	}
	bodyContent.push("");

	const implementationPlan = task.implementationPlan?.trim();
	if (implementationPlan) {
		bodyContent.push(formatHeading("Implementation Plan", 2));
		bodyContent.push(transformCodePaths(implementationPlan));
		bodyContent.push("");
	}

	const implementationNotes = task.implementationNotes?.trim();
	if (implementationNotes) {
		bodyContent.push(formatHeading("Implementation Notes", 2));
		bodyContent.push(transformCodePaths(implementationNotes));
		bodyContent.push("");
	}

	if (task.questions?.length) {
		bodyContent.push(formatHeading("Questions & answers", 2));
		for (const question of task.questions) {
			const state = question.answers.length ? "Answered" : "Open";
			const askedBy = question.author ? ` · ${blessed.helpers.escape(question.author)}` : "";
			bodyContent.push(
				`{bold}Q${question.index} · ${state}{/bold}${askedBy} · ${formatDateForDisplay(question.createdDate, { dateFormat })}`,
			);
			bodyContent.push(blessed.helpers.escape(question.body));
			for (const [i, answer] of question.answers.entries()) {
				const answeredBy = answer.author ? ` · ${blessed.helpers.escape(answer.author)}` : "";
				bodyContent.push(
					`{cyan-fg}A${i + 1}{/}${answeredBy} · ${formatDateForDisplay(answer.createdDate, { dateFormat })}`,
				);
				bodyContent.push(blessed.helpers.escape(answer.body));
			}
			bodyContent.push("");
		}
	}

	const comments = (task.comments ?? []).filter((comment) => comment.body.trim().length > 0);
	if (comments.length > 0) {
		bodyContent.push(formatHeading("Comments", 2));
		for (const comment of comments) {
			const parts = [`#${comment.index}`];
			if (comment.author) parts.push(comment.author);
			if (comment.createdDate) parts.push(formatDateForDisplay(comment.createdDate, { dateFormat }));
			bodyContent.push(`{bold}${parts.join(" - ")}{/bold}`);
			bodyContent.push(transformCodePaths(comment.body.trim()));
			bodyContent.push("");
		}
	}

	const finalSummary = task.finalSummary?.trim();
	if (finalSummary) {
		bodyContent.push(formatHeading("Final Summary", 2));
		bodyContent.push(transformCodePaths(finalSummary));
		bodyContent.push("");
	}

	return {
		headerContent,
		bodyContent: (width: number) =>
			[formatHeading("Details", 2), ...formatDetailPairs(task, options, width), ...bodyContent].join("\n"),
	};
}

function createTaskDetailView(
	parent: BoxInterface,
	record: Task | TaskDetail,
	options: TaskDetailContentOptions,
	actions?: BoxInterface,
) {
	const theme = getTuiTheme();
	const { headerContent, bodyContent } = generateDetailContent(record, options);
	const header = box({
		parent,
		top: 0,
		left: 1,
		right: 1,
		height: 1,
		tags: true,
		wrap: true,
		scrollable: false,
		padding: { left: 1, right: 1 },
		style: { bg: "default" },
		content: headerContent.join("\n"),
	}) as BoxInterface;

	const divider = line({
		parent,
		left: 1,
		right: 1,
		orientation: "horizontal",
		style: { fg: theme.borderMuted },
	}) as LineInterface;

	const body = scrollabletext({
		parent,
		left: 1,
		right: 1,
		bottom: 1,
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		wrap: true,
		padding: { left: 1, right: 1, top: 0, bottom: 0 },
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", scrollbar: { bg: theme.borderMuted } },
	}) as ScrollableTextInterface;

	function layout() {
		// Each side has a border, a one-cell inset and one cell of text padding.
		const headerWidth = Math.max(10, Number(parent.width) - 6);
		const bodyWidth = headerWidth - 1; // The scrollable body also reserves a column for the scrollbar.
		let headerRows = 0;
		for (const text of headerContent) {
			headerRows += Math.max(1, Math.ceil(visibleWidth(text) / headerWidth));
		}
		header.height = headerRows;
		if (actions) actions.top = headerRows;
		const dividerRow = headerRows + (actions ? 1 : 0);
		divider.top = dividerRow;
		body.top = dividerRow + 1;
		body.setContent(bodyContent(bodyWidth));
	}

	layout();
	body.on("resize", () => {
		layout();
		parent.screen?.render();
	});
	return { header, divider, body };
}

/** A related task is a read-only preview. Closing it returns to the same outline row. */
export async function browseTaskOutline(
	screen: ScreenInterface,
	task: Task,
	options: TaskDetailContentOptions & { outline: TaskOutline },
	pane?: BoxInterface,
): Promise<void> {
	await openTaskOutline(
		screen,
		task,
		options.outline,
		async (related) => {
			const dismissed = Promise.withResolvers<void>();
			const preview = await createTaskPopup(screen, related, {
				...options,
				configuredStatuses: options.outline.statuses,
				onDismiss: dismissed.resolve,
			});
			if (!preview) return;
			preview.contentArea.key(["o", "O"], async () => {
				await browseTaskOutline(screen, related, options);
				preview.contentArea.focus();
			});
			await dismissed.promise;
			preview.close();
		},
		pane,
	);
}

export async function createTaskPopup(
	screen: ScreenInterface,
	task: Task,
	options: TaskDetailContentOptions & { onArchitecture?: () => Promise<void> } = {},
): Promise<{
	background: BoxInterface;
	popup: BoxInterface;
	contentArea: ScrollableTextInterface;
	close: () => void;
} | null> {
	if (!screen && output.isTTY === false) return null;
	const theme = getTuiTheme();
	const useTranslucentDim = theme.mode === "dark" || theme.mode === "light";

	const background = box({
		parent: screen,
		top: 0,
		left: 0,
		width: "100%",
		height: "100%",
		mouse: true,
		// A click on the popup's border or title lands here too. It must not take the keyboard from the popup.
		autoFocus: false,
		style: useTranslucentDim ? { bg: "#000000", transparent: true, opacity: 0.45 } : { bg: "default" },
	}) as BoxInterface;

	const popup = box({
		parent: screen,
		top: "center",
		left: "center",
		width: "85%",
		height: "80%",
		border: ROUNDED_BORDER,
		style: {
			bg: "default",
			border: { fg: theme.borderFocus },
		},
		tags: true,
		autoPadding: true,
	}) as BoxInterface;

	popup.setFront?.();

	const { body: contentArea } = createTaskDetailView(popup, task, options);
	const popupWidth = typeof popup.width === "number" ? popup.width : 80;
	const closeBadgeContent = popupWidth >= 36 ? " [Esc]Close " : " [Esc] ";
	const escBadge = box({
		parent: popup,
		content: closeBadgeContent,
		top: -1,
		right: 1,
		width: closeBadgeContent.length,
		height: 1,
		mouse: true,
		style: { inverse: true, bold: true },
	}) as BoxInterface;

	addScrollKeys(contentArea, screen);

	if (options.onArchitecture) {
		contentArea.key(["C-g"], options.onArchitecture);
		addArchitectureButton(popup, options.onArchitecture, closeBadgeContent.length + 2);
	}

	let closed = false;
	const closePopup = () => {
		if (closed) return;
		closed = true;
		escBadge.destroy();
		popup.destroy();
		background.destroy();
		screen.render();
	};
	const dismiss = () => {
		if (options.onDismiss) {
			options.onDismiss();
		} else {
			closePopup();
		}
	};

	contentArea.key(["escape", "q", "C-c"], dismiss);
	escBadge.on("click", dismiss);
	background.on("click", (mouse: MouseEventData) => {
		const bounds = popup.lpos;
		if (bounds && mouse.x >= bounds.xi && mouse.x < bounds.xl && mouse.y >= bounds.yi && mouse.y < bounds.yl) {
			return;
		}
		dismiss();
	});

	contentArea.on("focus", () => {
		const popupStyle = popup.style as { border?: { fg?: string } };
		popupStyle.border = { ...(popupStyle.border ?? {}), fg: theme.borderFocus };
		screen.render();
	});

	contentArea.on("blur", () => {
		const popupStyle = popup.style as { border?: { fg?: string } };
		popupStyle.border = { ...(popupStyle.border ?? {}), fg: theme.borderMuted };
		screen.render();
	});

	setImmediate(() => {
		if (!closed) contentArea.focus();
	});

	return {
		background,
		popup,
		contentArea,
		close: closePopup,
	};
}
