import { computeProjectOverview, type ProjectOverview } from "../../core/overview";
import type { WorkspaceOverviewTask } from "../../core/workspace";
import type { WorkspaceProject } from "../../file-system/workspace";
import { sortTasks } from "../../utils/task-sorting";
import { ApiClient } from "./api";

export type { ProjectOverview };

export interface WorkspaceProjectView extends WorkspaceProject {
	projectName?: string;
	openTasks?: number;
	draftCount?: number;
	allTasks?: WorkspaceOverviewTask[];
	priorities?: string[];
	overview?: ProjectOverview;
}

/** A task on the page All tasks. */
export interface WorkspaceTaskRow {
	project: WorkspaceProjectView;
	task: WorkspaceOverviewTask;
	stage: "in_progress" | "ready" | "blocked" | "completed";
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
	const data = await client.fetchProjectOverview();
	const ordered = sortTasks(data.tasks, undefined, data.config.priorities);
	const overview = computeProjectOverview(data);
	return {
		...project,
		name: project.name ?? data.config.projectName,
		openTasks: data.openTasks,
		allTasks: ordered,
		priorities: data.config.priorities,
		overview,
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
