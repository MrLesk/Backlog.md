import { resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type { Decision, DecisionSearchResult, Document, DocumentSearchResult, Task } from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { matchesLabelFilter } from "../utils/label-filter.ts";
import { collectDescendantIds } from "../utils/subproject-tree.ts";
import { taskIdsEqual } from "../utils/task-path.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { Core, RecordRefusedError } from "./backlog.ts";
import { readWorkspaceProjectData } from "./workspace.ts";
import { openWorkspaceRecords } from "./workspace-records.ts";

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
	task: Task & { isReady?: boolean; isBlocked?: boolean };
}

export interface ScopedSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	type: "task" | "document" | "decision";
	id: string;
	title: string;
	status?: string;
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

export async function loadReadableScopes(
	superprojectRoot: string,
	subprojectFilter?: string,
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
		if (entry.error) continue;
		if (allowedIds && !allowedIds.has(entry.id)) continue;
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
	const collected: ScopedTask[] = [];

	for (const scope of scopes) {
		try {
			const scopeCore = new Core(scope.root);
			const data = await readWorkspaceProjectData(scopeCore);
			const candidateTasks =
				criteria.state === "active"
					? data.tasks
					: (await scopeCore.filesystem.listArchivedTasks(criteria.state)).map((task) => ({
							...task,
							source: "archived" as const,
						}));
			for (const task of candidateTasks) {
				if (!taskMatchesCriteria(task, criteria)) continue;
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName: scope.name ?? data.config.projectName ?? scope.id,
					root: scope.root,
					statuses: data.config.statuses,
					task,
				});
			}
		} catch {
			// Skip unreadable scopes during aggregated read.
		}
	}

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

interface ScopeSearchCriteria {
	allowedTypes: ReadonlySet<string>;
	statusFilter: string[];
	excludeStatusFilter: string[];
	assigneeFilter: string[];
	labelFilter: string[];
	needle: string;
}

async function collectScopeSearchHits(
	scope: ReadableSubprojectScope,
	criteria: ScopeSearchCriteria,
): Promise<ScopedSearchHit[]> {
	const hits: ScopedSearchHit[] = [];
	const core = new Core(scope.root);
	const config = await core.filesystem.loadConfig({ useCache: false });
	const projectName = scope.name ?? config?.projectName ?? scope.id;

	if (criteria.allowedTypes.has("task")) {
		const data = await readWorkspaceProjectData(core);
		for (const task of data.tasks) {
			if (criteria.statusFilter.length && !matchesCaseInsensitiveList(task.status, criteria.statusFilter)) continue;
			if (criteria.excludeStatusFilter.length && matchesCaseInsensitiveList(task.status, criteria.excludeStatusFilter))
				continue;
			if (
				criteria.assigneeFilter.length &&
				!(task.assignee ?? []).some((person) => matchesCaseInsensitiveList(person, criteria.assigneeFilter))
			) {
				continue;
			}
			if (criteria.labelFilter.length && !matchesLabelFilter(task.labels, criteria.labelFilter, "all")) continue;
			const text = [task.id, task.title, task.description ?? "", ...(task.labels ?? [])].join(" ").toLowerCase();
			if (!criteria.needle || text.includes(criteria.needle)) {
				hits.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					type: "task",
					id: task.id,
					title: task.title,
					status: task.status,
				});
			}
		}
	}
	if (criteria.allowedTypes.has("document")) {
		const docs: Document[] = await core.filesystem.listDocuments();
		for (const doc of docs) {
			if (criteria.labelFilter.length && !matchesLabelFilter(doc.labels, criteria.labelFilter, "all")) continue;
			const id = documentSelector(doc);
			const text = [id, doc.title, doc.rawContent ?? "", ...(doc.labels ?? [])].join(" ").toLowerCase();
			if (!criteria.needle || text.includes(criteria.needle)) {
				hits.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					type: "document",
					id,
					title: doc.title,
				});
			}
		}
	}
	if (criteria.allowedTypes.has("decision")) {
		const decisions: Decision[] = await core.filesystem.listDecisions();
		for (const dec of decisions) {
			const text = [dec.id, dec.title, dec.context, dec.decision, dec.consequences].join(" ").toLowerCase();
			if (!criteria.needle || text.includes(criteria.needle)) {
				hits.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					type: "decision",
					id: dec.id,
					title: dec.title,
					status: dec.status,
				});
			}
		}
	}
	return hits;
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
	const criteria: ScopeSearchCriteria = {
		allowedTypes: new Set(rawTypes.length ? rawTypes : defaultTypes),
		statusFilter: parseListOption(options.status),
		excludeStatusFilter: parseListOption(options.excludeStatus),
		assigneeFilter,
		labelFilter,
		needle: (query ?? "").trim().toLowerCase(),
	};

	const hits: ScopedSearchHit[] = [];
	for (const scope of scopes) {
		try {
			hits.push(...(await collectScopeSearchHits(scope, criteria)));
		} catch {
			// Skip unreadable scopes during aggregated search.
		}
	}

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
			const core = new Core(scope.root);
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
	const scopes = await loadReadableScopes(superprojectRoot);
	const matches: Array<{ scope: ReadableSubprojectScope; core: Core; task: Task; localTasks: Task[] }> = [];

	for (const scope of scopes) {
		try {
			const core = new Core(scope.root);
			const localTasks = await core.filesystem.listTasks();
			const task = await core.getTaskWithSubtasks(taskId, localTasks, { includeCrossBranch: false });
			if (task) {
				matches.push({ scope, core, task, localTasks });
			}
		} catch {
			// Skip unreadable scopes.
		}
	}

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

async function openScopeCore(scope: ReadableSubprojectScope): Promise<Core> {
	if (scope.id === "." || scope.isSuperproject) {
		return await openWorkspaceRecords(scope.root);
	}
	return new Core(scope.root);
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
	const collected: ScopedDocument[] = [];

	for (const scope of scopes) {
		try {
			const core = await openScopeCore(scope);
			const config = await core.filesystem.loadConfig({ useCache: false });
			const projectName = scope.name ?? config?.projectName ?? scope.id;
			const docs = options.archived ? await core.listArchivedDocuments() : await core.listDocuments();
			const docsDir = options.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
			for (const doc of docs) {
				if (!documentMatchesFilter(doc, labels, needle)) continue;
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					docsDir,
					document: doc,
				});
			}
		} catch {
			// Skip unreadable scopes during aggregated read.
		}
	}
	return collected;
}

export async function collectSuperprojectDecisions(
	superprojectRoot: string,
	options: { archived?: boolean; status?: unknown; search?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDecision[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const statuses = parseListOption(options.status);
	const needle = cleanTextOption(options.search);
	const collected: ScopedDecision[] = [];

	for (const scope of scopes) {
		try {
			const core = await openScopeCore(scope);
			const config = await core.filesystem.loadConfig({ useCache: false });
			const projectName = scope.name ?? config?.projectName ?? scope.id;
			const decisions = options.archived ? await core.listArchivedDecisions() : await core.listDecisions();
			for (const decision of decisions) {
				if (!decisionMatchesFilter(decision, statuses, needle)) continue;
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					decision,
				});
			}
		} catch {
			// Skip unreadable scopes during aggregated read.
		}
	}
	return collected;
}

export async function collectSuperprojectDocumentSearch(
	superprojectRoot: string,
	query: string,
	options: { limit?: number } = {},
	subprojectFilter?: string,
): Promise<ScopedDocumentSearchHit[]> {
	const scopes = await loadReadableScopes(superprojectRoot, subprojectFilter);
	const collected: ScopedDocumentSearchHit[] = [];

	for (const scope of scopes) {
		let cleanup: (() => void) | undefined;
		try {
			const core = await openScopeCore(scope);
			const config = await core.filesystem.loadConfig({ useCache: false });
			const projectName = scope.name ?? config?.projectName ?? scope.id;
			const searchService = await core.getSearchService();
			const contentStore = await core.getContentStore();
			cleanup = () => {
				searchService.dispose();
				contentStore.dispose();
			};
			const hits = searchService
				.search({ query, limit: options.limit, types: ["document"] })
				.filter((hit): hit is DocumentSearchResult => hit.type === "document");
			for (const result of hits) {
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					docsDir: core.filesystem.docsDir,
					result,
				});
			}
		} catch {
			// Skip unreadable scopes during aggregated search.
		} finally {
			cleanup?.();
		}
	}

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
	const collected: ScopedDecisionSearchHit[] = [];

	for (const scope of scopes) {
		let cleanup: (() => void) | undefined;
		try {
			const core = await openScopeCore(scope);
			const config = await core.filesystem.loadConfig({ useCache: false });
			const projectName = scope.name ?? config?.projectName ?? scope.id;
			const searchService = await core.getSearchService();
			const contentStore = await core.getContentStore();
			cleanup = () => {
				searchService.dispose();
				contentStore.dispose();
			};
			const hits = searchService
				.search({ query, types: ["decision"] })
				.filter((hit): hit is DecisionSearchResult => hit.type === "decision");
			for (const result of hits) {
				if (statuses.length && !matchesCaseInsensitiveList(result.decision.status, statuses)) continue;
				collected.push({
					subproject: scope.id,
					treePath: scope.treePath,
					projectName,
					root: scope.root,
					result,
				});
			}
		} catch {
			// Skip unreadable scopes during aggregated search.
		} finally {
			cleanup?.();
		}
	}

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
	const scopes = await loadReadableScopes(superprojectRoot);
	const matches: Array<{
		scope: ReadableSubprojectScope;
		projectName: string;
		core: Core;
		document: Document;
	}> = [];

	for (const scope of scopes) {
		try {
			const core = await openScopeCore(scope);
			const document = await core.getDocument(docSelector);
			if (document) {
				const config = await core.filesystem.loadConfig({ useCache: false });
				const projectName = scope.name ?? config?.projectName ?? scope.id;
				matches.push({ scope, projectName, core, document });
			}
		} catch (error) {
			if (error instanceof RecordRefusedError || isAmbiguousIdError(error)) {
				throw error;
			}
		}
	}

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
	const scopes = await loadReadableScopes(superprojectRoot);
	const matches: Array<{
		scope: ReadableSubprojectScope;
		projectName: string;
		core: Core;
		decision: Decision;
	}> = [];

	for (const scope of scopes) {
		try {
			const core = await openScopeCore(scope);
			const decision = await core.getDecisionForView(decisionId);
			if (decision) {
				const config = await core.filesystem.loadConfig({ useCache: false });
				const projectName = scope.name ?? config?.projectName ?? scope.id;
				matches.push({ scope, projectName, core, decision });
			}
		} catch (error) {
			if (error instanceof RecordRefusedError || isAmbiguousIdError(error)) {
				throw error;
			}
		}
	}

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
