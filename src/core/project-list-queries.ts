/**
 * The filters of `task list`, `draft list` and `search`, checked against one project and run in it.
 * A project command runs them in its own project. At a workspace root the same functions run in every
 * project and the rows are merged (src/core/superproject-queries.ts), so a filter selects the same
 * records at both levels. A value the project refuses throws RecordRefusedError with the message the
 * command prints.
 */
import type { SearchResult, SearchResultType, Task, TaskListFilter } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { parseDelimitedStringList } from "../utils/list-values.ts";
import { readPositiveIntegerOption } from "../utils/list-window.ts";
import {
	AmbiguousTaskIdError,
	canonicalTaskId,
	isAmbiguousTaskIdError,
	LOCAL_TASK_LOOKUP_HINT,
	taskIdsEqual,
} from "../utils/task-path.ts";
import { sortTasks, TASK_SORT_FIELDS } from "../utils/task-sorting.ts";
import type { Core } from "./backlog.ts";
import {
	canonicalStatusFilter,
	canonicalTaskTypes,
	type SearchCommandOptions,
	type SearchQuery,
	searchQueryForConfig,
	singlePriority,
} from "./search-filters.ts";
import { loadTaskListItems, type TaskListItem } from "./task-detail.ts";

function refuse(message: string): never {
	throw new RecordRefusedError(message);
}

/** Refuses a `--sort` field that task and draft lists do not know. */
function checkSortField(sort: string | undefined): void {
	if (sort && !TASK_SORT_FIELDS.includes(sort.toLowerCase())) {
		refuse(`Invalid sort field: ${sort}. Valid values are: ${TASK_SORT_FIELDS.join(", ")}`);
	}
}

/** The `task list` options as the command receives them. */
export interface TaskListOptions {
	status?: string | string[];
	excludeStatus?: string | string[];
	assignee?: string;
	unassigned?: boolean;
	milestone?: string;
	parent?: string;
	priority?: string | string[];
	type?: string | string[];
	labels?: string | string[];
	search?: string;
	needsFeedback?: boolean;
	ready?: boolean;
	completed?: boolean;
	archived?: boolean;
	sort?: string;
	limit?: string | number;
}

/** The `--parent` argument as given, and its ID under the project's task prefix for messages. */
export interface ParentFilter {
	id: string;
	displayId: string;
}

export interface TaskListQuery {
	state: "active" | "completed" | "archived";
	/** Every filter except `--parent`, which is resolved to one task of the project before tasks are read. */
	filters: TaskListFilter;
	search: string;
	ready: boolean;
	sort?: string;
	limit?: number;
	parent?: ParentFilter;
}

/**
 * Checks the `task list` options against this project's configuration, in the order the command
 * reports them, and returns the query. Sorting and the limit are left to the caller, because a
 * workspace applies them to the merged rows of all its projects.
 */
export async function parseTaskListQuery(core: Core, options: TaskListOptions): Promise<TaskListQuery> {
	if (options.assignee && options.unassigned) refuse("--unassigned cannot be combined with --assignee.");
	if (options.completed && options.archived) refuse("--completed cannot be combined with --archived.");
	const filters: TaskListFilter = {};
	if (options.needsFeedback) filters.needsFeedback = true;
	const statuses = parseDelimitedStringList(options.status);
	if (statuses) filters.status = statuses;
	const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
	const taskTypes = parseDelimitedStringList(options.type) ?? [];
	const config =
		excludeStatuses.length || taskTypes.length || options.priority?.length || options.parent !== undefined
			? await core.filesystem.loadConfig()
			: null;
	if (excludeStatuses.length > 0) {
		filters.excludeStatus = canonicalStatusFilter(config, excludeStatuses);
	}
	if (options.assignee) filters.assignee = options.assignee;
	if (options.unassigned) filters.unassigned = true;
	if (options.milestone) filters.milestone = options.milestone;
	if (options.priority?.length) filters.priority = singlePriority(options.priority, config);
	if (taskTypes.length > 0) filters.type = canonicalTaskTypes(config, taskTypes, "type");
	const labels = parseDelimitedStringList(options.labels) ?? [];
	if (labels.length > 0) {
		// `--labels` is documented as requiring every listed label.
		filters.labels = labels;
		filters.labelMatch = "all";
	}
	const limit =
		options.limit === undefined
			? undefined
			: readPositiveIntegerOption(options.limit, "--limit", "backlog task list --help");
	let parent: ParentFilter | undefined;
	if (options.parent !== undefined) {
		const id = String(options.parent).trim();
		// A blank value must not silently degrade into "no parent filter" and list every task.
		if (id === "") refuse("Cannot use an empty value with --parent. Omit the flag to list every task.");
		parent = { id, displayId: canonicalTaskId(id, config?.prefixes?.task ?? "task") };
	}
	checkSortField(options.sort);
	return {
		state: options.completed ? "completed" : options.archived ? "archived" : "active",
		filters,
		search: typeof options.search === "string" ? options.search.trim() : "",
		ready: Boolean(options.ready),
		sort: options.sort,
		limit,
		parent,
	};
}

/**
 * The one task `--parent` names in this project, or undefined when the project has none. It uses the
 * same visibility and ambiguity checks as task view, and resolves the canonical ID before filtering so
 * aliases cannot select different parents.
 */
export async function findParentTask(
	core: Core,
	parent: ParentFilter,
	refreshCrossBranch?: boolean,
): Promise<string | undefined> {
	try {
		return (await core.getTask(parent.id, { refreshCrossBranch }))?.id;
	} catch (error) {
		// Report the collision under the configured prefix, which a bare numeric argument lacks.
		if (isAmbiguousTaskIdError(error)) refuse(new AmbiguousTaskIdError(parent.displayId, error.candidates).message);
		throw error;
	}
}

export function parentNotFoundMessage(parent: ParentFilter): string {
	return `Parent task ${parent.displayId} not found. ${LOCAL_TASK_LOOKUP_HINT}`;
}

/** Resolves `--parent` to the one task it names in this project, before any child task is read. */
export async function resolveParentTask(core: Core, parent: ParentFilter): Promise<string> {
	return (await findParentTask(core, parent)) ?? refuse(parentNotFoundMessage(parent));
}

async function selectTasks(
	core: Core,
	query: TaskListQuery,
	parentTaskId: string | undefined,
	read?: { includeCrossBranch?: boolean; refreshCrossBranch?: boolean },
): Promise<Task[]> {
	const filters = parentTaskId ? { ...query.filters, parentTaskId } : query.filters;
	const tasks = await core.queryTasks({
		refreshCrossBranch: false,
		...read,
		query: query.search || undefined,
		filters: Object.keys(filters).length > 0 ? filters : undefined,
		state: query.state,
	});
	return parentTaskId
		? tasks.filter((task) => task.parentTaskId && taskIdsEqual(parentTaskId, task.parentTaskId))
		: tasks;
}

/**
 * The tasks the query selects in this project, in stored order, each with its readiness verdict.
 * `parentTaskId` is the task `--parent` resolved to in this project.
 */
export async function readTaskListItems(
	core: Core,
	query: TaskListQuery,
	parentTaskId?: string,
): Promise<TaskListItem[]> {
	const tasks = await selectTasks(core, query, parentTaskId);
	// Readiness needs the archived corpus. A read that matched nothing describes nothing, so it reads none.
	const items = tasks.length > 0 ? await loadTaskListItems(core, tasks) : [];
	return query.ready ? items.filter((item) => item.isReady) : items;
}

/** The same tasks as `readTaskListItems`. Only `--ready` pays for the readiness verdict here. */
export async function readTaskList(
	core: Core,
	query: TaskListQuery,
	parentTaskId?: string,
	read?: { includeCrossBranch?: boolean; refreshCrossBranch?: boolean },
): Promise<Task[]> {
	return query.ready ? readTaskListItems(core, query, parentTaskId) : selectTasks(core, query, parentTaskId, read);
}

/** The field `draft list` sorts by: `--sort` when given, otherwise priority. */
export function parseDraftSort(sort: string | undefined): string {
	checkSortField(sort);
	return sort ? sort.toLowerCase() : "priority";
}

/** The drafts `draft list` prints for this project, in the order `parseDraftSort` gives. */
export async function readDraftList(core: Core, archived: boolean, sortField: string): Promise<Task[]> {
	const drafts = archived ? await core.filesystem.listArchivedDrafts() : await core.filesystem.listDrafts();
	const config = await core.filesystem.loadConfig();
	return sortTasks(drafts, sortField, config?.priorities);
}

/** The `search` options as the command receives them. */
export { parseSearchTypes, type SearchCommandOptions, type SearchQuery } from "./search-filters.ts";

export async function parseSearchQuery(
	core: Core,
	options: SearchCommandOptions,
	types: SearchResultType[],
): Promise<SearchQuery> {
	const config =
		options.excludeStatus?.length || options.taskType?.length || options.priority?.length
			? await core.filesystem.loadConfig()
			: null;
	return searchQueryForConfig(options, config, types);
}

/** The records a search query finds in this project, best match first. */
export async function runSearchQuery(
	core: Core,
	text: string | undefined,
	query: SearchQuery,
	options: { includeReadiness?: boolean; refreshCrossBranch?: boolean } = {},
): Promise<SearchResult[]> {
	return core.searchRecords(
		{
			query: text ?? "",
			limit: query.limit,
			types: query.types,
			filters: query.filters,
			includeReadiness: options.includeReadiness,
		},
		{ refreshCrossBranch: options.refreshCrossBranch ?? false },
	);
}
