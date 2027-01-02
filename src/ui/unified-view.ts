/**
 * Shared task-loading, watcher-batching, and filter state helpers for Backlog TUI views,
 * delegating interactive sessions to the single-screen 9-tab BacklogTuiShell.
 */

import { setImmediate } from "node:timers/promises";
import type { Core } from "../core/backlog.ts";
import { findLocalDuplicateTaskIds } from "../core/duplicate-task-repair.ts";
import type { LabelMatchMode, Milestone, Task, TaskCreateInput } from "../types/index.ts";
import { formatBranchTaskIdWarning, formatDuplicateTaskIdSummary } from "../utils/duplicate-detection.ts";
import { hasAnyPrefix } from "../utils/prefix-config.ts";
import type { TaskWatcherCallbacks } from "../utils/task-watcher.ts";
import type { FilterPopupChoice } from "./components/filter-popup.ts";
import { createLoadingScreen } from "./loading.ts";

export type ViewType = "task-list" | "task-detail" | "kanban";

export interface UnifiedViewOptions {
	core: Core;
	initialView: ViewType;
	selectedTask?: Task;
	tasks?: Task[];
	tasksLoader?: (
		updateProgress: (message: string) => void,
	) => Promise<{ tasks: Task[]; statuses: string[]; readinessTasks?: Task[] }>;
	loadingScreenFactory?: (initialMessage: string) => Promise<LoadingScreen | null>;
	title?: string;
	filter?: {
		status?: string | string[];
		assignee?: string;
		type?: string[];
		priority?: string;
		labels?: string[];
		labelMatch?: LabelMatchMode;
		milestone?: string;
		sort?: string;
		title?: string;
		filterDescription?: string;
		searchQuery?: string;
		excludeStatus?: string[];
		parentTaskId?: string;
		limit?: number;
		ready?: boolean;
		needsFeedback?: boolean;
	};
	preloadedKanbanData?: {
		tasks: Task[];
		statuses: string[];
	};
	milestoneMode?: boolean;
	milestoneEntities?: Milestone[];
	projectBadge?: string;
	superprojectSwitcher?: {
		currentId: string;
		loadChoices: () => Promise<FilterPopupChoice[]>;
	};
	exitOnQuit?: boolean;
}

type LoadingScreen = {
	update(message: string): void;
	close(): Promise<void> | void;
};

export interface UnifiedViewLoadResult {
	tasks: Task[];
	statuses: string[];
	/**
	 * Unfiltered task corpus for dependency readiness. Only needed when `tasks` was narrowed by
	 * loader-side filters; otherwise `tasks` is already the whole corpus.
	 */
	readinessTasks?: Task[];
}

export type UnifiedTaskUpdate = { type: "upsert"; task: Task } | { type: "remove"; taskId: string };

export interface UnifiedTaskState {
	tasks: Task[];
	selectedTask?: Task;
}

export function applyUnifiedTaskUpdate(state: UnifiedTaskState, update: UnifiedTaskUpdate): UnifiedTaskState {
	if (update.type === "upsert") {
		const index = state.tasks.findIndex((task) => task.id === update.task.id);
		const tasks = [...state.tasks];
		if (index === -1) tasks.push(update.task);
		else tasks[index] = update.task;
		return {
			tasks,
			selectedTask: state.selectedTask?.id === update.task.id ? update.task : state.selectedTask,
		};
	}

	const removedIndex = state.tasks.findIndex((task) => task.id === update.taskId);
	if (removedIndex === -1) return state;
	const tasks = state.tasks.filter((task) => task.id !== update.taskId);
	const selectedTask =
		state.selectedTask?.id === update.taskId
			? tasks[Math.min(removedIndex, Math.max(tasks.length - 1, 0))]
			: state.selectedTask;
	return { tasks, selectedTask };
}

export function createUnifiedTaskUpdateCallbacks(
	getState: () => UnifiedTaskState,
	onStateChanged: (state: UnifiedTaskState) => void,
): TaskWatcherCallbacks {
	let pendingUpdates: UnifiedTaskUpdate[] = [];
	let publication: Promise<void> | undefined;
	const publish = (update: UnifiedTaskUpdate) => {
		pendingUpdates.push(update);
		publication ??= setImmediate().then(() => {
			const updates = pendingUpdates;
			pendingUpdates = [];
			publication = undefined;
			onStateChanged(updates.reduce(applyUnifiedTaskUpdate, getState()));
		});
		return publication;
	};
	return {
		onTaskAdded: (task) => publish({ type: "upsert", task }),
		onTaskChanged: (task) => publish({ type: "upsert", task }),
		onTaskRemoved: (taskId) => publish({ type: "remove", taskId }),
	};
}

export interface UnifiedViewFilters {
	needsFeedback?: boolean;
	searchQuery: string;
	statusFilter: string[];
	excludeStatus: string[];
	typeFilter: string[];
	priorityFilter: string;
	labelFilter: string[];
	labelMatch?: LabelMatchMode;
	milestoneFilter: string;
	limit?: number;
}

type UnifiedViewFilterUpdate = Omit<UnifiedViewFilters, "excludeStatus" | "typeFilter"> &
	Partial<Pick<UnifiedViewFilters, "excludeStatus" | "typeFilter">>;

export interface KanbanSharedFilters {
	needsFeedback?: boolean;
	searchQuery: string;
	excludeStatus: string[];
	typeFilter?: string[];
	priorityFilter: string;
	labelFilter: string[];
	labelMatch?: LabelMatchMode;
	milestoneFilter: string;
	limit?: number;
}

export function createKanbanSharedFilters(filters: UnifiedViewFilters): KanbanSharedFilters {
	return {
		searchQuery: filters.searchQuery,
		needsFeedback: filters.needsFeedback,
		excludeStatus: [...filters.excludeStatus],
		typeFilter: [...filters.typeFilter],
		priorityFilter: filters.priorityFilter,
		labelFilter: [...filters.labelFilter],
		labelMatch: filters.labelMatch,
		milestoneFilter: filters.milestoneFilter,
		limit: filters.limit,
	};
}

export function createUnifiedViewFilters(filter: UnifiedViewOptions["filter"] | undefined): UnifiedViewFilters {
	const status = filter?.status;
	return {
		searchQuery: filter?.searchQuery || "",
		needsFeedback: filter?.needsFeedback,
		statusFilter: Array.isArray(status) ? [...status] : status ? [status] : [],
		excludeStatus: [...(filter?.excludeStatus || [])],
		typeFilter: [...(filter?.type || [])],
		priorityFilter: filter?.priority || "",
		labelFilter: [...(filter?.labels || [])],
		labelMatch: filter?.labelMatch ?? "any",
		milestoneFilter: filter?.milestone || "",
		limit: filter?.limit,
	};
}

export function mergeUnifiedViewFilters(
	current: UnifiedViewFilters,
	update: UnifiedViewFilterUpdate,
): UnifiedViewFilters {
	return {
		...current,
		searchQuery: update.searchQuery,
		needsFeedback: update.needsFeedback ?? current.needsFeedback,
		statusFilter: update.statusFilter,
		excludeStatus: [...(update.excludeStatus ?? current.excludeStatus)],
		typeFilter: [...(update.typeFilter ?? current.typeFilter)],
		priorityFilter: update.priorityFilter,
		labelFilter: [...update.labelFilter],
		labelMatch: update.labelMatch ?? current.labelMatch ?? "any",
		milestoneFilter: update.milestoneFilter,
		limit: update.limit ?? current.limit,
	};
}

export async function loadTasksForUnifiedView(
	core: Core,
	options: Pick<UnifiedViewOptions, "tasks" | "tasksLoader" | "loadingScreenFactory">,
): Promise<UnifiedViewLoadResult> {
	if (options.tasks && options.tasks.length > 0) {
		const config = await core.filesystem.loadConfig();
		return {
			tasks: options.tasks,
			statuses: config?.statuses || ["To Do", "In Progress", "Done"],
		};
	}

	const loader =
		options.tasksLoader ||
		(async (
			updateProgress: (message: string) => void,
		): Promise<{ tasks: Task[]; statuses: string[]; readinessTasks?: Task[] }> => {
			const tasks = (await core.getContentStore({ progress: updateProgress })).getTasks();
			const config = await core.filesystem.loadConfig();
			return {
				tasks,
				statuses: config?.statuses || ["To Do", "In Progress", "Done"],
			};
		});

	const loadingScreenFactory = options.loadingScreenFactory || createLoadingScreen;
	const loadingScreen = await loadingScreenFactory("Loading tasks");

	try {
		const result = await loader((message) => {
			loadingScreen?.update(message);
		});

		return {
			tasks: result.tasks,
			statuses: result.statuses,
			readinessTasks: result.readinessTasks,
		};
	} finally {
		await loadingScreen?.close();
	}
}

export async function getDuplicateTaskStartupWarning(core: Core): Promise<string | undefined> {
	const snapshot = await core.readTaskSnapshot({ refreshCrossBranch: false });
	const groups = await findLocalDuplicateTaskIds(core, snapshot);
	return groups.length > 0
		? formatDuplicateTaskIdSummary(groups)
		: formatBranchTaskIdWarning(snapshot.identityIndex?.getContestedIds());
}

export function getEmptyUnifiedViewMessage(initialView: ViewType, parentTaskId?: string): string | null {
	if (parentTaskId) return `No child tasks found for parent task ${parentTaskId}.`;
	return initialView === "kanban" ? null : "No tasks found.";
}

export async function createTaskFromBoard(
	core: Core,
	input: TaskCreateInput,
	onCreated?: (task: Task) => Promise<void> | void,
): Promise<Task> {
	const config = await core.filesystem.loadConfig();
	const task = (await core.createTaskFromInput(input, config?.autoCommit ?? false)).task;
	if (task.status.trim().toLowerCase() !== "draft") await onCreated?.(task);
	return task;
}

export async function runUnifiedView(options: UnifiedViewOptions): Promise<string | undefined> {
	const loaded = await loadTasksForUnifiedView(options.core, {
		tasks: options.tasks,
		tasksLoader: options.tasksLoader,
		loadingScreenFactory: options.loadingScreenFactory,
	});
	const baseTasks = (loaded.tasks || []).filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
	if (!process.stdout.isTTY && options.initialView === "kanban") {
		try {
			const [config, milestoneEntities] = await Promise.all([
				options.core.filesystem.loadConfig(),
				options.milestoneEntities
					? Promise.resolve(options.milestoneEntities)
					: options.core.filesystem.listMilestones(),
			]);
			const { renderBoardTui } = await import("./board.ts");
			await renderBoardTui(baseTasks, loaded.statuses, "horizontal", config?.maxColumnWidth || 20, {
				projectName: config?.projectName,
				hideEmptyColumns: config?.hideEmptyColumns,
				milestoneMode: options.milestoneMode,
				milestoneEntities,
			});
			return;
		} finally {
			options.core.disposeSearchService();
			options.core.disposeContentStore();
		}
	}
	if (baseTasks.length === 0) {
		const emptyMessage = getEmptyUnifiedViewMessage(options.initialView, options.filter?.parentTaskId);
		if (emptyMessage) {
			console.log(emptyMessage);
			return;
		}
	}

	const { runBacklogTuiShell } = await import("./app-shell.ts");
	await runBacklogTuiShell({
		core: options.core,
		initialTab: options.initialView === "kanban" ? "kanban" : "tasks",
		title: options.title,
		selectedTask: options.selectedTask,
		startWithDetailFocus: options.initialView === "task-detail",
		startWithSearchFocus: Boolean(!options.selectedTask && options.filter?.searchQuery !== undefined),
		tasks: baseTasks,
		tasksLoader: options.tasksLoader,
		loadingScreenFactory: async () => null,
		filter: options.filter,
		milestoneMode: options.milestoneMode,
		projectBadge: options.projectBadge,
		superprojectSwitcher: options.superprojectSwitcher,
		exitOnQuit: options.exitOnQuit ?? true,
	});
	return undefined;
}
