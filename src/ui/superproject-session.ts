import { Core } from "../core/backlog.ts";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { Task } from "../types/index.ts";
import { relativeLineageLabel } from "../utils/subproject-tree.ts";
import { runBacklogTuiShell } from "./app-shell.ts";
import type { FilterPopupChoice } from "./components/filter-popup.ts";
import type { TuiTabId } from "./components/top-nav.ts";
import { loadWorkspaceOverviewViewModel, printPlainWorkspaceOverview } from "./superproject-overview-model.ts";

type SessionView = "projects" | "kanban" | "task-list" | "task-detail";

export async function buildSubprojectSwitcherChoices(
	workspaceRoot: string,
	includeProjectsHome = true,
): Promise<FilterPopupChoice[]> {
	const entries = await readWorkspaceProjects(workspaceRoot);
	const summaries = await Promise.all(entries.map((entry) => readWorkspaceProjectSummary(entry)));
	const byId = new Map(entries.map((item) => [item.id, item]));
	const choices: FilterPopupChoice[] = [];
	if (includeProjectsHome) {
		choices.push({ value: "__projects__", label: "★ Projects Home (Workspace Overview)" });
	}
	for (const summary of summaries) {
		const entry = byId.get(summary.id);
		if (!entry || entry.error || entry.isSuperproject) continue;
		const lineage = relativeLineageLabel({ ...entry, name: summary.name }, undefined, byId);
		const openCount = "openTasks" in summary && typeof summary.openTasks === "number" ? summary.openTasks : 0;
		const prefix = "taskPrefix" in summary && summary.taskPrefix ? `${summary.taskPrefix.toUpperCase()} · ` : "";
		choices.push({
			value: entry.id,
			label: `${lineage}  (${prefix}${openCount} open)`,
		});
	}
	return choices;
}

export async function openSubprojectUnifiedSession(
	workspaceRoot: string,
	initialProjectId: string | undefined,
	initialView: SessionView,
	selectedTask?: Task,
	milestoneMode?: boolean,
): Promise<void> {
	const entries = await readWorkspaceProjects(workspaceRoot);
	let activeId = initialProjectId;
	if (activeId && activeId !== "." && !entries.some((item) => item.id === activeId && !item.error)) {
		activeId = undefined;
	}

	let core = new Core(workspaceRoot);
	let projectBadge: string | undefined;
	if (activeId) {
		const entry = entries.find((item) => item.id === activeId);
		const targetPath = activeId === "." ? workspaceRoot : entry?.path;
		if (targetPath) {
			core = new Core(targetPath);
			const config = await core.filesystem.loadConfig();
			const badgeName = entry?.name ?? config?.projectName ?? activeId;
			projectBadge = activeId === "." ? `${badgeName} (root)` : `${badgeName} (${activeId})`;
		} else {
			activeId = undefined;
		}
	}

	const initialTab: TuiTabId = initialView === "projects" ? "overview" : initialView === "kanban" ? "kanban" : "tasks";

	await runBacklogTuiShell({
		core,
		workspaceRoot,
		initialProjectId: activeId,
		initialTab,
		selectedTask,
		startWithDetailFocus: initialView === "task-detail",
		milestoneMode,
		projectBadge,
		exitOnQuit: true,
	});
}

export async function runSuperprojectBoardTui(workspaceRoot: string, options: { milestones?: boolean }): Promise<void> {
	if (!process.stdout.isTTY) {
		const vm = await loadWorkspaceOverviewViewModel(workspaceRoot);
		printPlainWorkspaceOverview(vm.rootTitle, vm.rows, vm.totalRepos, vm.totalOpen, vm.totalDone, vm.totalTasks);
		return;
	}
	await openSubprojectUnifiedSession(workspaceRoot, undefined, "projects", undefined, options.milestones);
}
