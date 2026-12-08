import { Core } from "../core/backlog.ts";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { Task } from "../types/index.ts";
import { relativeLineageLabel } from "../utils/subproject-tree.ts";
import type { FilterPopupChoice } from "./components/filter-popup.ts";
import type { WorkspaceProjectsTabResult } from "./superproject-overview-tui.ts";
import { keepTuiInputAlive } from "./tui.ts";

type SessionView = "projects" | "kanban" | "task-list" | "task-detail";

interface SessionState {
	currentScopeRoot: string;
	scopeStack: string[];
	activeView: SessionView;
	activeId: string | undefined;
	initialTask: Task | undefined;
	pendingNotice: string | undefined;
}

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

async function applyProjectsTabResult(state: SessionState, tabResult: WorkspaceProjectsTabResult): Promise<boolean> {
	switch (tabResult.type) {
		case "quit":
			return false;
		case "tasks": {
			const { runSuperprojectTasksTui } = await import("./superproject-tui.ts");
			await runSuperprojectTasksTui(state.currentScopeRoot, {});
			return false;
		}
		case "search": {
			const { runSuperprojectSearchTui } = await import("./superproject-tui.ts");
			await runSuperprojectSearchTui(state.currentScopeRoot, "", {});
			return false;
		}
		case "statistics": {
			const { loadWorkspaceStatistics } = await import("../core/statistics-loader.ts");
			const { renderStatisticsTui } = await import("./statistics-tui.ts");
			const snapshot = await loadWorkspaceStatistics(state.currentScopeRoot);
			const outcome = await renderStatisticsTui(snapshot, {
				root: state.currentScopeRoot,
				canGoBack: true,
				reloadSnapshot: (days) => loadWorkspaceStatistics(state.currentScopeRoot, { windowDays: days }),
			});
			return outcome === "back";
		}
		case "reload":
			state.pendingNotice = tabResult.notice;
			return true;
		case "back": {
			const parent = state.scopeStack.pop();
			if (parent) state.currentScopeRoot = parent;
			return true;
		}
		case "domain":
			state.scopeStack.push(state.currentScopeRoot);
			state.currentScopeRoot = tabResult.root;
			return true;
		case "tab-kanban":
			if (state.activeId) state.activeView = "kanban";
			return true;
		case "open-repo":
			state.activeId = tabResult.projectId;
			state.activeView = tabResult.view;
			state.initialTask = tabResult.task;
			return true;
	}
}

export async function openSubprojectUnifiedSession(
	workspaceRoot: string,
	initialProjectId: string | undefined,
	initialView: SessionView,
	selectedTask?: Task,
	milestoneMode?: boolean,
): Promise<void> {
	const releaseTuiInput = keepTuiInputAlive();
	try {
		const state: SessionState = {
			currentScopeRoot: workspaceRoot,
			scopeStack: [],
			activeView: initialView,
			activeId: initialProjectId,
			initialTask: selectedTask,
			pendingNotice: undefined,
		};

		while (true) {
			const entries = await readWorkspaceProjects(state.currentScopeRoot);
			const firstHealthyRepo = entries.find((item) => !item.error && !item.isSuperproject)?.id;
			if (
				!state.activeId ||
				(state.activeId !== "." && !entries.some((item) => item.id === state.activeId && !item.error))
			) {
				state.activeId = firstHealthyRepo;
			}

			if (state.activeView === "projects" || !state.activeId) {
				const { renderWorkspaceProjectsTab } = await import("./superproject-overview-tui.ts");
				const tabResult = await renderWorkspaceProjectsTab(state.currentScopeRoot, {
					parentSessionRoot: state.scopeStack[state.scopeStack.length - 1],
					activeProjectId: state.activeId,
					notice: state.pendingNotice,
				});
				state.pendingNotice = undefined;
				if (!(await applyProjectsTabResult(state, tabResult))) return;
				continue;
			}

			const targetPath =
				state.activeId === "." ? state.currentScopeRoot : entries.find((item) => item.id === state.activeId)?.path;
			if (!targetPath) {
				state.activeView = "projects";
				continue;
			}

			const core = new Core(targetPath);
			const config = await core.filesystem.loadConfig();
			const entry = entries.find((item) => item.id === state.activeId);
			const badgeName = entry?.name ?? config?.projectName ?? state.activeId;
			const projectBadge = state.activeId === "." ? `${badgeName} (root)` : `${badgeName} (${state.activeId})`;

			const { runUnifiedView } = await import("./unified-view.ts");
			const nextSwitch = await runUnifiedView({
				core,
				initialView: state.activeView,
				selectedTask: state.initialTask,
				milestoneMode,
				projectBadge,
				superprojectSwitcher: {
					currentId: state.activeId ?? "",
					loadChoices: () => buildSubprojectSwitcherChoices(state.currentScopeRoot, true),
				},
				exitOnQuit: false,
			});

			state.initialTask = undefined;
			if (!nextSwitch) return;
			if (nextSwitch === "__projects__" || nextSwitch === "__overview__") {
				state.activeView = "projects";
				continue;
			}
			state.activeId = nextSwitch;
			state.activeView = "kanban";
		}
	} finally {
		releaseTuiInput();
	}
}

export async function runSuperprojectBoardTui(workspaceRoot: string, options: { milestones?: boolean }): Promise<void> {
	if (!process.stdout.isTTY) {
		const { renderWorkspaceProjectsTab } = await import("./superproject-overview-tui.ts");
		await renderWorkspaceProjectsTab(workspaceRoot);
		return;
	}
	await openSubprojectUnifiedSession(workspaceRoot, undefined, "projects", undefined, options.milestones);
}
