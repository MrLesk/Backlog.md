import { isDeepStrictEqual } from "node:util";
import type { ContentStore } from "../core/content-store.ts";
import { comparableTasks } from "../markdown/task-body.ts";
import type { BacklogConfig, Task } from "../types/index.ts";

export interface TaskWatcherCallbacks {
	onTaskAdded?: (task: Task) => void | Promise<void>;
	onTaskChanged?: (task: Task) => void | Promise<void>;
	onTaskRemoved?: (taskId: string) => void | Promise<void>;
	onConfigChanged?: (config: BacklogConfig) => void;
}

function taskContent(task: Task) {
	const { branch: _branch, filePath: _filePath, lastModified: _lastModified, source: _source, ...content } = task;
	return content;
}

/** A save and its watcher echo can supply the same fields in a different order. */
export function sameTaskContent(a: Task, b: Task): boolean {
	if (a === b) return true;
	const [left, right] = comparableTasks(a, b);
	return isDeepStrictEqual(taskContent(left), taskContent(right));
}

export function hasTaskChanged(previous: Task, task: Task): boolean {
	return task.branch !== previous.branch || task.filePath !== previous.filePath || !sameTaskContent(previous, task);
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
				else if ((previous.source ?? "local") !== (task.source ?? "local") || hasTaskChanged(previous, task)) {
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
