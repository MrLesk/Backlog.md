import { isAbsolute } from "node:path";
import type { ServerWebSocket } from "bun";
import {
	ChangeNotCommittedError,
	Core,
	formatCleanupResult,
	RecordRefusedError,
	type TaskEditResult,
} from "../core/backlog.ts";
import { applyBrowserConfigUpdates } from "../core/config-schema.ts";
import type { ContentStore } from "../core/content-store.ts";
import { readTaskReferences } from "../core/groma-references.ts";
import { defaultProjectName, initializeProject } from "../core/init.ts";
import { MilestoneHandlers, MilestoneOperationError } from "../core/milestones.ts";
import { readMutationDemotionCause } from "../core/mutation-state.ts";
import {
	findParentTask,
	parentNotFoundMessage,
	parseSearchTypes,
	parseTaskListQuery,
	readTaskList,
	runSearchQuery,
} from "../core/project-list-queries.ts";
import { searchQueryForBrowser } from "../core/search-filters.ts";
import { parseStatisticsWindowParam } from "../core/statistics.ts";
import { loadSingleProjectStatistics } from "../core/statistics-loader.ts";
import { TaskCompletionConflict } from "../core/task-completion.ts";
import { loadTaskDetail, taskCorpusFromSnapshot, toTaskListItem } from "../core/task-detail.ts";
import { TaskAssignmentConflict } from "../core/task-fields.ts";
import { normalizeTaskCreatePayload, normalizeTaskUpdatePayload, parseDueDatePayload } from "../core/task-lifecycle.ts";
import { readWorkspaceProjectCounts, readWorkspaceProjectData } from "../core/workspace.ts";
import { WorkspaceWatch } from "../core/workspace-watch.ts";
import { isCreateLockError, isTaskLockError, ProjectFileError } from "../file-system/operations.ts";
import { backgroundRefresh } from "../git/refresh.ts";
import { isTaskMarkdownCheckboxField } from "../markdown/task-list.ts";
import type { SearchResult, Task } from "../types/index.ts";
import type { BrowserLoadingState } from "../utils/browser-loading-state.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { getTaskPrefixError, isDraftId } from "../utils/prefix-config.ts";
import { createReadinessGraph } from "../utils/readiness.ts";
import { RecordChangedError } from "../utils/revision.ts";
import { getValidStatuses } from "../utils/status.ts";
import { StatusCommandConflict } from "../utils/status-callback.ts";
import { isValidTaskId } from "../utils/task-id.ts";
import {
	isAmbiguousTaskIdError,
	LOCAL_TASK_LOOKUP_HINT,
	taskNotFoundMessage,
	UnreadableTaskFileError,
} from "../utils/task-path.ts";
import { projectPageBase } from "../web/lib/workspace.ts";
import { openInEditor, projectFileErrorResponse, readMovedState, recordChangedResponse } from "./record-responses.ts";
import { BrowserRecords } from "./record-routes.ts";
import { duplicateGroupRows, statisticsWithTaskRows, taskRow } from "./task-rows.ts";

/**
 * Lookups stay local on every surface, but the CLI's hint ends by telling the reader to open
 * 'backlog browser' - nonsensical once the rejected save already happened there. Same fact,
 * addressed to a reader who is already in the browser.
 */
const WEB_TASK_LOOKUP_HINT =
	"Task lookups read only the local working copy; a task that exists only on another branch cannot be referenced yet.";

function formatErrorForWeb(message: string): string {
	return message.replace(LOCAL_TASK_LOOKUP_HINT, WEB_TASK_LOOKUP_HINT);
}

/** HTTP spellings only. Core parses the values and checks the project configuration. */
function completionConflict(error: TaskCompletionConflict): Response {
	return Response.json({ error: error.prompt, code: "UNCHECKED_CRITERIA" }, { status: 409 });
}

function listOptions(params: URLSearchParams) {
	const entries = (...names: string[]) => names.flatMap((name) => params.getAll(name)).filter(Boolean);
	return {
		status: entries("status"),
		excludeStatus: entries("excludeStatus", "exclude-status", "excludeStatuses", "exclude-statuses"),
		priority: entries("priority"),
		labels: entries("label", "labels"),
	};
}

function parseOptionalBoolean(value: unknown): boolean | undefined {
	if (typeof value === "boolean") {
		return value;
	}
	if (typeof value === "string") {
		const normalized = value.trim().toLowerCase();
		if (normalized === "true") return true;
		if (normalized === "false") return false;
	}
	return undefined;
}

/** The projects a milestone is linked to, or undefined when the request does not change them. */
function parseLinkedProjects(value: unknown): string[] | undefined {
	if (value === undefined) return undefined;
	if (Array.isArray(value) && value.every((project) => typeof project === "string" && project.trim())) return value;
	throw new MilestoneOperationError("linkedProjects must be a list of projects.", "VALIDATION_ERROR");
}

export interface ProjectSocketData {
	project: BrowserProject;
	overview: boolean;
}

/** Owns one checkout's requests, services and live updates for the life of the browser server. */
export class BrowserProject {
	readonly core: Core;
	readonly basePath: string;
	private readonly projectSockets = new Set<ServerWebSocket<ProjectSocketData>>();
	private readonly overviewSockets = new Set<ServerWebSocket<ProjectSocketData>>();
	private stopOverviewWatcher?: () => void;
	private contentStore: ContentStore | null = null;
	private servicesReadyPromise: Promise<void> | null = null;
	private servicesInitialized = false;
	private browserLoadingState: BrowserLoadingState = { type: "loading", message: null };
	private unsubscribeContentStore?: () => void;
	private readonly boardRows = new WeakMap<Task, ReturnType<typeof taskRow>>();
	private boardTasks?: SearchResult[];
	private boardRecords?: Promise<SearchResult[]>;
	private taskBroadcastTimer?: ReturnType<typeof setTimeout>;
	private pendingDataBroadcastScope: "tasks" | "milestones" = "tasks";
	private storeReadyBroadcasted = false;

	constructor(
		projectPath: string,
		readonly id?: string,
		private readonly overviewWatch = new WorkspaceWatch(),
		workspaceRoot?: string,
		mountedProject?: (id: string) => Core | undefined,
	) {
		this.core = new Core(projectPath, { enableWatchers: !id, workspaceRoot, mountedProject });
		if (id) this.core.filesystem.pinBacklogDirectory();
		this.basePath = id ? projectPageBase(id) : "";
	}

	private async ensureServicesReady(): Promise<void> {
		if (!this.servicesReadyPromise) {
			this.publishBrowserLoadingState({ type: "loading", message: null });
			const readyPromise = this.initializeServices()
				.then(() => this.publishBrowserLoadingState({ type: "loaded" }))
				.catch((error) => {
					if (this.servicesReadyPromise === readyPromise) this.servicesReadyPromise = null;
					this.publishBrowserLoadingState({
						type: "error",
						message: error instanceof Error ? error.message : String(error),
					});
					throw error;
				});
			this.servicesReadyPromise = readyPromise;
		}
		await this.servicesReadyPromise;
	}

	private async initializeServices(): Promise<void> {
		const store = await this.core.openLiveSession((message) => {
			this.publishBrowserLoadingState({ type: "loading", message });
		});
		this.contentStore = store;

		if (!this.unsubscribeContentStore) {
			this.unsubscribeContentStore = store.subscribe((event) => {
				if (event.type !== "documents" && event.type !== "decisions") this.boardTasks = undefined;
				if (event.type !== "tasks") this.boardRecords = undefined;
				if (event.type === "config") {
					this.storeReadyBroadcasted = true;
					this.broadcastConfigUpdated();
					return;
				}

				if (event.type === "ready") {
					if (!this.storeReadyBroadcasted) {
						this.storeReadyBroadcasted = true;
						return;
					}
					this.broadcastDataUpdated();
					return;
				}

				// Broadcast for tasks/documents/decisions so clients refresh caches/search
				this.storeReadyBroadcasted = true;
				this.broadcastDataUpdated();
			});
		}

		this.servicesInitialized = true;
	}

	private async getContentStoreInstance(): Promise<ContentStore> {
		await this.ensureServicesReady();
		if (!this.contentStore) {
			throw new Error("Content store not initialized");
		}
		return this.contentStore;
	}

	private broadcastDataUpdated(scope: "tasks" | "milestones" = "tasks") {
		// Milestone changes widen the message so clients also refetch milestone
		// entities; the debounce keeps the widest scope seen in the window.
		if (scope === "milestones") this.pendingDataBroadcastScope = "milestones";
		if (this.taskBroadcastTimer) clearTimeout(this.taskBroadcastTimer);
		this.taskBroadcastTimer = setTimeout(() => {
			this.taskBroadcastTimer = undefined;
			const message = this.pendingDataBroadcastScope === "milestones" ? "milestones-updated" : "tasks-updated";
			this.pendingDataBroadcastScope = "tasks";
			this.broadcast(message);
		}, 75);
	}

	private broadcastConfigUpdated() {
		this.broadcast("config-updated");
	}

	private publishBrowserLoadingState(state: BrowserLoadingState) {
		this.browserLoadingState = state;
		this.broadcast(state);
	}

	private socketMessage(event: string | BrowserLoadingState): string {
		if (this.id) return JSON.stringify({ projectId: this.id, event });
		return typeof event === "string" ? event : JSON.stringify(event);
	}

	private broadcast(event: string | BrowserLoadingState, sockets = this.projectSockets) {
		const message = this.socketMessage(event);
		for (const ws of sockets) {
			try {
				ws.send(message);
			} catch {}
		}
	}

	connect(ws: ServerWebSocket<ProjectSocketData>): void {
		if (ws.data.overview) {
			this.overviewSockets.add(ws);
			try {
				this.stopOverviewWatcher ??= this.overviewWatch.watch(
					this.core,
					(change) => this.broadcast(change === "config" ? "config-updated" : "tasks-updated", this.overviewSockets),
					(error) => this.overviewWatchFailed(error),
				);
			} catch (error) {
				this.overviewWatchFailed(error);
				return;
			}
			ws.send(this.socketMessage({ type: "loaded" }));
			return;
		}
		this.projectSockets.add(ws);
		ws.send(this.socketMessage(this.browserLoadingState));
		if (this.browserLoadingState.type === "loading") void this.ensureServicesReady().catch(() => {});
	}

	disconnect(ws: ServerWebSocket<ProjectSocketData>): void {
		this.projectSockets.delete(ws);
		if (this.overviewSockets.delete(ws) && this.overviewSockets.size === 0) {
			this.stopOverviewWatcher?.();
			this.stopOverviewWatcher = undefined;
		}
	}

	private overviewWatchFailed(error: unknown): void {
		this.broadcast(
			{ type: "error", message: error instanceof Error ? error.message : String(error) },
			this.overviewSockets,
		);
		for (const ws of this.overviewSockets) {
			ws.close(1011, "Workspace Overview updates are unavailable");
			this.disconnect(ws);
		}
	}

	async open(): Promise<Response> {
		await this.core.ensureConfigLoaded();
		return new Response(null, { status: 204 });
	}

	async overview(req: Request): Promise<Response> {
		try {
			const query = new URL(req.url).searchParams;
			const overview = await backgroundRefresh.run(true, async () => {
				if (query.get("records") !== "true") {
					return readWorkspaceProjectCounts(this.core, query.get("draftCount") === "true");
				}
				const data = await readWorkspaceProjectData(this.core);
				return { ...data, tasks: data.tasks.map(taskRow), drafts: data.drafts.map(taskRow) };
			});
			return Response.json(overview);
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
		}
	}

	/** A route that answers with several tasks or drafts sends each through `taskRow` (src/server/task-rows.ts). */
	routes() {
		return {
			...new BrowserRecords(
				() => this.core,
				() => this.broadcastDataUpdated(),
				this.basePath,
			).routes(),
			"/api/tasks": {
				GET: async (req: Request) => await this.handleListTasks(req),
				POST: async (req: Request) => await this.handleCreateTask(req),
			},
			"/api/task/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetTask(req.params.id),
			},
			"/api/tasks/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetTask(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateTask(req, req.params.id),
			},
			"/api/tasks/:id/promote-answer": {
				POST: (req: Request & { params: { id: string } }) => this.handlePromoteTaskAnswer(req, req.params.id),
			},
			"/api/tasks/:id/toggle-checkbox": {
				POST: (req: Request & { params: { id: string } }) => this.handleToggleTaskCheckbox(req, req.params.id),
			},
			"/api/tasks/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleArchiveTask(req.params.id),
			},
			"/api/tasks/:id/restore": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleRestoreTask(req.params.id),
			},
			"/api/tasks/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleDeleteTask(req.params.id, req),
			},
			"/api/tasks/:id/demote": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleDemoteTask(req.params.id),
			},
			"/api/statuses": {
				GET: async () => await this.handleGetStatuses(),
			},
			"/api/config": {
				GET: async () => await this.handleGetConfig(),
				PUT: async (req: Request) => await this.handleUpdateConfig(req),
			},
			"/api/drafts": {
				GET: async (req: Request) => await this.handleListDrafts(req),
			},
			"/api/drafts/:id/promote": {
				POST: async (req: Request & { params: { id: string } }) => await this.handlePromoteDraft(req.params.id, req),
			},
			"/api/drafts/:id/restore": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleRestoreTask(req.params.id),
			},
			"/api/drafts/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleDeleteTask(req.params.id),
			},
			"/api/milestones": {
				GET: async () => await this.handleListMilestones(),
				POST: async (req: Request) => await this.handleCreateMilestone(req),
			},
			"/api/milestones/archived": {
				GET: async () => await this.handleListArchivedMilestones(),
			},
			"/api/milestones/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetMilestone(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateMilestone(req, req.params.id),
				DELETE: async (req: Request & { params: { id: string } }) =>
					await this.handleRemoveMilestone(req, req.params.id),
			},
			"/api/milestones/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleArchiveMilestone(req.params.id),
			},
			"/api/milestones/:id/restore": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleRestoreMilestone(req.params.id),
			},
			"/api/milestones/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) => await this.handleDeleteMilestone(req.params.id),
			},
			"/api/tasks/reorder": {
				POST: async (req: Request) => await this.handleReorderTask(req),
			},
			"/api/tasks/move": {
				POST: async (req: Request) => await this.handleMoveTasks(req),
			},
			"/api/tasks/cleanup": {
				GET: async (req: Request) => await this.handleCleanupPreview(req),
			},
			"/api/tasks/duplicates": {
				GET: async () => await this.handleGetDuplicateTasks(),
				POST: async (req: Request) => await this.handleRepairDuplicateTasks(req),
			},
			"/api/tasks/cleanup/execute": {
				POST: async (req: Request) => await this.handleCleanupExecute(req),
			},
			"/api/statistics": {
				GET: async (req: Request) => await this.handleGetStatistics(req),
			},
			"/api/status": {
				GET: async () => await this.handleGetStatus(),
			},
			"/api/init": {
				POST: async (req: Request) => await this.handleInit(req),
			},
			"/api/search": {
				GET: async (req: Request) => await this.handleSearch(req),
			},
			// The file viewer reads through the Core for this project.
			"/api/project-file": {
				GET: async (req: Request) => await this.handleReadProjectFile(req),
			},
			"/api/project-file/open-in-editor": {
				POST: async (req: Request) => await this.handleOpenProjectFileInEditor(req),
			},
		};
	}

	closeSockets(): void {
		for (const ws of [...this.projectSockets, ...this.overviewSockets]) {
			try {
				ws.close();
			} catch {}
			this.disconnect(ws);
		}
	}

	async stop(): Promise<void> {
		// A socket can start Core indexing without an HTTP request keeping the server open.
		// Let it finish before releasing its services, including when initialization failed.
		await this.servicesReadyPromise?.catch(() => {});
		if (this.taskBroadcastTimer) clearTimeout(this.taskBroadcastTimer);
		this.taskBroadcastTimer = undefined;
		// Stop filesystem watcher first to reduce churn
		try {
			this.unsubscribeContentStore?.();
			this.unsubscribeContentStore = undefined;
		} catch {}

		this.core.disposeSearchService();
		this.core.disposeContentStore();
		this.contentStore = null;
		this.boardTasks = undefined;
		this.boardRecords = undefined;
		this.servicesReadyPromise = null;
		this.servicesInitialized = false;
		this.browserLoadingState = { type: "loading", message: null };
		this.storeReadyBroadcasted = false;
		this.pendingDataBroadcastScope = "tasks";
	}

	private async handleReadProjectFile(req: Request): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		try {
			return Response.json(await this.core.readProjectFile(path));
		} catch (error) {
			if (error instanceof ProjectFileError) return projectFileErrorResponse(error);
			console.error("Error reading project file:", error);
			return Response.json({ error: `${path} could not be read.` }, { status: 500 });
		}
	}

	private async handleOpenProjectFileInEditor(req: Request): Promise<Response> {
		const body = await req.json().catch(() => null);
		return openInEditor(this.core, { kind: "project", path: typeof body?.path === "string" ? body.path : "" });
	}

	// Task handlers
	private async handleListTasks(req: Request): Promise<Response> {
		let refreshCrossBranch = this.servicesInitialized;
		await this.ensureServicesReady();
		const params = new URL(req.url).searchParams;
		const state = params.get("state");
		if (state && !["active", "completed", "archived"].includes(state)) {
			return Response.json(
				{ error: "Invalid state filter. Valid values are: active, completed, archived" },
				{ status: 400 },
			);
		}
		try {
			const query = await parseTaskListQuery(this.core, {
				...listOptions(params),
				assignee: params.get("assignee") ?? undefined,
				parent: params.get("parent") ?? undefined,
				milestone: params.get("milestone") ?? undefined,
				type: params.getAll("type"),
				search: params.get("search") ?? undefined,
				completed: state === "completed",
				archived: state === "archived",
			});
			let parentId: string | undefined;
			if (query.parent) {
				try {
					parentId = await findParentTask(this.core, query.parent, refreshCrossBranch);
				} catch (error) {
					if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 409 });
					throw error;
				}
				if (!parentId) return Response.json({ error: parentNotFoundMessage(query.parent) }, { status: 404 });
				refreshCrossBranch = false;
			}
			const tasks = await readTaskList(this.core, query, parentId, {
				includeCrossBranch: params.get("crossBranch") !== "false",
				refreshCrossBranch,
			});
			return Response.json(tasks.map(taskRow));
		} catch (error) {
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			throw error;
		}
	}

	/** The board already follows a live store. A broadcast reads that snapshot without starting another disk scan.
	 * The library includes branch records. Read it separately so a task edit cannot make us load every document. */
	private async liveBoard(): Promise<Response> {
		const store = await this.getContentStoreInstance();
		if (!this.boardRecords) {
			const pending = this.core.searchRecords({ types: ["document", "decision"] });
			this.boardRecords = pending;
			void pending.catch(() => {
				if (this.boardRecords === pending) this.boardRecords = undefined;
			});
		}
		const records = await this.boardRecords;
		if (!this.boardTasks) {
			const snapshot = store.getTaskCorpusSnapshot();
			const graph = createReadinessGraph(taskCorpusFromSnapshot(snapshot));
			this.boardTasks = snapshot.tasks.map((task) => {
				// Unchanged records keep their Markdown summaries. A dependency can still change their readiness.
				let row = this.boardRows.get(task);
				if (!row) {
					row = taskRow(task);
					this.boardRows.set(task, row);
				}
				const { isReady, isBlocked, flow } = toTaskListItem(task, graph);
				return { type: "task", task: { ...row, isReady, isBlocked, flow }, score: null };
			});
		}
		return Response.json([...this.boardTasks, ...records]);
	}

	private async handleSearch(req: Request): Promise<Response> {
		try {
			const params = new URL(req.url).searchParams;
			if (params.size === 1 && params.get("includeReadiness") === "true") return await this.liveBoard();
			const options = {
				...listOptions(params),
				type: [...params.getAll("type"), ...params.getAll("types")],
				taskType: params.getAll("taskType"),
				assignee: [...params.getAll("assignee"), ...params.getAll("assignees")],
				modifiedFile: [...params.getAll("modifiedFile"), ...params.getAll("modifiedFiles")],
				limit: params.get("limit") || undefined,
			};
			const types = parseSearchTypes(options);
			if (!types.length) return Response.json({ error: "type must be task, document, or decision" }, { status: 400 });
			const query = searchQueryForBrowser(options, await this.core.filesystem.loadConfig(), types);
			const results = await runSearchQuery(this.core, params.get("query") ?? undefined, query, {
				includeReadiness: params.get("includeReadiness") === "true",
				refreshCrossBranch: true,
			});
			return Response.json(
				results.map((result) => (result.type === "task" ? { ...result, task: taskRow(result.task) } : result)),
			);
		} catch (error) {
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			console.error("Error performing search:", error);
			return Response.json({ error: "Search failed" }, { status: 500 });
		}
	}

	private async handleCreateTask(req: Request): Promise<Response> {
		const payload = await req.json();
		const normalized = normalizeTaskCreatePayload(payload);
		if (!normalized.ok) {
			return Response.json({ error: normalized.error }, { status: 400 });
		}

		try {
			const { task: createdTask } = await this.core.createTaskFromInput(normalized.input);
			return Response.json(createdTask, { status: 201 });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (isCreateLockError(error)) {
				const message = error instanceof Error ? error.message : "Failed to create task";
				return Response.json({ error: message }, { status: 409 });
			}
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to create task");
			return Response.json({ error: message }, { status: 400 });
		}
	}

	/**
	 * Resolve the one task a detail read is about, or the response that explains why it could not be
	 * resolved. Shared so every detail endpoint fails closed on an ambiguous ID the same way.
	 */
	private async resolveDetailTask(taskId: string): Promise<{ task: Task; isDraft: boolean } | Response> {
		if (!isValidTaskId(taskId)) return Response.json({ error: `Invalid task ID: ${taskId}` }, { status: 400 });
		if (isDraftId(taskId)) {
			try {
				const draft =
					(await this.core.filesystem.loadDraft(taskId)) ?? (await this.core.filesystem.loadArchivedDraft(taskId));
				if (draft) return { task: draft, isDraft: true };
				const config = await this.core.filesystem.loadConfig();
				if ((config?.prefixes?.task ?? "").trim().toLowerCase() !== "draft") {
					return Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
				}
			} catch (error) {
				if (isAmbiguousIdError(error)) {
					return Response.json({ error: error.message }, { status: 409 });
				}
				throw error;
			}
		}
		let resolvedTask: Task | null;
		try {
			resolvedTask = await this.core.getTask(taskId);
		} catch (error) {
			if (error instanceof UnreadableTaskFileError) {
				return Response.json({ error: error.message }, { status: 500 });
			}
			if (!isAmbiguousTaskIdError(error)) throw error;
			const message = error.candidates.some((candidate) => !isAbsolute(candidate))
				? `Task ID ${taskId} is ambiguous. Repair duplicate task IDs before opening it.`
				: error.message;
			return Response.json({ error: message }, { status: 409 });
		}
		return resolvedTask
			? { task: resolvedTask, isDraft: false }
			: Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
	}

	/**
	 * One task as the browser shows it: the record plus what is derived from it, such as the dependency graph, the
	 * record state and the kind of each reference. A read and a save both answer with it, so a saved task keeps
	 * those fields. Without `isDraft`, the Draft status says whether the task is a draft.
	 */
	private async taskDetail(task: Task, isDraft?: boolean) {
		await this.ensureServicesReady();
		const [detail, resolvedReferences] = await Promise.all([
			loadTaskDetail(this.core, task, { includeCrossBranch: true, isDraft }),
			readTaskReferences(this.core.filesystem, task.references ?? []),
		]);
		return { ...detail, recordState: this.core.taskRecordState(task), resolvedReferences };
	}

	private async handleGetTask(taskId: string): Promise<Response> {
		const resolved = await this.resolveDetailTask(taskId);
		if (resolved instanceof Response) return resolved;
		return Response.json(await this.taskDetail(resolved.task, resolved.isDraft));
	}

	private async handleUpdateTask(req: Request, taskId: string): Promise<Response> {
		const updates = await req.json();
		const normalized = normalizeTaskUpdatePayload(updates);
		if (!normalized.ok) {
			return Response.json({ error: normalized.error }, { status: 400 });
		}

		let result: TaskEditResult;
		try {
			result = await this.core.editTaskOrDraft(taskId, normalized.input);
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof StatusCommandConflict) {
				return Response.json(
					{ error: error.message, code: "STATUS_COMMAND", revision: error.revision },
					{ status: 409 },
				);
			}
			if (error instanceof TaskAssignmentConflict) {
				return Response.json({ error: error.prompt, code: "TASK_ASSIGNED", revision: error.revision }, { status: 409 });
			}
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to update task");
			// Editing a task into the Draft status demotes it, so the same "already moved" report the
			// demote endpoint makes applies here: refresh, and do not invite a retry.
			const demotionState = readMovedState(error, "demotionState");
			if (demotionState) {
				this.broadcastDataUpdated();
				const demotionFailureCause = readMutationDemotionCause(error);
				return Response.json(
					{ error: message, demotionState, ...(demotionFailureCause ? { demotionFailureCause } : {}) },
					{ status: 500 },
				);
			}
			const conflict = isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error);
			return Response.json({ error: message }, { status: conflict ? 409 : 400 });
		}
		// Built after the save, so a failed read is never reported as a rejected change. Every saved draft has the
		// Draft status: a draft edit keeps it, promotion replaces it and demotion sets it.
		const { task, ...report } = result;
		if (report.newId) this.broadcastDataUpdated();
		return Response.json({ ...(await this.taskDetail(task)), ...(report.newId ? { linkChanges: report } : {}) });
	}

	private async handleToggleTaskCheckbox(req: Request, taskId: string): Promise<Response> {
		let body: unknown;
		try {
			body = await req.json();
		} catch {
			return Response.json({ error: "Invalid request payload" }, { status: 400 });
		}
		if (!body || typeof body !== "object" || Array.isArray(body)) {
			return Response.json({ error: "Invalid request payload" }, { status: 400 });
		}
		const payload = body as Record<string, unknown>;
		if (
			!isTaskMarkdownCheckboxField(payload.field) ||
			!Number.isInteger(payload.index) ||
			(payload.index as number) < 0 ||
			typeof payload.checked !== "boolean" ||
			(payload.expectedRevision !== undefined && typeof payload.expectedRevision !== "string")
		) {
			return Response.json({ error: "Provide a valid field, checkbox index, and checked state." }, { status: 400 });
		}
		try {
			const task = await this.core.toggleTaskMarkdownCheckbox(taskId, {
				field: payload.field,
				index: payload.index as number,
				checked: payload.checked,
				expectedRevision: payload.expectedRevision,
			});
			return Response.json(await this.taskDetail(task));
		} catch (error) {
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			if (isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to update checkbox");
			const status = /^(?:Task|Draft) not found:/i.test(message) ? 404 : 400;
			return Response.json({ error: message }, { status });
		}
	}

	private async handleArchiveTask(taskId: string): Promise<Response> {
		try {
			const archived = isDraftId(taskId) ? await this.core.archiveDraft(taskId) : await this.core.archiveTask(taskId);
			if (!archived) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}
			this.broadcastDataUpdated();
			return Response.json({ success: true });
		} catch (error) {
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			// The task reached the archive and the commit after that failed. Say so, and refresh:
			// a client told only "error" would offer to archive a task that is already archived.
			const archiveState = readMovedState(error, "archiveState");
			if (archiveState) {
				this.broadcastDataUpdated();
				const message = error instanceof Error ? error.message : "Failed to archive task";
				console.error("Error archiving task after it moved:", error);
				return Response.json({ error: message, archiveState }, { status: 500 });
			}
			if (isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			throw error;
		}
	}

	private async handleRestoreTask(taskId: string): Promise<Response> {
		try {
			const restored = isDraftId(taskId) ? await this.core.restoreDraft(taskId) : await this.core.restoreTask(taskId);
			if (!restored) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}
			this.broadcastDataUpdated();
			return Response.json({ success: true });
		} catch (error) {
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const restoreState = readMovedState(error, "restoreState");
			if (restoreState) {
				this.broadcastDataUpdated();
				const message = error instanceof Error ? error.message : "Failed to restore task";
				console.error("Error restoring task after it moved:", error);
				return Response.json({ error: message, restoreState }, { status: 500 });
			}
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				isCreateLockError(error) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			const message = error instanceof Error ? error.message : "Failed to restore task";
			console.error("Error restoring task:", error);
			return Response.json({ error: message }, { status: 500 });
		}
	}

	private async handleDeleteTask(taskId: string, req?: Request): Promise<Response> {
		try {
			if (isDraftId(taskId)) {
				const { success, cleanedRecordIds, notCleaned } = await this.core.deleteDraft(taskId);
				if (!success) {
					return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
				}
				this.broadcastDataUpdated();
				return Response.json({ success: true, cleanedRecordIds, notCleaned });
			}

			const force = req ? new URL(req.url).searchParams.get("force") === "true" : false;
			const { success, cleanedRecordIds, notCleaned } = await this.core.deleteTask(taskId, undefined, { force });
			if (!success) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}
			this.broadcastDataUpdated();
			return Response.json({ success: true, cleanedRecordIds, notCleaned });
		} catch (error) {
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const deleteState = readMovedState(error, "deleteState");
			if (deleteState) {
				this.broadcastDataUpdated();
				const message = error instanceof Error ? error.message : "Failed to delete task";
				console.error("Error deleting task after it moved:", error);
				return Response.json({ error: message, deleteState }, { status: 500 });
			}
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				isCreateLockError(error) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			const message = error instanceof Error ? error.message : "Failed to delete task";
			console.error("Error deleting task:", error);
			return Response.json({ error: message }, { status: 500 });
		}
	}

	private async handleDemoteTask(taskId: string): Promise<Response> {
		try {
			const demotion = await this.core.demoteTask(taskId);
			if (!demotion) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}

			this.broadcastDataUpdated();
			const { task: _draft, ...report } = demotion;
			return Response.json({ success: true, ...report });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to demote task";
			const conflict = isAmbiguousTaskIdError(error) || isCreateLockError(error) || isTaskLockError(error);
			const knownDemotionState = readMovedState(error, "demotionState");
			const demotionFailureCause = readMutationDemotionCause(error);
			if (knownDemotionState) {
				this.broadcastDataUpdated();
			}
			if (!conflict) {
				console.error("Error demoting task:", error);
			}
			const status = knownDemotionState ? 500 : conflict ? 409 : 500;
			return Response.json(
				{
					error: message,
					...(knownDemotionState ? { demotionState: knownDemotionState } : {}),
					...(demotionFailureCause ? { demotionFailureCause } : {}),
				},
				{ status },
			);
		}
	}

	private async handleGetStatuses(): Promise<Response> {
		const statuses = await getValidStatuses(this.core);
		return Response.json(statuses);
	}

	private async handlePromoteTaskAnswer(req: Request, taskId: string): Promise<Response> {
		try {
			const input = await req.json();
			if (!input || typeof input !== "object" || Array.isArray(input)) {
				return Response.json({ error: "Expected a question number and decision fields." }, { status: 400 });
			}
			const { index, ...edits } = input;
			const decision = await this.core.promoteTaskAnswer(taskId, index, edits);
			return Response.json(decision);
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision promotion" }, { status: 400 });
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				isCreateLockError(error) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			if (error instanceof ChangeNotCommittedError) return Response.json({ error: error.message }, { status: 500 });
			console.error("Error promoting task answer:", error);
			return Response.json({ error: "Failed to promote task answer" }, { status: 500 });
		}
	}

	private async handleGetConfig(): Promise<Response> {
		try {
			const config = await this.core.filesystem.loadConfig();
			if (!config) {
				return Response.json({ error: "Configuration not found" }, { status: 404 });
			}
			return Response.json(config);
		} catch (error) {
			console.error("Error loading config:", error);
			return Response.json({ error: "Failed to load configuration" }, { status: 500 });
		}
	}

	private async handleUpdateConfig(req: Request): Promise<Response> {
		try {
			const input = await req.json();
			if (!input || typeof input !== "object" || Array.isArray(input)) {
				return Response.json({ error: "Invalid configuration" }, { status: 400 });
			}
			this.core.filesystem.invalidateConfigCache();
			const currentConfig = await this.core.filesystem.loadConfig();
			if (!currentConfig) return Response.json({ error: "Configuration not found" }, { status: 404 });

			const applied = applyBrowserConfigUpdates(currentConfig, input);
			if (!applied.ok) {
				return Response.json({ error: applied.error }, { status: 400 });
			}

			await this.core.filesystem.saveConfig(applied.next);
			return Response.json(applied.next);
		} catch (error) {
			console.error("Error updating config:", error);
			return Response.json({ error: "Failed to update configuration" }, { status: 500 });
		}
	}

	// Draft handlers
	private async handleListDrafts(req?: Request): Promise<Response> {
		try {
			const archived = req ? new URL(req.url).searchParams.get("archived") === "true" : false;
			const drafts = archived
				? await this.core.filesystem.listArchivedDrafts()
				: await this.core.filesystem.listDrafts();
			return Response.json(drafts.map(taskRow));
		} catch (error) {
			console.error("Error listing drafts:", error);
			return Response.json([]);
		}
	}

	private async handlePromoteDraft(draftId: string, req: Request): Promise<Response> {
		try {
			const force = new URL(req.url).searchParams.get("force") === "true";
			const promoted = await this.core.promoteDraft(draftId, undefined, { force });
			if (!promoted) {
				return Response.json({ error: "Draft not found" }, { status: 404 });
			}
			this.broadcastDataUpdated();
			const { task: _task, ...report } = promoted;
			return Response.json({ success: true, ...report });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			console.error("Error promoting draft:", error);
			if (isCreateLockError(error) || isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			return Response.json({ error: "Failed to promote draft" }, { status: 500 });
		}
	}

	// Milestone handlers
	private async readOptionalJsonBody(req: Request): Promise<Record<string, unknown>> {
		const text = await req.text();
		if (!text.trim()) {
			return {};
		}

		let body: unknown;
		try {
			body = JSON.parse(text);
		} catch {
			throw new MilestoneOperationError("Request body must be valid JSON.", "VALIDATION_ERROR");
		}

		if (!body || typeof body !== "object" || Array.isArray(body)) {
			throw new MilestoneOperationError("Request body must be a JSON object.", "VALIDATION_ERROR");
		}

		return body as Record<string, unknown>;
	}

	private milestoneMutationErrorResponse(error: unknown, context: string): Response {
		const status =
			error instanceof MilestoneOperationError
				? error.code === "NOT_FOUND"
					? 404
					: error.code === "VALIDATION_ERROR"
						? 400
						: 500
				: 500;
		const message = error instanceof Error ? error.message : context;
		if (status === 500) {
			console.error(context, error);
		}
		return Response.json(
			{ error: message, code: error instanceof MilestoneOperationError ? error.code : "INTERNAL_ERROR" },
			{ status },
		);
	}

	private async handleListMilestones(): Promise<Response> {
		try {
			const milestones = await this.core.filesystem.listMilestones();
			return Response.json(milestones);
		} catch (error) {
			console.error("Error listing milestones:", error);
			return Response.json([]);
		}
	}

	private async handleListArchivedMilestones(): Promise<Response> {
		try {
			const milestones = await this.core.filesystem.listArchivedMilestones();
			return Response.json(milestones);
		} catch (error) {
			console.error("Error listing archived milestones:", error);
			return Response.json([]);
		}
	}

	private async handleGetMilestone(milestoneId: string): Promise<Response> {
		try {
			const milestone = await this.core.filesystem.loadMilestone(milestoneId);
			if (!milestone) {
				return Response.json({ error: "Milestone not found" }, { status: 404 });
			}
			return Response.json(milestone);
		} catch (error) {
			console.error("Error loading milestone:", error);
			return Response.json({ error: "Milestone not found" }, { status: 404 });
		}
	}

	private async handleCreateMilestone(req: Request): Promise<Response> {
		try {
			const body = (await req.json()) as {
				title?: string;
				description?: string;
				dueDate?: unknown;
				linkedProjects?: unknown;
			};
			const title = body.title?.trim();

			if (!title) {
				return Response.json({ error: "Milestone title is required" }, { status: 400 });
			}
			const dueDate = parseDueDatePayload(body.dueDate, false);
			if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

			const result = await new MilestoneHandlers(this.core).addMilestone({
				name: title,
				description: body.description,
				dueDate: dueDate.value ?? undefined,
				linkProjects: parseLinkedProjects(body.linkedProjects),
			});
			this.broadcastDataUpdated("milestones");
			return Response.json(result.milestone, { status: 201 });
		} catch (error) {
			if (error instanceof MilestoneOperationError && error.reason === "alias-conflict") {
				return Response.json({ error: "A milestone with this title or ID already exists" }, { status: 400 });
			}
			return this.milestoneMutationErrorResponse(error, "Error creating milestone");
		}
	}

	private async handleUpdateMilestone(req: Request, milestoneId: string): Promise<Response> {
		try {
			const body = await this.readOptionalJsonBody(req);
			const title = typeof body.title === "string" ? body.title.trim() : "";
			const updateTasks = typeof body.updateTasks === "boolean" ? body.updateTasks : true;
			const dueDate = parseDueDatePayload(body.dueDate, true);
			if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

			if (!title) {
				return Response.json({ error: "Milestone title is required" }, { status: 400 });
			}

			const result = await new MilestoneHandlers(this.core).editMilestone({
				from: milestoneId,
				to: title,
				updateTasks,
				dueDate: "dueDate" in body ? (dueDate.value ?? null) : undefined,
				linkedProjects: parseLinkedProjects(body.linkedProjects),
			});
			this.broadcastDataUpdated("milestones");
			return Response.json({
				success: true,
				milestone: result.milestone,
				updatedTaskIds: result.updatedTaskIds,
				message: result.message,
			});
		} catch (error) {
			return this.milestoneMutationErrorResponse(error, "Error updating milestone");
		}
	}

	private async handleRemoveMilestone(req: Request, milestoneId: string): Promise<Response> {
		try {
			const body = await this.readOptionalJsonBody(req);
			const rawTaskHandling = body.taskHandling;
			const taskHandling =
				rawTaskHandling === undefined
					? "clear"
					: rawTaskHandling === "clear" || rawTaskHandling === "keep" || rawTaskHandling === "reassign"
						? rawTaskHandling
						: null;
			const reassignTo = typeof body.reassignTo === "string" ? body.reassignTo : undefined;

			if (!taskHandling) {
				return Response.json({ error: "taskHandling must be clear, keep, or reassign" }, { status: 400 });
			}

			const result = await new MilestoneHandlers(this.core).removeMilestone({
				name: milestoneId,
				taskHandling,
				reassignTo,
			});
			this.broadcastDataUpdated("milestones");
			return Response.json({
				success: true,
				milestone: result.milestone,
				updatedTaskIds: result.updatedTaskIds,
				message: result.message,
			});
		} catch (error) {
			return this.milestoneMutationErrorResponse(error, "Error removing milestone");
		}
	}

	private async handleArchiveMilestone(milestoneId: string): Promise<Response> {
		try {
			const result = await new MilestoneHandlers(this.core).archiveMilestone({ name: milestoneId });
			this.broadcastDataUpdated("milestones");
			return Response.json({ success: true, milestone: result.milestone, message: result.message });
		} catch (error) {
			return this.milestoneMutationErrorResponse(error, "Error archiving milestone");
		}
	}

	private async handleRestoreMilestone(milestoneId: string): Promise<Response> {
		try {
			const result = await new MilestoneHandlers(this.core).restoreMilestone({ name: milestoneId });
			this.broadcastDataUpdated("milestones");
			return Response.json({ success: true, milestone: result.milestone, message: result.message });
		} catch (error) {
			return this.milestoneMutationErrorResponse(error, "Error restoring milestone");
		}
	}

	private async handleDeleteMilestone(milestoneId: string): Promise<Response> {
		try {
			const { milestone, message, cleanedRecordIds, notCleaned } = await new MilestoneHandlers(
				this.core,
			).deleteMilestone({
				name: milestoneId,
			});
			this.broadcastDataUpdated("milestones");
			return Response.json({ success: true, milestone, message, cleanedRecordIds, notCleaned });
		} catch (error) {
			// The milestone is gone even though a later step failed, so clients must reload.
			if (readMovedState(error, "deleteState")) this.broadcastDataUpdated("milestones");
			return this.milestoneMutationErrorResponse(error, "Error deleting milestone");
		}
	}

	private async handleReorderTask(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const taskId = typeof body.taskId === "string" ? body.taskId : "";
			const targetStatus = typeof body.targetStatus === "string" ? body.targetStatus : "";
			const orderedTaskIds = Array.isArray(body.orderedTaskIds) ? body.orderedTaskIds : [];
			const targetMilestone =
				typeof body.targetMilestone === "string"
					? body.targetMilestone
					: body.targetMilestone === null
						? null
						: undefined;

			if (!taskId || !targetStatus || orderedTaskIds.length === 0) {
				return Response.json(
					{ error: "Missing required fields: taskId, targetStatus, and orderedTaskIds" },
					{ status: 400 },
				);
			}

			const { updatedTask, changedTasks } = await this.core.reorderTask({
				taskId,
				targetStatus,
				force: body.force === true,
				orderedTaskIds,
				targetMilestone,
				commitMessage: `Reorder tasks in ${targetStatus}`,
			});

			return Response.json({ success: true, task: taskRow(updatedTask), changedTasks: changedTasks.map(taskRow) });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			const message = error instanceof Error ? error.message : "Failed to reorder task";
			if (isAmbiguousTaskIdError(error)) {
				return Response.json({ error: message }, { status: 409 });
			}
			// Cross-branch and validation errors are client errors (400), not server errors (500)
			const isCrossBranchError = message.includes("exists in branch");
			const isValidationError = message.includes("not found") || message.includes("Missing required");
			const status = isCrossBranchError || isValidationError ? 400 : 500;
			if (status === 500) {
				console.error("Error reordering task:", error);
			}
			return Response.json({ error: message }, { status });
		}
	}

	private async handleMoveTasks(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const taskIds = Array.isArray(body.taskIds) ? body.taskIds.filter((id: unknown) => typeof id === "string") : [];
			const targetStatus = typeof body.targetStatus === "string" ? body.targetStatus : "";
			// Same shape as the reorder endpoint: a string names a lane, null is the no-milestone lane,
			// and an absent field leaves each task's milestone alone.
			const targetMilestone =
				typeof body.targetMilestone === "string"
					? body.targetMilestone
					: body.targetMilestone === null
						? null
						: undefined;

			if (taskIds.length === 0 || !targetStatus) {
				return Response.json({ error: "Missing required fields: taskIds and targetStatus" }, { status: 400 });
			}

			const { movedTasks, changedTasks, failures } = await this.core.moveTasksToStatus({
				taskIds,
				targetStatus,
				force: body.force === true,
				targetMilestone,
				commitMessage: `Move ${taskIds.length} tasks to ${targetStatus}`,
			});

			return Response.json({
				success: failures.length === 0,
				tasks: movedTasks.map(taskRow),
				changedTasks: changedTasks.map(taskRow),
				failures,
			});
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			const message = error instanceof Error ? error.message : "Failed to move tasks";
			const isValidationError = message.includes("required");
			if (!isValidationError) {
				console.error("Error moving tasks:", error);
			}
			return Response.json({ error: message }, { status: isValidationError ? 400 : 500 });
		}
	}

	private async handleGetDuplicateTasks(): Promise<Response> {
		try {
			await this.ensureServicesReady();
			const plan = await this.core.previewProjectDuplicateIdRepair();
			return Response.json({ ...plan, groups: duplicateGroupRows(plan.groups) });
		} catch (error) {
			return Response.json({ error: String(error) }, { status: 500 });
		}
	}

	private async handleRepairDuplicateTasks(req: Request): Promise<Response> {
		try {
			const body = (await req.json()) as { fingerprint?: unknown };
			const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.trim() : "";
			if (!fingerprint) {
				return Response.json({ error: "A repair preview fingerprint is required." }, { status: 400 });
			}
			const result = await this.core.repairProjectDuplicateIds(fingerprint);
			if ((result.remainingContentGroups?.length ?? 0) === 0 && result.changes.some((change) => Boolean(change.kind))) {
				this.broadcastDataUpdated();
			}
			return Response.json({ ...result, remainingGroups: duplicateGroupRows(result.remainingGroups) });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const status = message.includes("changed after the preview") ? 409 : 400;
			return Response.json({ error: message }, { status });
		}
	}

	private async handleCleanupPreview(req: Request): Promise<Response> {
		try {
			const url = new URL(req.url);
			const ageParam = url.searchParams.get("age");

			if (!ageParam) {
				return Response.json({ error: "Missing age parameter" }, { status: 400 });
			}

			const age = Number.parseInt(ageParam, 10);
			if (Number.isNaN(age) || age < 0) {
				return Response.json({ error: "Invalid age parameter" }, { status: 400 });
			}

			const tasksToCleanup = await this.core.getTerminalStatusTasksByAge(age);

			// Return preview of tasks to be cleaned up
			const preview = tasksToCleanup.map((task) => ({
				id: task.id,
				title: task.title,
				updatedDate: task.updatedDate,
				createdDate: task.createdDate,
			}));

			return Response.json({
				count: preview.length,
				tasks: preview,
			});
		} catch (error) {
			console.error("Error getting cleanup preview:", error);
			return Response.json({ error: "Failed to get cleanup preview" }, { status: 500 });
		}
	}

	private async handleCleanupExecute(req: Request): Promise<Response> {
		try {
			// The browser posts the IDs its preview showed, as `backlog cleanup` passes the IDs it listed,
			// so a task that became eligible after the preview is not archived.
			const body = (await req.json().catch(() => null)) as { taskIds?: unknown } | null;
			const taskIds = body?.taskIds;
			if (
				!Array.isArray(taskIds) ||
				taskIds.length === 0 ||
				!taskIds.every((id): id is string => typeof id === "string" && id.trim() !== "")
			) {
				return Response.json({ error: "taskIds must be a non-empty list of task IDs" }, { status: 400 });
			}
			const totalCount = taskIds.length;

			const result = await this.core.archiveTerminalStatusTasks(taskIds);
			const lines = formatCleanupResult(result, totalCount);
			for (const line of lines.failed) console.error(line);

			// Notify listeners to refresh
			this.broadcastDataUpdated();

			return Response.json({
				success: true,
				movedCount: result.archivedTaskIds.length,
				totalCount,
				failedTasks: result.failures.length > 0 ? result.failures.map((failure) => failure.taskId) : undefined,
				message: [...lines.skipped, ...lines.failed, lines.summary].join("\n"),
			});
		} catch (error) {
			console.error("Error executing cleanup:", error);
			return Response.json({ error: "Failed to execute cleanup" }, { status: 500 });
		}
	}

	private async handleGetStatistics(req?: Request): Promise<Response> {
		try {
			const rawDays = req ? new URL(req.url).searchParams.get("days") : null;
			const windowDays = parseStatisticsWindowParam(rawDays);
			if (windowDays === "invalid") {
				return Response.json(
					{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
					{ status: 400 },
				);
			}

			const servicesWereReady = this.servicesInitialized;
			const store = await this.getContentStoreInstance();
			const currentConfig = await this.core.filesystem.loadConfig();
			await store.ensureConfigWatcher();
			if (servicesWereReady) await this.core.refreshTasksForTaskRead();
			const statistics = await loadSingleProjectStatistics(this.core, {
				projectId: this.id,
				windowDays,
				corpus: store.getTaskCorpusSnapshot(),
				currentConfig,
			});

			return Response.json(statisticsWithTaskRows(statistics));
		} catch (error) {
			console.error("Error getting statistics:", error);
			return Response.json({ error: "Failed to get statistics" }, { status: 500 });
		}
	}

	private async handleGetStatus(): Promise<Response> {
		try {
			const config = await this.core.filesystem.loadConfig();
			const backlogResolution = this.core.filesystem.resolveBacklogDirectoryInfo();
			return Response.json({
				initialized: !!config,
				defaultProjectName: defaultProjectName(this.core.filesystem.rootDir, config),
				projectPath: this.core.filesystem.rootDir,
				backlogDirectory: backlogResolution.backlogDir,
				backlogDirectorySource: backlogResolution.source,
				configLocation: backlogResolution.configSource,
				rootConfigPath: backlogResolution.rootConfigPath,
			});
		} catch (error) {
			console.error("Error getting status:", error);
			return Response.json({
				initialized: false,
				defaultProjectName: defaultProjectName(this.core.filesystem.rootDir),
				projectPath: this.core.filesystem.rootDir,
				backlogDirectory: null,
				backlogDirectorySource: null,
				configLocation: null,
				rootConfigPath: null,
			});
		}
	}

	private async handleInit(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const projectName = typeof body.projectName === "string" ? body.projectName.trim() : "";
			const backlogDirectory = typeof body.backlogDirectory === "string" ? body.backlogDirectory.trim() : undefined;
			const backlogDirectorySource =
				body.backlogDirectorySource === "backlog" ||
				body.backlogDirectorySource === ".backlog" ||
				body.backlogDirectorySource === "custom"
					? body.backlogDirectorySource
					: undefined;
			const configLocation =
				body.configLocation === "folder" || body.configLocation === "root" ? body.configLocation : undefined;
			const filesystemOnly = parseOptionalBoolean(body.filesystemOnly) ?? false;
			const advancedConfig = { ...(body.advancedConfig || {}) };
			// The browser cannot choose a command for this server to run, as in Settings: Open in editor runs
			// defaultEditor, so it is set with `backlog config` only.
			delete advancedConfig.defaultEditor;

			// Input validation (browser layer responsibility)
			if (!projectName) {
				return Response.json({ error: "Project name is required" }, { status: 400 });
			}
			const taskPrefixError = getTaskPrefixError(
				typeof advancedConfig.taskPrefix === "string" ? advancedConfig.taskPrefix : "",
			);
			if (taskPrefixError) {
				return Response.json({ error: taskPrefixError }, { status: 400 });
			}

			// Check if already initialized (for browser, we don't allow re-init)
			const existingConfig = await this.core.filesystem.loadConfig();
			if (existingConfig) {
				return Response.json({ error: "Project is already initialized" }, { status: 400 });
			}

			// Call shared core init function
			const result = await initializeProject(this.core, {
				projectName,
				backlogDirectory,
				backlogDirectorySource,
				configLocation,
				filesystemOnly,
				advancedConfig,
				existingConfig: null,
			});

			// Ensure config watcher is set up now that config file exists
			if (this.contentStore) {
				await this.contentStore.ensureConfigWatcher();
			}

			return Response.json({
				success: result.success,
				projectName: result.projectName,
			});
		} catch (error) {
			console.error("Error initializing project:", error);
			const message = error instanceof Error ? error.message : "Failed to initialize project";
			return Response.json({ error: message }, { status: 500 });
		}
	}
}
