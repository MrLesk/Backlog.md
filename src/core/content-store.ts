import { type FSWatcher, watch } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { FileSystem, WorkingCopyTaskScan } from "../file-system/operations.ts";
import { checkoutVersion } from "../file-system/stable-read.ts";
import { parseDecision, parseDocument } from "../markdown/parser.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type { BacklogConfig, Decision, Document, Task, TaskListFilter } from "../types/index.ts";
import { watchConfigFile } from "../utils/config-watcher.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { documentIdsEqual, documentStoreKey, isDocumentFileSelector } from "../utils/document-id.ts";
import { isWithin } from "../utils/path-within.ts";
import { getRevision } from "../utils/revision.ts";
import { normalizeTaskId, taskIdsEqual } from "../utils/task-path.ts";
import { applyTaskFilters } from "../utils/task-search.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";
import { hasTaskChanged } from "../utils/task-watcher.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import type { TaskIdentityIndex, TaskIdentityResolution, TaskMutationResolution } from "./task-identity-index.ts";
import type { BranchTaskStateEntry } from "./task-loader.ts";

export interface TaskCorpusSnapshot {
	tasks: Task[];
	activeTasks: Task[];
	archivedTasks: Task[];
	identityIndex?: TaskIdentityIndex;
	branchStateEntries?: BranchTaskStateEntry[];
	config?: BacklogConfig | null;
}

type TaskLoaderResult = Task[] | TaskCorpusSnapshot;
type ProgressCallback = (message: string) => void;

export interface ContentLoadOptions {
	scope?: "tasks" | "all";
	progress?: ProgressCallback;
}

/** publish: false requests a load whose result must not be installed as shared cross-branch state. */
type TaskLoaderOptions = { publish?: boolean };

interface ContentSnapshot {
	tasks: Task[];
	documents: Document[];
	decisions: Decision[];
}

type ContentStoreEventType = "ready" | "tasks" | "documents" | "decisions";
type ContentCollection = "tasks" | "documents" | "decisions";

export type ContentStoreEvent =
	| { type: "ready"; snapshot: ContentSnapshot; version: number }
	| { type: "tasks"; tasks: Task[]; snapshot: ContentSnapshot; version: number }
	| { type: "documents"; documents: Document[]; snapshot: ContentSnapshot; version: number }
	| { type: "decisions"; decisions: Decision[]; snapshot: ContentSnapshot; version: number }
	| { type: "config"; config: BacklogConfig; snapshot: ContentSnapshot; version: number };

export type ContentStoreListener = (event: ContentStoreEvent) => void;

interface WatchHandle {
	stop(): void;
}

interface PublicationOwner {
	root: string;
}

interface DeferredRecheck {
	epoch: number;
	attempt: number;
	budgetRefreshed: boolean;
	timer: ReturnType<typeof setTimeout> | null;
	reconcile: () => Promise<boolean>;
}

type TaskLookup = { state: "found"; item: Task } | { state: "absent" } | { state: "incomplete" };

const CONTENT_RETRY_ATTEMPTS = 12;
const CONTENT_RETRY_DELAY_MS = 75;

/** Docs-relative path a watcher event refers to, or null when it cannot be expressed as one. */
function watchedDocumentPath(docsDir: string, absolutePath: string, relativePath: string | null): string | null {
	try {
		const path = (relativePath ?? relative(docsDir, absolutePath)).split(sep).join("/");
		return isDocumentFileSelector(path) ? path : null;
	} catch {
		return null;
	}
}

/**
 * The paths in `directory` whose changes no watcher reports, because they lie somewhere else: links, and the Markdown
 * files of a folder below `docsDir` that is reached through a link.
 */
async function linkedPaths(directory: string, docsDir?: string): Promise<string[]> {
	try {
		const behindLink = docsDir !== undefined && !isWithin(await realpath(docsDir), directory);
		const entries = await readdir(directory, { withFileTypes: true });
		return entries
			.filter((entry) => entry.isSymbolicLink() || (behindLink && isDocumentFileSelector(entry.name)))
			.map((entry) => join(directory, entry.name));
	} catch {
		// A folder such as `completed` need not exist.
		return [];
	}
}

export class ContentStore {
	private initialized: ContentLoadOptions["scope"];
	private initializing: Promise<void> | null = null;
	private version = 0;

	private readonly tasks = new Map<string, Task>();
	private readonly documents = new Map<string, Document>();
	private readonly decisions = new Map<string, Decision>();

	private cachedTasks: Task[] = [];
	private activeTasks: Task[] = [];
	private archivedTasks: Task[] = [];
	private taskIdentityIndex?: TaskIdentityIndex;
	private branchTaskStateEntries: BranchTaskStateEntry[] = [];
	private taskCorpusConfig: BacklogConfig | null | undefined;
	private cachedDocuments: Document[] = [];
	private cachedDecisions: Decision[] = [];

	private readonly listeners = new Set<ContentStoreListener>();
	private readonly rootWatchers: WatchHandle[] = [];
	private configWatcher: WatchHandle | null = null;
	private configWatcherPath: string | null = null;
	private restoreFilesystemPatch?: () => void;
	private chainTail: Promise<void> = Promise.resolve();
	private rootWatchersInitialized = false;
	private configWatcherActive = false;
	private rootWatcherEpoch = 0;
	private readonly contentRefreshGenerations: Record<ContentCollection, number> = {
		tasks: 0,
		documents: 0,
		decisions: 0,
	};
	private readonly contentItemGenerations: Record<ContentCollection, Map<string, number>> = {
		tasks: new Map(),
		documents: new Map(),
		decisions: new Map(),
	};
	private readonly contentItemVersions: Record<ContentCollection, Map<string, number>> = {
		tasks: new Map(),
		documents: new Map(),
		decisions: new Map(),
	};
	private readonly contentItemPublicationRoots: Record<ContentCollection, Map<string, string>> = {
		tasks: new Map(),
		documents: new Map(),
		decisions: new Map(),
	};
	private readonly pendingTaskPublications = new Map<string, { root: string; task: Task }>();
	private publishedRoot: string;
	private boundBacklogDir: string | null = null;
	private closed = false;
	private readonly deferredRechecks = new Map<string, DeferredRecheck>();
	private taskBatchDepth = 0;
	private pendingTaskNotification = false;
	private readonly startupEvents: Array<() => Promise<void>> = [];
	private localTaskRefreshPromise: Promise<WorkingCopyTaskScan | undefined> | null = null;

	private attachWatcherErrorHandler(watcher: FSWatcher, context: string): void {
		watcher.on("error", (error) => {
			if (process.env.DEBUG) {
				console.warn(`Watcher error (${context})`, error);
			}
		});
	}

	constructor(
		private readonly filesystem: FileSystem,
		private readonly taskLoader?: (
			progressCallback?: ProgressCallback,
			options?: TaskLoaderOptions,
		) => Promise<TaskLoaderResult>,
		private readonly enableWatchers = false,
	) {
		this.publishedRoot = this.currentRoot();
		this.patchFilesystem();
	}

	subscribe(listener: ContentStoreListener, { emitCurrent = true } = {}): () => void {
		this.assertOpen();
		this.listeners.add(listener);

		if (this.initialized === "all") {
			if (emitCurrent) listener({ type: "ready", snapshot: this.getSnapshot(), version: this.version });
		} else {
			void this.ensureInitialized();
		}

		return () => {
			this.listeners.delete(listener);
		};
	}

	async ensureInitialized({ scope = "all", progress }: ContentLoadOptions = {}): Promise<ContentSnapshot> {
		this.assertOpen();
		// A full read arriving during a task scan waits for it, then loads a complete snapshot.
		const requested = this.enableWatchers ? "all" : scope;
		while (!this.initialized || (requested === "all" && this.initialized === "tasks")) {
			this.initializing ??= this.loadInitialData({ scope: requested, progress }).finally(() => {
				this.initializing = null;
			});
			await this.initializing;
		}
		return this.getSnapshot();
	}

	isInitialized(): boolean {
		return this.initialized !== undefined;
	}

	async refreshTasks(): Promise<void> {
		this.assertOpen();
		if (!this.initialized) {
			await this.ensureInitialized();
			return;
		}
		const epoch = this.rootWatcherEpoch;
		await this.enqueueRoot(epoch, async () => {
			await this.refreshTasksFromDisk(undefined, epoch);
		});
	}

	/** A branch change can affect the library as well as tasks, even if a task event was already sent. */
	async refreshBranchSources(): Promise<void> {
		await this.refreshTasks();
		if (!this.closed) this.notify("ready");
	}

	async refreshContentRecords(): Promise<void> {
		this.assertOpen();
		if (this.initialized !== "all") {
			await this.ensureInitialized();
			return;
		}
		const epoch = this.rootWatcherEpoch;
		await this.enqueueRoot(epoch, async () => {
			await this.refreshDocumentsFromDisk(undefined, epoch);
			await this.refreshDecisionsFromDisk(undefined, epoch);
		});
	}

	async refreshLocalTaskCorpus(): Promise<void> {
		if (!this.initialized) {
			await this.ensureInitialized();
			return;
		}
		// A refresh that is already running may have read a task before another program saved it. Every refresh that starts
		// later is new enough for this call. The await saves a second read also when none is running: all calls of the same
		// moment come here before the first of them starts a refresh, so they share that one.
		const earlierScan = await this.localTaskRefreshPromise;
		if (await earlierScan?.directoriesUnchanged()) return;
		if (!this.localTaskRefreshPromise) {
			const epoch = this.rootWatcherEpoch;
			let finishedScan: WorkingCopyTaskScan | undefined;
			const refresh = this.enqueueRoot(epoch, async () => {
				const targetRoot = this.currentRoot();
				const generation = this.nextContentRefreshGeneration("tasks");
				const versionsBeforeLoad = new Map(this.contentItemVersions.tasks);
				const loaded = await this.filesystem.readWorkingCopyTaskLists();
				if (
					!this.isRootWatcherCurrent(epoch) ||
					targetRoot !== this.currentRoot() ||
					!this.isContentRefreshCurrent("tasks", generation)
				) {
					return;
				}
				const { activeTasks, archivedTasks } = this.mergeConcurrentWorkingCopyTasks(
					loaded.activeTasks,
					loaded.archivedTasks,
					versionsBeforeLoad,
					targetRoot,
				);
				const nextIndex = this.taskIdentityIndex?.withWorkingCopyCorpus(activeTasks, archivedTasks);
				// Compare every identity on both sides. The visible cache keeps only one row per ID.
				const previousTasks = this.taskIdentityIndex?.getTasks(false) ?? this.activeTasks;
				const nextTasks = nextIndex?.getTasks(false) ?? activeTasks;
				const changed =
					this.hasTaskListChanged(previousTasks, nextTasks) ||
					this.taskIdentityIndex?.getFingerprint() !== nextIndex?.getFingerprint();

				this.activeTasks = activeTasks;
				this.archivedTasks = archivedTasks;
				this.taskIdentityIndex = nextIndex;
				this.replaceVisibleTasks(nextTasks);
				if (changed) this.publishTaskChange();
				finishedScan = loaded;
			}).then(() => finishedScan);
			this.localTaskRefreshPromise = refresh;
			const clearRefreshPromise = () => {
				if (this.localTaskRefreshPromise === refresh) this.localTaskRefreshPromise = null;
			};
			void refresh.then(clearRefreshPromise, clearRefreshPromise);
		}
		await this.localTaskRefreshPromise;
	}

	getTasks(filter?: TaskListFilter): Task[] {
		if (!this.initialized) {
			throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		}

		return filter ? applyTaskFilters(this.cachedTasks, filter) : this.cachedTasks.slice();
	}

	getTaskCorpusSnapshot(): TaskCorpusSnapshot {
		if (!this.initialized) throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		return {
			tasks: this.cachedTasks.slice(),
			activeTasks: this.activeTasks.slice(),
			archivedTasks: this.archivedTasks.slice(),
			identityIndex: this.taskIdentityIndex,
			branchStateEntries: this.branchTaskStateEntries.slice(),
			config: this.taskCorpusConfig,
		};
	}

	resolveTaskForRead(taskId: string): TaskIdentityResolution {
		if (!this.initialized) throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		if (this.taskIdentityIndex) return this.taskIdentityIndex.resolveForRead(taskId);
		const task = this.cachedTasks.find((candidate) => taskIdsEqual(candidate.id, taskId));
		return task ? { status: "found", task: taskWithDetails(task) } : { status: "not-found" };
	}

	resolveTaskForMutation(taskId: string): TaskMutationResolution {
		if (!this.initialized) throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		if (this.taskIdentityIndex) return this.taskIdentityIndex.resolveForMutation(taskId);
		return this.resolveTaskForRead(taskId);
	}

	upsertTask(task: Task, owner?: PublicationOwner, replacedPath?: string): void {
		if (!this.canPublishContent()) {
			return;
		}
		const publicationRoot = task.filePath
			? resolve(dirname(dirname(task.filePath)))
			: owner
				? resolve(owner.root)
				: null;
		if (!publicationRoot) {
			return;
		}
		if (publicationRoot !== this.currentRoot()) {
			return;
		}
		const normalizedId = normalizeTaskId(task.id);
		const previous =
			publicationRoot === this.publishedRoot
				? this.tasks.get(task.id)
				: this.pendingTaskPublications.get(normalizedId)?.task;
		if (previous && !hasTaskChanged(previous, task)) {
			return;
		}
		this.nextContentItemGeneration("tasks", normalizedId);
		this.nextContentItemVersion("tasks", normalizedId, publicationRoot);
		if (publicationRoot !== this.publishedRoot) {
			this.pendingTaskPublications.set(normalizedId, { root: publicationRoot, task });
			return;
		}
		if (task.branch && this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withRecord({
				id: task.id,
				type: "task",
				branch: task.branch,
				path: task.filePath ?? `${task.branch}:${task.id}`,
				lastModified:
					task.lastModified ??
					(task.updatedDate ? (parseStoredUtcDate(task.updatedDate) ?? new Date(Number.NaN)) : new Date(0)),
				task,
			});
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
			this.publishTaskChange();
			return;
		}
		this.activeTasks = this.activeTasks.filter(
			(candidate) =>
				candidate.filePath !== task.filePath &&
				(!replacedPath || candidate.filePath !== replacedPath) &&
				(candidate.filePath !== undefined || task.filePath !== undefined || !taskIdsEqual(candidate.id, task.id)),
		);
		this.activeTasks.push(task);
		if (this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withWorkingCopyCorpus(this.activeTasks, this.archivedTasks);
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
		} else {
			this.tasks.set(task.id, task);
			this.cachedTasks = sortByTaskId(Array.from(this.tasks.values()));
		}
		this.publishTaskChange();
	}

	async batchTaskUpdates<T>(operation: () => Promise<T>): Promise<T> {
		this.taskBatchDepth += 1;
		try {
			return await operation();
		} finally {
			this.taskBatchDepth -= 1;
			if (this.taskBatchDepth === 0 && this.pendingTaskNotification) {
				this.pendingTaskNotification = false;
				if (this.initialized) this.notify("tasks");
			}
		}
	}

	private publishTaskChange(): void {
		if (!this.initialized) return;
		if (this.taskBatchDepth > 0) this.pendingTaskNotification = true;
		else this.notify("tasks");
	}

	/** Publish the complete result of a lifecycle move, or remove the identity when no task remains. */
	transitionTask(taskId: string, resultingTask?: Task): void {
		const activeTasks = this.activeTasks.filter((task) => !taskIdsEqual(task.id, taskId));
		const archivedTasks = this.archivedTasks.filter((task) => !taskIdsEqual(task.id, taskId));
		if (resultingTask) {
			const targetTasks = resultingTask.source === "archived" ? archivedTasks : activeTasks;
			targetTasks.push(resultingTask);
		}
		if (
			activeTasks.length === this.activeTasks.length &&
			archivedTasks.length === this.archivedTasks.length &&
			!resultingTask
		)
			return;
		const normalizedId = normalizeTaskId(taskId);
		this.nextContentItemGeneration("tasks", normalizedId);
		this.nextContentItemVersion("tasks", normalizedId, this.currentRoot());
		this.activeTasks = activeTasks;
		this.archivedTasks = archivedTasks;
		if (this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withWorkingCopyCorpus(this.activeTasks, this.archivedTasks);
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
		} else {
			this.replaceVisibleTasks(this.activeTasks);
		}
		this.publishTaskChange();
	}

	/**
	 * Republish one record that stays in the archived corpus, keyed by its file path.
	 *
	 * Not {@link transitionTask}: that one clears an identity out of both corpora, which is right
	 * for archive, restore or removal, but here it would also evict a *different* file
	 * claiming the same ID. A contested identity must stay contested - dissolving it would let a
	 * later read report one of the claimants as simply missing - so this touches only the entries
	 * holding this path, including the active copy the shared save publication writes for any file.
	 */
	refreshArchivedTask(task: Task): void {
		if (!this.canPublishContent()) return;
		const filePath = task.filePath;
		if (!filePath) return;

		const activeTasks = this.activeTasks.filter((candidate) => candidate.filePath !== filePath);
		const archivedTasks = this.archivedTasks.filter((candidate) => candidate.filePath !== filePath);
		archivedTasks.push({ ...task, source: "archived" });

		const normalizedId = normalizeTaskId(task.id);
		this.nextContentItemGeneration("tasks", normalizedId);
		this.nextContentItemVersion("tasks", normalizedId, this.currentRoot());
		this.activeTasks = activeTasks;
		this.archivedTasks = archivedTasks;
		if (this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withWorkingCopyCorpus(this.activeTasks, this.archivedTasks);
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
		} else {
			this.replaceVisibleTasks(this.activeTasks);
		}
		this.publishTaskChange();
	}

	getDocuments(): Document[] {
		if (this.initialized !== "all") {
			throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		}
		return this.cachedDocuments.slice();
	}

	getDecisions(): Decision[] {
		if (this.initialized !== "all") {
			throw new Error("ContentStore not initialized. Call ensureInitialized() first.");
		}
		return this.cachedDecisions.slice();
	}

	getSnapshot(): ContentSnapshot {
		return {
			tasks: this.cachedTasks.slice(),
			documents: this.cachedDocuments.slice(),
			decisions: this.cachedDecisions.slice(),
		};
	}

	dispose(): void {
		if (this.closed) {
			return;
		}
		this.closed = true;
		this.invalidateRootWatchers();
		this.stopConfigWatcher();
		if (this.restoreFilesystemPatch) {
			this.restoreFilesystemPatch();
			this.restoreFilesystemPatch = undefined;
		}
		this.pendingTaskPublications.clear();
		this.listeners.clear();
		this.initializing = null;
	}

	private emit(event: ContentStoreEvent): void {
		if (this.closed) {
			return;
		}
		for (const listener of [...this.listeners]) {
			listener(event);
		}
	}

	private notify(type: ContentStoreEventType): void {
		if (this.closed || this.initialized !== "all") {
			return;
		}
		this.version += 1;
		const snapshot = this.getSnapshot();

		if (type === "tasks") {
			this.emit({ type, tasks: snapshot.tasks, snapshot, version: this.version });
			return;
		}

		if (type === "documents") {
			this.emit({ type, documents: snapshot.documents, snapshot, version: this.version });
			return;
		}

		if (type === "decisions") {
			this.emit({ type, decisions: snapshot.decisions, snapshot, version: this.version });
			return;
		}

		this.emit({ type: "ready", snapshot, version: this.version });
	}

	private notifyConfig(config: BacklogConfig): void {
		if (this.closed || this.initialized !== "all") {
			return;
		}
		this.version += 1;
		this.emit({ type: "config", config, snapshot: this.getSnapshot(), version: this.version });
	}

	private assertOpen(): void {
		if (this.closed) {
			throw new Error("ContentStore has been disposed.");
		}
	}

	private canPublishContent(): boolean {
		return !this.closed && (this.isInitialized() || this.initializing !== null);
	}

	private currentRoot(): string {
		return resolve(this.filesystem.backlogDir);
	}

	private isPublicationOwnerCurrent(owner: PublicationOwner): boolean {
		return !this.closed && owner.root === this.currentRoot();
	}

	private tasksForPublicationRoot(root: string): Task[] {
		const tasks = new Map(this.cachedTasks.map((task) => [normalizeTaskId(task.id), task]));
		for (const [id, publication] of this.pendingTaskPublications) {
			if (publication.root === root) {
				tasks.set(id, publication.task);
			}
		}
		return [...tasks.values()];
	}

	private async loadInitialData(options: ContentLoadOptions): Promise<void> {
		let ready = false;
		for (let attempt = 0; attempt < 12 && !ready; attempt += 1) {
			if (this.closed) {
				throw new Error("ContentStore has been disposed.");
			}
			const owner: PublicationOwner = { root: this.currentRoot() };
			if (this.enableWatchers) await this.filesystem.ensureBacklogStructure();
			if (!this.isPublicationOwnerCurrent(owner)) {
				continue;
			}

			// Bind before the initial scan. Events during the scan are replayed
			// against the complete index before publishing the first view.
			if (this.enableWatchers) await this.setupWatchers();
			this.startupEvents.length = 0;
			const epoch = this.rootWatcherEpoch;
			const attemptLoaded = await this.loadCurrentContent(epoch, options);
			if (!this.isPublicationOwnerCurrent(owner)) {
				this.invalidateRootWatchers();
				continue;
			}
			if (!attemptLoaded) continue;

			if (this.enableWatchers) {
				await this.ensureConfigWatcher();
				if (
					this.publishedRoot !== this.currentRoot() ||
					(this.rootWatchersInitialized && !this.hasCurrentRootWatchers())
				) {
					this.invalidateRootWatchers();
					continue;
				}
			}
			// A checkout can replace thousands of files. Rescan once for a burst.
			if (this.startupEvents.length > 64) continue;
			while (this.startupEvents.length && this.startupEvents.length <= 64 && this.isRootWatcherCurrent(epoch)) {
				const batch = this.startupEvents.splice(0);
				for (const update of batch) await update();
			}
			ready =
				this.startupEvents.length === 0 && this.isRootWatcherCurrent(epoch) && this.isPublicationOwnerCurrent(owner);
		}
		if (!ready) {
			if (this.closed) {
				throw new Error("ContentStore has been disposed.");
			}
			throw new Error("ContentStore initialization could not stabilize after concurrent changes.");
		}

		this.initialized = options.scope ?? "all";
		this.notify("ready");
	}

	private async setupWatchers(): Promise<void> {
		if (this.closed) return;
		if (!this.rootWatchersInitialized) {
			const epoch = this.rootWatcherEpoch + 1;
			this.rootWatcherEpoch = epoch;
			this.boundBacklogDir = this.filesystem.backlogDir;
			try {
				await this.bindRootWatchers(epoch);
			} catch (error) {
				if (process.env.DEBUG) {
					console.error("Failed to initialize content watchers", error);
				}
			}
		}
	}

	/**
	 * Retry setting up the config watcher after initialization.
	 * Called when the config file is created after the server started.
	 */
	async ensureConfigWatcher(): Promise<void> {
		if (this.closed) {
			return;
		}
		const rootNeedsReconciliation =
			this.canPublishContent() &&
			this.enableWatchers &&
			(!this.hasCurrentRootWatchers() || this.publishedRoot !== this.currentRoot());
		const configPath = resolve(this.filesystem.configFilePath);
		if (!this.configWatcherActive || this.configWatcherPath !== configPath) {
			this.stopConfigWatcher();
			try {
				const configWatcher = this.createConfigWatcher();
				if (configWatcher) {
					this.configWatcher = configWatcher;
					this.configWatcherPath = configPath;
					this.configWatcherActive = true;
				}
			} catch (error) {
				if (process.env.DEBUG) {
					console.error("Failed to setup config watcher after init", error);
				}
			}
		}

		if (rootNeedsReconciliation) {
			const config = await this.filesystem.loadConfig();
			if (config && !this.closed) {
				await this.handleConfigChanged(config, true);
			}
		}
	}

	private createConfigWatcher(): WatchHandle | null {
		return watchConfigFile(this.filesystem, {
			onConfigChanged: async (config) => {
				if (config) {
					await this.handleConfigChanged(config);
				}
			},
		});
	}

	private async handleConfigChanged(config: BacklogConfig, bestEffortWatcherBinding = false): Promise<void> {
		if (this.closed) return;

		const nextBacklogDir = resolve(this.filesystem.backlogDir);
		const transitionOwner: PublicationOwner = { root: nextBacklogDir };
		const previousBacklogDir = this.boundBacklogDir ? resolve(this.boundBacklogDir) : null;
		const rootChanged = previousBacklogDir !== null && previousBacklogDir !== nextBacklogDir;
		const needsRootWatcher = !this.hasCurrentRootWatchers();
		let transitionEpoch = this.rootWatcherEpoch;

		if (rootChanged) {
			this.invalidateRootWatchers();
			transitionEpoch = this.rootWatcherEpoch;
		}

		await this.enqueue(async () => {
			if (
				this.closed ||
				(rootChanged && transitionEpoch !== this.rootWatcherEpoch) ||
				!this.isPublicationOwnerCurrent(transitionOwner)
			)
				return;

			if (this.enableWatchers) await this.filesystem.ensureBacklogStructure();
			if (
				this.closed ||
				(rootChanged && transitionEpoch !== this.rootWatcherEpoch) ||
				!this.isPublicationOwnerCurrent(transitionOwner)
			)
				return;

			if (rootChanged || needsRootWatcher) {
				this.boundBacklogDir = nextBacklogDir;
				try {
					await this.bindRootWatchers(transitionEpoch);
				} catch (error) {
					if (process.env.DEBUG) {
						console.error("Failed to reconcile content watchers", error);
					}
					if (!bestEffortWatcherBinding) {
						throw error;
					}
				}
				if (!this.isRootWatcherCurrent(transitionEpoch) || !this.isPublicationOwnerCurrent(transitionOwner)) return;
			}
			if (!this.isPublicationOwnerCurrent(transitionOwner)) return;

			const loaded = await this.loadCurrentContent(transitionEpoch);
			if (!loaded) return;
			this.notifyConfig(config);
		});
	}

	private async bindRootWatchers(epoch: number): Promise<void> {
		if (this.closed || epoch !== this.rootWatcherEpoch || this.rootWatchersInitialized) return;
		const created: WatchHandle[] = [];
		try {
			created.push(await this.createTaskWatcher(epoch));
			created.push(this.createDecisionWatcher(epoch));
			created.push(await this.createDocumentWatcher(epoch));
			created.push(await this.checkWatchedDirectories(epoch));
			if (!this.isRootWatcherCurrent(epoch)) {
				for (const watcher of created) watcher.stop();
				return;
			}
			this.rootWatchers.push(...created);
			this.rootWatchersInitialized = true;
		} catch (error) {
			for (const watcher of created) {
				try {
					watcher.stop();
				} catch {}
			}
			throw error;
		}
	}

	/** Some systems omit rename or unlink events, especially for files created
	 * with a hard link. Check directory membership without reopening every task.
	 * A watcher does not report a change behind a link, so also check the times of linked files and folders. */
	private async checkWatchedDirectories(epoch: number): Promise<WatchHandle> {
		const fs = this.filesystem;
		const taskDirs = [fs.tasksDir, fs.completedTasksDir, fs.archiveTasksDir];
		const versions = new Map<string, bigint>();
		const timeChanged = async (path: string) => {
			const time = await stat(path, { bigint: true }).then(
				// A linked file that is not Markdown holds no record. A log, for example, may change all the time.
				(info) => (info.isDirectory() || isDocumentFileSelector(basename(path)) ? info.mtimeNs : 0n),
				() => -1n,
			);
			const previous = versions.get(path);
			versions.set(path, time);
			return previous !== undefined && previous !== time;
		};
		const anyTimeChanged = async (paths: string[]) => (await Promise.all(paths.map(timeChanged))).includes(true);
		// Record the initial times of newly found files before the refresh that publishes them.
		// Otherwise the next edit can become the baseline and go unnoticed.
		const follow = async (folders: () => Promise<string[]>, docsDir?: string) => {
			let directories: string[] = [];
			let links: string[] = [];
			const scan = async () => {
				directories = await folders();
				links = (await Promise.all(directories.map((directory) => linkedPaths(directory, docsDir)))).flat();
				await anyTimeChanged([...directories, ...links]);
			};
			await scan();
			return async () => {
				if (!(await anyTimeChanged(directories))) return anyTimeChanged(links);
				await scan();
				return true;
			};
		};
		const tasksChanged = await follow(async () => taskDirs);
		const decisionsChanged = await follow(async () => [fs.decisionsDir]);
		const documentsChanged = await follow(async () => {
			const folders = await fs.activeDocumentFolders();
			return folders.length ? folders : [fs.docsDir];
		}, fs.docsDir);
		let busy = false;
		const timer = setInterval(() => {
			if (busy || !this.initialized || !this.isRootWatcherCurrent(epoch)) return;
			busy = true;
			void this.enqueueRoot(epoch, async () => {
				if (await tasksChanged()) await this.refreshTasksFromDisk(undefined, epoch);
				if (await decisionsChanged()) await this.refreshDecisionsFromDisk(undefined, epoch);
				if (await documentsChanged()) await this.refreshDocumentsFromDisk(undefined, epoch);
			}).finally(() => {
				busy = false;
			});
		}, 1000);
		timer.unref();
		return { stop: () => clearInterval(timer) };
	}

	private stopRootWatchers(): void {
		this.clearDeferredRechecks();
		for (const watcher of this.rootWatchers) {
			try {
				watcher.stop();
			} catch {}
		}
		this.rootWatchers.length = 0;
		this.rootWatchersInitialized = false;
	}

	private invalidateRootWatchers(): void {
		this.rootWatcherEpoch += 1;
		this.stopRootWatchers();
	}

	private stopConfigWatcher(): void {
		try {
			this.configWatcher?.stop();
		} catch {}
		this.configWatcher = null;
		this.configWatcherPath = null;
		this.configWatcherActive = false;
	}

	private isRootWatcherCurrent(epoch: number): boolean {
		return !this.closed && epoch === this.rootWatcherEpoch;
	}

	private hasCurrentRootWatchers(): boolean {
		return (
			this.rootWatchersInitialized &&
			this.boundBacklogDir !== null &&
			resolve(this.boundBacklogDir) === this.currentRoot()
		);
	}

	private nextContentRefreshGeneration(collection: ContentCollection): number {
		const generation = this.contentRefreshGenerations[collection] + 1;
		this.contentRefreshGenerations[collection] = generation;
		return generation;
	}

	private isContentRefreshCurrent(collection: ContentCollection, generation: number): boolean {
		return !this.closed && generation === this.contentRefreshGenerations[collection];
	}

	private nextContentItemGeneration(collection: ContentCollection, id: string): number {
		const generations = this.contentItemGenerations[collection];
		const generation = (generations.get(id) ?? 0) + 1;
		generations.set(id, generation);
		return generation;
	}

	private nextContentItemVersion(
		collection: ContentCollection,
		id: string,
		publicationRoot = this.currentRoot(),
	): number {
		const versions = this.contentItemVersions[collection];
		const version = (versions.get(id) ?? 0) + 1;
		versions.set(id, version);
		this.contentItemPublicationRoots[collection].set(id, publicationRoot);
		return version;
	}

	private isContentItemGenerationCurrent(collection: ContentCollection, id: string, generation: number): boolean {
		return !this.closed && generation === this.contentItemGenerations[collection].get(id);
	}

	private invalidateContentItemGenerations(collection: ContentCollection): void {
		const generations = this.contentItemGenerations[collection];
		for (const [id, generation] of generations) {
			generations.set(id, generation + 1);
		}
	}

	private async loadCurrentContent(
		epoch: number,
		{ scope = "all", progress }: ContentLoadOptions = {},
	): Promise<boolean> {
		const targetRoot = this.currentRoot();
		// Adding the library to a task-only store must not supersede a task refresh already in flight.
		const loadTasks = this.initialized !== "tasks" || this.publishedRoot !== targetRoot;
		const taskGeneration = loadTasks ? this.nextContentRefreshGeneration("tasks") : undefined;
		const documentGeneration = scope === "all" ? this.nextContentRefreshGeneration("documents") : undefined;
		const decisionGeneration = scope === "all" ? this.nextContentRefreshGeneration("decisions") : undefined;
		const before = this.getSnapshot();
		const itemVersions: Record<ContentCollection, Map<string, number>> = {
			tasks: new Map(this.contentItemVersions.tasks),
			documents: new Map(this.contentItemVersions.documents),
			decisions: new Map(this.contentItemVersions.decisions),
		};
		const [taskCorpus, documents, decisions] = await Promise.all([
			loadTasks ? this.loadTasksWithLoader(progress) : undefined,
			scope === "all" ? this.filesystem.listDocuments() : undefined,
			scope === "all" ? this.filesystem.listDecisions() : undefined,
		]);
		if (
			!this.isRootWatcherCurrent(epoch) ||
			targetRoot !== this.currentRoot() ||
			(taskGeneration !== undefined && !this.isContentRefreshCurrent("tasks", taskGeneration)) ||
			(documentGeneration !== undefined && !this.isContentRefreshCurrent("documents", documentGeneration)) ||
			(decisionGeneration !== undefined && !this.isContentRefreshCurrent("decisions", decisionGeneration))
		) {
			return false;
		}

		if (taskCorpus) {
			const corpus = this.mergeConcurrentWorkingCopyCorpus(taskCorpus, itemVersions.tasks, targetRoot);
			const mergedTasks = this.mergeConcurrentChanges(
				corpus.tasks,
				before.tasks,
				this.tasksForPublicationRoot(targetRoot),
				(task) => normalizeTaskId(task.id),
				itemVersions.tasks,
				this.contentItemVersions.tasks,
				this.contentItemPublicationRoots.tasks,
				targetRoot,
			);
			this.installTaskCorpus(corpus.identityIndex ? corpus : { ...corpus, activeTasks: mergedTasks }, mergedTasks);
			this.pendingTaskPublications.clear();
		}
		if (documents && decisions) {
			this.replaceDocuments(
				this.mergeConcurrentChanges(
					documents,
					before.documents,
					this.cachedDocuments,
					documentStoreKey,
					itemVersions.documents,
					this.contentItemVersions.documents,
					this.contentItemPublicationRoots.documents,
					targetRoot,
				),
			);
			this.replaceDecisions(
				this.mergeConcurrentChanges(
					decisions,
					before.decisions,
					this.cachedDecisions,
					(decision) => decision.id,
					itemVersions.decisions,
					this.contentItemVersions.decisions,
					this.contentItemPublicationRoots.decisions,
					targetRoot,
				),
			);
		}
		this.publishedRoot = targetRoot;
		return true;
	}

	/** A new filename can expose an unread branch version or replace the path a watcher still holds. */
	private async refreshBeforePublishingTask(
		task: Task,
		replacedPath: string | undefined,
		epoch: number,
	): Promise<boolean> {
		if (
			!task.filePath ||
			this.activeTasks.some((item) => item.filePath === task.filePath && taskIdsEqual(item.id, task.id))
		) {
			return false;
		}
		const remaining = this.activeTasks.filter((item) => item.filePath !== replacedPath);
		const otherLocalFile = remaining.some((item) => taskIdsEqual(item.id, task.id));
		if (!otherLocalFile) return false;
		await this.refreshTasksFromDisk(undefined, epoch);
		return true;
	}

	private async publishWatchedTask(task: Task, epoch: number, replacedPath?: string): Promise<void> {
		if ((await this.refreshBeforePublishingTask(task, replacedPath, epoch)) || !this.isRootWatcherCurrent(epoch))
			return;
		const id = normalizeTaskId(task.id);
		this.nextContentItemGeneration("tasks", id);
		this.nextContentItemVersion("tasks", id, this.currentRoot());
		this.activeTasks = this.activeTasks.filter(
			(candidate) =>
				candidate.filePath !== task.filePath &&
				candidate.filePath !== replacedPath &&
				(candidate.filePath !== undefined || task.filePath !== undefined || !taskIdsEqual(candidate.id, task.id)),
		);
		this.activeTasks.push(task);
		if (this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withWorkingCopyCorpus(this.activeTasks, this.archivedTasks);
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
		} else this.replaceVisibleTasks(this.activeTasks);
		this.notify("tasks");
	}

	private removeWatchedTask(id: string, watchedPath?: string): void {
		const normalizedId = normalizeTaskId(id);
		const removedTasks = this.activeTasks.filter((task) =>
			watchedPath ? task.filePath === watchedPath : taskIdsEqual(task.id, normalizedId),
		);
		if (removedTasks.length === 0) return;
		this.activeTasks = this.activeTasks.filter((task) =>
			watchedPath ? task.filePath !== watchedPath : !taskIdsEqual(task.id, normalizedId),
		);
		for (const removedId of new Set([normalizedId, ...removedTasks.map((task) => normalizeTaskId(task.id))])) {
			this.nextContentItemGeneration("tasks", removedId);
			this.nextContentItemVersion("tasks", removedId, this.currentRoot());
		}
		if (this.taskIdentityIndex) {
			this.taskIdentityIndex = this.taskIdentityIndex.withWorkingCopyCorpus(this.activeTasks, this.archivedTasks);
			this.replaceVisibleTasks(this.taskIdentityIndex.getTasks(false));
		} else this.replaceVisibleTasks(this.activeTasks);
		this.notify("tasks");
	}

	/**
	 * Documents are keyed by frontmatter ID, so equivalent IDs can be spelled differently and belong to
	 * different files. A watcher event is about one file, so its store entry is the one holding that path.
	 */
	private findWatchedDocumentByPath(path?: string): Document | undefined {
		if (!path) return undefined;
		return [...this.documents.values()].find((document) => document.path === path);
	}

	/** Drops one entry and versions the removal so a concurrent refresh cannot resurrect it. */
	private dropWatchedDocument(document: Document): boolean {
		if (!this.documents.delete(documentStoreKey(document))) return false;
		this.nextContentItemGeneration("documents", documentStoreKey(document));
		this.nextContentItemVersion("documents", documentStoreKey(document), this.currentRoot());
		return true;
	}

	/**
	 * Publishes one watched file. Returns true when the publish landed on a path the store did not
	 * hold while an equivalent ID still sits at another path: the file may have been renamed and
	 * respelled at once with only the destination event delivered, and no path identifies what it
	 * vacated. Only a full refresh can settle that without guessing which entry it was.
	 */
	private publishWatchedDocument(document: Document, replacedPath?: string): boolean {
		// A respelled frontmatter ID rekeys the entry, so drop the one this file used to occupy.
		const replaced = this.findWatchedDocumentByPath(replacedPath) ?? this.findWatchedDocumentByPath(document.path);
		if (replaced && documentStoreKey(replaced) !== documentStoreKey(document)) this.dropWatchedDocument(replaced);
		this.nextContentItemGeneration("documents", documentStoreKey(document));
		this.nextContentItemVersion("documents", documentStoreKey(document), this.currentRoot());
		this.documents.set(documentStoreKey(document), document);
		this.cachedDocuments = [...this.documents.values()].sort((a, b) => a.title.localeCompare(b.title));
		this.notify("documents");
		if (replaced || document.kind === "file") return false;
		return this.cachedDocuments.some(
			(candidate) => candidate.path !== document.path && documentIdsEqual(candidate.id, document.id),
		);
	}

	/**
	 * Puts a document whose file just arrived in the docs folder into the store, so lists and search
	 * show it at once. Core calls it when it restores a document, so that change does not wait for a
	 * watcher event. When the event arrives, the watcher publishes the same file again.
	 */
	addDocument(document: Document): void {
		this.publishWatchedDocument(document);
	}

	/**
	 * Takes the document stored at a docs-relative path out of the store, so lists and search stop
	 * showing it. Called when its file left the docs folder: by the file watcher for a removed file,
	 * and by core when it archives a document, so that change does not wait for a watcher event.
	 */
	removeDocument(path: string): void {
		const existing = this.findWatchedDocumentByPath(path);
		if (!existing || !this.dropWatchedDocument(existing)) return;
		this.cachedDocuments = [...this.documents.values()].sort((a, b) => a.title.localeCompare(b.title));
		this.notify("documents");
	}

	private publishWatchedDecision(decision: Decision): void {
		this.nextContentItemGeneration("decisions", decision.id);
		this.nextContentItemVersion("decisions", decision.id, this.currentRoot());
		this.decisions.set(decision.id, decision);
		this.cachedDecisions = sortByTaskId(Array.from(this.decisions.values()));
		this.notify("decisions");
	}

	/**
	 * Puts a decision whose file just arrived in the decisions folder into the store, so lists and
	 * search show it at once. Core calls it when it restores a decision, so that change does not wait
	 * for a watcher event. When the event arrives, the watcher publishes the same file again.
	 */
	addDecision(decision: Decision): void {
		this.publishWatchedDecision(decision);
	}

	/**
	 * Takes the decision with this ID out of the store, so lists and search stop showing it. Called
	 * when its file left the decisions folder: by the file watcher for a removed file, and by core
	 * when it archives a decision, so that change does not wait for a watcher event.
	 */
	removeDecision(id: string): void {
		if (!this.decisions.delete(id)) return;
		this.nextContentItemGeneration("decisions", id);
		this.nextContentItemVersion("decisions", id, this.currentRoot());
		this.cachedDecisions = sortByTaskId(Array.from(this.decisions.values()));
		this.notify("decisions");
	}

	private async readWatchedTask(path: string): Promise<Task> {
		const task = await this.filesystem.readActiveTaskFile(path);
		if (!task.id || !task.title.trim() || !task.status.trim()) throw new Error("Incomplete task");
		return task;
	}

	/** A rename event can name the old path, the new path, or a file replaced in place.
	 * An incomplete read is retried by reconcileOrSchedule. */
	private async taskAfterRename(path: string, id: string): Promise<TaskLookup> {
		if (await Bun.file(path).exists()) return { state: "found", item: await this.readWatchedTask(path) };

		const directory = dirname(path);
		if (!(await stat(directory)).isDirectory()) return { state: "incomplete" };
		const files = await Array.fromAsync(new Bun.Glob("*.md").scan({ cwd: directory, followSymlinks: true }));
		await stat(directory);
		const candidates = files.filter((file) => {
			const [candidate] = file.split(" ");
			return candidate && taskIdsEqual(candidate, id);
		});
		if (candidates.length > 1) return { state: "incomplete" };
		if (candidates[0]) {
			const task = await this.readWatchedTask(join(directory, candidates[0]));
			return taskIdsEqual(task.id, id) ? { state: "found", item: task } : { state: "incomplete" };
		}

		// The initial scan may already have placed the task in the archive.
		if (!this.taskLoader || !this.activeTasks.some((task) => task.filePath === path)) return { state: "absent" };
		// A lookup for one ID must not publish the freshness of an otherwise discarded scan.
		const { activeTasks } = await this.loadTasksWithLoader(undefined, { publish: false });
		const matches = activeTasks.filter((task) => taskIdsEqual(task.id, id));
		if (matches.length > 1) return { state: "incomplete" };
		return matches[0] ? { state: "found", item: matches[0] } : { state: "absent" };
	}

	private async createTaskWatcher(epoch: number): Promise<WatchHandle> {
		const tasksDir = this.filesystem.tasksDir;
		// Listed before the first watcher opens, so a failure here leaves nothing to close.
		const archivedTaskDirs = await this.filesystem.getArchivedTaskDirs();
		const checkout = await this.filesystem.getGitCheckout();
		let head = await checkoutVersion(checkout);
		const versions = new Map<string, number>();
		const watcher: FSWatcher = watch(tasksDir, { recursive: false }, (eventType, filename) => {
			const file = this.normalizeFilename(filename);
			if (file?.startsWith(".backlog-") && file.endsWith(".tmp")) return;
			if (!file || !/^[a-zA-Z]+-/.test(file) || !file.endsWith(".md")) {
				void this.enqueueRoot(epoch, async () => this.refreshTasksFromDisk(undefined, epoch));
				return;
			}

			const version = (versions.get(file) ?? 0) + 1;
			versions.set(file, version);
			void this.enqueueRoot(epoch, async () => {
				if (versions.get(file) !== version) return;
				// A checkout replaces many files. Publish one stable scan instead of
				// mixing the previous branch with individual file events from the next.
				const currentHead = await checkoutVersion(checkout);
				if (currentHead === null || currentHead !== head) {
					await this.refreshTasksFromDisk(undefined, epoch);
					head = await checkoutVersion(checkout);
					return;
				}
				const [taskId] = file.split(" ");
				if (!taskId) return;
				const normalizedTaskId = normalizeTaskId(taskId);
				const fullPath = join(tasksDir, file);
				if (eventType === "rename") {
					await this.reconcileOrSchedule(`task:${normalizedTaskId}`, epoch, async () => {
						const lookup = await this.taskAfterRename(fullPath, normalizedTaskId);
						if (!this.isRootWatcherCurrent(epoch) || versions.get(file) !== version) return false;
						if (lookup.state === "incomplete") return true;
						if (lookup.state === "absent") {
							this.removeWatchedTask(normalizedTaskId, fullPath);
							return false;
						}
						const previous = this.activeTasks.find((task) => task.filePath === fullPath);
						if (!previous || hasTaskChanged(previous, lookup.item)) {
							await this.publishWatchedTask(lookup.item, epoch, fullPath);
						}
						return false;
					});
					return;
				}

				await this.reconcileOrSchedule(`task:${normalizedTaskId}`, epoch, async () => {
					if (!(await Bun.file(fullPath).exists())) {
						this.removeWatchedTask(normalizedTaskId, fullPath);
						return false;
					}
					try {
						const task = await this.readWatchedTask(fullPath);
						if (versions.get(file) !== version) return false;
						if (!taskIdsEqual(task.id, normalizedTaskId)) {
							await this.publishWatchedTask(task, epoch);
							return false;
						}
						const previous = this.activeTasks.find((active) => active.filePath === fullPath);
						if (previous && !hasTaskChanged(previous, task)) return true;
						await this.publishWatchedTask(task, epoch);
						return false;
					} catch {
						return true;
					}
				});
			});
		});
		this.attachWatcherErrorHandler(watcher, "tasks");
		// An archive notification can arrive after the initial scan or the
		// corresponding active event already published the same move.
		const watchers = [watcher];
		for (const directory of archivedTaskDirs) {
			const archivedWatcher = watch(directory, { recursive: false }, (_event, filename) => {
				const file = this.normalizeFilename(filename);
				void this.enqueueRoot(epoch, async () => {
					if (file) {
						const path = join(directory, file);
						const previous = this.archivedTasks.find((row) => row.filePath === path);
						if (previous?.fileRevision) {
							const fileRevision = await Bun.file(path)
								.text()
								.then(getRevision, () => null);
							if (previous.fileRevision === fileRevision) return;
						}
					}
					await this.refreshTasksFromDisk(undefined, epoch);
				});
			});
			this.attachWatcherErrorHandler(archivedWatcher, "archived tasks");
			watchers.push(archivedWatcher);
		}
		return {
			stop: () => {
				for (const opened of watchers) opened.close();
			},
		};
	}

	/** A path event identifies a file. Only its parsed frontmatter identifies
	 * the record. A missing path may be the source half of a rename. */
	private createDecisionWatcher(epoch: number): WatchHandle {
		const directory = this.filesystem.decisionsDir;
		const watcher = watch(directory, { recursive: false }, (event, filename) => {
			const path = this.normalizeFilename(filename);
			void this.enqueueRoot(epoch, async () => {
				if (!path) return this.refreshDecisionsFromDisk(undefined, epoch);
				if (!isDocumentFileSelector(path)) return;
				await this.reconcileOrSchedule(`decision:${path}`, epoch, async () => {
					const current = this.cachedDecisions.find((item) => item.path === path);
					const file = Bun.file(join(directory, path));
					if (!(await file.exists())) {
						if (!current) return false;
						const unreadable: string[] = [];
						const decisions = await this.filesystem.listDecisions(unreadable);
						const moved = decisions.find((row) => row.id === current.id);
						if (!moved && unreadable.some((name) => !this.cachedDecisions.some((item) => item.path === name)))
							return true;
						if (moved) this.publishWatchedDecision(moved);
						else this.removeDecision(current.id);
						return false;
					}
					const next = { ...parseDecision(await file.text()), path };
					if (!decisionIdKey(next.id)) return true;
					if (current && !this.hasDecisionChanged(current, next)) return event === "change";
					if (current && current.id !== next.id) this.removeDecision(current.id);
					this.publishWatchedDecision(next);
					return false;
				});
			});
		});
		this.attachWatcherErrorHandler(watcher, "decisions");
		return { stop: () => watcher.close() };
	}

	private async createDocumentWatcher(epoch: number): Promise<WatchHandle> {
		const directory = this.filesystem.docsDir;
		return this.createDirectoryWatcher(directory, epoch, async (event, absolutePath, relativePath) => {
			if (!this.isRootWatcherCurrent(epoch)) return;
			const path = watchedDocumentPath(directory, absolutePath, relativePath);
			if (!path) return this.refreshDocumentsFromDisk(undefined, epoch);
			if (!isDocumentFileSelector(path)) return;
			await this.reconcileOrSchedule(`document:${path}`, epoch, async () => {
				const current = this.findWatchedDocumentByPath(path);
				const file = Bun.file(absolutePath);
				if (!(await file.exists())) {
					if (!current) return false;
					const unreadable: string[] = [];
					const docs = await this.filesystem.listDocuments(unreadable);
					const moved = docs.filter((doc) => documentIdsEqual(doc.id, current.id));
					if (!moved.length && unreadable.some((name) => !this.findWatchedDocumentByPath(name))) return true;
					if (moved.length === 1 && moved[0]) this.publishWatchedDocument(moved[0], path);
					else if (moved.length) await this.refreshDocumentsFromDisk(undefined, epoch);
					else this.removeDocument(path);
					return false;
				}
				const next = parseDocument(await file.text(), path);
				if (next.excludedFromBacklog) {
					this.removeDocument(path);
					return false;
				}
				if (current && !this.hasDocumentChanged(current, next)) return event === "change";
				if (this.publishWatchedDocument(next, path)) await this.refreshDocumentsFromDisk(undefined, epoch);
				return false;
			});
		});
	}

	private normalizeFilename(value: string | Buffer | null | undefined): string | null {
		if (typeof value === "string") {
			return value;
		}
		if (value instanceof Buffer) {
			return value.toString();
		}
		return null;
	}

	private async createDirectoryWatcher(
		rootDir: string,
		epoch: number,
		handler: (eventType: string, absolutePath: string, relativePath: string | null) => Promise<void> | void,
	): Promise<WatchHandle> {
		try {
			const watcher = watch(rootDir, { recursive: true }, (eventType, filename) => {
				const relativePath = this.normalizeFilename(filename);
				const absolutePath = relativePath ? join(rootDir, relativePath) : rootDir;

				this.enqueueRoot(epoch, async () => {
					await handler(eventType, absolutePath, relativePath);
				});
			});
			this.attachWatcherErrorHandler(watcher, `dir:${rootDir}`);

			return {
				stop() {
					watcher.close();
				},
			};
		} catch (error) {
			if (this.isRecursiveUnsupported(error)) {
				return this.createManualRecursiveWatcher(rootDir, epoch, handler);
			}
			throw error;
		}
	}

	private isRecursiveUnsupported(error: unknown): boolean {
		if (!error || typeof error !== "object") {
			return false;
		}
		const maybeError = error as { code?: string; message?: string };
		if (maybeError.code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
			return true;
		}
		return (
			typeof maybeError.message === "string" &&
			maybeError.message.toLowerCase().includes("recursive") &&
			maybeError.message.toLowerCase().includes("not supported")
		);
	}

	private replaceVisibleTasks(tasks: Task[]): void {
		this.tasks.clear();
		for (const task of tasks) this.tasks.set(task.id, task);
		this.cachedTasks = sortByTaskId(Array.from(this.tasks.values()));
	}

	private asTaskCorpus(tasks: Task[]): TaskCorpusSnapshot {
		return { tasks, activeTasks: tasks, archivedTasks: [] };
	}

	private installTaskCorpus(corpus: TaskCorpusSnapshot, visibleTasks = corpus.tasks): void {
		this.invalidateContentItemGenerations("tasks");
		this.activeTasks = corpus.activeTasks.slice();
		this.archivedTasks = corpus.archivedTasks.slice();
		this.taskIdentityIndex = corpus.identityIndex;
		this.branchTaskStateEntries = corpus.branchStateEntries?.slice() ?? [];
		this.taskCorpusConfig = corpus.config;
		this.replaceVisibleTasks(visibleTasks);
	}

	private replaceDocuments(documents: Document[]): void {
		this.invalidateContentItemGenerations("documents");
		this.documents.clear();
		for (const document of documents) {
			this.documents.set(documentStoreKey(document), document);
		}
		this.cachedDocuments = [...this.documents.values()].sort((a, b) => a.title.localeCompare(b.title));
	}

	private replaceDecisions(decisions: Decision[]): void {
		this.invalidateContentItemGenerations("decisions");
		this.decisions.clear();
		for (const decision of decisions) {
			this.decisions.set(decision.id, decision);
		}
		this.cachedDecisions = sortByTaskId(Array.from(this.decisions.values()));
	}

	private patchFilesystem(): void {
		if (this.restoreFilesystemPatch) {
			return;
		}

		const originalSaveTask = this.filesystem.saveTask;
		const originalSaveDocument = this.filesystem.saveDocument;
		const originalSaveDecision = this.filesystem.saveDecision;

		this.filesystem.saveTask = (async (task: Task, originalContent?: string): Promise<string> => {
			const owner: PublicationOwner = { root: this.currentRoot() };
			const previousPath = task.filePath;
			const result = await originalSaveTask.call(this.filesystem, task, originalContent);
			const savedTask = await this.filesystem.readActiveTaskFile(result);
			await this.updateTaskFromDisk(task.id, owner, savedTask, previousPath);
			return result;
		}) as FileSystem["saveTask"];

		this.filesystem.saveDocument = (async (document: Document, subPath = "") => {
			const owner: PublicationOwner = { root: this.currentRoot() };
			const result = await originalSaveDocument.call(this.filesystem, document, subPath);
			await this.handleDocumentWrite(document.id, owner);
			return result;
		}) as FileSystem["saveDocument"];

		this.filesystem.saveDecision = (async (decision: Decision) => {
			const owner: PublicationOwner = { root: this.currentRoot() };
			const result = await originalSaveDecision.call(this.filesystem, decision);
			await this.handleDecisionWrite(decision.id, owner);
			return result;
		}) as FileSystem["saveDecision"];

		this.restoreFilesystemPatch = () => {
			this.filesystem.saveTask = originalSaveTask;
			this.filesystem.saveDocument = originalSaveDocument;
			this.filesystem.saveDecision = originalSaveDecision;
		};
	}

	private async handleDocumentWrite(documentId: string, owner: PublicationOwner): Promise<void> {
		if (!this.canPublishContent() || !this.isPublicationOwnerCurrent(owner)) {
			return;
		}
		await this.enqueuePublication(owner, async () => {
			await this.updateDocumentFromDisk(documentId, owner);
		});
	}

	private hasDocumentChanged(previous: Document, next: Document): boolean {
		return JSON.stringify(previous) !== JSON.stringify(next);
	}

	private hasDecisionChanged(previous: Decision, next: Decision): boolean {
		return JSON.stringify(previous) !== JSON.stringify(next);
	}

	private hasCollectionChanged<T>(
		current: readonly T[],
		next: readonly T[],
		hasItemChanged: (previous: T, next: T) => boolean,
	): boolean {
		if (current.length !== next.length) return true;
		return next.some((item, index) => {
			const previous = current[index];
			return !previous || hasItemChanged(previous, item);
		});
	}

	private async reconcileOrSchedule(key: string, epoch: number, reconcile: () => Promise<boolean>): Promise<void> {
		if (!this.isRootWatcherCurrent(epoch)) return;
		let shouldRetry = true;
		try {
			shouldRetry = await reconcile();
		} catch {}
		if (!this.isRootWatcherCurrent(epoch)) return;
		if (!shouldRetry) {
			this.cancelDeferredRecheck(key);
			return;
		}
		this.scheduleDeferredRecheck(key, epoch, reconcile);
	}

	private scheduleDeferredRecheck(key: string, epoch: number, reconcile: () => Promise<boolean>): void {
		const existing = this.deferredRechecks.get(key);
		if (existing?.epoch === epoch) {
			if (existing.attempt > 1 && !existing.budgetRefreshed) {
				if (existing.timer) clearTimeout(existing.timer);
				const refreshed: DeferredRecheck = {
					epoch,
					attempt: 1,
					budgetRefreshed: true,
					timer: null,
					reconcile,
				};
				this.deferredRechecks.set(key, refreshed);
				this.armDeferredRecheck(key, refreshed);
				return;
			}
			existing.reconcile = reconcile;
			return;
		}
		if (existing) this.cancelDeferredRecheck(key);
		const recheck: DeferredRecheck = {
			epoch,
			attempt: 1,
			budgetRefreshed: false,
			timer: null,
			reconcile,
		};
		this.deferredRechecks.set(key, recheck);
		this.armDeferredRecheck(key, recheck);
	}

	private armDeferredRecheck(key: string, recheck: DeferredRecheck): void {
		if (recheck.attempt >= CONTENT_RETRY_ATTEMPTS || !this.isRootWatcherCurrent(recheck.epoch)) {
			if (this.deferredRechecks.get(key) === recheck) this.deferredRechecks.delete(key);
			return;
		}
		recheck.timer = this.startDeferredTimer(() => {
			recheck.timer = null;
			void this.enqueueRoot(recheck.epoch, async () => {
				if (this.deferredRechecks.get(key) !== recheck) return;
				let shouldRetry = true;
				try {
					shouldRetry = await recheck.reconcile();
				} catch {}
				if (this.deferredRechecks.get(key) !== recheck || !this.isRootWatcherCurrent(recheck.epoch)) return;
				if (!shouldRetry) {
					this.deferredRechecks.delete(key);
					return;
				}
				recheck.attempt += 1;
				this.armDeferredRecheck(key, recheck);
			}).catch((error) => {
				if (process.env.DEBUG) console.error("ContentStore deferred recheck failed", error);
			});
		}, CONTENT_RETRY_DELAY_MS * recheck.attempt);
	}

	private startDeferredTimer(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
		const timer = setTimeout(callback, delayMs);
		timer.unref();
		return timer;
	}

	private cancelDeferredRecheck(key: string): void {
		const recheck = this.deferredRechecks.get(key);
		if (!recheck) return;
		if (recheck.timer) clearTimeout(recheck.timer);
		this.deferredRechecks.delete(key);
	}

	private clearDeferredRechecks(): void {
		for (const recheck of this.deferredRechecks.values()) {
			if (recheck.timer) clearTimeout(recheck.timer);
		}
		this.deferredRechecks.clear();
	}

	private async refreshTasksFromDisk(expectedId?: string, epoch = this.rootWatcherEpoch): Promise<void> {
		const normalizedExpectedId = expectedId ? normalizeTaskId(expectedId) : "*";
		await this.reconcileOrSchedule(`task:${normalizedExpectedId}`, epoch, async () => {
			const targetRoot = this.currentRoot();
			const generation = this.nextContentRefreshGeneration("tasks");
			const before = {
				items: this.cachedTasks.slice(),
				versions: new Map(this.contentItemVersions.tasks),
			};
			let corpus: TaskCorpusSnapshot;
			try {
				const loaded = await this.loadTasksWithLoader();
				corpus = Array.isArray(loaded) ? this.asTaskCorpus(loaded) : loaded;
			} catch {
				return true;
			}
			if (expectedId && !corpus.activeTasks.some((task) => taskIdsEqual(task.id, expectedId))) return true;
			// A partial save should delay only the unreadable file. Preserve its
			// last good version until the path disappears or the next read succeeds.
			let pending = false;
			let active = corpus.activeTasks;
			if (this.enableWatchers) {
				const activeTasks = corpus.activeTasks.filter(
					(task) => !task.filePath || (task.id && task.status.trim() && task.title.trim()),
				);
				pending = activeTasks.length !== corpus.activeTasks.length;
				const listed = new Set(activeTasks.map((task) => task.filePath));
				for (const task of this.activeTasks) {
					if (!task.filePath || listed.has(task.filePath)) continue;
					if (await Bun.file(task.filePath).exists()) {
						activeTasks.push(task);
						pending = true;
					}
				}
				if (pending) active = sortByTaskId(activeTasks);
			}
			if (
				!this.isRootWatcherCurrent(epoch) ||
				targetRoot !== this.currentRoot() ||
				!this.isContentRefreshCurrent("tasks", generation)
			)
				return false;
			const reconciledCorpus = this.mergeConcurrentWorkingCopyCorpus(corpus, before.versions, targetRoot, active);
			const merged = this.mergeConcurrentChanges(
				reconciledCorpus.tasks,
				before.items,
				this.cachedTasks,
				(task) => normalizeTaskId(task.id),
				before.versions,
				this.contentItemVersions.tasks,
				this.contentItemPublicationRoots.tasks,
				targetRoot,
			);
			const visibleChanged = this.hasTaskListChanged(this.cachedTasks, merged);
			const identityChanged =
				this.taskIdentityIndex?.getFingerprint() !== reconciledCorpus.identityIndex?.getFingerprint();
			const corpusChanged =
				this.hasTaskListChanged(this.activeTasks, reconciledCorpus.activeTasks) ||
				this.hasTaskListChanged(this.archivedTasks, reconciledCorpus.archivedTasks) ||
				this.hasBranchTaskStateChanged(reconciledCorpus.branchStateEntries ?? []) ||
				JSON.stringify(this.taskCorpusConfig) !== JSON.stringify(reconciledCorpus.config);
			if (visibleChanged || identityChanged || corpusChanged) {
				this.installTaskCorpus(reconciledCorpus, merged);
				this.notify("tasks");
			}
			return pending;
		});
	}

	private async refreshDocumentsFromDisk(expectedId?: string, epoch = this.rootWatcherEpoch): Promise<void> {
		await this.reconcileOrSchedule(`document:${expectedId ?? "*"}`, epoch, async () => {
			const targetRoot = this.currentRoot();
			const generation = this.nextContentRefreshGeneration("documents");
			const before = { items: this.cachedDocuments.slice(), versions: new Map(this.contentItemVersions.documents) };
			let documents: Document[];
			try {
				documents = await this.filesystem.listDocuments();
			} catch {
				return true;
			}
			if (expectedId && !documents.some((document) => document.kind !== "file" && document.id === expectedId))
				return true;
			if (
				!this.isRootWatcherCurrent(epoch) ||
				targetRoot !== this.currentRoot() ||
				!this.isContentRefreshCurrent("documents", generation)
			)
				return false;
			const merged = this.mergeConcurrentChanges(
				documents,
				before.items,
				this.cachedDocuments,
				documentStoreKey,
				before.versions,
				this.contentItemVersions.documents,
				this.contentItemPublicationRoots.documents,
				targetRoot,
			);
			const sorted = [...merged].sort((a, b) => a.title.localeCompare(b.title));
			if (!this.hasCollectionChanged(this.cachedDocuments, sorted, (a, b) => this.hasDocumentChanged(a, b)))
				return false;
			this.replaceDocuments(merged);
			this.notify("documents");
			return false;
		});
	}

	private async refreshDecisionsFromDisk(expectedId?: string, epoch = this.rootWatcherEpoch): Promise<void> {
		await this.reconcileOrSchedule(`decision:${expectedId ?? "*"}`, epoch, async () => {
			const targetRoot = this.currentRoot();
			const generation = this.nextContentRefreshGeneration("decisions");
			const before = { items: this.cachedDecisions.slice(), versions: new Map(this.contentItemVersions.decisions) };
			let decisions: Decision[];
			try {
				decisions = await this.filesystem.listDecisions();
			} catch {
				return true;
			}
			if (expectedId && !decisions.some((decision) => decision.id === expectedId)) return true;
			if (
				!this.isRootWatcherCurrent(epoch) ||
				targetRoot !== this.currentRoot() ||
				!this.isContentRefreshCurrent("decisions", generation)
			)
				return false;
			const merged = this.mergeConcurrentChanges(
				decisions,
				before.items,
				this.cachedDecisions,
				(decision) => decision.id,
				before.versions,
				this.contentItemVersions.decisions,
				this.contentItemPublicationRoots.decisions,
				targetRoot,
			);
			const sorted = sortByTaskId(merged);
			if (!this.hasCollectionChanged(this.cachedDecisions, sorted, (a, b) => this.hasDecisionChanged(a, b)))
				return false;
			this.replaceDecisions(merged);
			this.notify("decisions");
			return false;
		});
	}

	private mergeConcurrentTaskCorpus(
		loaded: Task[],
		current: Task[],
		versionsBeforeLoad: ReadonlyMap<string, number>,
		targetRoot: string,
	): Task[] {
		const changedIds = new Set<string>();
		for (const [id, version] of this.contentItemVersions.tasks) {
			if (version !== versionsBeforeLoad.get(id) && this.contentItemPublicationRoots.tasks.get(id) === targetRoot) {
				changedIds.add(id);
			}
		}
		if (changedIds.size === 0) return loaded;
		return [
			...loaded.filter((task) => !changedIds.has(normalizeTaskId(task.id))),
			...current.filter((task) => changedIds.has(normalizeTaskId(task.id))),
		];
	}

	private mergeConcurrentWorkingCopyCorpus(
		loaded: TaskCorpusSnapshot,
		beforeVersions: ReadonlyMap<string, number>,
		targetRoot: string,
		active = loaded.activeTasks,
	): TaskCorpusSnapshot {
		const { activeTasks, archivedTasks } = this.mergeConcurrentWorkingCopyTasks(
			active,
			loaded.archivedTasks,
			beforeVersions,
			targetRoot,
		);
		// The loader already resolved these rows. Only a concurrent save or partial read changes the inputs.
		if (activeTasks === loaded.activeTasks && archivedTasks === loaded.archivedTasks) return loaded;
		const identityIndex = loaded.identityIndex?.withWorkingCopyCorpus(activeTasks, archivedTasks);
		return {
			...loaded,
			activeTasks,
			archivedTasks,
			identityIndex,
			tasks: identityIndex ? identityIndex.getTasks(false) : activeTasks,
		};
	}

	private mergeConcurrentWorkingCopyTasks(
		loadedActiveTasks: Task[],
		loadedArchivedTasks: Task[],
		beforeVersions: ReadonlyMap<string, number>,
		targetRoot: string,
	): { activeTasks: Task[]; archivedTasks: Task[] } {
		const activeTasks = this.mergeConcurrentTaskCorpus(loadedActiveTasks, this.activeTasks, beforeVersions, targetRoot);
		const archivedTasks = this.mergeConcurrentTaskCorpus(
			loadedArchivedTasks,
			this.archivedTasks,
			beforeVersions,
			targetRoot,
		);
		return { activeTasks, archivedTasks };
	}

	private mergeConcurrentChanges<T>(
		loaded: T[],
		before: T[],
		current: T[],
		getId: (item: T) => string,
		beforeVersions: ReadonlyMap<string, number>,
		currentVersions: ReadonlyMap<string, number>,
		currentPublicationRoots: ReadonlyMap<string, string>,
		targetRoot: string,
	): T[] {
		const merged = new Map(loaded.map((item) => [getId(item), item]));
		const beforeById = new Map(before.map((item) => [getId(item), item]));
		const currentById = new Map(current.map((item) => [getId(item), item]));

		for (const [id] of beforeById) {
			if (beforeVersions.get(id) === currentVersions.get(id)) {
				continue;
			}
			if (currentPublicationRoots.get(id) !== targetRoot) {
				continue;
			}
			const currentItem = currentById.get(id);
			if (!currentItem) {
				merged.delete(id);
				continue;
			}
			merged.set(id, currentItem);
		}
		for (const [id, currentItem] of currentById) {
			if (
				!beforeById.has(id) &&
				beforeVersions.get(id) !== currentVersions.get(id) &&
				currentPublicationRoots.get(id) === targetRoot
			) {
				merged.set(id, currentItem);
			}
		}

		return [...merged.values()];
	}

	private hasTaskListChanged(currentTasks: Task[], nextTasks: Task[]): boolean {
		const current = sortByTaskId(currentTasks);
		const next = sortByTaskId(nextTasks);
		if (current.length !== next.length) return true;
		return next.some((task, index) => {
			const previous = current[index];
			return !previous || hasTaskChanged(previous, task);
		});
	}

	private hasBranchTaskStateChanged(nextEntries: BranchTaskStateEntry[]): boolean {
		const serialize = (entries: BranchTaskStateEntry[]) =>
			entries
				.map((entry) =>
					JSON.stringify({
						...entry,
						lastModified: entry.lastModified.toISOString(),
					}),
				)
				.sort((left, right) => left.localeCompare(right));
		return JSON.stringify(serialize(this.branchTaskStateEntries)) !== JSON.stringify(serialize(nextEntries));
	}

	private async handleDecisionWrite(decisionId: string, owner: PublicationOwner): Promise<void> {
		if (!this.canPublishContent() || !this.isPublicationOwnerCurrent(owner)) {
			return;
		}
		await this.enqueuePublication(owner, async () => {
			await this.updateDecisionFromDisk(decisionId, owner);
		});
	}

	private async updateTaskFromDisk(
		taskId: string,
		owner: PublicationOwner = { root: this.currentRoot() },
		exactTask?: Task,
		replacedPath?: string,
	): Promise<void> {
		if (!this.canPublishContent() || !this.isPublicationOwnerCurrent(owner)) return;
		const normalizedTaskId = normalizeTaskId(taskId);
		const epoch = this.rootWatcherEpoch;
		if (exactTask && (await this.refreshBeforePublishingTask(exactTask, replacedPath, epoch))) return;
		await this.reconcileOrSchedule(`task:${normalizedTaskId}`, epoch, async () => {
			let task: Task | null | undefined = exactTask;
			if (!task) {
				try {
					task = await this.filesystem.loadTask(taskId);
				} catch {
					return true;
				}
			}
			if (!task || !taskIdsEqual(task.id, normalizedTaskId)) return true;
			this.upsertTask(task, owner, replacedPath);
			return false;
		});
	}

	private async updateDocumentFromDisk(
		documentId: string,
		owner: PublicationOwner = { root: this.currentRoot() },
	): Promise<void> {
		const key = documentStoreKey({ id: documentId });
		const generation = this.nextContentItemGeneration("documents", key);
		const epoch = this.rootWatcherEpoch;
		await this.reconcileOrSchedule(`document:${documentId}`, epoch, async () => {
			if (!this.isPublicationOwnerCurrent(owner) || !this.isContentItemGenerationCurrent("documents", key, generation))
				return false;
			let document: Document;
			try {
				document = await this.filesystem.loadDocument(documentId);
			} catch {
				return true;
			}
			const previous = this.documents.get(key);
			if (previous && !this.hasDocumentChanged(previous, document)) return false;
			if (!this.isPublicationOwnerCurrent(owner) || !this.isContentItemGenerationCurrent("documents", key, generation))
				return false;
			this.nextContentItemVersion("documents", key, owner.root);
			this.documents.set(documentStoreKey(document), document);
			this.cachedDocuments = [...this.documents.values()].sort((a, b) => a.title.localeCompare(b.title));
			if (this.initialized) this.notify("documents");
			return false;
		});
	}

	private async updateDecisionFromDisk(
		decisionId: string,
		owner: PublicationOwner = { root: this.currentRoot() },
	): Promise<void> {
		const generation = this.nextContentItemGeneration("decisions", decisionId);
		const epoch = this.rootWatcherEpoch;
		await this.reconcileOrSchedule(`decision:${decisionId}`, epoch, async () => {
			if (
				!this.isPublicationOwnerCurrent(owner) ||
				!this.isContentItemGenerationCurrent("decisions", decisionId, generation)
			)
				return false;
			let decision: Decision | null;
			try {
				decision = await this.filesystem.loadDecision(decisionId);
			} catch {
				return true;
			}
			if (!decision || decision.id !== decisionId) return true;
			const previous = this.decisions.get(decisionId);
			if (previous && !this.hasDecisionChanged(previous, decision)) return false;
			if (
				!this.isPublicationOwnerCurrent(owner) ||
				!this.isContentItemGenerationCurrent("decisions", decisionId, generation)
			)
				return false;
			this.nextContentItemVersion("decisions", decisionId, owner.root);
			this.decisions.set(decision.id, decision);
			this.cachedDecisions = sortByTaskId(Array.from(this.decisions.values()));
			if (this.initialized) this.notify("decisions");
			return false;
		});
	}

	private async createManualRecursiveWatcher(
		rootDir: string,
		epoch: number,
		handler: (eventType: string, absolutePath: string, relativePath: string | null) => Promise<void> | void,
	): Promise<WatchHandle> {
		const watchers = new Map<string, FSWatcher>();
		let disposed = false;

		const removeSubtreeWatchers = (baseDir: string) => {
			const prefix = baseDir.endsWith(sep) ? baseDir : `${baseDir}${sep}`;
			for (const path of [...watchers.keys()]) {
				if (path === baseDir || path.startsWith(prefix)) {
					watchers.get(path)?.close();
					watchers.delete(path);
				}
			}
		};

		const addWatcher = async (dir: string): Promise<void> => {
			if (disposed || !this.isRootWatcherCurrent(epoch) || watchers.has(dir)) {
				return;
			}

			const watcher = watch(dir, { recursive: false }, (eventType, filename) => {
				if (disposed) {
					return;
				}
				const relativePath = this.normalizeFilename(filename);
				const absolutePath = relativePath ? join(dir, relativePath) : dir;
				const normalizedRelative = relativePath ? relative(rootDir, absolutePath) : null;

				this.enqueueRoot(epoch, async () => {
					await handler(eventType, absolutePath, normalizedRelative);
					if (!this.isRootWatcherCurrent(epoch)) return;

					if (eventType === "rename" && relativePath) {
						try {
							const stats = await stat(absolutePath);
							if (!this.isRootWatcherCurrent(epoch)) return;
							if (stats.isDirectory()) {
								await addWatcher(absolutePath);
							}
						} catch {
							removeSubtreeWatchers(absolutePath);
						}
					}
				});
			});
			this.attachWatcherErrorHandler(watcher, `manual:${dir}`);
			if (disposed || !this.isRootWatcherCurrent(epoch)) {
				watcher.close();
				return;
			}

			watchers.set(dir, watcher);

			try {
				const entries = await readdir(dir, { withFileTypes: true });
				if (disposed || !this.isRootWatcherCurrent(epoch)) return;
				for (const entry of entries) {
					if (disposed || !this.isRootWatcherCurrent(epoch)) return;
					const entryPath = join(dir, entry.name);
					if (entry.isDirectory()) {
						await addWatcher(entryPath);
						continue;
					}

					if (entry.isFile()) {
						this.enqueueRoot(epoch, async () => {
							await handler("change", entryPath, relative(rootDir, entryPath));
						});
					}
				}
			} catch {
				// Ignore transient directory enumeration issues
			}
		};

		await addWatcher(rootDir);

		return {
			stop() {
				disposed = true;
				for (const watcher of watchers.values()) {
					watcher.close();
				}
				watchers.clear();
			},
		};
	}

	private enqueue(fn: () => Promise<void>): Promise<void> {
		if (this.closed) return Promise.resolve();
		const run = this.chainTail.then(async () => {
			if (this.closed) return;
			await fn();
		});
		this.chainTail = run.catch((error) => {
			if (process.env.DEBUG) {
				console.error("ContentStore update failed", error);
			}
		});
		return run;
	}

	private enqueueRoot(epoch: number, fn: () => Promise<void>): Promise<void> {
		if (!this.initialized && this.isRootWatcherCurrent(epoch)) {
			if (this.startupEvents.length <= 64)
				this.startupEvents.push(async () => {
					if (this.isRootWatcherCurrent(epoch)) await fn();
				});
			return Promise.resolve();
		}
		return this.enqueue(async () => {
			if (!this.isRootWatcherCurrent(epoch)) return;
			await fn();
		});
	}

	private enqueuePublication(owner: PublicationOwner, fn: () => Promise<void>): Promise<void> {
		return this.enqueue(async () => {
			if (!this.isPublicationOwnerCurrent(owner)) return;
			await fn();
		});
	}

	private async loadTasksWithLoader(
		progressCallback?: ProgressCallback,
		options?: TaskLoaderOptions,
	): Promise<TaskCorpusSnapshot> {
		if (this.taskLoader) {
			const loaded = await this.taskLoader(progressCallback, options);
			return Array.isArray(loaded) ? this.asTaskCorpus(loaded) : loaded;
		}
		return this.asTaskCorpus(await this.filesystem.listTasks());
	}
}

export type { ContentSnapshot };
