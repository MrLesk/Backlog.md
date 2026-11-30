import { lookup } from "node:dns/promises";
import net from "node:net";
import { dirname, isAbsolute, join } from "node:path";
import type { Server, ServerWebSocket } from "bun";
import pc from "picocolors";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import {
	CONTENT_RECORD_WORDS,
	Core,
	DocumentNotFoundError,
	type EditorFile,
	formatCleanupResult,
	RecordRefusedError,
} from "../core/backlog.ts";
import type { ContentStore } from "../core/content-store.ts";
import { initializeProject } from "../core/init.ts";
import type { SearchService } from "../core/search-service.ts";
import { getTaskStatistics } from "../core/statistics.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import { isCreateLockError, isTaskLockError, ProjectFileError } from "../file-system/operations.ts";
import { AmbiguousDecisionSectionError } from "../markdown/structured-sections.ts";
import { BacklogToolError } from "../mcp/errors/mcp-errors.ts";
import { MilestoneHandlers } from "../mcp/tools/milestones/handlers.ts";
import {
	type ContentRecordKind,
	DOCUMENT_TYPE_VALUES,
	type Document,
	type DocumentSelectorKind,
	type SearchPriorityFilter,
	type SearchResultType,
	type Task,
	type TaskUpdateInput,
} from "../types/index.ts";
import {
	browserUrl,
	DEFAULT_BROWSER_HOSTNAME,
	isLoopbackBrowserHostname,
	normalizeBrowserHostname,
	REMOTE_ACCESS_WARNING,
} from "../utils/browser-host.ts";
import { launchBrowser } from "../utils/browser-launch.ts";
import type { BrowserLoadingState } from "../utils/browser-loading-state.ts";
import { isDocumentFileSelector } from "../utils/document-id.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { resolveMilestoneInputForStorage } from "../utils/milestone-storage.ts";
import { DRAFT_PREFIX, extractAnyPrefix, getTaskPrefixError } from "../utils/prefix-config.ts";
import { formatValidPriorityValues, resolvePriorityValue } from "../utils/priority-config.ts";
import {
	formatValidProjectValues,
	getProjectValues,
	noProjectsConfiguredMessage,
	resolveProjectValues,
} from "../utils/project-config.ts";
import { formatValidStatuses, getCanonicalStatuses, getValidStatuses } from "../utils/status.ts";
import { isValidTaskId } from "../utils/task-id.ts";
import { isAmbiguousTaskIdError, LOCAL_TASK_LOOKUP_HINT, taskNotFoundMessage } from "../utils/task-path.ts";
import { TaskChangedError } from "../utils/task-revision.ts";
import { getVersion } from "../utils/version.ts";

function projectFileErrorResponse(error: ProjectFileError, path?: string): Response {
	const status = { invalid: 400, outside: 403, missing: 404, unsupported: 422 }[error.reason];
	return Response.json({ error: error.message, path }, { status });
}

// Regex pattern to match any prefix (letters followed by dash)
const PREFIX_PATTERN = /^[a-zA-Z]+-/i;
const DEFAULT_PREFIX = "task-";
const DOCUMENT_TYPES = new Set<Document["type"]>(DOCUMENT_TYPE_VALUES);

/**
 * The task routes serve drafts too, so only an explicit DRAFT- id addresses a draft.
 * A prefix-less id such as "2" keeps naming a task, which is what the task store resolves it to.
 */
function isDraftId(taskId: string): boolean {
	return extractAnyPrefix(taskId) === DRAFT_PREFIX;
}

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

type DueDatePayloadResult = { ok: true; value: string | null | undefined } | { ok: false; error: string };

/**
 * Read the marker core attaches when a mutation failed after the record had already moved. The
 * response carries it so a client refreshes and reports what happened instead of retrying a move
 * that already took place.
 */
function readMovedState(error: unknown, key: "archiveState" | "demotionState"): "moved" | "partial" | undefined {
	const state = typeof error === "object" && error !== null ? (error as Record<string, unknown>)[key] : undefined;
	return state === "moved" || state === "partial" ? state : undefined;
}

function readDemotionFailureCause(error: unknown): "cleanup" | "commit" | undefined {
	const cause =
		typeof error === "object" && error !== null ? (error as Record<string, unknown>).demotionFailureCause : undefined;
	return cause === "cleanup" || cause === "commit" ? cause : undefined;
}

function parseDueDatePayload(value: unknown, clearable: boolean): DueDatePayloadResult {
	if (value === undefined) return { ok: true, value: undefined };
	if (value === null) {
		return clearable ? { ok: true, value: null } : { ok: false, error: "Due date must be a string." };
	}
	if (typeof value !== "string") {
		return { ok: false, error: `Due date must be a string${clearable ? " or null" : ""}.` };
	}
	try {
		return { ok: true, value: normalizeDueDate(value, "Due date") };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
}

class DocumentPayloadValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DocumentPayloadValidationError";
	}
}

function parseDocumentType(value: unknown): Document["type"] | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (typeof value !== "string") {
		throw new DocumentPayloadValidationError("Document type must be a string.");
	}
	if (!DOCUMENT_TYPES.has(value as Document["type"])) {
		throw new DocumentPayloadValidationError(`Document type must be one of: ${DOCUMENT_TYPE_VALUES.join(", ")}.`);
	}
	return value as Document["type"];
}

function parseDocumentTags(value: unknown): string[] | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (!Array.isArray(value)) {
		throw new DocumentPayloadValidationError("Document tags must be an array of strings.");
	}
	if (value.some((tag) => typeof tag !== "string")) {
		throw new DocumentPayloadValidationError("Document tags must be an array of strings.");
	}
	return Array.from(new Set(value.map((tag) => tag.trim()).filter((tag) => tag.length > 0)));
}

function parseCreateDocumentPath(value: unknown): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (typeof value !== "string") {
		throw new DocumentPayloadValidationError("Document path must be a string.");
	}
	return value;
}

function parseUpdateDocumentPath(value: unknown): string | null | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (value === null || typeof value === "string") {
		return value;
	}
	throw new DocumentPayloadValidationError("Document path must be a string or null.");
}

function collectDelimitedSearchParams(url: URL, names: string[]): string[] {
	const values = names.flatMap((name) => url.searchParams.getAll(name));
	return values
		.flatMap((value) => value.split(","))
		.map((value) => value.trim())
		.filter((value) => value.length > 0);
}

function isDocumentValidationError(error: Error): boolean {
	return (
		error instanceof DocumentPayloadValidationError ||
		error.message.startsWith("Document type ") ||
		error.message.startsWith("Document path ") ||
		error.message === "Title is required to create a document." ||
		error.message === "Document title cannot be empty."
	);
}

/**
 * Ensure an ID has a prefix. If it already has one, return as-is.
 * Otherwise, add the default "task-" prefix.
 */
function ensurePrefix(id: string): string {
	if (PREFIX_PATTERN.test(id)) {
		return id;
	}
	return `${DEFAULT_PREFIX}${id}`;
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

import indexHtml from "../web/index.html";

const NO_STORE_HEADERS = {
	"Cache-Control": "no-store, max-age=0, must-revalidate",
	Pragma: "no-cache",
	Expires: "0",
} as const;

function applyNoStoreHeaders(headers: Headers): void {
	for (const [name, value] of Object.entries(NO_STORE_HEADERS)) {
		headers.set(name, value);
	}
}

export function markHtmlBundleNoStore(bundle: Bun.HTMLBundle): Bun.HTMLBundle {
	if (!bundle.files) {
		return bundle;
	}

	for (const file of bundle.files) {
		if (file.loader === "html" && file.isEntry) {
			Object.assign(file.headers, NO_STORE_HEADERS);
		}
	}

	return bundle;
}

const spaIndexHtml = markHtmlBundleNoStore(indexHtml);
const BUNDLE_ASSET_DIR_ENV = "BACKLOG_BUNDLE_ASSET_DIR";

type BrowserHost = { hostname: string; address: string };

export async function resolveBrowserHost(value = DEFAULT_BROWSER_HOSTNAME): Promise<BrowserHost> {
	const hostname = normalizeBrowserHostname(value);
	const address = net.isIP(hostname) ? hostname : (await lookup(hostname)).address;
	return { hostname, address };
}

const MIN_PORT = 1;
const MAX_PORT = 65535;

export async function isPortAvailable(port: number, hostname = DEFAULT_BROWSER_HOSTNAME): Promise<boolean> {
	if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) return false;
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.listen(port, hostname, () => srv.close(() => resolve(true)));
		srv.on("error", (error: NodeJS.ErrnoException) => (error.code === "EADDRINUSE" ? resolve(false) : reject(error)));
	});
}

export async function findNextAvailablePort(
	startPort: number,
	maxPort = MAX_PORT,
	hostname = DEFAULT_BROWSER_HOSTNAME,
): Promise<number | null> {
	if (!Number.isInteger(startPort) || !Number.isInteger(maxPort)) return null;

	const firstPort = Math.max(startPort, MIN_PORT);
	const lastPort = Math.min(maxPort, MAX_PORT);
	for (let port = firstPort; port <= lastPort; port++) {
		if (await isPortAvailable(port, hostname)) {
			return port;
		}
	}
	return null;
}

export class BacklogServer {
	private core: Core;
	private server: Server<unknown> | null = null;
	private runtimeWorkingDirectory: string | null = null;
	private projectName = "Untitled Project";
	private sockets = new Set<ServerWebSocket<unknown>>();
	private contentStore: ContentStore | null = null;
	private searchService: SearchService | null = null;
	private servicesReadyPromise: Promise<void> | null = null;
	private servicesInitialized = false;
	private browserLoadingState: BrowserLoadingState = { type: "loading", message: null };
	private unsubscribeContentStore?: () => void;
	private taskBroadcastTimer?: ReturnType<typeof setTimeout>;
	private pendingDataBroadcastScope: "tasks" | "milestones" = "tasks";
	private storeReadyBroadcasted = false;

	constructor(projectPath: string) {
		this.core = new Core(projectPath, { enableWatchers: true });
	}

	private async resolveMilestoneInput(milestone: string): Promise<string> {
		const [activeMilestones, archivedMilestones] = await Promise.all([
			this.core.filesystem.listMilestones(),
			this.core.filesystem.listArchivedMilestones(),
		]);
		return resolveMilestoneInputForStorage(milestone, activeMilestones, archivedMilestones);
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
		const store = await this.core.getContentStore((message) => {
			this.publishBrowserLoadingState({ type: "loading", message });
		});
		this.contentStore = store;

		if (!this.unsubscribeContentStore) {
			this.unsubscribeContentStore = store.subscribe((event) => {
				if (event.type === "config") {
					this.storeReadyBroadcasted = true;
					this.projectName = event.config.projectName;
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

		const search = await this.core.getSearchService();
		this.searchService = search;
		this.servicesInitialized = true;
	}

	private async getContentStoreInstance(): Promise<ContentStore> {
		await this.ensureServicesReady();
		if (!this.contentStore) {
			throw new Error("Content store not initialized");
		}
		return this.contentStore;
	}

	private async getSearchServiceInstance(): Promise<SearchService> {
		await this.ensureServicesReady();
		if (!this.searchService) {
			throw new Error("Search service not initialized");
		}
		return this.searchService;
	}

	getPort(): number | null {
		return this.server?.port ?? null;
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
			for (const ws of this.sockets) {
				try {
					ws.send(message);
				} catch {}
			}
		}, 75);
	}

	private broadcastConfigUpdated() {
		for (const ws of this.sockets) {
			try {
				ws.send("config-updated");
			} catch {}
		}
	}

	private publishBrowserLoadingState(state: BrowserLoadingState) {
		this.browserLoadingState = state;
		const message = JSON.stringify(state);
		for (const ws of this.sockets) {
			try {
				ws.send(message);
			} catch {}
		}
	}

	async start(port?: number, openBrowser = true, resolvedHost?: BrowserHost): Promise<void> {
		// Prevent duplicate starts (e.g., accidental re-entry)
		if (this.server) {
			console.log("Server already running");
			return;
		}
		this._stopping = false;
		// Load config (migration is handled globally by CLI)
		const config = await this.core.filesystem.loadConfig();

		// Use config default port if no port specified
		const finalPort = port ?? config?.defaultPort ?? 6420;
		const { hostname, address } = resolvedHost ?? (await resolveBrowserHost(config?.browserHostname));
		// A browser sends the name it used to reach this server in the Host header. Another website
		// can point its own name at this machine, so only these names are trusted: the selected host,
		// the address it resolved to, and the loopback names. The port is not compared, so a
		// forwarded port keeps working.
		const allowedHostnames = new Set([hostname, address, "localhost", "127.0.0.1", "::1"]);
		// A listener on every address is reached through any of this machine's IP addresses. An IP
		// address always leads to the machine it names, so that listener accepts every IP address.
		const wildcardListener = address === "0.0.0.0" || address === "::";
		const rejectUntrustedBrowserRequest = (req: Request): Response | undefined => {
			const host = req.headers.get("host");
			if (!host || /[\s/?#@\\]/.test(host)) return new Response("Forbidden", { status: 403 });
			let authority: URL;
			try {
				authority = new URL(`http://${host}`);
			} catch {
				return new Response("Forbidden", { status: 403 });
			}
			const requestHostname = authority.hostname.replace(/^\[(.*)\]$/, "$1");
			if (
				(!allowedHostnames.has(requestHostname) && !(wildcardListener && net.isIP(requestHostname))) ||
				(req.headers.has("origin") && req.headers.get("origin") !== authority.origin)
			) {
				return new Response("Forbidden", { status: 403 });
			}
			return undefined;
		};
		this.projectName = config?.projectName || "Untitled Project";

		// Check if browser should open (config setting or CLI override)
		// Default to true if autoOpenBrowser is not explicitly set to false
		const shouldOpenBrowser = openBrowser && (config?.autoOpenBrowser ?? true);

		try {
			if (!isLoopbackBrowserHostname(address)) {
				console.warn(
					pc.bold(
						pc.red(
							`\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\nListening address: ${address}, port ${finalPort}\n${"=".repeat(72)}\n`,
						),
					),
				);
			}
			const serveOptions = {
				port: finalPort,
				hostname: address,
				development: process.env.NODE_ENV === "development",
				routes: {
					"/": spaIndexHtml,
					"/tasks": spaIndexHtml,
					"/tasks/*": spaIndexHtml,
					"/board": spaIndexHtml,
					"/board/*": spaIndexHtml,
					"/milestones": spaIndexHtml,
					"/drafts": spaIndexHtml,
					"/documentation": spaIndexHtml,
					"/documentation/*": spaIndexHtml,
					"/decisions": spaIndexHtml,
					"/decisions/*": spaIndexHtml,
					"/statistics": spaIndexHtml,
					"/settings": spaIndexHtml,

					// API Routes using Bun's native route syntax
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
					"/api/tasks/:id/archive": {
						POST: async (req: Request & { params: { id: string } }) => await this.handleArchiveTask(req.params.id),
					},
					"/api/tasks/:id/demote": {
						POST: async (req: Request & { params: { id: string } }) => await this.handleDemoteTask(req.params.id),
					},
					"/api/decision-statuses": {
						GET: async () => Response.json(await this.core.getDecisionStatuses()),
					},
					"/api/statuses": {
						GET: async () => await this.handleGetStatuses(),
					},
					"/api/config": {
						GET: async () => await this.handleGetConfig(),
						PUT: async (req: Request) => await this.handleUpdateConfig(req),
					},
					"/api/docs": {
						GET: async () => await this.handleListDocs(),
						POST: async (req: Request) => await this.handleCreateDoc(req),
					},
					"/api/doc/:id": {
						GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
					},
					"/api/document-files": {
						GET: (req: Request) => this.handleDocumentFile(req, "read"),
						PUT: (req: Request) => this.handleDocumentFile(req, "update"),
					},
					"/api/document-files/open-in-editor": {
						POST: (req: Request) => this.handleDocumentFile(req, "open-in-editor"),
					},
					"/api/docs/:id": {
						GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
						PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateDoc(req, req.params.id),
					},
					"/api/docs/:id/archive": {
						POST: async (req: Request & { params: { id: string } }) =>
							await this.handleArchiveContentRecord("document", req.params.id),
					},
					"/api/docs/:id/open-in-editor": {
						POST: async (req: Request & { params: { id: string } }) =>
							await this.handleOpenInEditor({ kind: "document", id: req.params.id, selectorKind: "managed" }),
					},
					"/api/decisions": {
						GET: async () => await this.handleListDecisions(),
						POST: async (req: Request) => await this.handleCreateDecision(req),
					},
					"/api/decision/:id": {
						GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
					},
					"/api/decisions/:id": {
						GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
						PUT: async (req: Request & { params: { id: string } }) =>
							await this.handleUpdateDecision(req, req.params.id),
					},
					"/api/decisions/:id/archive": {
						POST: async (req: Request & { params: { id: string } }) =>
							await this.handleArchiveContentRecord("decision", req.params.id),
					},
					"/api/decisions/:id/open-in-editor": {
						POST: async (req: Request & { params: { id: string } }) =>
							await this.handleOpenInEditor({ kind: "decision", id: req.params.id }),
					},
					"/api/drafts": {
						GET: async () => await this.handleListDrafts(),
					},
					"/api/drafts/:id/promote": {
						POST: async (req: Request & { params: { id: string } }) => await this.handlePromoteDraft(req.params.id),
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
						PUT: async (req: Request & { params: { id: string } }) =>
							await this.handleUpdateMilestone(req, req.params.id),
						DELETE: async (req: Request & { params: { id: string } }) =>
							await this.handleRemoveMilestone(req, req.params.id),
					},
					"/api/milestones/:id/archive": {
						POST: async (req: Request & { params: { id: string } }) => await this.handleArchiveMilestone(req.params.id),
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
					"/api/version": {
						GET: async () => await this.handleGetVersion(),
					},
					"/api/statistics": {
						GET: async () => await this.handleGetStatistics(),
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
					// Serve files placed under backlog/assets at /assets/<relative-path>
					"/assets/*": {
						GET: async (req: Request) => await this.handleAssetRequest(req),
					},
				},
				fetch: async (req: Request, server: Server<unknown>) => {
					const rejected = rejectUntrustedBrowserRequest(req);
					if (rejected) return rejected;
					const res = await this.handleRequest(req, server);

					// Disable caching for GET/HEAD so browser always fetches latest content
					if (req.method === "GET" || req.method === "HEAD") {
						applyNoStoreHeaders(res.headers);
					}

					return res;
				},
				error: this.handleError.bind(this),
				websocket: {
					open: (ws: ServerWebSocket) => {
						this.sockets.add(ws);
						ws.send(JSON.stringify(this.browserLoadingState));
						if (this.browserLoadingState.type === "loading") {
							void this.ensureServicesReady().catch(() => {});
						}
					},
					message(ws: ServerWebSocket) {
						ws.send("pong");
					},
					close: (ws: ServerWebSocket) => {
						this.sockets.delete(ws);
					},
				},
				/* biome-ignore format: keep cast on single line below for type narrowing */
			};
			const bundleAssetDirectory = process.env[BUNDLE_ASSET_DIR_ENV]?.trim();
			// Bun answers these routes without calling `fetch`, so each handler gets the request guard
			// here. Only the app shell is skipped: it is static and holds no project data.
			for (const methods of Object.values(serveOptions.routes)) {
				if (methods === spaIndexHtml) continue;
				const route = methods as Record<string, (req: Request) => Response | Promise<Response>>;
				for (const [method, handler] of Object.entries(route)) {
					route[method] = (req) => rejectUntrustedBrowserRequest(req) ?? handler(req);
				}
			}
			if (bundleAssetDirectory) {
				this.runtimeWorkingDirectory = process.cwd();
				process.chdir(bundleAssetDirectory);
			}

			try {
				this.server = Bun.serve(serveOptions as unknown as Parameters<typeof Bun.serve>[0]) as Server<unknown>;
			} catch (error) {
				this.restoreRuntimeWorkingDirectory();
				throw error;
			}
			const url = browserUrl(address, finalPort);
			console.log(`🚀 Backlog.md browser interface running at ${url}`);
			console.log(`📊 Project: ${this.projectName}`);
			const stopKey = process.platform === "darwin" ? "Cmd+C" : "Ctrl+C";
			console.log(`⏹️  Press ${stopKey} to stop the server`);

			if (shouldOpenBrowser) {
				console.log("🌐 Opening browser...");
				await this.openBrowser(url);
			} else {
				console.log("💡 Open your browser and navigate to the URL above");
			}
		} catch (error) {
			// Handle port already in use error
			const errorCode = (error as { code?: string })?.code;
			const errorMessage = (error as Error)?.message;
			if (errorCode === "EADDRINUSE" || errorMessage?.includes("address already in use")) {
				console.error(`\n❌ Error: Port ${finalPort} is already in use. Use --port to specify a different port.\n`);
				process.exit(1);
			}

			// Handle other errors
			console.error("❌ Failed to start server:", errorMessage || error);
			process.exit(1);
		}
	}

	private _stopping = false;

	private restoreRuntimeWorkingDirectory(): void {
		if (!this.runtimeWorkingDirectory) return;
		process.chdir(this.runtimeWorkingDirectory);
		this.runtimeWorkingDirectory = null;
	}

	async stop(): Promise<void> {
		if (this.taskBroadcastTimer) clearTimeout(this.taskBroadcastTimer);
		if (this._stopping) return;
		this._stopping = true;

		// Stop filesystem watcher first to reduce churn
		try {
			this.unsubscribeContentStore?.();
			this.unsubscribeContentStore = undefined;
		} catch {}

		this.core.disposeSearchService();
		this.core.disposeContentStore();
		this.restoreRuntimeWorkingDirectory();
		this.searchService = null;
		this.contentStore = null;
		this.servicesReadyPromise = null;
		this.servicesInitialized = false;
		this.browserLoadingState = { type: "loading", message: null };
		this.storeReadyBroadcasted = false;

		// Proactively close WebSocket connections
		for (const ws of this.sockets) {
			try {
				ws.close();
			} catch {}
		}
		this.sockets.clear();

		// Attempt to stop the server but don't hang forever
		if (this.server) {
			const serverRef = this.server;
			const stopPromise = (async () => {
				try {
					await serverRef.stop();
				} catch {}
			})();
			const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500));
			await Promise.race([stopPromise, timeout]);
			this.server = null;
			console.log("Server stopped");
		}

		this._stopping = false;
	}

	private async openBrowser(url: string): Promise<void> {
		try {
			await launchBrowser(url);
		} catch (error) {
			console.warn("⚠️  Failed to open browser automatically:", error);
			console.log("💡 Please open your browser manually and navigate to the URL above");
		}
	}

	private async handleAssetRequest(req: Request): Promise<Response> {
		try {
			const url = new URL(req.url);
			const pathname = decodeURIComponent(url.pathname || "");
			const prefix = "/assets/";
			if (!pathname.startsWith(prefix)) return new Response("Not Found", { status: 404 });

			// Path relative to backlog/assets
			const relPath = pathname.slice(prefix.length);

			// disallow traversal
			if (relPath.includes("..")) return new Response("Not Found", { status: 404 });

			// derive backlog root from docsDir (parent of backlog/docs)
			const docsDir = this.core.filesystem.docsDir;
			const backlogRoot = dirname(docsDir);
			const assetsRoot = join(backlogRoot, "assets");
			const filePath = join(assetsRoot, relPath);

			if (!filePath.startsWith(assetsRoot)) return new Response("Not Found", { status: 404 });

			const file = Bun.file(filePath);
			if (!(await file.exists())) return new Response("Not Found", { status: 404 });

			const ext = (filePath.match(/\.([^./]+)$/) || [])[1]?.toLowerCase() || "";
			const mimeMap: Record<string, string> = {
				png: "image/png",
				jpg: "image/jpeg",
				jpeg: "image/jpeg",
				gif: "image/gif",
				svg: "image/svg+xml",
				webp: "image/webp",
				avif: "image/avif",
				pdf: "application/pdf",
				txt: "text/plain",
				css: "text/css",
				js: "application/javascript",
			};

			const mime = mimeMap[ext] ?? "application/octet-stream";
			return new Response(file, { headers: { "Content-Type": mime } });
		} catch (error) {
			console.error("Error serving asset:", error);
			return new Response("Internal Server Error", { status: 500 });
		}
	}

	private async handleReadProjectFile(req: Request): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		try {
			const content = await this.core.readProjectFileText(path);
			return Response.json({ path, content });
		} catch (error) {
			if (error instanceof ProjectFileError) return projectFileErrorResponse(error);
			console.error("Error reading project file:", error);
			return Response.json({ error: `${path} could not be read.` }, { status: 500 });
		}
	}

	private async handleOpenProjectFileInEditor(req: Request): Promise<Response> {
		const body = await req.json().catch(() => null);
		return this.handleOpenInEditor({ kind: "project", path: typeof body?.path === "string" ? body.path : "" });
	}

	private async handleOpenInEditor(target: EditorFile): Promise<Response> {
		try {
			await this.core.openFileInEditor(target);
			return Response.json({ success: true });
		} catch (error) {
			if (isAmbiguousIdError(error)) return Response.json({ error: error.message }, { status: 409 });
			if (error instanceof ProjectFileError) {
				return projectFileErrorResponse(error, error.path ?? (target.kind === "project" ? target.path : undefined));
			}
			if (target.kind !== "project") throw error;
			console.error("Error opening project file in the editor:", error);
			return Response.json(
				{ error: `${target.path} could not be opened in the editor.`, path: target.path },
				{ status: 500 },
			);
		}
	}

	private async handleRequest(req: Request, server: Server<unknown>): Promise<Response> {
		// Handle WebSocket upgrade
		if (req.headers.get("upgrade") === "websocket") {
			const success = server.upgrade(req, { data: undefined });
			if (success) {
				return new Response(null, { status: 101 }); // WebSocket upgrade response
			}
			return new Response("WebSocket upgrade failed", { status: 400 });
		}

		// For all other routes, return 404 since routes should handle all valid paths
		return new Response("Not Found", { status: 404 });
	}

	// Task handlers
	private async handleListTasks(req: Request): Promise<Response> {
		let refreshCrossBranch = this.servicesInitialized;
		await this.ensureServicesReady();
		const url = new URL(req.url);
		const status = url.searchParams.get("status") || undefined;
		const assignee = url.searchParams.get("assignee") || undefined;
		const parent = url.searchParams.get("parent") || undefined;
		const priorityParam = url.searchParams.get("priority") || undefined;
		// The browser reads the cross-branch corpus the server already keeps in the content store, so
		// the default must not fall back to re-reading the working copy on every list request.
		const crossBranch = url.searchParams.get("crossBranch") !== "false";
		const excludeStatusParams = collectDelimitedSearchParams(url, [
			"excludeStatus",
			"exclude-status",
			"excludeStatuses",
			"exclude-statuses",
		]);
		const labelParams = [...url.searchParams.getAll("label"), ...url.searchParams.getAll("labels")];
		const labelsCsv = url.searchParams.get("labels");
		if (labelsCsv) {
			labelParams.push(...labelsCsv.split(","));
		}
		const labels = labelParams.map((label) => label.trim()).filter((label) => label.length > 0);

		const config = await this.core.filesystem.loadConfig();
		let priority: string | undefined;
		if (priorityParam) {
			const normalizedPriority = resolvePriorityValue(priorityParam, config);
			if (!normalizedPriority) {
				return Response.json(
					{ error: `Invalid priority filter. Valid values are: ${formatValidPriorityValues(config)}` },
					{ status: 400 },
				);
			}
			priority = normalizedPriority;
		}

		let excludeStatus: string[] | undefined;
		if (excludeStatusParams.length > 0) {
			const { values, invalid, validStatuses } = await getCanonicalStatuses(excludeStatusParams, this.core);
			if (invalid.length > 0) {
				return Response.json(
					{
						error: `Invalid excludeStatus filter: ${invalid.join(", ")}. Valid statuses are: ${formatValidStatuses(validStatuses)}`,
					},
					{ status: 400 },
				);
			}
			excludeStatus = values.length > 0 ? values : undefined;
		}

		// Resolve parent task ID if provided
		let parentTaskId: string | undefined;
		if (parent) {
			let parentTask: Task | null;
			try {
				parentTask = await this.core.getTask(parent, { refreshCrossBranch });
				refreshCrossBranch = false;
				if (!parentTask) {
					parentTask = await this.core.getTask(ensurePrefix(parent), { refreshCrossBranch: false });
				}
			} catch (error) {
				if (isAmbiguousTaskIdError(error)) {
					return Response.json({ error: error.message }, { status: 409 });
				}
				throw error;
			}
			if (!parentTask) {
				const normalizedParent = ensurePrefix(parent);
				return Response.json({ error: `Parent task ${normalizedParent} not found` }, { status: 404 });
			}
			parentTaskId = parentTask.id;
		}

		// Use Core.queryTasks which handles all filtering and cross-branch logic
		const tasks = await this.core.queryTasks({
			filters: {
				status,
				excludeStatus,
				assignee,
				priority,
				parentTaskId,
				labels: labels.length > 0 ? labels : undefined,
			},
			includeCrossBranch: crossBranch,
			refreshCrossBranch,
		});

		return Response.json(tasks);
	}

	private async handleSearch(req: Request): Promise<Response> {
		try {
			const url = new URL(req.url);
			const query = url.searchParams.get("query") ?? undefined;
			const limitParam = url.searchParams.get("limit");
			const typeParams = [...url.searchParams.getAll("type"), ...url.searchParams.getAll("types")];
			const statusParams = url.searchParams.getAll("status");
			const excludeStatusParams = collectDelimitedSearchParams(url, [
				"excludeStatus",
				"exclude-status",
				"excludeStatuses",
				"exclude-statuses",
			]);
			const priorityParamsRaw = url.searchParams.getAll("priority");
			const projectParamsRaw = url.searchParams.getAll("project");
			const assigneeParamsRaw = [...url.searchParams.getAll("assignee"), ...url.searchParams.getAll("assignees")];
			const labelParamsRaw = [...url.searchParams.getAll("label"), ...url.searchParams.getAll("labels")];
			const modifiedFileParamsRaw = [
				...url.searchParams.getAll("modifiedFile"),
				...url.searchParams.getAll("modifiedFiles"),
			];
			const assigneesCsv = url.searchParams.get("assignees");
			if (assigneesCsv) {
				assigneeParamsRaw.push(...assigneesCsv.split(","));
			}
			const labelsCsv = url.searchParams.get("labels");
			if (labelsCsv) {
				labelParamsRaw.push(...labelsCsv.split(","));
			}
			const modifiedFilesCsv = url.searchParams.get("modifiedFiles");
			if (modifiedFilesCsv) {
				modifiedFileParamsRaw.push(...modifiedFilesCsv.split(","));
			}

			let limit: number | undefined;
			if (limitParam) {
				const parsed = Number.parseInt(limitParam, 10);
				if (Number.isNaN(parsed) || parsed <= 0) {
					return Response.json({ error: "limit must be a positive integer" }, { status: 400 });
				}
				limit = parsed;
			}

			let types: SearchResultType[] | undefined;
			if (typeParams.length > 0) {
				const allowed: SearchResultType[] = ["task", "document", "decision"];
				const normalizedTypes = typeParams
					.map((value) => value.toLowerCase())
					.filter((value): value is SearchResultType => {
						return allowed.includes(value as SearchResultType);
					});
				if (normalizedTypes.length === 0) {
					return Response.json({ error: "type must be task, document, or decision" }, { status: 400 });
				}
				types = normalizedTypes;
			}

			const filters: {
				status?: string | string[];
				excludeStatus?: string | string[];
				priority?: SearchPriorityFilter | SearchPriorityFilter[];
				project?: string | string[];
				assignee?: string | string[];
				labels?: string | string[];
				modifiedFiles?: string | string[];
			} = {};

			if (statusParams.length === 1) {
				filters.status = statusParams[0];
			} else if (statusParams.length > 1) {
				filters.status = statusParams;
			}

			if (excludeStatusParams.length > 0) {
				const { values, invalid, validStatuses } = await getCanonicalStatuses(excludeStatusParams, this.core);
				if (invalid.length > 0) {
					return Response.json(
						{
							error: `Invalid excludeStatus filter: ${invalid.join(", ")}. Valid statuses are: ${formatValidStatuses(validStatuses)}`,
						},
						{ status: 400 },
					);
				}
				filters.excludeStatus = values.length === 1 ? values[0] : values;
			}

			if (priorityParamsRaw.length > 0) {
				const config = await this.core.filesystem.loadConfig();
				const normalizedPriorities = priorityParamsRaw.map((value) => resolvePriorityValue(value, config));
				const invalidPriority = priorityParamsRaw[normalizedPriorities.findIndex((value) => !value)];
				if (invalidPriority) {
					return Response.json(
						{
							error: `Unsupported priority '${invalidPriority}'. Use ${formatValidPriorityValues(config)}.`,
						},
						{ status: 400 },
					);
				}
				const casted = normalizedPriorities.filter((value): value is SearchPriorityFilter => Boolean(value));
				filters.priority = casted.length === 1 ? casted[0] : casted;
			}

			if (projectParamsRaw.length > 0) {
				const config = await this.core.filesystem.loadConfig();
				if (getProjectValues(config).length === 0) {
					return Response.json(
						{ error: noProjectsConfiguredMessage(this.core.filesystem.configFilePath) },
						{ status: 400 },
					);
				}
				const { values: canonicalProjects, invalid } = resolveProjectValues(projectParamsRaw, config);
				if (invalid.length > 0) {
					return Response.json(
						{
							error: `Unsupported project '${invalid[0]}'. Use ${formatValidProjectValues(config)}.`,
						},
						{ status: 400 },
					);
				}
				filters.project = canonicalProjects.length === 1 ? canonicalProjects[0] : canonicalProjects;
			}

			if (assigneeParamsRaw.length > 0) {
				const normalizedAssignees = assigneeParamsRaw.map((value) => value.trim()).filter((value) => value.length > 0);
				if (normalizedAssignees.length > 0) {
					filters.assignee = normalizedAssignees.length === 1 ? normalizedAssignees[0] : normalizedAssignees;
				}
			}

			if (labelParamsRaw.length > 0) {
				const normalizedLabels = labelParamsRaw.map((value) => value.trim()).filter((value) => value.length > 0);
				if (normalizedLabels.length > 0) {
					filters.labels = normalizedLabels.length === 1 ? normalizedLabels[0] : normalizedLabels;
				}
			}

			if (modifiedFileParamsRaw.length > 0) {
				const normalizedModifiedFiles = modifiedFileParamsRaw
					.map((value) => value.trim())
					.filter((value) => value.length > 0);
				if (normalizedModifiedFiles.length > 0) {
					filters.modifiedFiles =
						normalizedModifiedFiles.length === 1 ? normalizedModifiedFiles[0] : normalizedModifiedFiles;
				}
			}

			const servicesWereReady = this.servicesInitialized;
			const searchService = await this.getSearchServiceInstance();
			if (servicesWereReady && (!types || types.includes("task"))) {
				await this.core.refreshTasksForTaskRead();
			}

			const results = searchService.search({ query, limit, types, filters });
			return Response.json(results);
		} catch (error) {
			console.error("Error performing search:", error);
			return Response.json({ error: "Search failed" }, { status: 500 });
		}
	}

	private async handleCreateTask(req: Request): Promise<Response> {
		const payload = await req.json();

		if (!payload || typeof payload.title !== "string" || payload.title.trim().length === 0) {
			return Response.json({ error: "Title is required" }, { status: 400 });
		}
		const dueDate = parseDueDatePayload(payload.dueDate, false);
		if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

		const acceptanceCriteria = Array.isArray(payload.acceptanceCriteriaItems)
			? payload.acceptanceCriteriaItems
					.map((item: { text?: string; checked?: boolean }) => ({
						text: String(item?.text ?? ""),
						checked: Boolean(item?.checked),
					}))
					.filter((item: { text: string }) => item.text.length > 0)
			: [];
		const definitionOfDoneAdd = Array.isArray(payload.definitionOfDoneAdd)
			? payload.definitionOfDoneAdd
					.map((item: unknown) => String(item ?? "").trim())
					.filter((item: string) => item.length > 0)
			: [];
		const disableDefinitionOfDoneDefaults = Boolean(payload.disableDefinitionOfDoneDefaults);

		try {
			const milestone =
				typeof payload.milestone === "string" ? await this.resolveMilestoneInput(payload.milestone) : undefined;

			const { task: createdTask } = await this.core.createTaskFromInput({
				title: payload.title,
				dueDate: dueDate.value ?? undefined,
				description: payload.description,
				status: payload.status,
				priority: payload.priority,
				type: typeof payload.type === "string" ? payload.type : undefined,
				project: typeof payload.project === "string" ? payload.project : undefined,
				milestone,
				labels: payload.labels,
				assignee: payload.assignee,
				dependencies: payload.dependencies,
				references: payload.references,
				modifiedFiles: payload.modifiedFiles,
				parentTaskId: payload.parentTaskId,
				implementationPlan: payload.implementationPlan,
				implementationNotes: payload.implementationNotes,
				finalSummary: payload.finalSummary,
				acceptanceCriteria,
				definitionOfDoneAdd,
				disableDefinitionOfDoneDefaults,
			});
			return Response.json(createdTask, { status: 201 });
		} catch (error) {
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
	private async resolveDetailTask(taskId: string): Promise<Task | Response> {
		if (!isValidTaskId(taskId)) return Response.json({ error: `Invalid task ID: ${taskId}` }, { status: 400 });
		if (isDraftId(taskId)) {
			try {
				const draft = await this.core.filesystem.loadDraft(taskId);
				return draft ?? Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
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
			if (!isAmbiguousTaskIdError(error)) throw error;
			const message = error.candidates.some((candidate) => !isAbsolute(candidate))
				? `Task ID ${taskId} is ambiguous. Repair duplicate task IDs before opening it.`
				: error.message;
			return Response.json({ error: message }, { status: 409 });
		}
		return resolvedTask ?? Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
	}

	/**
	 * One task, as a detail read returns it: the record plus the relationships derived at read time,
	 * so the browser gets the dependency graph in the same response that opens the task.
	 */
	private async handleGetTask(taskId: string): Promise<Response> {
		const resolved = await this.resolveDetailTask(taskId);
		if (resolved instanceof Response) return resolved;
		await this.ensureServicesReady();
		return Response.json(await loadTaskDetail(this.core, resolved, { includeCrossBranch: true }));
	}

	private async handleUpdateTask(req: Request, taskId: string): Promise<Response> {
		const updates = await req.json();
		const dueDate = parseDueDatePayload(updates?.dueDate, true);
		if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

		const updateInput: TaskUpdateInput = {};
		if ("expectedRevision" in updates) {
			if (typeof updates.expectedRevision !== "string" || !updates.expectedRevision) {
				return Response.json({ error: "expectedRevision must be a non-empty string." }, { status: 400 });
			}
			updateInput.expectedRevision = updates.expectedRevision;
		}
		for (const [field, inputField] of [
			["definitionOfDoneRemove", "removeDefinitionOfDone"],
			["definitionOfDoneCheck", "checkDefinitionOfDone"],
			["definitionOfDoneUncheck", "uncheckDefinitionOfDone"],
		] as const) {
			if (!(field in updates)) continue;
			const indices = updates[field];
			if (
				!Array.isArray(indices) ||
				indices.some((value: unknown) => typeof value !== "number" || !Number.isFinite(value))
			) {
				return Response.json({ error: `${field} must be an array of finite numbers.` }, { status: 400 });
			}
			updateInput[inputField] = indices;
		}

		if ("title" in updates && typeof updates.title === "string") {
			updateInput.title = updates.title;
		}

		if ("dueDate" in updates) {
			updateInput.dueDate = dueDate.value ?? null;
		}

		if ("description" in updates && typeof updates.description === "string") {
			updateInput.description = updates.description;
		}

		if ("status" in updates && typeof updates.status === "string") {
			updateInput.status = updates.status;
		}

		if ("priority" in updates && typeof updates.priority === "string") {
			updateInput.priority = updates.priority;
		}

		if ("type" in updates && typeof updates.type === "string") {
			updateInput.type = updates.type;
		}

		if ("project" in updates && (typeof updates.project === "string" || updates.project === null)) {
			updateInput.project = updates.project;
		}

		if ("milestone" in updates && (typeof updates.milestone === "string" || updates.milestone === null)) {
			if (typeof updates.milestone === "string") {
				updateInput.milestone = await this.resolveMilestoneInput(updates.milestone);
			} else {
				updateInput.milestone = updates.milestone;
			}
		}

		if ("labels" in updates && Array.isArray(updates.labels)) {
			updateInput.labels = updates.labels;
		}

		if ("assignee" in updates && Array.isArray(updates.assignee)) {
			updateInput.assignee = updates.assignee;
		}

		if ("dependencies" in updates && Array.isArray(updates.dependencies)) {
			updateInput.dependencies = updates.dependencies;
		}

		if ("references" in updates && Array.isArray(updates.references)) {
			updateInput.references = updates.references;
		}

		if ("modifiedFiles" in updates && Array.isArray(updates.modifiedFiles)) {
			updateInput.modifiedFiles = updates.modifiedFiles;
		}

		if ("implementationPlan" in updates && typeof updates.implementationPlan === "string") {
			updateInput.implementationPlan = updates.implementationPlan;
		}

		if ("implementationNotes" in updates && typeof updates.implementationNotes === "string") {
			updateInput.implementationNotes = updates.implementationNotes;
		}

		if ("commentsAppend" in updates && Array.isArray(updates.commentsAppend)) {
			const author =
				typeof updates.commentAuthor === "string" && updates.commentAuthor.trim().length > 0
					? updates.commentAuthor.trim()
					: undefined;
			updateInput.appendComments = updates.commentsAppend
				.map((body: unknown) => ({
					body: String(body ?? "").trim(),
					...(author && { author }),
				}))
				.filter((comment: { body: string }) => comment.body.length > 0);
		}

		if ("finalSummary" in updates && typeof updates.finalSummary === "string") {
			updateInput.finalSummary = updates.finalSummary;
		}

		if ("acceptanceCriteriaItems" in updates && Array.isArray(updates.acceptanceCriteriaItems)) {
			updateInput.acceptanceCriteria = updates.acceptanceCriteriaItems
				.map((item: { text?: string; checked?: boolean }) => ({
					text: String(item?.text ?? ""),
					checked: Boolean(item?.checked),
				}))
				.filter((item: { text: string }) => item.text.length > 0);
		}

		if ("definitionOfDoneAdd" in updates && Array.isArray(updates.definitionOfDoneAdd)) {
			updateInput.addDefinitionOfDone = updates.definitionOfDoneAdd
				.map((item: unknown) => ({ text: String(item ?? "").trim(), checked: false }))
				.filter((item: { text: string }) => item.text.length > 0);
		}

		try {
			// editTaskOrDraft keeps a draft a draft, or promotes it when a real status is requested.
			const updatedTask = isDraftId(taskId)
				? (await this.core.editTaskOrDraft(taskId, updateInput)).task
				: await this.core.updateTaskFromInput(taskId, updateInput);
			return Response.json(updatedTask);
		} catch (error) {
			if (error instanceof TaskChangedError) {
				return Response.json({ error: error.message, code: "TASK_CHANGED" }, { status: 409 });
			}
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to update task");
			// Editing a task into the Draft status demotes it, so the same "already moved" report the
			// demote endpoint makes applies here: refresh, and do not invite a retry.
			const demotionState = readMovedState(error, "demotionState");
			if (demotionState) {
				this.broadcastDataUpdated();
				const demotionFailureCause = readDemotionFailureCause(error);
				return Response.json(
					{ error: message, demotionState, ...(demotionFailureCause ? { demotionFailureCause } : {}) },
					{ status: 500 },
				);
			}
			const conflict = isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error);
			return Response.json({ error: message }, { status: conflict ? 409 : 400 });
		}
	}

	/**
	 * POST /api/docs/<id>/archive and POST /api/decisions/<id>/archive: the archive the CLI runs, for
	 * the Archive button of the document and decision pages. Core decides everything; this maps its
	 * answer to HTTP the way the task archive route does: 404 when no record claims the ID, 409 for an
	 * ambiguous ID, 400 with core's message for a refusal, and 500 with `archiveState` when the record
	 * moved and only the commit failed, so the page treats it as archived.
	 */
	private async handleArchiveContentRecord(kind: ContentRecordKind, id: string): Promise<Response> {
		try {
			if (!(await this.core.archiveContentRecord(kind, id))) {
				return Response.json({ error: CONTENT_RECORD_WORDS[kind].notFound(id) }, { status: 404 });
			}
			this.broadcastDataUpdated();
			return Response.json({ success: true });
		} catch (error) {
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const archiveState = readMovedState(error, "archiveState");
			if (archiveState) {
				this.broadcastDataUpdated();
				console.error(`Error archiving ${kind} after it moved:`, error);
				return Response.json({ error: (error as Error).message, archiveState }, { status: 500 });
			}
			throw error;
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

	private async handleDemoteTask(taskId: string): Promise<Response> {
		try {
			const { success, cleanedTaskIds } = await this.core.demoteTask(taskId);
			if (!success) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}

			this.broadcastDataUpdated();
			return Response.json({ success: true, cleanedTaskIds });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to demote task";
			const conflict = isAmbiguousTaskIdError(error) || isCreateLockError(error) || isTaskLockError(error);
			const knownDemotionState = readMovedState(error, "demotionState");
			const demotionFailureCause = readDemotionFailureCause(error);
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

	// Documentation handlers
	private async handleDocumentFile(req: Request, action: "read" | "update" | "open-in-editor"): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		if (!isDocumentFileSelector(path)) {
			return Response.json({ error: "Provide an exact Markdown path relative to the Docs folder." }, { status: 400 });
		}
		switch (action) {
			case "read":
				return this.handleGetDoc(path, "file");
			case "update":
				return this.handleUpdateDoc(req, path, "file");
			case "open-in-editor":
				return this.handleOpenInEditor({ kind: "document", id: path, selectorKind: "file" });
		}
	}

	private async handleListDocs(): Promise<Response> {
		try {
			const docs = await this.core.listDocuments();
			const docFiles = docs.map((doc) => ({
				...(doc.kind === "file" && { kind: doc.kind }),
				name: doc.path?.split(/[\\/]+/).pop() ?? `${doc.title}.md`,
				id: doc.id,
				title: doc.title,
				type: doc.type,
				path: doc.path,
				createdDate: doc.createdDate,
				updatedDate: doc.updatedDate,
				lastModified: doc.updatedDate || doc.createdDate,
				tags: doc.tags || [],
			}));
			return Response.json(docFiles);
		} catch (error) {
			console.error("Error listing documents:", error);
			return Response.json([]);
		}
	}

	private async handleGetDoc(docId: string, selectorKind: DocumentSelectorKind = "managed"): Promise<Response> {
		try {
			const doc = await this.core.getDocument(docId, selectorKind);
			if (!doc) {
				return Response.json({ error: "Document not found" }, { status: 404 });
			}
			return Response.json(doc);
		} catch (error) {
			if (isAmbiguousIdError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			console.error("Error loading document:", error);
			return Response.json({ error: "Document not found" }, { status: 404 });
		}
	}

	private async handleCreateDoc(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const filename = typeof body?.filename === "string" ? body.filename : undefined;
			const title = typeof body?.title === "string" ? body.title : filename?.replace(/\.md$/i, "");
			if (!title || title.trim().length === 0) {
				return Response.json({ error: "Document title is required" }, { status: 400 });
			}
			const type = parseDocumentType(body?.type);
			const path = parseCreateDocumentPath(body?.path);
			const tags = parseDocumentTags(body?.tags);

			const document = await this.core.createDocumentFromInput({
				title,
				content: typeof body?.content === "string" ? body.content : "",
				type,
				path,
				tags,
			});
			return Response.json({ success: true, ...document }, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (error instanceof Error && isDocumentValidationError(error)) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			console.error("Error creating document:", error);
			return Response.json({ error: "Failed to create document" }, { status: 500 });
		}
	}

	private async handleUpdateDoc(
		req: Request,
		docId: string,
		selectorKind: DocumentSelectorKind = "managed",
	): Promise<Response> {
		try {
			const body = await req.json();
			const content: unknown = body?.content;
			if (content !== undefined && typeof content !== "string") {
				return Response.json({ error: "Document content must be a string." }, { status: 400 });
			}
			const title = typeof body?.title === "string" ? body.title.trim() : undefined;
			if (title === "") {
				return Response.json({ error: "Document title cannot be empty" }, { status: 400 });
			}
			const changes = {
				content,
				title,
				path: parseUpdateDocumentPath(body?.path),
				type: parseDocumentType(body?.type),
				tags: parseDocumentTags(body?.tags),
			};
			if (Object.values(changes).every((value) => value === undefined)) {
				return Response.json({ error: "Provide at least one document field to update." }, { status: 400 });
			}
			const document = await this.core.updateDocumentFromInput({ id: docId, selectorKind, ...changes });
			return Response.json({ success: true, ...document });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			// Core refused the save, for example because the document is archived. Its message is the answer.
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof DocumentNotFoundError) {
				return Response.json({ error: error.message }, { status: 404 });
			}
			if (error instanceof Error && isDocumentValidationError(error)) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			console.error("Error updating document:", error);
			return Response.json({ error: "Failed to update document" }, { status: 500 });
		}
	}

	// Decision handlers
	private async handleListDecisions(): Promise<Response> {
		try {
			const store = await this.getContentStoreInstance();
			const decisions = store.getDecisions();
			const decisionFiles = decisions.map((decision) => ({
				id: decision.id,
				title: decision.title,
				status: decision.status,
				date: decision.date,
				updatedDate: decision.updatedDate,
				supersededBy: decision.supersededBy,
				context: decision.context,
				decision: decision.decision,
				consequences: decision.consequences,
				alternatives: decision.alternatives,
			}));
			return Response.json(decisionFiles);
		} catch (error) {
			console.error("Error listing decisions:", error);
			return Response.json([]);
		}
	}

	private async handleGetDecision(decisionId: string): Promise<Response> {
		try {
			// Resolve from disk through core, not the content store: the store keys decisions by raw ID
			// and would silently drop one of two files that share an ID before the ambiguity check
			// could run. Core searches the decisions folder and the archive together.
			const decision = await this.core.getDecision(decisionId);

			if (!decision) {
				return Response.json({ error: "Decision not found" }, { status: 404 });
			}

			return Response.json(decision);
		} catch (error) {
			if (isAmbiguousIdError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			console.error("Error loading decision:", error);
			return Response.json({ error: "Decision not found" }, { status: 404 });
		}
	}

	private async handleCreateDecision(req: Request): Promise<Response> {
		try {
			const decision = await this.core.createDecisionFromInput(await req.json());
			return Response.json(decision, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision create" }, { status: 400 });
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			console.error("Error creating decision:", error);
			return Response.json({ error: "Failed to create decision" }, { status: 500 });
		}
	}

	private async handleUpdateDecision(req: Request, decisionId: string): Promise<Response> {
		try {
			const input = await req.json();
			await this.core.updateDecisionFromInput(decisionId, input);
			return Response.json({ success: true });
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision update" }, { status: 400 });
			if (isAmbiguousIdError(error) || isTaskLockError(error) || error instanceof AmbiguousDecisionSectionError) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			// Core refused the save, for example because the decision is archived. Its message is the answer.
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof Error && error.message.includes("not found")) {
				return Response.json({ error: "Decision not found" }, { status: 404 });
			}
			console.error("Error updating decision:", error);
			return Response.json({ error: "Failed to update decision" }, { status: 500 });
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
			const updatedConfig = { ...currentConfig };
			// The only settings a browser may change. Every other field in the request is ignored and
			// keeps its saved value, so this endpoint can never set a setting that runs a command, such
			// as onStatusChange or defaultEditor. A new Settings field is saved once it is added here
			// with its check below.
			const editableFields = [
				"projectName",
				"dateFormat",
				"autoCommit",
				"remoteOperations",
				"defaultStatus",
				"definitionOfDone",
				"defaultPort",
				"autoOpenBrowser",
				"hideEmptyColumns",
				"maxColumnWidth",
				"zeroPaddedIds",
			] as const;
			for (const field of editableFields) {
				if (Object.hasOwn(input, field)) {
					const value = input[field];
					let valid = false;
					switch (field) {
						case "projectName":
							valid = typeof value === "string" && !!value.trim() && !/[\r\n\u2028\u2029]/.test(value);
							break;
						case "dateFormat":
						case "defaultStatus":
							valid = typeof value === "string" && !/[\r\n\u2028\u2029]/.test(value);
							break;
						case "definitionOfDone":
							valid = Array.isArray(value) && value.every((item) => typeof item === "string");
							break;
						case "defaultPort":
							valid = Number.isInteger(value) && value >= 1 && value <= 65535;
							break;
						case "maxColumnWidth":
							valid = Number.isInteger(value) && value > 0;
							break;
						case "zeroPaddedIds":
							valid = Number.isInteger(value) && value >= 0;
							break;
						case "autoCommit":
						case "remoteOperations":
						case "autoOpenBrowser":
						case "hideEmptyColumns":
							valid = typeof value === "boolean";
							break;
					}
					if (!valid) return Response.json({ error: `Invalid ${field}` }, { status: 400 });
					(updatedConfig as unknown as Record<string, unknown>)[field] = value;
				}
			}

			// Save configuration
			await this.core.filesystem.saveConfig(updatedConfig);

			// Update local project name if changed
			if (updatedConfig.projectName !== this.projectName) {
				this.projectName = updatedConfig.projectName;
			}

			return Response.json(updatedConfig);
		} catch (error) {
			console.error("Error updating config:", error);
			return Response.json({ error: "Failed to update configuration" }, { status: 500 });
		}
	}

	private handleError(error: Error): Response {
		console.error("Server Error:", error);
		return new Response("Internal Server Error", { status: 500 });
	}

	// Draft handlers
	private async handleListDrafts(): Promise<Response> {
		try {
			const drafts = await this.core.filesystem.listDrafts();
			return Response.json(drafts);
		} catch (error) {
			console.error("Error listing drafts:", error);
			return Response.json([]);
		}
	}

	private async handlePromoteDraft(draftId: string): Promise<Response> {
		try {
			const success = await this.core.promoteDraft(draftId);
			if (!success) {
				return Response.json({ error: "Draft not found" }, { status: 404 });
			}
			return Response.json({ success: true });
		} catch (error) {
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
			throw new BacklogToolError("Request body must be valid JSON.", "VALIDATION_ERROR");
		}

		if (!body || typeof body !== "object" || Array.isArray(body)) {
			throw new BacklogToolError("Request body must be a JSON object.", "VALIDATION_ERROR");
		}

		return body as Record<string, unknown>;
	}

	private getMilestoneMutationMessage(result: { content: Array<{ type: string; text?: string }> }): string {
		return result.content
			.filter((item) => item.type === "text" && typeof item.text === "string")
			.map((item) => item.text)
			.join("\n");
	}

	private milestoneMutationErrorResponse(error: unknown, context: string): Response {
		const status =
			error instanceof BacklogToolError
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
			{ error: message, code: error instanceof BacklogToolError ? error.code : "INTERNAL_ERROR" },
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
			const body = (await req.json()) as { title?: string; description?: string; dueDate?: unknown };
			const title = body.title?.trim();

			if (!title) {
				return Response.json({ error: "Milestone title is required" }, { status: 400 });
			}
			const dueDate = parseDueDatePayload(body.dueDate, false);
			if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

			// Check for duplicates
			const existingMilestones = await this.core.filesystem.listMilestones();
			const buildAliasKeys = (value: string): Set<string> => {
				const normalized = value.trim().toLowerCase();
				const keys = new Set<string>();
				if (!normalized) {
					return keys;
				}
				keys.add(normalized);
				if (/^\d+$/.test(normalized)) {
					const numeric = String(Number.parseInt(normalized, 10));
					keys.add(numeric);
					keys.add(`m-${numeric}`);
					return keys;
				}
				const match = normalized.match(/^m-(\d+)$/);
				if (match?.[1]) {
					const numeric = String(Number.parseInt(match[1], 10));
					keys.add(numeric);
					keys.add(`m-${numeric}`);
				}
				return keys;
			};
			const requestedKeys = buildAliasKeys(title);
			const duplicate = existingMilestones.find((milestone) => {
				const milestoneKeys = new Set<string>([...buildAliasKeys(milestone.id), ...buildAliasKeys(milestone.title)]);
				for (const key of requestedKeys) {
					if (milestoneKeys.has(key)) {
						return true;
					}
				}
				return false;
			});
			if (duplicate) {
				return Response.json({ error: "A milestone with this title or ID already exists" }, { status: 400 });
			}

			const milestone = await this.core.filesystem.createMilestone(title, body.description, dueDate.value ?? undefined);
			this.broadcastDataUpdated("milestones");
			return Response.json(milestone, { status: 201 });
		} catch (error) {
			console.error("Error creating milestone:", error);
			return Response.json({ error: "Failed to create milestone" }, { status: 500 });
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

			const sourceMilestone = await this.core.filesystem.loadMilestone(milestoneId);
			const result = await new MilestoneHandlers(this.core).renameMilestone({
				from: milestoneId,
				to: title,
				updateTasks,
				dueDate: "dueDate" in body ? (dueDate.value ?? null) : undefined,
			});
			const milestone =
				(await this.core.filesystem.loadMilestone(sourceMilestone?.id ?? milestoneId)) ??
				(await this.core.filesystem.loadMilestone(title));
			this.broadcastDataUpdated("milestones");
			return Response.json({
				success: true,
				milestone: milestone ?? null,
				message: this.getMilestoneMutationMessage(result),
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
				message: this.getMilestoneMutationMessage(result),
			});
		} catch (error) {
			return this.milestoneMutationErrorResponse(error, "Error removing milestone");
		}
	}

	private async handleArchiveMilestone(milestoneId: string): Promise<Response> {
		try {
			const result = await this.core.archiveMilestone(milestoneId);
			if (!result.success) {
				return Response.json({ error: "Milestone not found" }, { status: 404 });
			}
			this.broadcastDataUpdated("milestones");
			return Response.json({ success: true, milestone: result.milestone ?? null });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to archive milestone";
			console.error("Error archiving milestone:", error);
			return Response.json({ error: message }, { status: 500 });
		}
	}

	private async handleGetVersion(): Promise<Response> {
		try {
			const version = await getVersion();
			return Response.json({ version });
		} catch (error) {
			console.error("Error getting version:", error);
			return Response.json({ error: "Failed to get version" }, { status: 500 });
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
				orderedTaskIds,
				targetMilestone,
				commitMessage: `Reorder tasks in ${targetStatus}`,
			});

			return Response.json({ success: true, task: updatedTask, changedTasks });
		} catch (error) {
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
				targetMilestone,
				commitMessage: `Move ${taskIds.length} tasks to ${targetStatus}`,
			});

			return Response.json({ success: failures.length === 0, tasks: movedTasks, changedTasks, failures });
		} catch (error) {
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
			return Response.json(await this.core.previewDuplicateTaskIdRepair());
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
			const result = await this.core.repairDuplicateTaskIds(fingerprint);
			return Response.json(result);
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

	private async handleGetStatistics(): Promise<Response> {
		try {
			const servicesWereReady = this.servicesInitialized;
			const store = await this.getContentStoreInstance();
			const currentConfig = await this.core.filesystem.loadConfig();
			await store.ensureConfigWatcher();
			if (servicesWereReady) await this.core.refreshTasksForTaskRead();
			const corpus = store.getTaskCorpusSnapshot();
			const corpusConfig = corpus.config ?? currentConfig;
			const drafts = await this.core.filesystem.listDrafts();
			const statuses = (corpusConfig?.statuses || DEFAULT_STATUSES) as string[];
			const tasks = corpus.identityIndex?.getTasks(true) ?? corpus.activeTasks;
			const priorities = currentConfig?.priorities ?? corpusConfig?.priorities ?? [];

			// Calculate statistics using the exact same function as CLI
			const statistics = getTaskStatistics(tasks, drafts, statuses, priorities);

			// Convert Maps to objects for JSON serialization
			const response = {
				...statistics,
				statusCounts: Object.fromEntries(statistics.statusCounts),
				priorityCounts: Object.fromEntries(statistics.priorityCounts),
			};

			return Response.json(response);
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
			const integrationMode = body.integrationMode as "mcp" | "cli" | "none" | undefined;
			const mcpClients = Array.isArray(body.mcpClients) ? body.mcpClients : [];
			const agentInstructions = Array.isArray(body.agentInstructions) ? body.agentInstructions : [];
			const installClaudeAgentFlag = parseOptionalBoolean(body.installClaudeAgent) ?? false;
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
				integrationMode: integrationMode || "none",
				mcpClients,
				agentInstructions,
				installClaudeAgent: installClaudeAgentFlag,
				filesystemOnly,
				advancedConfig,
				existingConfig: null,
			});

			// Update server's project name
			this.projectName = result.projectName;

			// Ensure config watcher is set up now that config file exists
			if (this.contentStore) {
				await this.contentStore.ensureConfigWatcher();
			}

			return Response.json({
				success: result.success,
				projectName: result.projectName,
				mcpResults: result.mcpResults,
			});
		} catch (error) {
			console.error("Error initializing project:", error);
			const message = error instanceof Error ? error.message : "Failed to initialize project";
			return Response.json({ error: message }, { status: 500 });
		}
	}
}
