import type { WorkspaceOverviewTask } from "../../core/workspace";
import type { WorkspaceProject } from "../../file-system/workspace";
import { type Decision, EntityType, type Task, type TaskQuestion } from "../../types";
import { getPrefixForType } from "../../utils/prefix-config";
import { newestOpenQuestion } from "../../utils/task-questions";
import { sortTasks } from "../../utils/task-sorting";
import { createStatusResolver } from "../../utils/terminal-status";
import { ApiClient } from "./api";

export interface ProjectOverview {
	branch: string | null;
	/** As configured; TaskPrefix shows it in capitals. */
	taskPrefix: string;
	/** The project's configured format for the dates the Overview shows. */
	dateFormat: string;
	workflow: string[];
	statusCounts: Map<string, number>;
	inProgress: WorkspaceOverviewTask[];
	upNext: WorkspaceOverviewTask[];
	upNextTotal?: number;
	/** One entry per task waiting for an answer, in task-list order, with the question it names (newestOpenQuestion). */
	questionEntries: Array<{ task: WorkspaceOverviewTask; question: TaskQuestion; more: number }>;
	proposed: Decision[];
	drafts: { count: number; oldest: Task } | null;
}

export interface WorkspaceProjectView extends WorkspaceProject {
	projectName?: string;
	openTasks?: number;
	draftCount?: number;
	allTasks?: WorkspaceOverviewTask[];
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
	const { config, tasks, openTasks, statusCounts, branch, decisions, drafts } = await client.fetchProjectOverview();
	const intermediate = config.statuses.slice(1, -1);
	const resolveStatus = createStatusResolver(config.statuses);
	const ordered = sortTasks(tasks, undefined, config.priorities);
	const oldest = drafts.toSorted((a, b) => a.createdDate.localeCompare(b.createdDate) || a.id.localeCompare(b.id))[0];
	const readyTasks = ordered.filter((task) => task.isReady);
	return {
		...project,
		name: project.name ?? config.projectName,
		openTasks,
		allTasks: ordered,
		overview: {
			branch,
			taskPrefix: getPrefixForType(EntityType.Task, config),
			dateFormat: config.dateFormat,
			workflow: config.statuses,
			statusCounts: new Map(statusCounts),
			inProgress: ordered.filter((task) => intermediate.includes(resolveStatus(task.status))),
			upNext: readyTasks.slice(0, 3),
			upNextTotal: readyTasks.length,
			questionEntries: ordered.flatMap((task) => {
				const open = newestOpenQuestion(task);
				return open ? [{ task, ...open }] : [];
			}),
			proposed: decisions.filter(
				(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
			),
			drafts: oldest ? { count: drafts.length, oldest } : null,
		},
	};
}

// A color follows the manifest key when a project is renamed, moved or reordered. A project served without a workspace
// file has no key and takes the first color, the teal of the logo.
const PROJECT_COLORS = [
	"var(--color-accent-strong)",
	"#2563EB",
	"#7C5CD6",
	"#D97706",
	"#0D9488",
	"#DB2777",
	"#4F46E5",
	"#EA580C",
] as const;
export function projectColor(id: string | undefined): string {
	if (id === undefined) return PROJECT_COLORS[0];
	let hash = 0;
	for (const char of id) hash = (31 * hash + char.charCodeAt(0)) >>> 0;
	return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? PROJECT_COLORS[0];
}
