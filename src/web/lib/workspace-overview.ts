import type { WorkspaceProject } from "../../file-system/workspace";
import { type Decision, EntityType, type Task } from "../../types";
import { getPrefixForType } from "../../utils/prefix-config";
import { sortTasks } from "../../utils/task-sorting";
import { countTasksByStatus, createStatusResolver, isTerminalStatus } from "../../utils/terminal-status";
import { ApiClient } from "./api";

export interface ProjectOverview {
	branch: string | null;
	taskPrefix: string;
	workflow: string[];
	statusCounts: Map<string, number>;
	inProgress: Task[];
	upNext: Task[];
	proposed: Decision[];
	drafts: { count: number; oldest: Task } | null;
}

export interface WorkspaceProjectView extends WorkspaceProject {
	projectName?: string;
	openTasks?: number;
	overview?: ProjectOverview;
}

/** Names are for display. Two checkouts of the same project may share a name, so show their manifest keys as well. */
export function labelWorkspaceProjects(projects: WorkspaceProjectView[]): WorkspaceProjectView[] {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	const named = projects.map((project) => ({ ...project, name: project.name ?? project.projectName ?? project.id }));
	for (const project of named) {
		if (seen.has(project.name)) repeated.add(project.name);
		seen.add(project.name);
	}
	return named.map((project) =>
		repeated.has(project.name) ? { ...project, name: `${project.name} (${project.id})` } : project,
	);
}

/** The sidebar reads names and counts. Only the Overview also loads the records on its cards. */
export async function readWorkspaceProject(
	project: WorkspaceProject,
	withOverview: boolean,
): Promise<WorkspaceProjectView> {
	const client = new ApiClient({ projectId: project.id });
	const [config, tasks, details] = await Promise.all([
		client.fetchConfig(),
		client.fetchTasks({ crossBranch: false }),
		withOverview
			? Promise.all([client.checkStatus(), client.search({ types: ["decision"] }), client.fetchDrafts()])
			: null,
	]);
	const statusCounts = countTasksByStatus(tasks, config.statuses);
	const finalStatus = config.statuses.at(-1);
	const openTasks = tasks.length - (finalStatus ? (statusCounts.get(finalStatus) ?? 0) : 0);
	const summary = { ...project, name: project.name ?? config.projectName, openTasks };
	if (!details) return summary;

	const [status, records, drafts] = details;
	const [first] = config.statuses;
	const intermediate = config.statuses.slice(1, -1);
	const resolveStatus = createStatusResolver(config.statuses);
	const ordered = sortTasks(tasks, undefined, config.priorities);
	const oldest = drafts.toSorted((a, b) => a.createdDate.localeCompare(b.createdDate) || a.id.localeCompare(b.id))[0];
	return {
		...summary,
		overview: {
			branch: status.branch ?? null,
			taskPrefix: getPrefixForType(EntityType.Task, config).toUpperCase(),
			workflow: config.statuses,
			statusCounts,
			inProgress: ordered.filter((task) => intermediate.includes(resolveStatus(task.status))),
			upNext: ordered
				.filter((task) => resolveStatus(task.status) === first && !isTerminalStatus(task.status, config.statuses))
				.slice(0, 3),
			proposed: records.flatMap((record) =>
				record.type === "decision" && !record.decision.archived && record.decision.status === "proposed"
					? [record.decision]
					: [],
			),
			drafts: oldest ? { count: drafts.length, oldest } : null,
		},
	};
}

// A color follows the manifest key when a project is renamed, moved or reordered.
const PROJECT_COLORS = ["var(--color-accent-strong)", "#1D9E75", "#7C5CD6", "#E0782A"] as const;
export function workspaceProjectColor(id: string): string {
	let hash = 0;
	for (const char of id) hash = (31 * hash + char.charCodeAt(0)) >>> 0;
	return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? PROJECT_COLORS[0];
}
