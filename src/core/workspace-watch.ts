import { watchProjectRecords } from "../file-system/watch-project-records.ts";
import { mapWorkspaceProjects, readWorkspaceProjects } from "../file-system/workspace.ts";
import { BranchWatch } from "../git/branch-watch.ts";
import { backgroundRefresh } from "../git/refresh.ts";
import { Core } from "./backlog.ts";

interface Subscription {
	core: Core;
	observer: BranchWatch;
	notify: (change: "records" | "config") => void;
	version?: string;
}

/** One poll for the open projects, sharing ref reads across a monorepo. The
 * overview is read-only, even for projects without any record folders yet. */
export class WorkspaceWatch {
	private readonly subscriptions = new Set<Subscription>();
	private timer?: ReturnType<typeof setInterval>;
	private checking = false;

	watch(core: Core, notify: Subscription["notify"], onError: (error: Error) => void): () => void {
		const stop = watchProjectRecords(core.fs, notify, onError);
		const subscription: Subscription = { core, notify, observer: new BranchWatch() };
		this.subscriptions.add(subscription);
		if (!this.timer) {
			this.timer = setInterval(() => this.check(), 1000);
			this.timer.unref();
		}
		queueMicrotask(() => this.check());
		return () => {
			stop();
			subscription.observer.close();
			this.subscriptions.delete(subscription);
			if (!this.subscriptions.size && this.timer) {
				clearInterval(this.timer);
				this.timer = undefined;
			}
		};
	}

	private check() {
		if (this.checking || !this.subscriptions.size) return;
		this.checking = true;
		const active = [...this.subscriptions];
		void backgroundRefresh
			.run(true, async () => {
				const next = await mapWorkspaceProjects(active, async (subscription) => {
					try {
						return await subscription.core.getWorkspaceVersion(subscription.observer);
					} catch {
						return undefined;
					}
				});
				for (const [i, subscription] of active.entries()) {
					const version = next[i];
					if (!this.subscriptions.has(subscription) || version === undefined) continue;
					if (subscription.version !== undefined && subscription.version !== version) subscription.notify("records");
					subscription.version = version;
				}
			})
			.catch((error) => {
				if (process.env.DEBUG) console.error("Could not check workspace branches.", error);
			})
			.finally(() => {
				this.checking = false;
			});
	}
}

/** Follow a terminal workspace while its overview, task list, search or board stays
 * open. Configuration changes rebind only the added and removed checkouts. */
export function watchTerminalWorkspace(
	root: string,
	refresh: () => Promise<void>,
	onError: (message: string) => void = (message) => console.error(message),
): () => void {
	const projects = new Map<string, () => void>();
	const watch = new WorkspaceWatch();
	let stopped = false;
	let running = false;
	let pending = true;
	let membership = true;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const schedule = (change: "config" | "records") => {
		if (stopped) return;
		pending = true;
		if (change === "config") membership = true;
		if (!running && !timer) timer = setTimeout(run, 75);
	};
	const report = (error: unknown) => {
		if (!stopped) onError(`Could not update workspace. ${error instanceof Error ? error.message : String(error)}`);
	};
	const bind = async () => {
		const entries = await readWorkspaceProjects(root);
		if (stopped) return;
		const roots = new Set([root, ...entries.filter((entry) => !entry.error).map((entry) => entry.path)]);
		for (const [path, stop] of projects)
			if (!roots.has(path)) {
				stop();
				projects.delete(path);
			}
		for (const path of roots)
			if (!projects.has(path)) {
				const core = new Core(path);
				await core.fs.loadConfig();
				if (stopped) return;
				projects.set(path, watch.watch(core, schedule, report));
			}
	};
	const run = () => {
		timer = undefined;
		if (stopped || running) return;
		running = true;
		void backgroundRefresh
			.run(true, async () => {
				while (!stopped && pending) {
					pending = false;
					if (membership) {
						membership = false;
						await bind();
					}
					if (!stopped) await refresh();
				}
			})
			.catch(report)
			.finally(() => {
				running = false;
			});
	};
	run();
	return () => {
		stopped = true;
		clearTimeout(timer);
		for (const stop of projects.values()) stop();
		projects.clear();
	};
}
