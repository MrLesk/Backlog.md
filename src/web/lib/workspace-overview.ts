import type { WorkspaceProject } from "../../file-system/workspace";
import { type Decision, EntityType, type Task } from "../../types";
import { getPrefixForType } from "../../utils/prefix-config";
import { sortTasks } from "../../utils/task-sorting";
import { createStatusResolver, isTerminalStatus } from "../../utils/terminal-status";
import { ApiClient } from "./api";

export interface ProjectOverview {
	branch: string | null;
	taskPrefix: string;
	workflow: string[];
	statusCounts: Map<string, number>;
	blockedTaskIds: Set<string>;
	inProgress: Task[];
	upNext: Task[];
	proposed: Decision[];
	drafts: { count: number; oldest: Task } | null;
}

export interface WorkspaceProjectView extends WorkspaceProject {
	projectName?: string;
	openTasks?: number;
	draftCount?: number;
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

export type WorkspaceViewMode = "overview" | "selected" | "sidebar";

/** The sidebar reads names and counts. Only the Overview also loads the records on its cards. */
export async function readWorkspaceProject(
	project: WorkspaceProject,
	mode: WorkspaceViewMode,
): Promise<WorkspaceProjectView> {
	const client = new ApiClient({ projectId: project.id });
	if (mode !== "overview") {
		const { projectName, openTasks, draftCount } = await client.fetchProjectCounts(mode === "selected");
		return { ...project, name: project.name ?? projectName, openTasks, draftCount };
	}
	const { config, tasks, openTasks, statusCounts, blockedTaskIds, branch, decisions, drafts } =
		await client.fetchProjectOverview();
	const [first] = config.statuses;
	const intermediate = config.statuses.slice(1, -1);
	const resolveStatus = createStatusResolver(config.statuses);
	const ordered = sortTasks(tasks, undefined, config.priorities);
	const oldest = drafts.toSorted((a, b) => a.createdDate.localeCompare(b.createdDate) || a.id.localeCompare(b.id))[0];
	return {
		...project,
		name: project.name ?? config.projectName,
		openTasks,
		overview: {
			branch,
			taskPrefix: getPrefixForType(EntityType.Task, config).toUpperCase(),
			workflow: config.statuses,
			blockedTaskIds: new Set(blockedTaskIds),
			statusCounts: new Map(statusCounts),
			inProgress: ordered.filter((task) => intermediate.includes(resolveStatus(task.status))),
			upNext: ordered
				.filter((task) => resolveStatus(task.status) === first && !isTerminalStatus(task.status, config.statuses))
				.slice(0, 3),
			proposed: decisions.filter(
				(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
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
