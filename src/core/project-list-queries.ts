/**
 * The filters of `task list`, `draft list` and `search`, checked against one project and run in it.
 * A project command runs them in its own project. At a workspace root the same functions run in every
 * project and the rows are merged (src/core/superproject-queries.ts), so a filter selects the same
 * records at both levels. A value the project refuses throws RecordRefusedError with the message the
 * command prints.
 */
import type { SearchResult, SearchResultType, Task, TaskListFilter } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { readPositiveIntegerOption } from "../utils/list-window.ts";
import { canonicalPriority } from "../utils/priority-config.ts";
import { formatValidStatuses, getCanonicalStatuses } from "../utils/status.ts";
import { parseDelimitedStringList } from "../utils/task-builders.ts";
import {
	AmbiguousTaskIdError,
	canonicalTaskId,
	isAmbiguousTaskIdError,
	LOCAL_TASK_LOOKUP_HINT,
	taskIdsEqual,
} from "../utils/task-path.ts";
import { sortTasks, TASK_SORT_FIELDS } from "../utils/task-sorting.ts";
import { formatValidTaskTypeValues, resolveTaskTypeValues } from "../utils/task-type-config.ts";
import type { Core } from "./backlog.ts";
import { loadTaskListItems, type TaskListItem } from "./task-detail.ts";

function refuse(message: string): never {
	throw new RecordRefusedError(message);
}

/** The configured statuses `values` name, in their configured spelling. */
async function canonicalStatusFilter(core: Core, values: string[], optionName: string): Promise<string[]> {
	const { values: canonicalStatuses, invalid, validStatuses } = await getCanonicalStatuses(values, core);
	if (invalid.length > 0) {
		refuse(`Invalid ${optionName}: ${invalid.join(", ")}. Valid statuses are: ${formatValidStatuses(validStatuses)}`);
	}
	return canonicalStatuses;
}

/** The configured task types `values` name, in their configured spelling. */
async function canonicalTaskTypes(core: Core, values: string[], optionName: string): Promise<string[]> {
	const config = await core.filesystem.loadConfig();
	const { values: canonicalTypes, invalid } = resolveTaskTypeValues(values, config);
	if (invalid.length > 0) {
		refuse(`Invalid ${optionName}: ${invalid.join(", ")}. Valid types are: ${formatValidTaskTypeValues(config)}`);
	}
	return canonicalTypes;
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
	priority?: string;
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
	if (options.status) filters.status = parseDelimitedStringList(options.status) ?? options.status;
	const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
	if (excludeStatuses.length > 0) {
		filters.excludeStatus = await canonicalStatusFilter(core, excludeStatuses, "exclude-status");
	}
	if (options.assignee) filters.assignee = options.assignee;
	if (options.unassigned) filters.unassigned = true;
	if (options.milestone) filters.milestone = options.milestone;
	if (options.priority)
		filters.priority = canonicalPriority(String(options.priority), await core.filesystem.loadConfig());
	const taskTypes = parseDelimitedStringList(options.type) ?? [];
	if (taskTypes.length > 0) filters.type = await canonicalTaskTypes(core, taskTypes, "type");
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
		const config = await core.filesystem.loadConfig();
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
export async function findParentTask(core: Core, parent: ParentFilter): Promise<string | undefined> {
	try {
		return (await core.getTask(parent.id))?.id;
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

async function selectTasks(core: Core, query: TaskListQuery, parentTaskId: string | undefined): Promise<Task[]> {
	const filters = parentTaskId ? { ...query.filters, parentTaskId } : query.filters;
	const tasks = await core.queryTasks({
		refreshCrossBranch: false,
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
export async function readTaskList(core: Core, query: TaskListQuery, parentTaskId?: string): Promise<Task[]> {
	return query.ready ? readTaskListItems(core, query, parentTaskId) : selectTasks(core, query, parentTaskId);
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
export interface SearchCommandOptions {
	type?: string | string[];
	taskType?: string | string[];
	status?: string | string[];
	excludeStatus?: string | string[];
	priority?: string;
	assignee?: string | string[];
	labels?: string | string[];
	modifiedFile?: string | string[];
	limit?: string | number;
}

/**
 * The record types a search covers. These checks do not depend on a project, so a workspace makes them
 * once. Unsupported `--type` values are skipped with a warning.
 */
export function parseSearchTypes(options: SearchCommandOptions): SearchResultType[] {
	const allowedTypes: SearchResultType[] = ["task", "document", "decision"];
	const rawTypes = parseDelimitedStringList(options.type);
	const hasTaskTypeFilter = Boolean(parseDelimitedStringList(options.taskType)?.length);
	const hasAssigneeFilter = Boolean(parseDelimitedStringList(options.assignee)?.length);
	const hasModifiedFileFilter = Boolean(parseDelimitedStringList(options.modifiedFile)?.length);
	const hasLabelFilter = Boolean(parseDelimitedStringList(options.labels)?.length);
	const types: SearchResultType[] = rawTypes
		? rawTypes
				.map((value) => value.toLowerCase())
				.filter((value): value is SearchResultType => {
					if (!allowedTypes.includes(value as SearchResultType)) {
						console.warn(`Ignoring unsupported type '${value}'. Supported: task, document, decision`);
						return false;
					}
					return true;
				})
		: hasTaskTypeFilter || hasAssigneeFilter || hasModifiedFileFilter
			? ["task"]
			: hasLabelFilter
				? ["task", "document"]
				: allowedTypes;
	if (rawTypes && !types.includes("task")) {
		if (hasTaskTypeFilter) refuse("--task-type filters task results. Include --type task or omit --type.");
		if (hasAssigneeFilter) refuse("--assignee filters task results. Include --type task or omit --type.");
		if (hasLabelFilter && !types.includes("document")) {
			refuse("--labels filters task and document results. Include --type task or --type document, or omit --type.");
		}
	}
	return types;
}

export interface SearchQuery {
	types: SearchResultType[];
	filters: {
		status?: string | string[];
		excludeStatus?: string[];
		type?: string[];
		priority?: string;
		assignee?: string[];
		labels?: string[];
		labelMatch?: "all";
		modifiedFiles?: string[];
	};
	limit?: number;
}

/** Checks the `search` filters against this project's configuration, in the order the command reports them. */
export async function parseSearchQuery(
	core: Core,
	options: SearchCommandOptions,
	types: SearchResultType[],
): Promise<SearchQuery> {
	const filters: SearchQuery["filters"] = {};
	if (options.status) filters.status = parseDelimitedStringList(options.status) ?? options.status;
	const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
	if (excludeStatuses.length > 0) {
		filters.excludeStatus = await canonicalStatusFilter(core, excludeStatuses, "exclude-status");
	}
	const taskTypes = parseDelimitedStringList(options.taskType) ?? [];
	if (taskTypes.length > 0) filters.type = await canonicalTaskTypes(core, taskTypes, "task-type");
	if (options.priority)
		filters.priority = canonicalPriority(String(options.priority), await core.filesystem.loadConfig());
	const assignees = parseDelimitedStringList(options.assignee) ?? [];
	if (assignees.length > 0) filters.assignee = assignees;
	const labels = parseDelimitedStringList(options.labels) ?? [];
	if (labels.length > 0) {
		// `--labels` is documented as requiring every listed label.
		filters.labels = labels;
		filters.labelMatch = "all";
	}
	const modifiedFiles = parseDelimitedStringList(options.modifiedFile);
	if (modifiedFiles?.length) filters.modifiedFiles = modifiedFiles;
	const limit =
		options.limit === undefined
			? undefined
			: readPositiveIntegerOption(options.limit, "--limit", "backlog search --help");
	return { types, filters, limit };
}

/** The records a search query finds in this project, best match first. */
export async function runSearchQuery(
	core: Core,
	text: string | undefined,
	query: SearchQuery,
): Promise<SearchResult[]> {
	return core.searchRecords(
		{ query: text ?? "", limit: query.limit, types: query.types, filters: query.filters },
		{ refreshCrossBranch: false },
	);
}
