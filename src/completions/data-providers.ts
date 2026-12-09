import { type Core, createRuntimeCore } from "../core/backlog.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { BacklogConfig } from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { getPriorityValues } from "../utils/priority-config.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { getTaskTypeValues } from "../utils/task-type-config.ts";

type CoreCallback<T> = (core: Core) => Promise<T>;

/**
 * Execute a callback with a Core instance, returning a fallback value if anything fails.
 */
async function withCore<T>(callback: CoreCallback<T>, fallback: T): Promise<T> {
	try {
		const core = await createRuntimeCore();
		return await callback(core);
	} catch {
		return fallback;
	}
}

function getDefaultStatuses(): string[] {
	return ["To Do", "In Progress", "Done"];
}

/**
 * Get the IDs of the tasks on the board
 */
export async function getTaskIds(): Promise<string[]> {
	return await withCore(async (core) => {
		const tasks = await core.filesystem.listTasks();
		return tasks.map((task) => task.id).sort();
	}, []);
}

/**
 * Get the IDs of the archived tasks, for the commands that act only on the archive
 */
export async function getArchivedTaskIds(): Promise<string[]> {
	return await withCore(async (core) => {
		const tasks = await core.filesystem.listArchivedTasks();
		return tasks.map((task) => task.id).sort();
	}, []);
}

/**
 * Get configured status values
 */
export async function getStatuses(): Promise<string[]> {
	return await withCore(async (core) => {
		const config: BacklogConfig | null = await core.filesystem.loadConfig();
		const statuses = config?.statuses;
		if (Array.isArray(statuses) && statuses.length > 0) {
			return statuses;
		}
		return getDefaultStatuses();
	}, getDefaultStatuses());
}

/**
 * Get priority values
 */
export async function getPriorities(): Promise<string[]> {
	return await withCore(async (core) => {
		const config: BacklogConfig | null = await core.filesystem.loadConfig();
		return getPriorityValues(config);
	}, getPriorityValues());
}

/**
 * Get configured task type values.
 */
export async function getTaskTypes(): Promise<string[]> {
	return await withCore(async (core) => {
		const config: BacklogConfig | null = await core.filesystem.loadConfig();
		return getTaskTypeValues(config);
	}, getTaskTypeValues());
}

/**
 * Get configured project values.
 */
export async function getProjects(): Promise<string[]> {
	try {
		const { cwd } = await resolveRuntimeCwd();
		const context = await findBacklogContext(cwd);
		if (context?.kind !== "workspace") return [];
		const entries = await readWorkspaceProjects(context.root);
		return entries.filter((entry) => !entry.error).map((entry) => entry.id);
	} catch {
		return [];
	}
}

/**
 * Get unique labels from config, tasks, and documents
 */
export async function getLabels(): Promise<string[]> {
	return await withCore(async (core) => {
		const [config, tasks, docs] = await Promise.all([
			core.filesystem.loadConfig(),
			core.filesystem.listTasks(),
			core.listDocuments(),
		]);
		const labels = new Set<string>(config?.labels ?? []);
		for (const task of tasks) {
			for (const label of task.labels) {
				labels.add(label);
			}
		}
		for (const doc of docs) {
			for (const label of doc.labels ?? []) {
				labels.add(label);
			}
		}
		return Array.from(labels).sort();
	}, []);
}

/**
 * Get unique assignees from all tasks
 */
export async function getAssignees(): Promise<string[]> {
	return await withCore(async (core) => {
		const tasks = await core.filesystem.listTasks();
		const assignees = new Set<string>();
		for (const task of tasks) {
			for (const assignee of task.assignee) {
				assignees.add(assignee);
			}
		}
		return Array.from(assignees).sort();
	}, []);
}

/**
 * Get the selectors supported by this document command
 */
export async function getActiveDocumentSelectors(includeFiles: boolean): Promise<string[]> {
	return await withCore(async (core) => {
		const docs = await core.listDocuments();
		return docs
			.filter((doc) => includeFiles || doc.kind !== "file")
			.map(documentSelector)
			.sort();
	}, []);
}

/**
 * Get the IDs of the archived documents, for the commands that act only on the archive
 */
export async function getArchivedDocumentIds(): Promise<string[]> {
	return await withCore(async (core) => {
		const docs = await core.filesystem.listArchivedDocuments();
		return docs.map((doc) => doc.id).sort();
	}, []);
}
