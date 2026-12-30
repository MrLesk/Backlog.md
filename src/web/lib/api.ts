import { DEFAULT_DECISION_STATUSES } from "../../constants/index.ts";
import type { DuplicateRepairPlan, DuplicateRepairResult } from "../../core/duplicate-task-repair.ts";
import type { ArchivedMilestoneRow, MilestoneRow } from "../../core/milestone-progress.ts";
import {
	type DemotionFailureCause,
	type MutationProgressState,
	type MutationStateKey,
	readMutationDemotionCause,
	readMutationState,
} from "../../core/mutation-state.ts";
import {
	buildDecisionLineage,
	resolveDecisionCapabilities,
	resolveDocumentCapabilities,
} from "../../core/record-lifecycle.ts";
import { configuredWorkflowStatuses, parseSearchTypes, searchQueryForBrowser } from "../../core/search-filters.ts";
import { SearchIndex } from "../../core/search-service.ts";
import {
	computeBrowserSnapshotStatistics,
	type StatisticsSnapshot,
	type TaskStatistics,
} from "../../core/statistics.ts";
import {
	resolveTaskDecisionLinks,
	type TaskCorpus,
	type TaskDetail,
	toTaskDetail,
	withReadiness,
} from "../../core/task-detail.ts";
import type { TaskReference } from "../../core/task-references.ts";
import type { WorkspaceProjectCounts, WorkspaceProjectData } from "../../core/workspace.ts";
import type { TaskMarkdownCheckboxField } from "../../markdown/task-list.ts";
import type { GromaInstallResponse, GromaStatusResponse } from "../../types/groma.ts";
import type {
	BacklogConfig,
	Decision,
	DecisionCapabilities,
	DecisionCreateInput,
	DecisionLineage,
	DecisionSupersedeResult,
	DecisionSupersedeTarget,
	DecisionUpdateInput,
	Document,
	DocumentAdoptInput,
	DocumentCapabilities,
	DocumentCreateInput,
	DocumentSelectorKind,
	DocumentUpdateInput,
	ManagedDocument,
	Milestone,
	RecordBacklinks,
	SavedAsset,
	SearchPriorityFilter,
	SearchResult,
	SearchResultType,
	Task,
	TaskCreateInput,
	TaskRecordState,
	TaskStatus,
	TaskUpdateInput,
} from "../../types/index.ts";
import { findDecisionById } from "../../utils/decision-id.ts";
import { findDocumentBySelector } from "../../utils/document-id.ts";
import { isAmbiguousIdError, RecordRefusedError } from "../../utils/entity-id.ts";
import { resolveTaskById } from "../../utils/task-id.ts";
import type { VacatedIdCleanupReport } from "../../utils/task-links.ts";
import { type BrowserSnapshot, browserSnapshot } from "./browser-snapshot.ts";
import { projectPageBase } from "./workspace.ts";

const API_BASE = "/api";

export type BrowserTaskDetail = Omit<TaskDetail, "revision"> & {
	/** Absent on a published site, where nobody can edit. */
	revision?: string;
	recordState?: TaskRecordState;
	resolvedReferences?: TaskReference[];
	linkChanges?: VacatedIdCleanupReport;
};

function documentEndpoint(selector: string, kind: DocumentSelectorKind, action = ""): string {
	if (kind === "file") {
		return `${API_BASE}/document-files${action}?${new URLSearchParams({ path: selector })}`;
	}
	return `${API_BASE}/docs/${encodeURIComponent(selector)}${action}`;
}

export interface ReorderTaskPayload {
	taskId: string;
	targetStatus: string;
	force?: boolean;
	orderedTaskIds: string[];
	targetMilestone?: string | null;
}

export interface MoveTasksPayload {
	taskIds: string[];
	targetStatus: string;
	force?: boolean;
	targetMilestone?: string | null;
}

export interface MoveTasksResult {
	success: boolean;
	tasks: Task[];
	changedTasks: Task[];
	failures: Array<{ taskId: string; reason: string }>;
}

/**
 * Read the marker the server forwards when a mutation failed after the record had already moved.
 * The view converges on what happened instead of offering a retry of a move that already ran.
 */
function isServerFailureError(error: unknown): error is ApiError {
	return error instanceof ApiError && error.status !== undefined && error.status >= 500;
}

export function readMovedFailureState(error: unknown, key: MutationStateKey): MutationProgressState | null {
	if (!isServerFailureError(error)) return null;
	return readMutationState(error, key) ?? null;
}

export function readDemotionFailureCause(error: unknown): DemotionFailureCause | null {
	if (!isServerFailureError(error)) return null;
	return readMutationDemotionCause(error) ?? null;
}

/** Links changed by a move or deletion, including any records that could not be updated. */
export interface RecordVacancyResponse extends VacatedIdCleanupReport {
	success: boolean;
}

/** A deleted milestone. The report names the tasks and drafts that lost it and those that keep it. */
export interface MilestoneDeleteResponse extends VacatedIdCleanupReport {
	success: boolean;
	milestone?: Milestone | null;
	message?: string;
}

export type TaskUpdateRequest = Omit<Partial<Task>, "milestone" | "dueDate"> &
	Pick<TaskUpdateInput, "askQuestion" | "answerQuestion" | "takeOver" | "force" | "workspaceMove"> & {
		expectedRevision?: string;
		milestone?: string | null;
		dueDate?: string | null;
		commentsAppend?: string[];
		author?: string;
	};

export interface InitializationStatus {
	defaultProjectName: string;
	initialized: boolean;
	projectPath: string;
	backlogDirectory?: string | null;
	backlogDirectorySource?: "backlog" | ".backlog" | "custom" | null;
	configLocation?: "folder" | "root" | null;
	rootConfigPath?: string | null;
}

// Enhanced error types for better error handling
export class ApiError extends Error {
	constructor(
		message: string,
		public status?: number,
		public code?: string,
		public data?: unknown,
	) {
		super(message);
		this.name = "ApiError";
	}

	static fromResponse(response: Response, data?: unknown): ApiError {
		const errorMessage =
			typeof data === "object" && data !== null && "error" in data ? (data as { error?: unknown }).error : undefined;
		const message =
			typeof errorMessage === "string" && errorMessage.trim().length > 0
				? errorMessage
				: `HTTP ${response.status}: ${response.statusText}`;
		return new ApiError(message, response.status, response.statusText, data);
	}
}

/** A 409 answer can name its reason in `code`. */
function hasConflictCode(error: unknown, code: string): boolean {
	return (
		error instanceof ApiError &&
		error.status === 409 &&
		!!error.data &&
		typeof error.data === "object" &&
		"code" in error.data &&
		error.data.code === code
	);
}

export function isCompletionConflict(error: unknown): boolean {
	return hasConflictCode(error, "UNCHECKED_CRITERIA");
}

/** The server refused to save a record because it has changed since the page read it. */
export function isRecordChangedError(error: unknown): boolean {
	return hasConflictCode(error, "RECORD_CHANGED");
}

export class NetworkError extends Error {
	constructor(message = "Network request failed") {
		super(message);
		this.name = "NetworkError";
	}
}

/** Builds an ApiError that keeps the server's message when the response body carries one. */
async function toApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
	const data = await response.json().catch(() => undefined);
	const serverMessage = typeof data === "object" && data !== null ? (data as { error?: unknown }).error : undefined;
	const message =
		typeof serverMessage === "string" && serverMessage.trim().length > 0 ? serverMessage : fallbackMessage;
	return new ApiError(message, response.status, response.statusText, data);
}

/** Reading a document or decision answers 409 only when an ID matches more than one file. */
export function isAmbiguousIdConflict(error: unknown): error is ApiError {
	return error instanceof ApiError && error.status === 409;
}

function requirePublishedRecord<T>(find: () => T | null, label: string): T {
	let record: T | null;
	try {
		record = find();
	} catch (error) {
		if (isAmbiguousIdError(error)) throw new ApiError(error.message, 409);
		throw error;
	}
	if (record === null) throw new ApiError(`${label} not found`, 404);
	return record;
}

export interface BrowserSearchOptions {
	includeReadiness?: boolean;
	query?: string;
	types?: SearchResultType[];
	status?: string | string[];
	excludeStatus?: string | string[];
	priority?: SearchPriorityFilter | SearchPriorityFilter[];
	assignee?: string | string[];
	labels?: string[];
	modifiedFiles?: string[];
	limit?: number;
}

/** What fetchStatistics returns: the full 2.0 StatisticsSnapshot (with legacy 1.x fields kept coherent). */
export type BrowserStatistics = Partial<Omit<StatisticsSnapshot, keyof TaskStatistics>> &
	Omit<TaskStatistics, "statusCounts" | "priorityCounts"> & {
		statusCounts: Record<string, number>;
		priorityCounts: Record<string, number>;
	};

function searchValues(values: string | string[] = []): string[] {
	return Array.isArray(values) ? values : [values];
}

function trimmedSearchValues(values?: string | string[]): string[] {
	return searchValues(values)
		.map((value) => value.trim())
		.filter(Boolean);
}

function appendSearchValues(params: URLSearchParams, name: string, values: string[]): void {
	for (const value of values) {
		params.append(name, value);
	}
}

function publishedStatuses(config: BacklogConfig): string[] {
	return configuredWorkflowStatuses(config);
}

function publishedDecisionStatuses(config: BacklogConfig): string[] {
	return config.decisionStatuses?.length ? config.decisionStatuses : [...DEFAULT_DECISION_STATUSES];
}

export interface ProjectRecordScope {
	id: string;
	treePath: string;
	projectName: string;
}

export type DocumentWithDetail = Document & {
	capabilities?: DocumentCapabilities;
	referencedBy?: RecordBacklinks;
	projectScope?: ProjectRecordScope;
};

export type DecisionWithDetail = Decision & {
	capabilities?: DecisionCapabilities;
	lineage?: DecisionLineage;
	referencedBy?: RecordBacklinks;
	projectScope?: ProjectRecordScope;
};

export interface WorkspaceRecordIndex {
	docs: DocumentWithDetail[];
	decisions: DecisionWithDetail[];
	statuses: string[];
}

interface RequestConfig {
	workspaceRecords?: boolean;
	projectId?: string;
	retries?: number;
	timeout?: number;
	Headers?: Record<string, string>;
}

// Default configuration
const DEFAULT_CONFIG: RequestConfig = {
	retries: 3,
	timeout: 10000,
};

/** Both task-list readiness and the detail graph use exactly the records the publisher shared. */
function publishedTaskCorpus(snapshot: BrowserSnapshot): TaskCorpus {
	return {
		tasks: snapshot.tasks ?? [],
		archivedTasks: snapshot.archivedDependencyStatuses ?? [],
		statuses: snapshot.config.statuses,
	};
}

function toPublishedTaskDetail(task: Task, corpus: TaskCorpus, snapshot: BrowserSnapshot): BrowserTaskDetail {
	const detail = toTaskDetail(task, corpus, { readOnly: true, milestones: snapshot.milestones });
	const links =
		snapshot.taskLinks?.[task.id] ?? resolveTaskDecisionLinks(task, detail.capabilities, snapshot.decisions ?? [], []);
	return { ...detail, ...links };
}

function resolveRouteBase(config: RequestConfig): string {
	if (config.projectId) return projectPageBase(config.projectId);
	if (config.workspaceRecords) return "/workspace";
	return "";
}

export class ApiClient {
	private readonly config: RequestConfig;
	private readonly routeBase: string;
	private readonly snapshotSearch?: SearchIndex;

	constructor(
		config: RequestConfig = {},
		private readonly snapshot?: BrowserSnapshot,
	) {
		this.config = { ...DEFAULT_CONFIG, ...config };
		this.routeBase = resolveRouteBase(config);
		if (snapshot) {
			const corpus = publishedTaskCorpus(snapshot);
			this.snapshotSearch = new SearchIndex({
				tasks: withReadiness(corpus.tasks, corpus),
				documents: snapshot.docs ?? [],
				decisions: snapshot.decisions ?? [],
			});
		}
	}

	private async fetchLive(url: string, options?: RequestInit): Promise<Response> {
		if (this.snapshot) throw new ApiError("This operation is unavailable in a static export.", 405);
		return fetch(this.routeBase + url, options);
	}

	// Enhanced fetch with retry logic and better error handling
	private async fetchWithRetry(url: string, options: RequestInit = {}, retriesOverride?: number): Promise<Response> {
		const { retries: configuredRetries = 3, timeout = 10000 } = this.config;
		const retries = retriesOverride ?? configuredRetries;
		let lastError: Error | undefined;

		for (let attempt = 0; attempt <= retries; attempt++) {
			try {
				// Add timeout to the request
				const controller = new AbortController();
				const timeoutId = setTimeout(() => controller.abort(), timeout);

				const response = await this.fetchLive(url, {
					...options,
					signal: controller.signal,
					headers: {
						"Content-Type": "application/json",
						...options.headers,
					},
				}).finally(() => clearTimeout(timeoutId));

				if (!response.ok) {
					let errorData: unknown = null;
					try {
						errorData = await response.json();
					} catch {
						// Ignore JSON parse errors for error data
					}
					throw ApiError.fromResponse(response, errorData);
				}

				return response;
			} catch (error) {
				lastError = error as Error;

				// Don't retry on client errors (4xx) or specific cases
				if (error instanceof ApiError && error.status && error.status >= 400 && error.status < 500) {
					throw error;
				}

				// For network errors or server errors, retry with exponential backoff
				if (attempt < retries) {
					const delay = Math.min(1000 * 2 ** attempt, 10000);
					await new Promise((resolve) => setTimeout(resolve, delay));
				}
			}
		}

		// If we get here, every attempt failed. The message counts the attempts only when there were several.
		if (lastError instanceof ApiError) {
			throw lastError;
		}
		const attempts = retries > 0 ? ` after ${retries + 1} attempts` : "";
		throw new NetworkError(`Request failed${attempts}: ${lastError?.message}`);
	}

	private async fetchWithoutRetry(url: string, options: RequestInit = {}): Promise<Response> {
		return await this.fetchWithRetry(url, options, 0);
	}

	// Helper method for JSON responses
	private async fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
		const response = await this.fetchWithRetry(url, options);
		return response.json();
	}
	async fetchTasks(options?: {
		search?: string;
		status?: string;
		excludeStatus?: string | string[];
		assignee?: string;
		parent?: string;
		priority?: SearchPriorityFilter;
		labels?: string[];
		state?: TaskRecordState;
		crossBranch?: boolean;
	}): Promise<Task[]> {
		const params = new URLSearchParams();
		if (options?.search) params.set("search", options.search);
		if (options?.state && options.state !== "active") params.append("state", options.state);
		if (options?.status) params.append("status", options.status);
		if (options?.excludeStatus) {
			const statuses = Array.isArray(options.excludeStatus) ? options.excludeStatus : [options.excludeStatus];
			for (const status of statuses) {
				if (status && status.trim().length > 0) {
					params.append("excludeStatus", status.trim());
				}
			}
		}
		if (options?.assignee) params.append("assignee", options.assignee);
		if (options?.parent) params.append("parent", options.parent);
		if (options?.priority) params.append("priority", options.priority);
		if (options?.labels) {
			for (const label of options.labels) {
				if (label && label.trim().length > 0) {
					params.append("label", label.trim());
				}
			}
		}
		// Default to true for cross-branch loading to match TUI behavior
		if (options?.crossBranch !== false) params.append("crossBranch", "true");

		return this.fetchJson<Task[]>(`${API_BASE}/tasks${params.size ? `?${params}` : ""}`);
	}

	async search({
		query,
		types,
		limit,
		includeReadiness,
		...filters
	}: BrowserSearchOptions = {}): Promise<SearchResult[]> {
		if (this.snapshot && this.snapshotSearch) {
			const options = { ...filters, limit, type: types, modifiedFile: filters.modifiedFiles };
			try {
				const parsed = searchQueryForBrowser(options, this.snapshot.config, parseSearchTypes(options));
				return this.snapshotSearch.search({ query, ...parsed });
			} catch (error) {
				if (error instanceof RecordRefusedError) throw new ApiError(error.message, 400);
				throw error;
			}
		}

		const params = new URLSearchParams();
		if (includeReadiness) params.set("includeReadiness", "true");
		if (query) params.set("query", query);
		appendSearchValues(params, "type", types ?? []);
		appendSearchValues(params, "status", searchValues(filters.status));
		appendSearchValues(params, "excludeStatus", trimmedSearchValues(filters.excludeStatus));
		appendSearchValues(params, "priority", searchValues(filters.priority));
		appendSearchValues(params, "assignee", trimmedSearchValues(filters.assignee));
		appendSearchValues(params, "label", trimmedSearchValues(filters.labels));
		appendSearchValues(params, "modifiedFile", trimmedSearchValues(filters.modifiedFiles));
		if (limit !== undefined) params.set("limit", String(limit));

		return this.fetchJson<SearchResult[]>(`${API_BASE}/search${params.size ? `?${params}` : ""}`);
	}

	/** Reads one task through the detail path, so the response already carries its dependency graph. */
	async fetchTask(id: string): Promise<BrowserTaskDetail> {
		if (this.snapshot) {
			const corpus = publishedTaskCorpus(this.snapshot);
			const result = resolveTaskById(corpus.tasks, id);
			switch (result.status) {
				case "found":
					return toPublishedTaskDetail(result.task, corpus, this.snapshot);
				case "invalid":
					throw new ApiError(`Invalid task ID: ${id}`, 400);
				case "ambiguous":
					throw new ApiError(`Task ID ${id} is ambiguous.`, 409);
				case "not-found":
					throw new ApiError(`Task ${id} not found`, 404);
			}
		}
		return this.fetchJson<BrowserTaskDetail>(`${API_BASE}/task/${encodeURIComponent(id)}`);
	}

	async createTask(task: Omit<Task, "id" | "createdDate"> & Pick<TaskCreateInput, "force">): Promise<Task> {
		return this.fetchJson<Task>(`${API_BASE}/tasks`, {
			method: "POST",
			body: JSON.stringify(task),
		});
	}

	/** Answers with the saved task as `fetchTask` reads it, so the fields derived from it stay in place. */
	async updateTask(id: string, updates: TaskUpdateRequest): Promise<BrowserTaskDetail> {
		const url = `${API_BASE}/tasks/${encodeURIComponent(id)}`;
		const request = { method: "PUT", body: JSON.stringify(updates) };
		// A lost response can follow a successful write. Repeating an ask would create a second question.
		if (updates.askQuestion || updates.answerQuestion || updates.assignee)
			return (await this.fetchWithoutRetry(url, request)).json();
		return this.fetchJson<BrowserTaskDetail>(url, request);
	}

	async toggleTaskCheckbox(
		id: string,
		payload: { field: TaskMarkdownCheckboxField; index: number; checked: boolean; expectedRevision?: string },
	): Promise<BrowserTaskDetail> {
		return this.fetchJson<BrowserTaskDetail>(`${API_BASE}/tasks/${encodeURIComponent(id)}/toggle-checkbox`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
	}

	async reorderTask(payload: ReorderTaskPayload): Promise<{ success: boolean; task: Task; changedTasks: Task[] }> {
		return this.fetchJson<{ success: boolean; task: Task; changedTasks: Task[] }>(`${API_BASE}/tasks/reorder`, {
			method: "POST",
			body: JSON.stringify(payload),
		});
	}

	async moveTasks(payload: MoveTasksPayload): Promise<MoveTasksResult> {
		return this.fetchJson<MoveTasksResult>(`${API_BASE}/tasks/move`, {
			method: "POST",
			body: JSON.stringify(payload),
		});
	}

	// Not retried, for the same reason demote is not: the second attempt would target a task the
	// first attempt already archived, and its "not found" would replace the real outcome.
	async archiveTask(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/archive`, {
			method: "POST",
		});
	}

	async restoreTask(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/restore`, {
			method: "POST",
		});
	}

	async deleteTask(id: string, options?: { force?: boolean }): Promise<RecordVacancyResponse> {
		const query = options?.force ? "?force=true" : "";
		const response = await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/delete${query}`, {
			method: "POST",
		});
		return response.json();
	}

	async demoteTask(id: string): Promise<RecordVacancyResponse> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/demote`, {
			method: "POST",
		});
		return response.json();
	}

	async fetchDrafts(options?: { archived?: boolean }): Promise<Task[]> {
		const query = options?.archived ? "?archived=true" : "";
		const response = await this.fetchLive(`${API_BASE}/drafts${query}`);
		if (!response.ok) throw new Error(`Failed to load drafts: ${response.statusText}`);
		return response.json();
	}

	async promoteDraft(id: string, force = false): Promise<RecordVacancyResponse> {
		const query = force ? "?force=true" : "";
		const response = await this.fetchLive(`${API_BASE}/drafts/${encodeURIComponent(id)}/promote${query}`, {
			method: "POST",
		});
		if (!response.ok) {
			const data = await response.json().catch(() => undefined);
			throw new ApiError(`Failed to promote draft: ${response.statusText}`, response.status, response.statusText, data);
		}
		return response.json();
	}

	async restoreDraft(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/drafts/${encodeURIComponent(id)}/restore`, {
			method: "POST",
		});
	}

	async deleteDraft(id: string): Promise<RecordVacancyResponse> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/drafts/${encodeURIComponent(id)}/delete`, {
			method: "POST",
		});
		return response.json();
	}

	async getCleanupPreview(age: number): Promise<{
		count: number;
		tasks: Array<{ id: string; title: string; updatedDate?: string; createdDate: string }>;
	}> {
		return this.fetchJson<{
			count: number;
			tasks: Array<{ id: string; title: string; updatedDate?: string; createdDate: string }>;
		}>(`${API_BASE}/tasks/cleanup?age=${age}`);
	}

	/**
	 * Archive the tasks a cleanup preview showed, and only those. The server skips a task that has left
	 * the board or the final status since the preview.
	 */
	async executeCleanup(
		taskIds: string[],
	): Promise<{ success: boolean; movedCount: number; totalCount: number; message: string; failedTasks?: string[] }> {
		return this.fetchJson<{
			success: boolean;
			movedCount: number;
			totalCount: number;
			message: string;
			failedTasks?: string[];
		}>(`${API_BASE}/tasks/cleanup/execute`, {
			method: "POST",
			body: JSON.stringify({ taskIds }),
		});
	}

	async updateTaskStatus(id: string, status: TaskStatus): Promise<Task> {
		return this.updateTask(id, { status });
	}

	async fetchDuplicateTaskRepairPlan(): Promise<DuplicateRepairPlan> {
		return await this.fetchJson<DuplicateRepairPlan>(`${API_BASE}/tasks/duplicates`);
	}

	async repairDuplicateTaskIds(fingerprint: string): Promise<DuplicateRepairResult> {
		return await this.fetchJson<DuplicateRepairResult>(`${API_BASE}/tasks/duplicates`, {
			method: "POST",
			body: JSON.stringify({ fingerprint }),
		});
	}

	async fetchStatuses(): Promise<string[]> {
		if (this.snapshot) return publishedStatuses(this.snapshot.config);
		const response = await this.fetchLive(`${API_BASE}/statuses`);
		if (!response.ok) {
			throw new Error("Failed to fetch statuses");
		}
		return response.json();
	}

	async fetchConfig(): Promise<BacklogConfig> {
		if (this.snapshot) return this.snapshot.config;
		const response = await this.fetchLive(`${API_BASE}/config`);
		if (!response.ok) {
			throw new Error("Failed to fetch config");
		}
		return response.json();
	}

	async updateConfig(config: BacklogConfig): Promise<BacklogConfig> {
		const response = await this.fetchLive(`${API_BASE}/config`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(config),
		});
		if (!response.ok) {
			throw new Error("Failed to update config");
		}
		return response.json();
	}

	async fetchDocs(options?: { archived?: boolean }): Promise<DocumentWithDetail[]> {
		if (this.snapshot) {
			return options?.archived ? [] : (this.snapshot.docs ?? []);
		}
		const query = options?.archived ? "?archived=true" : "";
		const response = await this.fetchLive(`${API_BASE}/docs${query}`);
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch documents");
		}
		return response.json();
	}

	async fetchDoc(selector: string, kind: DocumentSelectorKind = "managed"): Promise<DocumentWithDetail> {
		if (this.snapshot) {
			const docs = this.snapshot.docs ?? [];
			const doc = requirePublishedRecord(
				() => findDocumentBySelector(docs, selector, (item) => item.path ?? item.title, kind),
				"Document",
			);
			return {
				...doc,
				capabilities: resolveDocumentCapabilities(doc, true),
			};
		}
		const response = await this.fetchLive(documentEndpoint(selector, kind));
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch document");
		}
		return response.json();
	}

	async adoptDocumentFile(path: string, input: DocumentAdoptInput = {}): Promise<ManagedDocument> {
		const response = await this.fetchWithoutRetry(documentEndpoint(path, "file", "/adopt"), {
			method: "POST",
			body: JSON.stringify(input),
		});
		return response.json();
	}

	async updateDoc(
		selector: string,
		changes: Omit<DocumentUpdateInput, "id" | "selectorKind">,
		kind: DocumentSelectorKind = "managed",
	): Promise<Document> {
		const response = await this.fetchLive(documentEndpoint(selector, kind), {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(changes),
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to update document");
		}
		return response.json();
	}

	async toggleDocCheckbox(
		selector: string,
		payload: { index: number; checked: boolean; expectedRevision?: string },
		kind: DocumentSelectorKind = "managed",
	): Promise<Document> {
		const response = await this.fetchLive(documentEndpoint(selector, kind, "/toggle-checkbox"), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to update checkbox");
		}
		return response.json();
	}

	async createDoc(input: DocumentCreateInput): Promise<Document> {
		const response = await this.fetchLive(`${API_BASE}/docs`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to create document");
		}
		return response.json();
	}

	// Archive is not retried, for the reason task archive is not: the second attempt would target a
	// record the first attempt already archived, and its refusal would replace the real outcome.
	async archiveDoc(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/archive`, { method: "POST" });
	}

	async restoreDoc(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/restore`, { method: "POST" });
	}

	async deleteDoc(id: string): Promise<RecordVacancyResponse> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/delete`, {
			method: "POST",
		});
		return response.json();
	}

	async moveDocumentToWorkspace(id: string): Promise<ManagedDocument> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/move-to-workspace`, {
			method: "POST",
		});
		return response.json();
	}

	async demoteWorkspaceDocument(
		id: string,
		projectId?: string,
	): Promise<{ document: ManagedDocument; projectId: string }> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/demote`, {
			method: "POST",
			body: JSON.stringify(projectId ? { projectId } : {}),
		});
		return response.json();
	}

	async archiveDecision(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/archive`, { method: "POST" });
	}

	async restoreDecision(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/restore`, { method: "POST" });
	}

	async deleteDecision(id: string): Promise<RecordVacancyResponse> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/delete`, {
			method: "POST",
		});
		return response.json();
	}

	async uploadAsset(file: File | Blob, filename?: string): Promise<SavedAsset> {
		const form = new FormData();
		const resolvedName = filename ?? ("name" in file && typeof file.name === "string" ? file.name : "asset");
		form.append("file", file, resolvedName);
		form.append("filename", resolvedName);
		const response = await this.fetchLive(`${API_BASE}/assets`, {
			method: "POST",
			body: form,
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to upload asset");
		}
		return response.json();
	}

	/**
	 * The text of a file of the project, by its path from the project root, for the file viewer. A file the viewer does
	 * not show (outside the project, missing, binary, too large) rejects with the server's message.
	 */
	async fetchProjectFile(path: string): Promise<{ path: string; content: string }> {
		return this.fetchJson<{ path: string; content: string }>(
			`${API_BASE}/project-file?path=${encodeURIComponent(path)}`,
		);
	}

	// Opening a file in the editor is never retried: a second attempt would start a second editor. When the editor
	// cannot be started, the ApiError carries the server's reason and, in its data, the path to copy.
	async openProjectFileInEditor(path: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/project-file/open-in-editor`, {
			method: "POST",
			body: JSON.stringify({ path }),
		});
	}

	async openDocumentInEditor(selector: string, kind: DocumentSelectorKind = "managed"): Promise<void> {
		await this.fetchWithoutRetry(documentEndpoint(selector, kind, "/open-in-editor"), { method: "POST" });
	}

	async openDecisionInEditor(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/open-in-editor`, {
			method: "POST",
		});
	}

	async fetchDecisions(options?: { archived?: boolean }): Promise<DecisionWithDetail[]> {
		if (this.snapshot) {
			return options?.archived ? [] : (this.snapshot.decisions ?? []);
		}
		const query = options?.archived ? "?archived=true" : "";
		const response = await this.fetchLive(`${API_BASE}/decisions${query}`);
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch decisions");
		}
		return response.json();
	}

	async fetchDecision(id: string): Promise<DecisionWithDetail> {
		if (this.snapshot) {
			const decisions = this.snapshot.decisions ?? [];
			const decision = requirePublishedRecord(
				() => findDecisionById(decisions, id, (item) => item.path ?? item.title),
				"Decision",
			);
			return {
				...decision,
				capabilities: resolveDecisionCapabilities(decision, publishedDecisionStatuses(this.snapshot.config), true),
				lineage: buildDecisionLineage(decision, decisions),
			};
		}
		const response = await this.fetchLive(`${API_BASE}/decisions/${encodeURIComponent(id)}`);
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch decision");
		}
		return response.json();
	}

	async acceptDecision(id: string): Promise<Decision> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/accept`, {
			method: "POST",
		});
		return response.json();
	}

	async rejectDecision(id: string): Promise<Decision> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/reject`, {
			method: "POST",
		});
		return response.json();
	}

	async supersedeDecision(id: string, target: DecisionSupersedeTarget): Promise<DecisionSupersedeResult> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/supersede`, {
			method: "POST",
			body: JSON.stringify(target),
		});
		return response.json();
	}

	async updateDecision(id: string, input: DecisionUpdateInput): Promise<void> {
		const response = await this.fetchLive(`${API_BASE}/decisions/${encodeURIComponent(id)}`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(input),
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to update decision");
		}
	}

	async fetchWorkspaceRecordIndex(options?: {
		archived?: boolean;
		scope?: "own" | "all";
	}): Promise<WorkspaceRecordIndex> {
		const params = new URLSearchParams();
		if (options?.archived) params.set("archived", "true");
		if (options?.scope) params.set("scope", options.scope);
		return this.fetchJson<WorkspaceRecordIndex>(`${API_BASE}/record-index${params.size ? `?${params}` : ""}`);
	}

	async moveDecisionToWorkspace(id: string): Promise<Decision> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/move-to-workspace`, {
			method: "POST",
		});
		return response.json();
	}

	async demoteWorkspaceDecision(id: string, projectId?: string): Promise<{ decision: Decision; projectId: string }> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/demote`, {
			method: "POST",
			body: JSON.stringify(projectId ? { projectId } : {}),
		});
		return response.json();
	}

	async getDecisionStatuses(): Promise<string[]> {
		if (this.snapshot) return publishedDecisionStatuses(this.snapshot.config);
		return this.fetchJson<string[]>(`${API_BASE}/decision-statuses`);
	}

	async promoteTaskAnswer(
		id: string,
		question: number,
		edits: { title: string; decision: string; answer: number },
	): Promise<Decision> {
		const response = await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/promote-answer`, {
			method: "POST",
			body: JSON.stringify({ index: question, ...edits }),
		});
		return response.json();
	}

	async createDecision(input: DecisionCreateInput): Promise<Decision> {
		const response = await this.fetchLive(`${API_BASE}/decisions`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(input),
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to create decision");
		}
		return response.json();
	}

	async fetchMilestones(): Promise<Milestone[]> {
		if (this.snapshot) return this.snapshot.milestones ?? [];
		const response = await this.fetchLive(`${API_BASE}/milestones`);
		if (!response.ok) {
			throw new Error("Failed to fetch milestones");
		}
		return response.json();
	}

	async fetchArchivedMilestones(): Promise<Milestone[]> {
		if (this.snapshot) return [];
		const response = await this.fetchLive(`${API_BASE}/milestones/archived`);
		if (!response.ok) {
			throw new Error("Failed to fetch archived milestones");
		}
		return response.json();
	}

	/** `linkedProjects` are the choices of the field "Projects", see `projectField` (workspace-milestones.ts). */
	async createMilestone(
		title: string,
		description?: string,
		dueDate?: string,
		linkedProjects?: string[],
	): Promise<Milestone> {
		const response = await this.fetchLive(`${API_BASE}/milestones`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ title, description, dueDate, linkedProjects }),
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to create milestone");
		}
		return response.json();
	}

	/** Without `linkedProjects`, the milestone keeps its links. */
	async updateMilestone(
		id: string,
		title: string,
		dueDate?: string | null,
		linkedProjects?: string[],
	): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		const response = await this.fetchLive(`${API_BASE}/milestones/${encodeURIComponent(id)}`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ title, dueDate, linkedProjects }),
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to update milestone");
		}
		return response.json();
	}

	async removeMilestone(
		id: string,
		options: { taskHandling?: "clear" | "keep" | "reassign"; reassignTo?: string } = {},
	): Promise<{ success: boolean; message?: string }> {
		const response = await this.fetchLive(`${API_BASE}/milestones/${encodeURIComponent(id)}`, {
			method: "DELETE",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(options),
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to remove milestone");
		}
		return response.json();
	}

	async archiveMilestone(id: string): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		const response = await this.fetchLive(`${API_BASE}/milestones/${encodeURIComponent(id)}/archive`, {
			method: "POST",
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to archive milestone");
		}
		return response.json();
	}

	async restoreMilestone(id: string): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		const response = await this.fetchLive(`${API_BASE}/milestones/${encodeURIComponent(id)}/restore`, {
			method: "POST",
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to restore milestone");
		}
		return response.json();
	}

	async deleteMilestone(id: string): Promise<MilestoneDeleteResponse> {
		const response = await this.fetchLive(`${API_BASE}/milestones/${encodeURIComponent(id)}/delete`, {
			method: "POST",
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || "Failed to delete milestone");
		}
		return response.json();
	}

	async fetchStatistics(windowDays?: number | "all" | null): Promise<BrowserStatistics> {
		const normalizedDays = typeof windowDays === "number" && windowDays > 0 ? Math.floor(windowDays) : null;
		if (this.snapshot) {
			const {
				config,
				tasks = [],
				archivedDependencyStatuses = [],
				milestones = [],
				docs = [],
				decisions = [],
			} = this.snapshot;
			return computeBrowserSnapshotStatistics({
				config: { ...config, statuses: publishedStatuses(config) },
				tasks,
				archivedDependencyStatuses,
				milestones,
				docs,
				decisions,
				windowDays: normalizedDays,
			});
		}
		const query =
			normalizedDays !== null
				? `?days=${encodeURIComponent(String(normalizedDays))}`
				: windowDays === "all"
					? "?days=all"
					: "";
		return this.fetchJson<BrowserStatistics>(`${API_BASE}/statistics${query}`);
	}

	async fetchWorkspaceStatistics(options?: {
		scopeId?: string;
		windowDays?: number | "all" | null;
	}): Promise<StatisticsSnapshot> {
		const params = new URLSearchParams();
		if (typeof options?.windowDays === "number" && options.windowDays > 0) {
			params.set("days", String(Math.floor(options.windowDays)));
		} else if (options?.windowDays === "all") {
			params.set("days", "all");
		}
		if (options?.scopeId) {
			const base = projectPageBase(options.scopeId);
			const suffix = params.size ? `?${params}` : "";
			const response = await fetch(`${base}/api/statistics${suffix}`);
			if (!response.ok) throw await toApiError(response, "Failed to fetch workspace statistics");
			return response.json();
		}
		const suffix = params.size ? `?${params}` : "";
		const response = await fetch(`/workspace/api/statistics${suffix}`);
		if (!response.ok) throw await toApiError(response, "Failed to fetch workspace statistics");
		return response.json();
	}

	/** The rows of `backlog milestone list` for the workspace, or for the nested workspace `scopeId`. */
	async fetchWorkspaceMilestones(scopeId?: string): Promise<MilestoneRow[]> {
		const query = scopeId ? `?${new URLSearchParams({ scope: scopeId })}` : "";
		return this.fetchJson<MilestoneRow[]>(`/workspace/api/milestones${query}`);
	}

	/** The folders a milestone in this nested workspace can link to. */
	async fetchMilestoneProjectPaths(scope: string): Promise<string[]> {
		const query = new URLSearchParams({ scope, projects: "true" });
		return this.fetchJson<string[]>(`/workspace/api/milestones?${query}`);
	}

	/** The rows of `backlog milestone list --archived` for the same workspace. */
	async fetchArchivedWorkspaceMilestones(scopeId?: string): Promise<ArchivedMilestoneRow[]> {
		const query = new URLSearchParams({ archived: "true", ...(scopeId && { scope: scopeId }) });
		return this.fetchJson<ArchivedMilestoneRow[]>(`/workspace/api/milestones?${query}`);
	}

	async checkStatus(): Promise<InitializationStatus> {
		return this.fetchJson<InitializationStatus>(`${API_BASE}/status`);
	}

	async reopenLast(): Promise<void> {
		await this.fetchWithoutRetry("/api/reopen", { method: "POST" });
	}

	async openProject(): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/open`, { method: "POST" });
	}

	async fetchProjectCounts(includeDraftCount: boolean): Promise<WorkspaceProjectCounts> {
		const query = includeDraftCount ? "records=false&draftCount=true" : "records=false";
		return this.fetchJson<WorkspaceProjectCounts>(`${API_BASE}/overview?${query}`);
	}

	async fetchProjectOverview(): Promise<WorkspaceProjectData> {
		return this.fetchJson<WorkspaceProjectData>(`${API_BASE}/overview?records=true`);
	}

	async initializeProject(options: {
		projectName: string;
		backlogDirectory?: string;
		backlogDirectorySource?: "backlog" | ".backlog" | "custom";
		configLocation?: "folder" | "root";
		filesystemOnly?: boolean;
		advancedConfig?: {
			checkActiveBranches?: boolean;
			remoteOperations?: boolean;
			activeBranchDays?: number;
			bypassGitHooks?: boolean;
			autoCommit?: boolean;
			zeroPaddedIds?: number;
			taskPrefix?: string;
			defaultPort?: number;
			autoOpenBrowser?: boolean;
		};
	}): Promise<{ success: boolean; projectName: string }> {
		return this.fetchJson<{ success: boolean; projectName: string }>(`${API_BASE}/init`, {
			method: "POST",
			body: JSON.stringify(options),
		});
	}
}

export const apiClient = new ApiClient({}, browserSnapshot);

export async function fetchGromaStatus(projectId?: string): Promise<GromaStatusResponse> {
	const query = projectId ? `?${new URLSearchParams({ project: projectId }).toString()}` : "";
	const response = await fetch(`/api/groma/status${query}`);
	if (!response.ok) {
		throw ApiError.fromResponse(response, await response.json().catch(() => null));
	}
	return (await response.json()) as GromaStatusResponse;
}

export async function installGromaGlobal(projectId?: string): Promise<GromaInstallResponse> {
	const query = projectId ? `?${new URLSearchParams({ project: projectId }).toString()}` : "";
	const response = await fetch(`/api/groma/install${query}`, { method: "POST" });
	const data = (await response.json().catch(() => null)) as GromaInstallResponse | { error?: string } | null;
	if (!response.ok && (!data || !("status" in data))) {
		throw ApiError.fromResponse(response, data);
	}
	return data as GromaInstallResponse;
}
