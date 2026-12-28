import { lookup } from "node:dns/promises";
import { existsSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import type { Server, ServerWebSocket } from "bun";
import pc from "picocolors";
import { RecordRefusedError } from "../core/backlog.ts";
import {
	type ArchivedMilestoneRow,
	listArchivedMilestones,
	listMilestones,
	type MilestoneRow,
} from "../core/milestone-progress.ts";
import { parseStatisticsWindowParam } from "../core/statistics.ts";
import { loadWorkspaceStatistics } from "../core/statistics-loader.ts";
import { collectSuperprojectDecisions, collectSuperprojectDocuments } from "../core/superproject-queries.ts";
import { requireWorkspaceProject } from "../core/workspace.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	openWorkspaceRecords,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "../core/workspace-records.ts";
import { WorkspaceWatch } from "../core/workspace-watch.ts";
import { isTaskLockError } from "../file-system/operations.ts";
import { readWorkspaceProjects, resolveSuperprojectRoot, type WorkspaceProject } from "../file-system/workspace.ts";
import { backgroundRefresh } from "../git/refresh.ts";
import { lastOpenedRoot, rememberOpenedRoot } from "../ui/preferences.ts";
import { runUiStartup } from "../ui/startup.ts";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import {
	browserUrl,
	DEFAULT_BROWSER_HOSTNAME,
	isLoopbackBrowserHostname,
	normalizeBrowserHostname,
	REMOTE_ACCESS_WARNING,
} from "../utils/browser-host.ts";
import { launchBrowser } from "../utils/browser-launch.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { getVersion } from "../utils/version.ts";
import indexHtml from "../web/index.html";
import {
	type BrowserWorkspace,
	projectIdFromPath,
	projectPagePaths,
	workspacePageAddresses,
} from "../web/lib/workspace.ts";
import { GROMA_PLUGIN_PREFIX, GROMA_WORK_ROUTE_PREFIX, GromaPluginHost, hasGromaArchitecture } from "./groma-plugin.ts";
import { BrowserProject, type ProjectSocketData } from "./project.ts";
import { workspaceRecordEvents } from "./record-events.ts";
import { BrowserRecords } from "./record-routes.ts";
import { statisticsWithTaskRows } from "./task-rows.ts";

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
		srv.on("error", (error: NodeJS.ErrnoException) => {
			// Windows can report EACCES when another process holds the port exclusively.
			if (error.code === "EADDRINUSE" || (process.platform === "win32" && error.code === "EACCES")) {
				resolve(false);
			} else {
				reject(error);
			}
		});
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

type RouteHandler = (req: Request & { params: { id: string } }) => Response | Promise<Response>;
type Routes = Record<string, Bun.HTMLBundle | Record<string, RouteHandler>>;

function directoryConflict(project: BrowserProject): Response | undefined {
	try {
		project.core.filesystem.assertBacklogDirectoryBinding();
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 409 });
	}
}

async function buildWorkspaceRecordIndexResponse(targetRoot: string, req: Request): Promise<Response> {
	const url = new URL(req.url);
	const archived = url.searchParams.get("archived") === "true";
	const scope = url.searchParams.get("scope");
	const core = await openWorkspaceRecords(targetRoot);
	const statuses = await core.getDecisionStatuses();

	if (scope === "all") {
		const [scopedDocs, scopedDecisions] = await Promise.all([
			collectSuperprojectDocuments({ root: targetRoot }, { archived }),
			collectSuperprojectDecisions({ root: targetRoot }, { archived }),
		]);
		return Response.json({
			docs: scopedDocs.map((entry) => ({
				...entry.document,
				projectScope: { id: entry.subproject, treePath: entry.treePath, projectName: entry.projectName },
			})),
			decisions: scopedDecisions.map((entry) => ({
				...entry.decision,
				projectScope: { id: entry.subproject, treePath: entry.treePath, projectName: entry.projectName },
			})),
			statuses,
		});
	}

	const [docs, decisions] = await Promise.all([
		archived ? core.listArchivedDocuments() : core.listDocuments(),
		archived ? core.listArchivedDecisions() : core.listDecisions(),
	]);
	return Response.json({ docs, decisions, statuses });
}

function workspaceMoveErrorStatus(error: unknown): number {
	return error instanceof RecordRefusedError || isAmbiguousIdError(error) || isTaskLockError(error) ? 409 : 500;
}

async function readOptionalProjectId(req: Request): Promise<string | undefined> {
	const text = await req.text().catch(() => "");
	if (!text.trim()) return undefined;
	const parsed = JSON.parse(text) as { projectId?: unknown };
	return typeof parsed?.projectId === "string" && parsed.projectId.trim() ? parsed.projectId.trim() : undefined;
}

/** Addresses the browser app reads data from, as opposed to the pages a person opens. */
function isApiAddress(path: string): boolean {
	return path.startsWith("/api/") || path.startsWith("/workspace/api/");
}

async function readProjectName(project: BrowserProject): Promise<string> {
	project.core.filesystem.assertBacklogDirectoryBinding();
	const config = await project.core.filesystem.loadConfig({ useCache: false });
	if (!config) throw new Error(`No Backlog project configuration at ${project.core.filesystem.rootDir}.`);
	return config.projectName;
}

type BrowserTarget = string | { root?: string; file: string; projects: WorkspaceProject[] };

export class BacklogServer {
	standaloneProject?: BrowserProject;
	private workspace?: { root: string; file: string; projects: WorkspaceProject[] };
	private gromaPlugin: GromaPluginHost;
	private reopenPath?: string;
	private setupState: "ready" | "busy" | "done" = "ready";
	private readonly overviewWatch = new WorkspaceWatch();
	private projects = new Map<string, BrowserProject>();
	private readonly mountedProject = (id: string) => this.projects.get(id)?.core;
	private server: Server<ProjectSocketData> | null = null;
	private loopbackOnly = true;
	private runtimeWorkingDirectory: string | null = null;
	private stopping?: Promise<void>;
	private workspaceRefresh?: Promise<void>;
	private rebuildRoutes?: () => void;
	private recordConnections = new AbortController();

	constructor(
		project: BrowserTarget,
		private readonly setup?: { reopen: (root: string) => Promise<BrowserTarget> },
	) {
		this.gromaPlugin = this.mountTarget(project);
	}

	private mountTarget(project: BrowserTarget): GromaPluginHost {
		const root =
			typeof project === "string"
				? resolve(project)
				: project.root
					? resolve(project.root)
					: resolveSuperprojectRoot(project.file);
		this.standaloneProject = typeof project === "string" ? new BrowserProject(root) : undefined;
		this.workspace =
			typeof project === "string"
				? undefined
				: {
						root,
						file: project.file,
						projects: project.projects.map((entry) => ({ ...entry })),
					};
		return new GromaPluginHost(
			root,
			() => this.getPort(),
			() => (this.standaloneProject ? [this.standaloneProject] : [...this.projects.values()]),
		);
	}

	private async mountWorkspace(): Promise<void> {
		if (!this.workspace) return;
		const { root, projects } = this.workspace;
		if (resolveBacklogDirectory(root).configPath)
			this.projects.set(".", new BrowserProject(root, ".", this.overviewWatch, root, this.mountedProject));
		this.projects = await this.loadWorkspaceProjects(projects);
	}

	/** Two setup tabs must not initialize a project after the other tab chose to reopen one. */
	private async chooseSetup(action: () => Promise<Response>): Promise<Response> {
		if (this.setupState !== "ready")
			return Response.json({ error: "Setup has already started. Reload the page." }, { status: 409 });
		this.setupState = "busy";
		const setupProject = this.standaloneProject;
		try {
			const response = await action();
			if (response.ok) {
				this.setupState = "done";
				this.reopenPath = undefined;
				if (setupProject && setupProject === this.standaloneProject)
					rememberOpenedRoot(setupProject.core.filesystem.rootDir);
				this.rebuildRoutes?.();
			}
			return response;
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 409 });
		} finally {
			if (this.setupState === "busy") this.setupState = "ready";
		}
	}

	private async reopen(): Promise<Response> {
		// The client can select only the folder offered when this local server started.
		if (!this.setup || !this.reopenPath || !this.standaloneProject) return new Response(null, { status: 409 });
		const target = await this.setup.reopen(this.reopenPath);
		this.standaloneProject.closeSockets();
		await Promise.all([this.standaloneProject.stop(), this.gromaPlugin.stop()]);
		this.gromaPlugin = this.mountTarget(target);
		await this.mountWorkspace();
		runUiStartup();
		return new Response(null, { status: 204 });
	}

	getPort(): number | null {
		return this.server?.port ?? null;
	}

	private async loadWorkspaceProjects(entries: WorkspaceProject[]): Promise<Map<string, BrowserProject>> {
		const next = new Map<string, BrowserProject>();
		const root = this.projects.get(".");
		if (root) next.set(".", root);
		for (const entry of entries) {
			if (entry.error) continue;
			try {
				let project = this.projects.get(entry.id);
				if (project?.core.fs.rootDir !== entry.path) {
					project = new BrowserProject(
						entry.path,
						entry.id,
						this.overviewWatch,
						this.workspace?.root,
						this.mountedProject,
					);
				}
				await readProjectName(project);
				next.set(entry.id, project);
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
			}
		}
		return next;
	}

	private async reconcileWorkspace(): Promise<void> {
		if (!this.workspace || !this.projects.has(".") || this.stopping) return;
		if (this.workspaceRefresh) return this.workspaceRefresh;
		const workspace = this.workspace;
		this.workspaceRefresh = (async () => {
			const entries = await readWorkspaceProjects(workspace.root);
			if (JSON.stringify(entries) === JSON.stringify(workspace.projects)) return;
			const next = await this.loadWorkspaceProjects(entries);
			if (this.stopping) return;
			const retired = [...this.projects].filter(([id, project]) => next.get(id) !== project);
			this.projects = next;
			workspace.projects = entries;
			this.rebuildRoutes?.();
			for (const [, project] of retired) {
				project.closeSockets();
				await project.stop();
			}
		})();
		try {
			await this.workspaceRefresh;
		} finally {
			this.workspaceRefresh = undefined;
		}
	}

	private async describeWorkspace(): Promise<BrowserWorkspace> {
		if (!this.workspace) {
			const rootDir = this.standaloneProject?.core.filesystem.rootDir;
			const hasArchitecture = rootDir ? hasGromaArchitecture(rootDir) : false;
			return hasArchitecture ? { mode: "single", hasArchitecture: true } : { mode: "single" };
		}
		await this.reconcileWorkspace();
		const projects = await Promise.all(
			this.workspace.projects.map(async (entry) => {
				// An open project with the key of an entry that cannot be read is another project.
				const project = entry.error ? undefined : this.projects.get(entry.id);
				if (!project) return entry;
				try {
					return { ...entry, projectName: await readProjectName(project) };
				} catch (error) {
					return { ...entry, error: error instanceof Error ? error.message : String(error) };
				}
			}),
		);
		const rootConfig = await this.projects
			.get(".")
			?.core.filesystem.loadConfig({ useCache: false })
			.catch(() => null);
		const rootName = rootConfig?.projectName || undefined;
		const hasArchitecture = hasGromaArchitecture(this.workspace.root, this.workspace.projects);
		return {
			mode: "workspace",
			...(rootName ? { rootName } : {}),
			...(hasArchitecture ? { hasArchitecture: true } : {}),
			projects,
		};
	}

	/**
	 * The rows of `backlog milestone list`, or with `archived` those of `milestone list --archived`, for the workspace or
	 * for the nested workspace `scope`, with the projects named as All tasks names them. The page asks for them after it
	 * has loaded every changed project (BrowserProject.overview), so the open projects have their current tasks and none
	 * of them is read again here.
	 */
	private async listWorkspaceMilestones(
		workspaceRoot: string,
		{ scope, archived, projects }: { scope?: string; archived: boolean; projects: boolean },
	): Promise<MilestoneRow[] | ArchivedMilestoneRow[] | string[]> {
		const root = scope
			? requireWorkspaceProject(await readWorkspaceProjects(workspaceRoot), scope, workspaceRoot).path
			: workspaceRoot;
		// A folder can be a valid choice here even when a project at another level takes its name in the outer workspace.
		if (projects) {
			return (await readWorkspaceProjects(root)).filter((project) => !project.error).map((project) => project.path);
		}
		const listed = { workspace: { root, namedFrom: workspaceRoot }, ownRecordsOnly: false };
		if (archived) return await listArchivedMilestones(listed);
		const openProjects = new Map([...this.projects.values()].map(({ core }) => [core.filesystem.rootDir, core]));
		return await backgroundRefresh.run(true, () => listMilestones(listed, openProjects));
	}

	/** A tab can outlive its membership. Never send its edit to a replacement checkout. */
	private async projectWriteConflict(project: BrowserProject): Promise<Response | undefined> {
		if (!project.id) return;
		await this.reconcileWorkspace();
		if (this.projects.get(project.id) === project) return;
		return Response.json({ error: "Workspace project changed. Reload the workspace." }, { status: 409 });
	}

	/** A route that answers with several tasks or drafts sends each through `taskRow` (src/server/task-rows.ts). */
	private routes(rejectUntrustedBrowserRequest: (req: Request) => Response | undefined): Routes {
		const routes: Routes = { "/": spaIndexHtml };
		// Bun serves these handlers without going through fetch. Only the static shell contains no project data.
		const addHandlers = (path: string, methods: Record<string, RouteHandler>, project?: BrowserProject) => {
			for (const [method, handler] of Object.entries(methods)) {
				methods[method] = async (req) => {
					const rejected = rejectUntrustedBrowserRequest(req) ?? (project && directoryConflict(project));
					if (rejected) return rejected;
					if (project && method !== "GET") {
						const conflict = await this.projectWriteConflict(project);
						if (conflict) return conflict;
					}
					return handler(req);
				};
			}
			routes[path] = methods;
		};
		// The workspace pages of a scope, the workspace root or a parent project (WORKSPACE_PAGE_ROUTERS).
		const addWorkspacePages = (scopeId?: string) => {
			for (const { address, router } of workspacePageAddresses(scopeId)) {
				routes[address] = spaIndexHtml;
				if (router === "records") routes[`${address}/*`] = spaIndexHtml;
			}
		};

		addHandlers("/api/workspace", {
			GET: async () => {
				const workspace = await this.describeWorkspace();
				const root = this.workspace?.root ?? this.standaloneProject?.core.filesystem.rootDir;
				const viewKey = Bun.hash(`${workspace.mode}:${root}`).toString(36);
				return Response.json({ ...workspace, viewKey, reopenPath: this.reopenPath });
			},
		});
		if (this.reopenPath) {
			addHandlers("/api/reopen", { POST: () => this.chooseSetup(() => this.reopen()) });
		}
		addHandlers("/api/version", { GET: async () => Response.json({ version: await getVersion() }) });
		addHandlers("/api/groma/status", {
			GET: async (req) => {
				const projectId = new URL(req.url).searchParams.get("project")?.trim() || undefined;
				return Response.json(await this.gromaPlugin.getStatus({ projectId, canInstall: this.loopbackOnly }));
			},
		});
		addHandlers("/api/groma/install", {
			POST: async (req) => {
				if (!this.loopbackOnly) {
					return Response.json(
						{ error: "Global Groma installation is only available on a local loopback server." },
						{ status: 403 },
					);
				}
				const projectId = new URL(req.url).searchParams.get("project")?.trim() || undefined;
				const result = await this.gromaPlugin.installGromaCli({ projectId, canInstall: true });
				return Response.json(result, { status: result.success ? 200 : 500 });
			},
		});
		const workspaceTarget = this.workspace?.root ?? this.workspace?.file;
		if (workspaceTarget) {
			addWorkspacePages();
			addHandlers("/workspace/api/statistics", {
				GET: async (req) => {
					try {
						const rawDays = new URL(req.url).searchParams.get("days");
						const windowDays = parseStatisticsWindowParam(rawDays);
						if (windowDays === "invalid") {
							return Response.json(
								{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
								{ status: 400 },
							);
						}
						const scopeSelector = new URL(req.url).searchParams.get("scope")?.trim() || undefined;
						const statistics = await loadWorkspaceStatistics(workspaceTarget, { scopeSelector, windowDays });
						return Response.json(statisticsWithTaskRows(statistics));
					} catch (error) {
						console.error("Error getting workspace statistics:", error);
						return Response.json(
							{ error: error instanceof Error ? error.message : "Failed to get workspace statistics" },
							{ status: 500 },
						);
					}
				},
			});
			addHandlers("/workspace/api/milestones", {
				GET: async (req) => {
					try {
						const params = new URL(req.url).searchParams;
						const scope = params.get("scope")?.trim() || undefined;
						const archived = params.get("archived") === "true";
						const projects = params.get("projects") === "true";
						return Response.json(await this.listWorkspaceMilestones(workspaceTarget, { scope, archived, projects }));
					} catch (error) {
						console.error("Error getting workspace milestones:", error);
						return Response.json(
							{ error: error instanceof Error ? error.message : "Failed to get workspace milestones" },
							{ status: 500 },
						);
					}
				},
			});
			const getCore = async () => this.mountedProject(".") ?? openWorkspaceRecords(workspaceTarget);
			addHandlers("/workspace/api/record-events", {
				GET: (req) => {
					this.server?.timeout(req, 0);
					return workspaceRecordEvents(workspaceTarget, AbortSignal.any([req.signal, this.recordConnections.signal]));
				},
			});
			for (const [path, methods] of Object.entries(new BrowserRecords(getCore, undefined, "/workspace").routes()))
				addHandlers(`/workspace${path}`, methods);
			addHandlers("/workspace/api/record-index", {
				GET: async (req) => await buildWorkspaceRecordIndexResponse(workspaceTarget, req),
			});
			addHandlers("/workspace/api/docs/:id/demote", {
				POST: async (req) => {
					try {
						const projectId = await readOptionalProjectId(req);
						const projectPath = projectId && this.mountedProject(projectId)?.filesystem.rootDir;
						return Response.json(await demoteWorkspaceDocument(workspaceTarget, req.params.id, projectId, projectPath));
					} catch (error) {
						return Response.json(
							{ error: error instanceof Error ? error.message : String(error) },
							{ status: workspaceMoveErrorStatus(error) },
						);
					}
				},
			});
			addHandlers("/workspace/api/decisions/:id/demote", {
				POST: async (req) => {
					try {
						const projectId = await readOptionalProjectId(req);
						const projectPath = projectId && this.mountedProject(projectId)?.filesystem.rootDir;
						return Response.json(await demoteWorkspaceDecision(workspaceTarget, req.params.id, projectId, projectPath));
					} catch (error) {
						return Response.json(
							{ error: error instanceof Error ? error.message : String(error) },
							{ status: workspaceMoveErrorStatus(error) },
						);
					}
				},
			});
		}
		const entryById = new Map(this.workspace?.projects.map((entry) => [entry.id, entry]) ?? []);
		const projects = this.standaloneProject ? [this.standaloneProject] : this.projects.values();
		for (const project of projects) {
			const base = project.basePath;
			addHandlers(`${base}/api/overview`, { GET: (req) => project.overview(req) }, project);
			if (base) {
				routes[base] = spaIndexHtml;
				routes[`${base}/`] = spaIndexHtml;
				addHandlers(`${base}/api/open`, { POST: () => project.open() }, project);
			}
			if (base && project.id && entryById.get(project.id)?.isSuperproject) {
				addWorkspacePages(project.id);
				const subTarget = project.core.filesystem.rootDir;
				addHandlers(
					`${base}/api/record-events`,
					{
						GET: (req) => {
							this.server?.timeout(req, 0);
							return workspaceRecordEvents(subTarget, AbortSignal.any([req.signal, this.recordConnections.signal]));
						},
					},
					project,
				);
				addHandlers(
					`${base}/api/record-index`,
					{
						GET: async (req) => await buildWorkspaceRecordIndexResponse(subTarget, req),
					},
					project,
				);
			}
			if (workspaceTarget && project.id && project.id !== ".") {
				const projectId = project.id;
				addHandlers(
					`${base}/api/decisions/:id/move-to-workspace`,
					{
						POST: async (req) => {
							try {
								return Response.json(
									await promoteWorkspaceDecision(
										workspaceTarget,
										projectId,
										req.params.id,
										project.core.filesystem.rootDir,
									),
								);
							} catch (error) {
								return Response.json(
									{ error: error instanceof Error ? error.message : String(error) },
									{ status: workspaceMoveErrorStatus(error) },
								);
							}
						},
					},
					project,
				);
				addHandlers(
					`${base}/api/docs/:id/move-to-workspace`,
					{
						POST: async (req) => {
							try {
								return Response.json(
									await promoteWorkspaceDocument(
										workspaceTarget,
										projectId,
										req.params.id,
										project.core.filesystem.rootDir,
									),
								);
							} catch (error) {
								return Response.json(
									{ error: error instanceof Error ? error.message : String(error) },
									{ status: workspaceMoveErrorStatus(error) },
								);
							}
						},
					},
					project,
				);
			}
			for (const path of projectPagePaths) routes[base + path] = spaIndexHtml;
			const projectRoutes = project.routes();
			if (this.setup && !base) {
				const initialize = projectRoutes["/api/init"].POST;
				projectRoutes["/api/init"].POST = (req) => this.chooseSetup(() => initialize(req));
			}
			for (const [path, methods] of Object.entries(projectRoutes)) addHandlers(base + path, methods, project);
			if (workspaceTarget && base && project.id && entryById.get(project.id)?.isSuperproject) {
				const scopeId = project.id;
				addHandlers(
					`${base}/api/statistics`,
					{
						GET: async (req) => {
							try {
								const rawDays = new URL(req.url).searchParams.get("days");
								const windowDays = parseStatisticsWindowParam(rawDays);
								if (windowDays === "invalid") {
									return Response.json(
										{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
										{ status: 400 },
									);
								}
								const statistics = await loadWorkspaceStatistics(workspaceTarget, {
									scopeSelector: scopeId,
									windowDays,
								});
								return Response.json(statisticsWithTaskRows(statistics));
							} catch (error) {
								console.error("Error getting scoped workspace statistics:", error);
								return Response.json(
									{ error: error instanceof Error ? error.message : "Failed to get statistics" },
									{ status: 500 },
								);
							}
						},
					},
					project,
				);
			}
		}
		return routes;
	}

	async start(port?: number, openBrowser = true, resolvedHost?: BrowserHost): Promise<void> {
		// Prevent duplicate starts (e.g., accidental re-entry)
		if (this.server) {
			console.log("Server already running");
			return;
		}
		// Load config (migration is handled globally by CLI)
		const config = await this.standaloneProject?.core.filesystem.loadConfig();
		await this.mountWorkspace();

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

		// Check if browser should open (config setting or CLI override)
		// Default to true if autoOpenBrowser is not explicitly set to false
		const shouldOpenBrowser = openBrowser && (config?.autoOpenBrowser ?? true);

		try {
			this.loopbackOnly = isLoopbackBrowserHostname(address);
			if (this.setup && !config && this.loopbackOnly) this.reopenPath = await lastOpenedRoot();
			if (!this.loopbackOnly) {
				console.warn(
					pc.bold(
						pc.red(
							`\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\nListening address: ${address}, port ${finalPort || "chosen at startup"}\n${"=".repeat(72)}\n`,
						),
					),
				);
			}
			const serveOptions = {
				port: finalPort,
				hostname: address,
				development: process.env.NODE_ENV === "development",
				routes: this.routes(rejectUntrustedBrowserRequest),
				fetch: async (req: Request, server: Server<ProjectSocketData>) => {
					const url = new URL(req.url);
					if (url.pathname === GROMA_WORK_ROUTE_PREFIX || url.pathname.startsWith(`${GROMA_WORK_ROUTE_PREFIX}/`)) {
						return await this.gromaPlugin.handleInternalWorkRequest(req, (r) => server.timeout(r, 0));
					}
					const rejected = rejectUntrustedBrowserRequest(req);
					if (rejected) return rejected;
					if (url.pathname === GROMA_PLUGIN_PREFIX || url.pathname.startsWith(`${GROMA_PLUGIN_PREFIX}/`)) {
						return await this.gromaPlugin.proxyRequest(req, (r) => server.timeout(r, 0));
					}
					const res = this.handleRequest(req, server);

					// Disable caching for GET/HEAD so browser always fetches latest content
					if (res && (req.method === "GET" || req.method === "HEAD")) {
						applyNoStoreHeaders(res.headers);
					}

					return res;
				},
				error(error: Error) {
					console.error("Server Error:", error);
					return new Response("Internal Server Error", { status: 500 });
				},
				websocket: {
					open(ws: ServerWebSocket<ProjectSocketData>) { ws.data.project.connect(ws); },
					message(ws: ServerWebSocket<ProjectSocketData>) { ws.send("pong"); },
					close(ws: ServerWebSocket<ProjectSocketData>) { ws.data.project.disconnect(ws); },
				},
				/* biome-ignore format: keep cast on single line below for type narrowing */
			};
			const devAssetRoot = resolve(import.meta.dir, "../..");
			const defaultDevAssetDir =
				!Bun.isStandaloneExecutable &&
				!existsSync(join(process.cwd(), "bunfig.toml")) &&
				existsSync(join(devAssetRoot, "bunfig.toml"))
					? devAssetRoot
					: undefined;
			const bundleAssetDirectory = process.env[BUNDLE_ASSET_DIR_ENV]?.trim() || defaultDevAssetDir;
			if (bundleAssetDirectory) {
				this.runtimeWorkingDirectory = process.cwd();
				process.chdir(bundleAssetDirectory);
			}

			try {
				this.server = Bun.serve(
					serveOptions as unknown as Parameters<typeof Bun.serve>[0],
				) as Server<ProjectSocketData>;
				this.rebuildRoutes = () => this.server?.reload({ routes: this.routes(rejectUntrustedBrowserRequest) });
			} catch (error) {
				this.restoreRuntimeWorkingDirectory();
				throw error;
			}
			runUiStartup();
			// Port 0 asks for any free port, so the address uses the port the server got.
			const url = browserUrl(address, this.getPort() ?? finalPort);
			console.log(`🚀 Backlog.md browser interface running at ${url}`);
			console.log(
				this.workspace
					? `📊 Workspace: ${this.workspace.projects.length} projects`
					: `📊 Project: ${config?.projectName ?? "Untitled Project"}`,
			);
			console.log("⏹️  Press Ctrl+C to stop the server");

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

	private restoreRuntimeWorkingDirectory(): void {
		if (!this.runtimeWorkingDirectory) return;
		process.chdir(this.runtimeWorkingDirectory);
		this.runtimeWorkingDirectory = null;
	}

	stop(): Promise<void> {
		this.stopping ??= this.stopServer().finally(() => {
			this.stopping = undefined;
		});
		return this.stopping;
	}

	private async stopServer(): Promise<void> {
		// Stop accepting new requests, then let the accepted handlers finish with their Core.
		this.rebuildRoutes = undefined;
		this.recordConnections.abort();
		this.recordConnections = new AbortController();
		const drained = this.server?.stop();
		const gromaStopped = this.gromaPlugin.stop();
		const projects = this.standaloneProject ? [this.standaloneProject] : [...this.projects.values()];
		for (const project of projects) project.closeSockets();
		try {
			await Promise.all([drained, gromaStopped]);
		} finally {
			await Promise.all(projects.map((project) => project.stop()));
			this.projects.clear();
			this.restoreRuntimeWorkingDirectory();
			if (this.server) console.log("Server stopped");
			this.server = null;
		}
	}

	private async openBrowser(url: string): Promise<void> {
		try {
			await launchBrowser(url);
		} catch (error) {
			console.warn("⚠️  Failed to open browser automatically:", error);
			console.log("💡 Please open your browser manually and navigate to the URL above");
		}
	}

	private handleRequest(req: Request, server: Server<ProjectSocketData>): Response | undefined {
		const url = new URL(req.url);
		const path = url.pathname;
		const opensSocket = req.headers.get("upgrade")?.toLowerCase() === "websocket";
		let project = this.standaloneProject;
		if (this.workspace) {
			const id = projectIdFromPath(path);
			if (!id) {
				// The workspace root has only the pages in WORKSPACE_PAGE_ROUTERS (src/web/lib/workspace.ts), served by
				// `routes`. Any other page address there opens the Overview. API calls and sockets need a project.
				const readsPage = (req.method === "GET" || req.method === "HEAD") && !opensSocket && !isApiAddress(path);
				if (readsPage) return Response.redirect("/", 302);
				return Response.json({ error: "A workspace project is required for this address." }, { status: 400 });
			}
			project = this.projects.get(id);
			if (!project) {
				const entry = this.workspace.projects.find((item) => item.id === id);
				return Response.json({ error: entry?.error ?? `Unknown workspace project: ${id}` }, { status: 404 });
			}
		}
		if (project && opensSocket && (!this.workspace || path === `${project.basePath}/ws`)) {
			const conflict = directoryConflict(project);
			if (conflict) return conflict;
			const overview = Boolean(this.workspace) && url.searchParams.get("view") === "overview";
			if (server.upgrade(req, { data: { project, overview } })) return undefined;
			return new Response("WebSocket upgrade failed", { status: 400 });
		}
		return new Response("Not Found", { status: 404 });
	}
}
