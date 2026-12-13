import { Core } from "../core/backlog.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { Task } from "../types/index.ts";
import { runBacklogTuiShell } from "./app-shell.ts";
import type { TuiTabId } from "./components/top-nav.ts";
import { loadWorkspaceOverviewViewModel, printPlainWorkspaceOverview } from "./superproject-overview-model.ts";

type SessionView = "projects" | "kanban" | "task-list" | "task-detail";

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
			core = new Core(targetPath, { workspaceRoot });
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
