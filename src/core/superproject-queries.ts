import { mapWorkspaceProjects, resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type {
	Decision,
	DecisionSearchResult,
	Document,
	DocumentSearchResult,
	SearchResult,
	Task,
} from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import { matchesLabelFilter } from "../utils/label-filter.ts";
import { collectDescendantIds } from "../utils/subproject-tree.ts";
import { taskIdsEqual } from "../utils/task-path.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { Core, RecordRefusedError } from "./backlog.ts";
import { loadSearchListItems, loadTaskListItems, type SearchListItem, type TaskListItem } from "./task-detail.ts";
import { readProjectTaskList } from "./workspace.ts";

export interface ReadableSubprojectScope {
	id: string;
	treePath: string;
	root: string;
	name?: string;
	isSuperproject?: boolean;
	hasOwnRecords?: boolean;
}

export interface ScopedTask {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	statuses: string[];
	task: TaskListItem;
}

export interface ScopedSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	result: SearchListItem;
}

export interface ScopedDraft {
	subproject: string;
	treePath: string;
	projectName: string;
	draft: Task;
}

export interface ScopedDocument {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	document: Document;
}

export interface ScopedDecision {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	decision: Decision;
}

export interface ScopedDocumentSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	result: DocumentSearchResult;
}

export interface ScopedDecisionSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	result: DecisionSearchResult;
}

export interface SuperprojectFilterOptions {
	status?: unknown;
	excludeStatus?: unknown;
	labels?: unknown;
	type?: unknown;
	milestone?: unknown;
	parent?: unknown;
	search?: unknown;
	priority?: unknown;
	assignee?: unknown;
	unassigned?: unknown;
	needsFeedback?: unknown;
	ready?: unknown;
	completed?: unknown;
	archived?: unknown;
	sort?: unknown;
	limit?: unknown;
}

interface ParsedTaskFilterCriteria {
	statuses: string[];
	excludedStatuses: string[];
	labels: string[];
	types: string[];
	milestone: string;
	parent: string;
	search: string;
	priority: string;
	assignee: string;
	unassigned: boolean;
	needsFeedback: boolean;
	ready: boolean;
	state: "active" | "completed" | "archived";
}

function matchesCaseInsensitiveList(value: string | undefined, candidates: string[]): boolean {
	if (!candidates.length) return true;
	const lower = (value ?? "").trim().toLowerCase();
	return candidates.some((item) => item.trim().toLowerCase() === lower);
}

export function parseListOption(raw: unknown): string[] {
	if (!raw) return [];
	const values = Array.isArray(raw) ? raw : [raw];
	return values
		.flatMap((entry) => String(entry).split(","))
		.map((item) => item.trim())
		.filter(Boolean);
}

export function formatScopeTag(scope: { id: string; treePath?: string }): string {
	if (scope.id === ".") return "[root]";
	return `[${scope.treePath || scope.id}]`;
}

/** The ID, title and status a workspace row shows for a search result. A document is named by the selector `doc view` takes. */
export function searchResultLabel(result: SearchResult): { id: string; title: string; status?: string } {
	if (result.type === "document") return { id: documentSelector(result.document), title: result.document.title };
	const record = result.type === "task" ? result.task : result.decision;
	return { id: record.id, title: record.title, status: record.status };
}

export async function loadReadableScopes(
	superprojectRoot: string,
	subprojectFilter?: string,
	requireComplete = false,
): Promise<ReadableSubprojectScope[]> {
	const entries: WorkspaceProject[] = await resolveSubprojectTree(superprojectRoot);
	let allowedIds: Set<string> | null = null;
	if (subprojectFilter && subprojectFilter !== ".") {
		const target = entries.find((item) => item.id === subprojectFilter || item.treePath === subprojectFilter);
		if (!target) {
			throw new Error(`Unknown project "${subprojectFilter}". Run backlog workspace list to see available projects.`);
		}
		allowedIds = collectDescendantIds(entries, target.id);
		allowedIds.add(target.id);
	}

	const scopes: ReadableSubprojectScope[] = [];
	if (!subprojectFilter || subprojectFilter === ".") {
		scopes.push({ id: ".", treePath: ".", root: superprojectRoot });
	}
	if (subprojectFilter === ".") return scopes;

	for (const entry of entries) {
		if (allowedIds && !allowedIds.has(entry.id)) continue;
		if (entry.error) {
			const reason = `Cannot read project ${entry.treePath ?? entry.id}. ${entry.error}`;
			if (requireComplete)
				throw new RecordRefusedError(`${reason} Pass --project <project> to choose a readable project.`);
			console.warn(reason);
			continue;
		}
		scopes.push({
			id: entry.id,
			treePath: entry.treePath ?? entry.id,
			root: entry.path,
			name: entry.name,
			isSuperproject: entry.isSuperproject,
			hasOwnRecords: entry.hasOwnRecords,
		});
	}
	return scopes;
}

/** Overviews can show available projects with a warning. A single-record
 * lookup needs to establish uniqueness in every selected project. */
async function collectRows<T>(
	scopes: ReadableSubprojectScope[],
	read: (scope: ReadableSubprojectScope) => Promise<T[]>,
): Promise<T[]> {
	return (
		await mapWorkspaceProjects(scopes, async (scope) => {
			try {
				return await read(scope);
			} catch (error) {
				console.warn(
					`Cannot read project ${scope.treePath}. ${error instanceof Error ? error.message : String(error)}`,
				);
				return [];
			}
		})
	).flat();
}

function cleanTextOption(raw: unknown, lowercase = true): string {
	if (typeof raw !== "string") return "";
	const trimmed = raw.trim();
	return lowercase ? trimmed.toLowerCase() : trimmed;
}

function parseFilterCriteria(options: SuperprojectFilterOptions): ParsedTaskFilterCriteria {
	return {
		statuses: parseListOption(options.status),
		excludedStatuses: parseListOption(options.excludeStatus),
		labels: parseListOption(options.labels),
		types: parseListOption(options.type),
		milestone: cleanTextOption(options.milestone),
		parent: cleanTextOption(options.parent, false),
		search: cleanTextOption(options.search),
		priority: cleanTextOption(options.priority),
		assignee: cleanTextOption(options.assignee),
		unassigned: Boolean(options.unassigned),
		needsFeedback: Boolean(options.needsFeedback),
		ready: Boolean(options.ready),
		state: options.completed ? "completed" : options.archived ? "archived" : "active",
	};
}

function parentMatches(parentTaskId: string | undefined, wantedParent: string): boolean {
	if (!parentTaskId) return false;
	if (taskIdsEqual(parentTaskId, wantedParent)) return true;
	return parentTaskId.trim().toLowerCase() === wantedParent.toLowerCase();
}

function taskMatchesBaseFilters(task: Task & { isReady?: boolean }, filter: ParsedTaskFilterCriteria): boolean {
	if (filter.statuses.length && !matchesCaseInsensitiveList(task.status, filter.statuses)) return false;
	if (filter.excludedStatuses.length && matchesCaseInsensitiveList(task.status, filter.excludedStatuses)) return false;
	if (filter.types.length && !matchesCaseInsensitiveList(task.type, filter.types)) return false;
	if (filter.priority && (task.priority ?? "").toLowerCase() !== filter.priority) return false;
	if (filter.milestone && !(task.milestone ?? "").toLowerCase().includes(filter.milestone)) return false;
	if (filter.parent && !parentMatches(task.parentTaskId, filter.parent)) return false;
	if (filter.needsFeedback && !(task.questions ?? []).some((q) => !q.answer)) return false;
	if (filter.ready && !task.isReady) return false;
	return true;
}

function taskMatchesCriteria(task: Task & { isReady?: boolean }, filter: ParsedTaskFilterCriteria): boolean {
	if (!taskMatchesBaseFilters(task, filter)) return false;
	if (filter.unassigned && (task.assignee?.length ?? 0) > 0) return false;
	if (filter.assignee) {
		const matched = (task.assignee ?? []).some((person) => person.toLowerCase().includes(filter.assignee));
		if (!matched) return false;
	}
	if (filter.labels.length) {
		const lowerLabels = (task.labels ?? []).map((item) => item.toLowerCase());
		if (!filter.labels.every((wanted) => lowerLabels.includes(wanted.toLowerCase()))) return false;
	}
	if (filter.search) {
		const haystack = [
			task.id,
			task.title,
			task.description ?? "",
			task.implementationNotes ?? "",
			...(task.labels ?? []),
		]
			.join(" ")
			.toLowerCase();
		if (!haystack.includes(filter.search)) return false;
	}
	return true;
}

export async function collectSuperprojectTasks(
	superprojectRoot: string,
	options: SuperprojectFilterOptions = {},
	subprojectFilter?: string,
): Promise<ScopedTask[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const criteria = parseFilterCriteria(options);
	const collected = await collectRows<ScopedTask>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const data = await readProjectTaskList(core);
		const tasks =
			criteria.state === "active"
				? data.tasks
				: await loadTaskListItems(core, await core.queryTasks({ state: criteria.state, refreshCrossBranch: false }));
		return tasks
			.filter((task) => taskMatchesCriteria(task, criteria))
			.map((task) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName: scope.name ?? data.config.projectName ?? scope.id,
				root: scope.root,
				statuses: data.config.statuses,
				task,
			}));
	});

	const rawSort = typeof options.sort === "string" ? options.sort.trim().toLowerCase() : "";
	let ordered = collected;
	if (rawSort) {
		const byCompositeKey = new Map(
			collected.map((entry, idx) => [`${idx}:${entry.subproject}:${entry.task.id}`, entry]),
		);
		const tagged = collected.map((entry, idx) => ({
			...entry.task,
			__scopeKey: `${idx}:${entry.subproject}:${entry.task.id}`,
		}));
		const sorted = sortTasks(tagged, rawSort);
		ordered = sorted
			.map((item) => byCompositeKey.get((item as { __scopeKey: string }).__scopeKey))
			.filter((entry): entry is ScopedTask => entry !== undefined);
	}

	const limit = options.limit ? Number.parseInt(String(options.limit), 10) : undefined;
	return limit && Number.isFinite(limit) && limit > 0 ? ordered.slice(0, limit) : ordered;
}

export async function collectSuperprojectSearchHits(
	superprojectRoot: string,
	query: string | undefined,
	options: {
		type?: unknown;
		status?: unknown;
		excludeStatus?: unknown;
		assignee?: unknown;
		labels?: unknown;
		limit?: unknown;
	} = {},
	subprojectFilter?: string,
): Promise<ScopedSearchHit[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const rawTypes = parseListOption(options.type).map((item) => item.toLowerCase());
	const assigneeFilter = parseListOption(options.assignee);
	const labelFilter = parseListOption(options.labels);
	const defaultTypes = assigneeFilter.length
		? ["task"]
		: labelFilter.length
			? ["task", "document"]
			: ["task", "document", "decision"];
	const allowed = new Set(rawTypes.length ? rawTypes : defaultTypes);
	const types = (["task", "document", "decision"] as const).filter((type) => allowed.has(type));
	if (!types.length) return [];
	const filters = {
		status: parseListOption(options.status),
		excludeStatus: parseListOption(options.excludeStatus),
		assignee: assigneeFilter,
		labels: labelFilter,
		labelMatch: "all" as const,
	};
	const collected = await collectRows<ScopedSearchHit>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const config = await core.fs.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		// Only `search --json` prints readiness. The search has already read this project's tasks, archived
		// ones included, so plain rows and the terminal view share these rows without a further read.
		const results = await loadSearchListItems(core, await core.searchRecords({ query, types, filters }));
		return results.map((result) => ({
			subproject: scope.id,
			treePath: scope.treePath,
			projectName,
			root: scope.root,
			docsDir: core.fs.docsDir,
			result,
		}));
	});
	const hits = collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));

	const limit = options.limit ? Number.parseInt(String(options.limit), 10) : undefined;
	return limit && Number.isFinite(limit) && limit > 0 ? hits.slice(0, limit) : hits;
}

export async function collectSuperprojectDrafts(
	superprojectRoot: string,
	sortField = "priority",
	options: { archived?: boolean } = {},
): Promise<ScopedDraft[]> {
	const scopes = await loadReadableScopes(superprojectRoot);
	const collected: ScopedDraft[] = [];
	for (const scope of scopes) {
		try {
			const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
			const config = await core.filesystem.loadConfig({ useCache: false });
			const drafts = options.archived ? await core.filesystem.listArchivedDrafts() : await core.filesystem.listDrafts();
			for (const draft of sortTasks(drafts, sortField, config?.priorities)) {
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName: scope.name ?? config?.projectName ?? scope.id,
					draft,
				});
			}
		} catch {
			// Skip unreadable scopes.
		}
	}
	return collected;
}

export type ResolvedSuperprojectTask =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			core: Core;
			task: Task;
			localTasks: Task[];
	  }
	| { kind: "ambiguous"; subprojects: string[] };

export async function resolveSuperprojectTaskForView(
	superprojectRoot: string,
	taskId: string,
): Promise<ResolvedSuperprojectTask> {
	const scopes = await loadReadableScopes(superprojectRoot, undefined, true);
	const rows = await mapWorkspaceProjects(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const localTasks = await core.queryTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { refreshCrossBranch: false });
		return task ? { scope, core, task, localTasks } : null;
	});
	const matches = rows.filter((row) => row !== null);

	if (matches.length === 0) return { kind: "not-found" };
	if (matches.length > 1) {
		return {
			kind: "ambiguous",
			subprojects: matches.map((item) => item.scope.id),
		};
	}
	const single = matches[0];
	return single ? { kind: "found", ...single } : { kind: "not-found" };
}

function documentMatchesFilter(doc: Document, labels: string[], needle: string): boolean {
	if (labels.length && !matchesLabelFilter(doc.labels, labels, "all")) return false;
	if (!needle) return true;
	const parts = [documentSelector(doc), doc.title, ...(doc.labels ?? []), doc.rawContent ?? ""];
	return parts.some((part) => part.toLowerCase().includes(needle));
}

function decisionMatchesFilter(decision: Decision, statuses: string[], needle: string): boolean {
	if (statuses.length && !matchesCaseInsensitiveList(decision.status, statuses)) return false;
	if (!needle) return true;
	const parts = [
		decision.id,
		decision.title,
		decision.status,
		decision.context,
		decision.decision,
		decision.consequences,
		decision.alternatives ?? "",
		decision.rawContent,
	];
	return parts.some((part) => part.toLowerCase().includes(needle));
}

export async function collectSuperprojectDocuments(
	superprojectRoot: string,
	options: { archived?: boolean; labels?: unknown; search?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDocument[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const labels = parseListOption(options.labels);
	const needle = cleanTextOption(options.search);
	return collectRows<ScopedDocument>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const docs = options.archived ? await core.listArchivedDocuments() : await core.listDocuments();
		const docsDir = options.archived ? core.fs.archiveDocsDir : core.fs.docsDir;
		return docs
			.filter((doc) => documentMatchesFilter(doc, labels, needle))
			.map((document) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				docsDir,
				document,
			}));
	});
}

export async function collectSuperprojectDecisions(
	superprojectRoot: string,
	options: { archived?: boolean; status?: unknown; search?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDecision[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const statuses = parseListOption(options.status);
	const needle = cleanTextOption(options.search);
	return collectRows<ScopedDecision>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const config = await core.fs.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const decisions = options.archived ? await core.listArchivedDecisions() : await core.listDecisions();
		return decisions
			.filter((decision) => decisionMatchesFilter(decision, statuses, needle))
			.map((decision) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				decision,
			}));
	});
}

export async function collectSuperprojectDocumentSearch(
	superprojectRoot: string,
	query: string,
	options: { limit?: number } = {},
	subprojectFilter?: string,
): Promise<ScopedDocumentSearchHit[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const collected = await collectRows<ScopedDocumentSearchHit>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const hits = await core.searchRecords({ query, types: ["document"] });
		return hits
			.filter((hit): hit is DocumentSearchResult => hit.type === "document")
			.map((result) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				docsDir: core.fs.docsDir,
				result,
			}));
	});

	collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));
	return options.limit ? collected.slice(0, options.limit) : collected;
}

export async function collectSuperprojectDecisionSearch(
	superprojectRoot: string,
	query: string,
	options: { limit?: number; status?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDecisionSearchHit[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const statuses = parseListOption(options.status);
	const collected = await collectRows<ScopedDecisionSearchHit>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const hits = await core.searchRecords({ query, types: ["decision"] });
		return hits
			.filter(
				(hit): hit is DecisionSearchResult =>
					hit.type === "decision" && matchesCaseInsensitiveList(hit.decision.status, statuses),
			)
			.map((result) => ({ subproject: scope.id, treePath: scope.treePath, projectName, root: scope.root, result }));
	});

	collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));
	return options.limit ? collected.slice(0, options.limit) : collected;
}

export type ResolvedSuperprojectDocument =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			projectName: string;
			core: Core;
			document: Document;
	  }
	| { kind: "ambiguous"; subprojects: string[] };

export async function resolveSuperprojectDocumentForView(
	superprojectRoot: string,
	docSelector: string,
): Promise<ResolvedSuperprojectDocument> {
	const scopes = await loadReadableScopes(superprojectRoot, undefined, true);
	const rows = await mapWorkspaceProjects(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const document = await core.getDocument(docSelector);
		if (!document) return null;
		const config = await core.fs.loadConfig();
		return { scope, projectName: scope.name ?? config?.projectName ?? scope.id, core, document };
	});
	const matches = rows.filter((row) => row !== null);

	if (matches.length === 0) return { kind: "not-found" };
	if (matches.length > 1) {
		return {
			kind: "ambiguous",
			subprojects: matches.map((item) => item.scope.id),
		};
	}
	const single = matches[0];
	return single ? { kind: "found", ...single } : { kind: "not-found" };
}

export type ResolvedSuperprojectDecision =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			projectName: string;
			core: Core;
			decision: Decision;
	  }
	| { kind: "ambiguous"; subprojects: string[] };

export async function resolveSuperprojectDecisionForView(
	superprojectRoot: string,
	decisionId: string,
): Promise<ResolvedSuperprojectDecision> {
	const scopes = await loadReadableScopes(superprojectRoot, undefined, true);
	const rows = await mapWorkspaceProjects(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: superprojectRoot });
		const decision = await core.getDecisionForView(decisionId);
		if (!decision) return null;
		const config = await core.fs.loadConfig();
		return { scope, projectName: scope.name ?? config?.projectName ?? scope.id, core, decision };
	});
	const matches = rows.filter((row) => row !== null);

	if (matches.length === 0) return { kind: "not-found" };
	if (matches.length > 1) {
		return {
			kind: "ambiguous",
			subprojects: matches.map((item) => item.scope.id),
		};
	}
	const single = matches[0];
	return single ? { kind: "found", ...single } : { kind: "not-found" };
}
