import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import type { Subprocess } from "bun";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import { directoryHasGroma } from "../core/groma-references.ts";
import { getAcceptanceCriteriaProgressCounts } from "../core/task-detail.ts";
import { readWorkspaceProjectData } from "../core/workspace.ts";
import { watchProjectRecords } from "../file-system/watch-project-records.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import type {
	BacklogInstallSource,
	GromaInstallerInfo,
	GromaInstallResponse,
	GromaPackageManager,
	GromaProjectLink,
	GromaStatusResponse,
} from "../types/groma.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { getVersion } from "../utils/version.ts";
import { type EphemeralGromaThemes, writeEphemeralGromaThemes } from "./groma-themes.ts";
import type { BrowserProject } from "./project.ts";

export const GROMA_PLUGIN_PREFIX = "/plugins/groma";
export const GROMA_WORK_ROUTE_PREFIX = "/api/internal/groma-work";
export const GROMA_RELEASES_URL = "https://github.com/MrLesk/groma.md/releases/latest";

export function hasGromaArchitecture(rootDir: string, subprojects?: readonly WorkspaceProject[]): boolean {
	if (directoryHasGroma(rootDir)) return true;
	return Boolean(subprojects?.some((entry) => !entry.error && (entry.hasGroma || directoryHasGroma(entry.path))));
}

export function inferBacklogInstallSource(executablePaths: readonly string[]): BacklogInstallSource {
	for (const candidate of executablePaths) {
		const normalized = candidate.replaceAll("\\", "/").toLowerCase();
		if (!normalized || normalized.startsWith("/$bunfs/")) continue;
		if (normalized.includes("/.bun/install/global/")) return "bun";
		if (normalized.includes("/cellar/") || normalized.includes("/homebrew/") || normalized.includes("/linuxbrew/")) {
			return "brew";
		}
		if (normalized.includes("/node_modules/")) return "npm";
	}
	return "binary";
}

export function chooseGromaPackageManager(
	detectedSource: BacklogInstallSource,
	hasCommand: (command: string) => boolean = (command) => Bun.which(command) !== null,
): GromaPackageManager | null {
	if (detectedSource === "bun" && hasCommand("bun")) return "bun";
	if (detectedSource === "npm" && hasCommand("npm")) return "npm";
	if (hasCommand("bun")) return "bun";
	if (hasCommand("npm")) return "npm";
	return null;
}

export function gromaInstallCommandArgs(manager: GromaPackageManager): string[] {
	return manager === "bun" ? ["bun", "add", "-g", "groma.md@latest"] : ["npm", "install", "-g", "groma.md@latest"];
}

async function currentBacklogExecutablePaths(): Promise<string[]> {
	const rawCandidates = [process.argv[1], process.execPath, Bun.which("backlog")].filter((value): value is string =>
		Boolean(value && !value.startsWith("/$bunfs/")),
	);
	return await Promise.all(rawCandidates.map((candidate) => realpath(candidate).catch(() => candidate)));
}

export async function detectGromaInstaller(
	hasCommand: (command: string) => boolean = (command) => Bun.which(command) !== null,
): Promise<GromaInstallerInfo> {
	const detectedSource = inferBacklogInstallSource(await currentBacklogExecutablePaths());
	const manager = chooseGromaPackageManager(detectedSource, hasCommand);
	return {
		detectedSource,
		manager,
		command: manager ? gromaInstallCommandArgs(manager).join(" ") : null,
	};
}

function augmentedBinaryPath(): string {
	const current = process.env.PATH ?? "";
	const bunGlobalBin = join(homedir(), ".bun", "bin");
	return current.split(delimiter).includes(bunGlobalBin) ? current : `${current}${delimiter}${bunGlobalBin}`;
}

export function resolveGromaCommand(): string[] | null {
	if (process.env.GROMA_BIN !== undefined) {
		const explicit = process.env.GROMA_BIN.trim();
		if (!explicit || explicit === "none") return null;
		return explicit.split(/\s+/);
	}
	const onPath = Bun.which("groma", { PATH: augmentedBinaryPath() });
	if (onPath) return [onPath];
	const bunBin = Bun.which("bun") ?? (!Bun.isStandaloneExecutable ? process.execPath : null);
	const siblingDevCli = resolve(import.meta.dir, "../../../groma3/src/cli.ts");
	if (bunBin && existsSync(siblingDevCli)) return [bunBin, siblingDevCli];
	return null;
}

async function readGromaOutput(args: string[], signal: AbortSignal, cwd?: string): Promise<string> {
	const proc = Bun.spawn(args, { cwd, signal, stdin: "ignore", stdout: "pipe", stderr: "ignore" });
	const [exitCode, output] = await Promise.all([proc.exited, new Response(proc.stdout).text()]);
	return exitCode === 0 ? output : "";
}

async function inspectGromaCli(signal: AbortSignal) {
	const command = resolveGromaCommand();
	if (!command) return null;
	try {
		const helpText = await readGromaOutput([...command, "web", "--help"], signal);
		const options = helpText.split(/\s+/);
		return {
			command,
			needsUpgrade: !options.includes("--no-scan"),
			supportsThemeFile: options.includes("--theme-file"),
			supportsHost: options.includes("--host"),
		};
	} catch {
		return null;
	}
}

interface GromaMount {
	root: string;
	key: string;
	treePath: string;
	found: boolean;
}

async function listGromaProjects(command: string[], cwd: string, signal: AbortSignal): Promise<GromaMount[]> {
	try {
		const output = await readGromaOutput([...command, "project", "list", "--json"], signal, cwd);
		const { projects } = JSON.parse(output) as { projects: GromaMount[] };
		return projects.filter((project) => project.found);
	} catch {
		// Without a directory match a same-named project could be a different checkout.
		return [];
	}
}

function rewriteGromaHtmlForProxy(html: string): string {
	return html
		.replaceAll('href="/?', `href="${GROMA_PLUGIN_PREFIX}/?`)
		.replaceAll('href="/"', `href="${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('href="/projects/', `href="${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('href="/linked/', `href="${GROMA_PLUGIN_PREFIX}/linked/`)
		.replaceAll('"href":"/"', `"href":"${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('"href":"/projects/', `"href":"${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('"workspaceUrl":"/"', `"workspaceUrl":"${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('"switchHref":"/projects/', `"switchHref":"${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('"switchHref":"/linked/', `"switchHref":"${GROMA_PLUGIN_PREFIX}/linked/`);
}

export class GromaPluginHost {
	private readonly workToken = randomUUID();
	private session = new AbortController();
	private child: Subprocess<"pipe", "pipe", "pipe"> | null = null;
	private gromaOrigin: string | null = null;
	private starting: Promise<string> | null = null;
	private installing: Promise<Omit<GromaInstallResponse, "status">> | null = null;
	private ephemeralThemes: EphemeralGromaThemes | null = null;

	constructor(
		private readonly rootDir: string,
		private readonly getBacklogPort: () => number | null,
		private readonly getProjects: () => Iterable<BrowserProject>,
	) {}

	isRunning(): boolean {
		return Boolean(this.gromaOrigin && this.child && this.child.exitCode === null);
	}

	private isProjectInitialized(projectId?: string): boolean {
		if (projectId) {
			for (const project of this.getProjects()) {
				if (project.id === projectId) {
					return directoryHasGroma(project.core.filesystem.rootDir);
				}
			}
		}
		if (directoryHasGroma(this.rootDir)) return true;
		for (const project of this.getProjects()) {
			if (directoryHasGroma(project.core.filesystem.rootDir)) return true;
		}
		return false;
	}

	private async resolveMapProjects(command: string[], projectId?: string) {
		const { signal } = this.session;
		const idsByRoot = new Map<string, string>();
		for (const project of this.getProjects()) {
			if (!project.id || project.id === ".") continue;
			const root = await realpath(project.core.filesystem.rootDir).catch(() => null);
			if (root) idsByRoot.set(root, project.id);
		}
		if (!idsByRoot.size) return {};

		const workspace = await listGromaProjects(command, this.rootDir, signal);
		let mountKey: string | undefined;
		let onMap = workspace;
		if (projectId && projectId !== ".") {
			const mount = workspace.find((item) => idsByRoot.get(item.root) === projectId);
			if (!mount) return {};
			mountKey = mount.key;
			// A nested map assigns keys again, without collisions from other branches.
			const hasChildren = workspace.some((item) => item.treePath.startsWith(`${mount.treePath}/`));
			onMap = hasChildren ? await listGromaProjects(command, mount.root, signal) : [];
		}

		const projectLinks: GromaProjectLink[] = [];
		for (const item of onMap) {
			const backlogId = idsByRoot.get(item.root);
			if (backlogId) projectLinks.push({ backlogId, gromaKey: item.key });
		}
		return { mountKey, projectLinks };
	}

	async getStatus(options: { projectId?: string; canInstall?: boolean } = {}): Promise<GromaStatusResponse> {
		const running = this.isRunning();
		const cli = running ? null : await inspectGromaCli(this.session.signal);
		const command = running ? resolveGromaCommand() : cli?.command;
		const projects = command && !cli?.needsUpgrade ? await this.resolveMapProjects(command, options.projectId) : {};
		const installer = await detectGromaInstaller();
		return {
			...projects,
			cliInstalled: running || cli !== null,
			needsUpgrade: cli?.needsUpgrade ?? false,
			architectureInitialized: this.isProjectInitialized(options.projectId),
			running,
			canInstall: Boolean(options.canInstall && installer.manager !== null),
			installer,
			releasesUrl: GROMA_RELEASES_URL,
		};
	}

	async installGromaCli(options: { projectId?: string; canInstall?: boolean } = {}): Promise<GromaInstallResponse> {
		// Tabs share the global install, but each requested map has its own project keys.
		this.installing ??= (async () => {
			const installer = await detectGromaInstaller();
			if (!installer.manager || !installer.command) {
				return {
					success: false,
					command: "",
					output: "Neither bun nor npm was found on PATH.",
				};
			}
			const args = gromaInstallCommandArgs(installer.manager);
			const proc = Bun.spawn(args, {
				stdin: "ignore",
				stdout: "pipe",
				stderr: "pipe",
				env: {
					...process.env,
					PATH: augmentedBinaryPath(),
					NPM_CONFIG_UPDATE_NOTIFIER: "false",
				},
			});
			const [exitCode, stdoutText, stderrText] = await Promise.all([
				proc.exited,
				new Response(proc.stdout).text().catch(() => ""),
				new Response(proc.stderr).text().catch(() => ""),
			]);
			const output = [stdoutText.trim(), stderrText.trim()].filter(Boolean).join("\n");
			return { success: exitCode === 0, command: installer.command, output };
		})().finally(() => {
			this.installing = null;
		});
		const result = await this.installing;
		const status = await this.getStatus(options);
		return { ...result, status, success: result.success && status.cliInstalled && !status.needsUpgrade };
	}

	private isAuthorizedWorkRequest(req: Request): boolean {
		return req.headers.get("authorization") === `Bearer ${this.workToken}`;
	}

	private async resolveProjectForRoot(rawRoot: string | null): Promise<BrowserProject | null> {
		if (!rawRoot) return null;
		const wanted = await realpath(rawRoot).catch(() => resolve(rawRoot));
		for (const project of this.getProjects()) {
			const candidate = await realpath(project.core.filesystem.rootDir).catch(() =>
				resolve(project.core.filesystem.rootDir),
			);
			if (candidate === wanted) return project;
		}
		return null;
	}

	async handleInternalWorkRequest(req: Request, disableTimeout?: (req: Request) => void): Promise<Response> {
		if (!this.isAuthorizedWorkRequest(req)) {
			return new Response("Unauthorized", { status: 401 });
		}
		const url = new URL(req.url);
		const project = await this.resolveProjectForRoot(url.searchParams.get("root"));
		if (!project) {
			return Response.json({ statuses: [], defaultStatus: "", items: [] });
		}

		if (url.pathname === `${GROMA_WORK_ROUTE_PREFIX}/events`) {
			disableTimeout?.(req);
			const encoder = new TextEncoder();
			let stopWatcher: (() => void) | undefined;
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					stopWatcher = watchProjectRecords(
						project.core.filesystem,
						() => {
							try {
								controller.enqueue(encoder.encode("data: change\n\n"));
							} catch {
								stopWatcher?.();
							}
						},
						() => {},
					);
					req.signal.addEventListener("abort", () => {
						stopWatcher?.();
						try {
							controller.close();
						} catch {
							// Stream already closed.
						}
					});
				},
				cancel() {
					stopWatcher?.();
				},
			});
			return new Response(stream, {
				headers: {
					"Content-Type": "text/event-stream",
					"Cache-Control": "no-cache",
					Connection: "keep-alive",
				},
			});
		}

		if (url.pathname === `${GROMA_WORK_ROUTE_PREFIX}/item`) {
			const taskId = url.searchParams.get("id")?.trim();
			if (!taskId) return new Response("Missing task id", { status: 400 });
			const task = await project.core.loadTaskById(taskId, { includeCrossBranch: false });
			if (!task) return new Response("Not Found", { status: 404 });
			return Response.json({
				id: task.id,
				description: task.description ?? "",
				acceptanceCriteria: (task.acceptanceCriteriaItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				definitionOfDone: (task.definitionOfDoneItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				implementationPlan: task.implementationPlan ?? "",
				implementationNotes: task.implementationNotes ?? "",
				comments: (task.comments ?? []).map((comment) => ({
					body: comment.body,
					createdAt: comment.createdDate,
					author: comment.author ?? "",
				})),
			});
		}

		const data = await readWorkspaceProjectData(project.core).catch(() => null);
		if (!data) return Response.json({ statuses: [], defaultStatus: "", items: [] });
		const statuses = data.config.statuses?.length ? data.config.statuses : [...DEFAULT_STATUSES];
		const defaultStatus = data.config.defaultStatus || statuses[0] || "To Do";
		const items = sortTasks(data.tasks, undefined, data.config.priorities).map((task) => {
			const progress = getAcceptanceCriteriaProgressCounts(task);
			return {
				id: task.id,
				title: task.title,
				status: task.status,
				assignees: task.assignee ?? [],
				references: task.references ?? [],
				modifiedFiles: task.modifiedFiles ?? [],
				acceptanceCriteriaCompleted: progress?.checked ?? 0,
				acceptanceCriteriaCount: progress?.total ?? 0,
				updatedAt: task.updatedDate ?? task.createdDate ?? "",
			};
		});
		return Response.json({ statuses, defaultStatus, items });
	}

	private async ensureThemeArgs(): Promise<string[]> {
		if (!this.ephemeralThemes) {
			this.ephemeralThemes = await writeEphemeralGromaThemes();
		}
		return this.ephemeralThemes.files.flatMap((file) => ["--theme-file", file]);
	}

	private async ensureGromaStarted(): Promise<string> {
		if (this.isRunning() && this.gromaOrigin) {
			return this.gromaOrigin;
		}
		if (this.starting) return await this.starting;

		this.starting = (async () => {
			const { signal } = this.session;
			const cli = await inspectGromaCli(signal);
			signal.throwIfAborted();
			if (!cli) {
				throw new Error("Groma CLI was not found on PATH (set GROMA_BIN or install groma.md).");
			}
			if (cli.needsUpgrade) {
				throw new Error("Upgrade Groma to open the map. Backlog requires groma web --no-scan.");
			}
			// Only this server talks to the map, so it stays on this computer even when the project's Groma config sets webHost.
			const hostArgs = cli.supportsHost ? ["--host", "127.0.0.1"] : [];
			const themeArgs = cli.supportsThemeFile ? await this.ensureThemeArgs() : [];
			const backlogPort = this.getBacklogPort();
			const env: Record<string, string | undefined> = {
				...process.env,
				PATH: augmentedBinaryPath(),
				GROMA_WORK_STDIN: "1",
				...(backlogPort
					? {
							GROMA_WORK_URL: `http://127.0.0.1:${backlogPort}${GROMA_WORK_ROUTE_PREFIX}`,
							GROMA_WORK_TOKEN: this.workToken,
							GROMA_WORK_VERSION: await getVersion(),
						}
					: {}),
			};
			// A stop can race the CLI probe, theme writes or version lookup.
			signal.throwIfAborted();
			const proc = Bun.spawn([...cli.command, "web", "--port", "0", "--no-scan", ...hostArgs, ...themeArgs], {
				cwd: this.rootDir,
				signal,
				// Groma sees EOF even if Backlog is killed before it can shut down.
				stdin: "pipe",
				stdout: "pipe",
				stderr: "pipe",
				env,
			});
			this.child = proc;
			const origin = await this.waitForListeningOrigin(proc);
			this.gromaOrigin = origin;
			return origin;
		})().finally(() => {
			this.starting = null;
		});

		return await this.starting;
	}

	private async waitForListeningOrigin(proc: Subprocess<"pipe", "pipe", "pipe">): Promise<string> {
		const reader = proc.stdout.getReader();
		const decoder = new TextDecoder();
		let buffered = "";
		const timeout = setTimeout(() => proc.kill(), 15_000);
		try {
			while (true) {
				const result = await reader.read();
				if (result.done) break;
				buffered += decoder.decode(result.value, { stream: true });
				const match = /https?:\/\/127\.0\.0\.1:\d+/.exec(buffered);
				if (match) return match[0];
			}
		} finally {
			clearTimeout(timeout);
			reader.releaseLock();
		}
		proc.kill();
		const stderrText = await new Response(proc.stderr).text().catch(() => "");
		throw new Error(`Failed to start Groma web server${stderrText ? `: ${stderrText.trim()}` : "."}`);
	}

	async proxyRequest(req: Request, disableTimeout?: (req: Request) => void): Promise<Response> {
		const incoming = new URL(req.url);
		const suffix = incoming.pathname.slice(GROMA_PLUGIN_PREFIX.length);
		if (suffix.startsWith("//") || suffix.includes("\\")) {
			return new Response("Invalid Groma path", { status: 400 });
		}
		if (suffix === "" || (/^\/(?:projects|linked)\/[^/]+$/.test(suffix) && !suffix.endsWith("/"))) {
			return Response.redirect(`${incoming.pathname}/${incoming.search}`, 302);
		}

		let origin: string;
		try {
			origin = await this.ensureGromaStarted();
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 503 });
		}

		// Only the local Groma process supplies the origin. Treat the request path as data.
		const upstreamUrl = new URL(origin);
		upstreamUrl.pathname = suffix;
		upstreamUrl.search = incoming.search;

		const headers = new Headers();
		const contentType = req.headers.get("content-type");
		if (contentType) headers.set("content-type", contentType);
		const accept = req.headers.get("accept");
		if (accept) headers.set("accept", accept);

		// The browser connection and the fetch to Groma have separate idle timers.
		const isEventStream = accept?.includes("text/event-stream") || suffix.endsWith("/events");
		if (isEventStream) disableTimeout?.(req);

		const upstream = await fetch(upstreamUrl, {
			method: req.method,
			headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
			redirect: "manual",
			timeout: !isEventStream,
			signal: req.signal,
		});

		const responseHeaders = new Headers(upstream.headers);
		const location = responseHeaders.get("location");
		if (location?.startsWith("/")) {
			responseHeaders.set("location", `${GROMA_PLUGIN_PREFIX}${location}`);
		}

		if (responseHeaders.get("content-type")?.includes("text/html")) {
			const html = rewriteGromaHtmlForProxy(await upstream.text());
			responseHeaders.delete("content-length");
			return new Response(html, { status: upstream.status, headers: responseHeaders });
		}

		return new Response(upstream.body, {
			status: upstream.status,
			headers: responseHeaders,
		});
	}

	async stop(): Promise<void> {
		this.session.abort();
		// The pending request handles its own startup error. Wait for it before removing its themes.
		await Promise.allSettled([this.starting, this.child?.exited]);
		this.child = null;
		this.gromaOrigin = null;
		await this.ephemeralThemes?.cleanup();
		this.ephemeralThemes = null;
		this.session = new AbortController();
	}
}
