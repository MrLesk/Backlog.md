import type { ContentStore } from "../core/content-store.ts";
import type { BacklogConfig, Task } from "../types/index.ts";

export interface TaskWatcherCallbacks {
	onTaskAdded?: (task: Task) => void | Promise<void>;
	onTaskChanged?: (task: Task) => void | Promise<void>;
	onTaskRemoved?: (taskId: string) => void | Promise<void>;
	onConfigChanged?: (config: BacklogConfig) => void;
}

/** The board uses content equality to avoid publishing the same edit twice. */
export function taskContentSignature(task: Task): string {
	const { branch: _branch, filePath: _filePath, lastModified: _lastModified, source: _source, ...content } = task;
	return JSON.stringify(content);
}

/** Deliver changes from the same resolved rows used by list and search. A task
 * removed locally may still be visible on a branch, or have a different owner. */
export function watchTasks(
	store: ContentStore,
	callbacks: TaskWatcherCallbacks,
	initialTasks: readonly Task[] = [],
	select?: () => Promise<Task[]>,
): { stop: () => void } {
	let rows = new Map(initialTasks.map((task) => [task.id, task]));
	let generation = 0;
	let stopped = false;
	const unsubscribe = store.subscribe((event) => {
		if (event.type === "documents" || event.type === "decisions") return;
		if (event.type === "config") callbacks.onConfigChanged?.(event.config);
		const observed = ++generation;
		const update = async () => {
			const tasks = select ? await select() : event.snapshot.tasks;
			if (stopped || generation !== observed) return;
			const next = new Map(
				tasks.filter((task) => task.id && task.title.trim() && task.status.trim()).map((task) => [task.id, task]),
			);
			const changes: Array<void | Promise<void>> = [];
			for (const [id, task] of next) {
				const previous = rows.get(id);
				if (!previous) changes.push(callbacks.onTaskAdded?.(task));
				else if (
					previous !== task &&
					(task.branch !== previous.branch ||
						(task.source ?? "local") !== (previous.source ?? "local") ||
						task.filePath !== previous.filePath ||
						taskContentSignature(previous) !== taskContentSignature(task))
				) {
					changes.push(callbacks.onTaskChanged?.(task));
				}
			}
			for (const id of rows.keys()) if (!next.has(id)) changes.push(callbacks.onTaskRemoved?.(id));
			rows = next;
			await Promise.all(changes);
		};
		void update().catch((error) => {
			if (!stopped) console.error("Could not update the task list.", error instanceof Error ? error.message : error);
		});
	});
	return {
		stop: () => {
			stopped = true;
			unsubscribe();
		},
	};
}
