import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import type { Subprocess } from "bun";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import { readWorkspaceProjectData } from "../core/workspace.ts";
import type { FileSystem } from "../file-system/operations.ts";
import { watchProjectRecords } from "../file-system/watch-project-records.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import { parseFrontmatter } from "../markdown/frontmatter.ts";
import { getVersion } from "../utils/version.ts";
import { GROMA_ELEMENT_TYPES, type GromaReference } from "../web/lib/groma-links.ts";
import { type EphemeralGromaThemes, writeEphemeralGromaThemes } from "./groma-themes.ts";
import type { BrowserProject } from "./project.ts";

export const GROMA_PLUGIN_PREFIX = "/plugins/groma";
export const GROMA_WORK_ROUTE_PREFIX = "/api/internal/groma-work";
export const GROMA_RELEASES_URL = "https://github.com/MrLesk/groma.md/releases/latest";

export type BacklogInstallSource = "bun" | "npm" | "brew" | "binary";
export type GromaPackageManager = "bun" | "npm";

export interface GromaInstallerInfo {
	detectedSource: BacklogInstallSource;
	manager: GromaPackageManager | null;
	command: string | null;
}

export interface GromaPluginStatus {
	cliInstalled: boolean;
	architectureInitialized: boolean;
	running: boolean;
	canInstall: boolean;
	installer: GromaInstallerInfo;
	releasesUrl: string;
}

export interface GromaInstallResult {
	success: boolean;
	command: string;
	output: string;
	status: GromaPluginStatus;
}

function gromaDirectory(projectDir: string): string | undefined {
	return ["groma", ".groma"].find(
		(dir) => existsSync(join(projectDir, dir, "config.json")) || existsSync(join(projectDir, dir, "index.md")),
	);
}

export function directoryHasGroma(projectDir: string): boolean {
	return gromaDirectory(projectDir) !== undefined;
}

/** The saved architecture identifies links even when the CLI still needs to be installed. */
export async function resolveGromaReferences(
	files: FileSystem,
	references: readonly string[],
): Promise<GromaReference[]> {
	const ids = new Set(references.filter((ref) => !ref.includes("/") && !ref.includes(".")));
	if (!ids.size) return [];
	const directory = gromaDirectory(files.rootDir);
	if (!directory) return [];

	const links: GromaReference[] = [];
	const concepts = new Bun.Glob("{actors,externals,systems}/**/*.md");
	for await (const path of concepts.scan({ cwd: join(files.rootDir, directory) })) {
		// Systems and containers use <id>/system.md and <id>/container.md. Other elements use <id>.md.
		if (!ids.has(basename(path, ".md")) && !ids.has(basename(dirname(path)))) continue;
		try {
			const { data } = parseFrontmatter(await files.readProjectFileText(join(directory, path)));
			const kind = typeof data.type === "string" && GROMA_ELEMENT_TYPES.get(data.type);
			const meta = data.groma;
			if (!kind || !meta || typeof meta !== "object" || !("id" in meta)) continue;
			if (typeof meta.id === "string" && ids.has(meta.id)) links.push({ id: meta.id, kind });
		} catch {
			// A missing or unreadable architecture record must not prevent opening the task.
		}
	}
	return links;
}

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

export function gromaInstallDisplayCommand(manager: GromaPackageManager): string {
	return manager === "bun" ? "bun add -g groma.md" : "npm install -g groma.md";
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
		command: manager ? gromaInstallDisplayCommand(manager) : null,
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

async function supportsThemeFileFlag(command: readonly string[]): Promise<boolean> {
	try {
		const proc = Bun.spawn([...command, "web", "--help"], {
			stdin: "ignore",
			stdout: "pipe",
			stderr: "ignore",
		});
		const [exitCode, helpText] = await Promise.all([proc.exited, new Response(proc.stdout).text()]);
		return exitCode === 0 && helpText.includes("--theme-file");
	} catch {
		return false;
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
	private child: Subprocess<"ignore", "pipe", "pipe"> | null = null;
	private gromaOrigin: string | null = null;
	private starting: Promise<string> | null = null;
	private installing: Promise<GromaInstallResult> | null = null;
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

	async getStatus(options: { projectId?: string; canInstall?: boolean } = {}): Promise<GromaPluginStatus> {
		const cliInstalled = resolveGromaCommand() !== null;
		const installer = await detectGromaInstaller();
		return {
			cliInstalled,
			architectureInitialized: this.isProjectInitialized(options.projectId),
			running: this.isRunning(),
			canInstall: Boolean(options.canInstall && installer.manager !== null),
			installer,
			releasesUrl: GROMA_RELEASES_URL,
		};
	}

	async installGromaCli(options: { projectId?: string; canInstall?: boolean } = {}): Promise<GromaInstallResult> {
		if (this.installing) return await this.installing;
		this.installing = (async () => {
			const installer = await detectGromaInstaller();
			if (!installer.manager || !installer.command) {
				return {
					success: false,
					command: "",
					output: "Neither bun nor npm was found on PATH.",
					status: await this.getStatus(options),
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
			const status = await this.getStatus(options);
			return {
				success: exitCode === 0 && status.cliInstalled,
				command: installer.command,
				output,
				status,
			};
		})().finally(() => {
			this.installing = null;
		});
		return await this.installing;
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
		const items = data.tasks.map((task) => {
			const criteria = task.acceptanceCriteriaItems ?? [];
			return {
				id: task.id,
				title: task.title,
				status: task.status,
				assignees: task.assignee ?? [],
				references: task.references ?? [],
				modifiedFiles: task.modifiedFiles ?? [],
				acceptanceCriteriaCompleted: criteria.filter((item) => item.checked).length,
				acceptanceCriteriaCount: criteria.length,
				updatedAt: task.updatedDate ?? task.createdDate ?? "",
			};
		});
		return Response.json({ statuses, defaultStatus, items });
	}

	private async ensureThemeArgs(command: readonly string[]): Promise<string[]> {
		if (!(await supportsThemeFileFlag(command))) return [];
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
			const command = resolveGromaCommand();
			if (!command) {
				throw new Error("Groma CLI was not found on PATH (set GROMA_BIN or install groma.md).");
			}
			const themeArgs = await this.ensureThemeArgs(command);
			const backlogPort = this.getBacklogPort();
			const env: Record<string, string | undefined> = {
				...process.env,
				PATH: augmentedBinaryPath(),
				...(backlogPort
					? {
							GROMA_WORK_URL: `http://127.0.0.1:${backlogPort}${GROMA_WORK_ROUTE_PREFIX}`,
							GROMA_WORK_TOKEN: this.workToken,
							GROMA_WORK_VERSION: await getVersion(),
						}
					: {}),
			};
			const proc = Bun.spawn([...command, "web", "--port", "0", "--no-scan", ...themeArgs], {
				cwd: this.rootDir,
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

	private async waitForListeningOrigin(proc: Subprocess<"ignore", "pipe", "pipe">): Promise<string> {
		const reader = proc.stdout.getReader();
		const decoder = new TextDecoder();
		let buffered = "";
		const deadline = Date.now() + 15_000;

		while (Date.now() < deadline) {
			const result = await Promise.race([
				reader.read(),
				new Promise<{ timeout: true }>((resolveTimeout) => setTimeout(() => resolveTimeout({ timeout: true }), 15_000)),
			]);
			if ("timeout" in result) break;
			if (result.done) break;
			buffered += decoder.decode(result.value, { stream: true });
			const match = /https?:\/\/127\.0\.0\.1:\d+/.exec(buffered);
			if (match) {
				reader.releaseLock();
				return match[0];
			}
		}
		reader.releaseLock();
		const stderrText = await new Response(proc.stderr).text().catch(() => "");
		proc.kill();
		throw new Error(`Failed to start Groma web server${stderrText ? `: ${stderrText.trim()}` : "."}`);
	}

	async proxyRequest(req: Request, disableTimeout?: (req: Request) => void): Promise<Response> {
		const incoming = new URL(req.url);
		const suffix = incoming.pathname.slice(GROMA_PLUGIN_PREFIX.length);
		if (suffix === "" || (/^\/(?:projects|linked)\/[^/]+$/.test(suffix) && !suffix.endsWith("/"))) {
			return Response.redirect(`${incoming.pathname}/${incoming.search}`, 302);
		}

		let origin: string;
		try {
			origin = await this.ensureGromaStarted();
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 503 });
		}

		const upstreamUrl = new URL(`${suffix || "/"}${incoming.search}`, origin);
		const headers = new Headers();
		const contentType = req.headers.get("content-type");
		if (contentType) headers.set("content-type", contentType);
		const accept = req.headers.get("accept");
		if (accept) headers.set("accept", accept);

		const isEventStream = accept?.includes("text/event-stream") || suffix.endsWith("/events");
		if (isEventStream) disableTimeout?.(req);

		const upstream = await fetch(upstreamUrl, {
			method: req.method,
			headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
			redirect: "manual",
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

	stop(): void {
		if (this.child) {
			try {
				this.child.kill();
			} catch {
				// Ignore termination errors on already exited processes.
			}
			this.child = null;
		}
		this.gromaOrigin = null;
		if (this.ephemeralThemes) {
			void this.ephemeralThemes.cleanup();
			this.ephemeralThemes = null;
		}
	}
}
