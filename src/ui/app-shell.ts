import { box, commandpalette } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import type { StatisticsSnapshot } from "../core/statistics.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { Milestone, Task } from "../types/index.ts";
import { watchConfig } from "../utils/config-watcher.ts";
import { collectAvailableLabels } from "../utils/label-filter.ts";
import { hasAnyPrefix } from "../utils/prefix-config.ts";
import { watchTasks } from "../utils/task-watcher.ts";
import { type BoardMountedController, renderBoardTui } from "./board.ts";
import { type FilterPopupChoice, openSingleSelectFilterPopup } from "./components/filter-popup.ts";
import { openHelpPopup } from "./components/help-popup.ts";
import { nextTuiTab, TopNav, type TopNavBadges, TUI_TABS, type TuiTabId } from "./components/top-nav.ts";
import { mountStatisticsTab } from "./statistics-tui.ts";
import { loadWorkspaceOverviewViewModel } from "./superproject-overview-model.ts";
import { buildSubprojectSwitcherChoices } from "./superproject-session.ts";
import {
	buildTaskViewerMilestoneFilterModel,
	type TasksMountedController,
	viewTaskEnhanced,
} from "./task-viewer-with-search.ts";
import {
	applyBacklogTheme,
	cycleTuiColorMode,
	getTuiTheme,
	setTuiColorMode,
	type TuiColorMode,
	toBlessedWidgetTheme,
} from "./theme.ts";
import { type BoxInterface, createScreen, formatTuiTitle, keepTuiInputAlive, type ScreenInterface } from "./tui.ts";
import {
	createKanbanSharedFilters,
	createTaskFromBoard,
	createUnifiedTaskUpdateCallbacks,
	createUnifiedViewFilters,
	getDuplicateTaskStartupWarning,
	loadTasksForUnifiedView,
	mergeUnifiedViewFilters,
	type UnifiedViewFilters,
	type UnifiedViewOptions,
} from "./unified-view.ts";
import { mountDecisionsTab } from "./views/decisions-view.ts";
import { mountDocsTab } from "./views/docs-view.ts";
import { mountDraftsTab } from "./views/drafts-view.ts";
import { mountMilestonesTab } from "./views/milestones-view.ts";
import { mountOverviewTab } from "./views/overview-view.ts";
import { mountSettingsTab } from "./views/settings-view.ts";
import type { MountedTabController, ShellNavigateRequest, ShellTabContext } from "./views/view-types.ts";

export interface BacklogTuiShellOptions {
	core: Core;
	workspaceRoot?: string;
	initialProjectId?: string;
	initialTab?: TuiTabId;
	title?: string;
	selectedTask?: Task;
	startWithDetailFocus?: boolean;
	startWithSearchFocus?: boolean;
	tasks?: Task[];
	tasksLoader?: UnifiedViewOptions["tasksLoader"];
	loadingScreenFactory?: UnifiedViewOptions["loadingScreenFactory"];
	filter?: UnifiedViewOptions["filter"];
	milestoneMode?: boolean;
	projectBadge?: string;
	superprojectSwitcher?: {
		currentId: string;
		loadChoices: () => Promise<FilterPopupChoice[]>;
	};
	initialStatisticsSnapshot?: StatisticsSnapshot;
	initialStatisticsWindowDays?: number | null;
	screen?: ScreenInterface;
	exitOnQuit?: boolean;
}

interface CommandPaletteCommand {
	id: string;
	title: string;
	category?: string;
	shortcut?: string;
	keywords?: string[];
	action: () => void;
}

interface CommandPaletteWidget {
	hidden?: boolean;
	setCommands(commands: CommandPaletteCommand[]): void;
	open(initialQuery?: string): void;
	close(): void;
	applyTheme?(theme: unknown): void;
	on(event: string, listener: (...args: unknown[]) => void): void;
	destroy(): void;
}

interface ProjectTaskSession {
	root: string;
	core: Core;
	tasks: Task[];
	statuses: string[];
	readinessTasks?: Task[];
	configuredLabels: string[];
	milestoneEntities: Milestone[];
	availableMilestoneTitles: string[];
	startupWarning?: string;
	selectedTask?: Task;
	filters: UnifiedViewFilters;
	boardUpdater: ((nextTasks: Task[], nextStatuses: string[]) => void) | null;
	taskListUpdater:
		| ((nextTasks: Task[], nextStatuses: string[], nextLabels: string[], nextSelectedTask?: Task) => void)
		| null;
	dispose(): void;
}

interface TabMountParams {
	selectedTaskId?: string;
	selectedDraftId?: string;
	selectedDocId?: string;
	selectedDecisionId?: string;
	startWithDetailFocus?: boolean;
	startWithSearchFocus?: boolean;
}

const THEME_MODES: ReadonlyArray<{ mode: TuiColorMode; label: string }> = [
	{ mode: "auto", label: "Auto (Terminal Polarity)" },
	{ mode: "dark", label: "Dark (Backlog Teal #00C0C9)" },
	{ mode: "light", label: "Light (Backlog Teal #008A93)" },
	{ mode: "ansi", label: "ANSI 16-Color" },
	{ mode: "none", label: "Monochrome (No Color)" },
];

async function computeShellBadges(
	core: Core,
	workspaceRoot: string | undefined,
	activeProjectId: string | undefined,
): Promise<TopNavBadges> {
	try {
		if (workspaceRoot && !activeProjectId) {
			const vm = await loadWorkspaceOverviewViewModel(workspaceRoot);
			const waiting = vm.rows.filter((r) => r.kind === "question").length;
			return waiting > 0 ? { overview: waiting } : {};
		}
		const [tasks, drafts, decisions] = await Promise.all([
			core.filesystem.listTasks(),
			core.filesystem.listDrafts(),
			core.listDecisions(),
		]);
		const openQuestions = tasks.filter((t) => (t.questions ?? []).some((q) => !q.answer)).length;
		const proposedDecisions = decisions.filter(
			(d) => !d.archived && d.status.trim().toLowerCase() === "proposed",
		).length;
		const waitingCount = openQuestions + proposedDecisions;
		return {
			...(waitingCount > 0 ? { overview: waitingCount } : {}),
			...(drafts.length > 0 ? { drafts: drafts.length } : {}),
		};
	} catch {
		return {};
	}
}

async function mountEmbeddedKanban(args: {
	session: ProjectTaskSession;
	core: Core;
	screen: ScreenInterface;
	viewport: BoxInterface;
	params: TabMountParams;
	projectBadge?: string;
	switcher?: { currentId: string; loadChoices: () => Promise<FilterPopupChoice[]> };
	sort?: string;
	milestoneMode?: boolean;
	onSwitchSubproject: (chosen: string) => void;
	onOpenStats: () => Promise<void>;
	onRefreshBadges: () => void;
	onQuit: () => void;
}): Promise<MountedTabController> {
	const { session, core, screen, viewport, params } = args;
	const cfg = await core.filesystem.loadConfig();
	const renderable = session.tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
	const availableLabels = collectAvailableLabels(renderable, session.configuredLabels);
	session.boardUpdater = null;

	return await new Promise<MountedTabController>((resolveMounted) => {
		void renderBoardTui(renderable, session.statuses, "horizontal", cfg?.maxColumnWidth || 20, {
			core,
			screen,
			parent: viewport,
			embedded: true,
			initialSelectedTaskId: params.selectedTaskId ?? session.selectedTask?.id,
			projectBadge: args.projectBadge,
			superprojectSwitcher: args.switcher,
			onSwitchSubproject: args.onSwitchSubproject,
			onStatisticsPress: args.onOpenStats,
			onTaskSelect: (t) => {
				session.selectedTask = t;
			},
			subscribeUpdates: (updater) => {
				session.boardUpdater = updater;
			},
			filters: createKanbanSharedFilters(session.filters),
			availableLabels,
			availableMilestones: session.availableMilestoneTitles,
			priorities: cfg?.priorities,
			sort: args.sort,
			types: cfg?.types,
			onFilterChange: (next) => {
				session.filters = mergeUnifiedViewFilters(session.filters, {
					...next,
					statusFilter: session.filters.statusFilter,
				});
			},
			milestoneMode: args.milestoneMode,
			milestoneEntities: session.milestoneEntities,
			startupWarning: session.startupWarning,
			dateFormat: cfg?.dateFormat,
			hideEmptyColumns: cfg?.hideEmptyColumns ?? false,
			projectName: cfg?.projectName,
			createTask: (input) =>
				createTaskFromBoard(core, input, (created) => {
					session.tasks = [...session.tasks.filter((t) => t.id !== created.id), created];
					session.selectedTask = created;
					args.onRefreshBadges();
				}),
			onQuit: args.onQuit,
			onMounted: resolveMounted,
		});
	});
}

async function mountEmbeddedTasks(args: {
	session: ProjectTaskSession;
	core: Core;
	screen: ScreenInterface;
	viewport: BoxInterface;
	params: TabMountParams;
	title: string;
	filterDescription?: string;
	readyFilter?: boolean;
	sort?: string;
	projectBadge?: string;
	switcher?: { currentId: string; loadChoices: () => Promise<FilterPopupChoice[]> };
	onSwitchSubproject: (chosen: string) => void;
	onQuit: () => void;
}): Promise<MountedTabController> {
	const { session, core, screen, viewport, params } = args;
	const renderable = session.tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
	const fallbackTask: Task = {
		id: "TASK-0",
		title: "No tasks",
		status: session.statuses[0] ?? "To Do",
		assignee: [],
		createdDate: "",
		labels: [],
		dependencies: [],
	};
	const preferredId = params.selectedTaskId ?? session.selectedTask?.id;
	const initialTask =
		(preferredId ? renderable.find((t) => t.id.toLowerCase() === preferredId.toLowerCase()) : undefined) ??
		renderable[0] ??
		fallbackTask;
	session.taskListUpdater = null;

	return await new Promise<MountedTabController>((resolveMounted) => {
		void viewTaskEnhanced(initialTask, {
			tasks: renderable,
			core,
			screen,
			parent: viewport,
			embedded: true,
			title: args.title,
			filterDescription: args.filterDescription,
			searchQuery: session.filters.searchQuery,
			statusFilter: session.filters.statusFilter,
			excludeStatus: session.filters.excludeStatus,
			typeFilter: session.filters.typeFilter,
			priorityFilter: session.filters.priorityFilter,
			milestoneFilter: session.filters.milestoneFilter,
			labelFilter: session.filters.labelFilter,
			labelMatch: session.filters.labelMatch,
			readyFilter: args.readyFilter,
			needsFeedbackFilter: session.filters.needsFeedback,
			readinessTasks: session.readinessTasks,
			limit: session.filters.limit,
			sort: args.sort,
			startOnFirstRow: !preferredId,
			startWithDetailFocus: params.startWithDetailFocus,
			startWithSearchFocus: params.startWithSearchFocus,
			startupWarning: session.startupWarning,
			projectBadge: args.projectBadge,
			superprojectSwitcher: args.switcher,
			onSwitchSubproject: args.onSwitchSubproject,
			subscribeUpdates: (updater) => {
				session.taskListUpdater = updater;
			},
			onTaskChange: (t) => {
				session.selectedTask = t;
			},
			onFilterChange: (next) => {
				session.filters = mergeUnifiedViewFilters(session.filters, next);
			},
			exitOnQuit: false,
			onQuit: args.onQuit,
			onMounted: resolveMounted,
		});
	});
}

export async function runBacklogTuiShell(options: BacklogTuiShellOptions): Promise<void> {
	const ownsScreen = !options.screen;
	const releaseInput = ownsScreen ? keepTuiInputAlive() : () => {};

	let currentScopeRoot = options.workspaceRoot ?? process.env.BACKLOG_SUPERPROJECT_ROOT;
	const scopeStack: string[] = [];
	let activeProjectId =
		options.initialProjectId ?? (options.workspaceRoot ? undefined : process.env.BACKLOG_ACTIVE_SUBPROJECT);
	let activeCore = options.core;
	let activeTab: TuiTabId = options.initialTab ?? "kanban";
	let projectBadge = options.projectBadge;
	let initialTasksConsumed = false;
	let initialStatsConsumed = false;
	let screenCreated = false;
	let taskSession: ProjectTaskSession | null = null;

	const resolveProjectLabel = async (): Promise<string> => {
		if (currentScopeRoot && !activeProjectId) {
			const cfg = await new Core(currentScopeRoot).filesystem.loadConfig();
			return cfg?.projectName || "Workspace";
		}
		if (projectBadge) return projectBadge;
		const cfg = await activeCore.filesystem.loadConfig();
		return cfg?.projectName || activeProjectId || "Backlog";
	};

	const ensureWorkspaceProject = async (): Promise<boolean> => {
		if (!currentScopeRoot || activeProjectId) return true;
		const entries = await readWorkspaceProjects(currentScopeRoot);
		const firstHealthy = entries.find((entry) => !entry.error && !entry.isSuperproject);
		if (!firstHealthy) return false;
		activeProjectId = firstHealthy.id;
		activeCore = new Core(firstHealthy.path);
		const cfg = await activeCore.filesystem.loadConfig();
		const name = firstHealthy.name ?? cfg?.projectName ?? firstHealthy.id;
		projectBadge = firstHealthy.id === "." ? `${name} (root)` : `${name} (${firstHealthy.id})`;
		return true;
	};

	const switchWorkspaceSubproject = async (chosenId: string): Promise<TuiTabId> => {
		if (!currentScopeRoot) return activeTab;
		if (chosenId === "__projects__" || chosenId === "__overview__") {
			activeProjectId = undefined;
			projectBadge = undefined;
			activeCore = new Core(currentScopeRoot);
			return "overview";
		}
		const entries = await readWorkspaceProjects(currentScopeRoot);
		const entry = entries.find((item) => item.id === chosenId);
		const targetPath = chosenId === "." ? currentScopeRoot : entry?.path;
		if (!targetPath) return "overview";
		activeProjectId = chosenId;
		activeCore = new Core(targetPath);
		const cfg = await activeCore.filesystem.loadConfig();
		const name = entry?.name ?? cfg?.projectName ?? chosenId;
		projectBadge = chosenId === "." ? `${name} (root)` : `${name} (${chosenId})`;
		return activeTab === "overview" && !options.initialProjectId ? "kanban" : activeTab;
	};

	const resolveLoadingFactory = (useInitial: boolean): UnifiedViewOptions["loadingScreenFactory"] => {
		if (screenCreated || !ownsScreen) return async () => null;
		return useInitial ? options.loadingScreenFactory : undefined;
	};

	const ensureTaskSession = async (): Promise<ProjectTaskSession> => {
		const root = activeCore.filesystem.rootDir;
		if (taskSession && taskSession.root === root) return taskSession;
		taskSession?.dispose();

		const useInitial = !initialTasksConsumed && root === options.core.filesystem.rootDir;
		initialTasksConsumed = true;

		const loaded = await loadTasksForUnifiedView(activeCore, {
			tasks: useInitial ? options.tasks : undefined,
			tasksLoader: useInitial ? options.tasksLoader : undefined,
			loadingScreenFactory: resolveLoadingFactory(useInitial),
		});
		const [startupWarning, cfg, milestoneEntities, archivedMilestones] = await Promise.all([
			getDuplicateTaskStartupWarning(activeCore),
			activeCore.filesystem.loadConfig(),
			activeCore.filesystem.listMilestones(),
			activeCore.filesystem.listArchivedMilestones(),
		]);
		const milestoneModel = buildTaskViewerMilestoneFilterModel(milestoneEntities, archivedMilestones);
		const baseTasks = (loaded.tasks ?? []).filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));

		const session: ProjectTaskSession = {
			root,
			core: activeCore,
			tasks: baseTasks,
			statuses: loaded.statuses ?? cfg?.statuses ?? ["To Do", "In Progress", "Done"],
			readinessTasks: loaded.readinessTasks,
			configuredLabels: cfg?.labels ?? [],
			milestoneEntities,
			availableMilestoneTitles: milestoneModel.availableMilestoneTitles,
			startupWarning,
			selectedTask: useInitial ? options.selectedTask : baseTasks[0],
			filters: createUnifiedViewFilters(useInitial ? options.filter : undefined),
			boardUpdater: null,
			taskListUpdater: null,
			dispose: () => {},
		};

		const renderable = () => session.tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
		const taskCallbacks = createUnifiedTaskUpdateCallbacks(
			() => ({ tasks: session.tasks, selectedTask: session.selectedTask }),
			(next) => {
				session.tasks = next.tasks;
				session.selectedTask = next.selectedTask;
				session.boardUpdater?.(renderable(), session.statuses);
				session.taskListUpdater?.(renderable(), session.statuses, session.configuredLabels, session.selectedTask);
			},
		);
		const taskWatcher = watchTasks(activeCore, taskCallbacks, baseTasks);
		const cfgWatcher = watchConfig(activeCore, {
			onConfigChanged: (nextCfg) => {
				session.statuses = nextCfg?.statuses ?? session.statuses;
				session.configuredLabels = nextCfg?.labels ?? [];
				session.boardUpdater?.(renderable(), session.statuses);
				session.taskListUpdater?.(renderable(), session.statuses, session.configuredLabels, session.selectedTask);
			},
		});
		session.dispose = () => {
			taskWatcher.stop();
			cfgWatcher.stop();
		};
		taskSession = session;
		return session;
	};

	if (activeTab === "kanban" || activeTab === "tasks") {
		if (currentScopeRoot && !activeProjectId && !(await ensureWorkspaceProject())) {
			activeTab = "overview";
		}
		if (activeTab === "kanban" || activeTab === "tasks") {
			await ensureTaskSession();
		}
	}

	const initialLabel = await resolveProjectLabel();
	let resolveShell: () => void = () => {};
	const shellDone = new Promise<void>((r) => {
		resolveShell = r;
	});

	try {
		const screen = options.screen ?? createScreen({ title: formatTuiTitle("Backlog", initialLabel) });
		screenCreated = true;
		applyBacklogTheme(screen);

		let shellClosed = false;
		let shellModalOpen = false;
		let paletteOpen = false;
		let activeController: MountedTabController | null = null;
		let mountGeneration = 0;

		const hasWorkspaceSwitcher = () => Boolean(currentScopeRoot || options.superprojectSwitcher);
		const isNavigationBlocked = () =>
			shellClosed || shellModalOpen || paletteOpen || Boolean(activeController?.isModalActive());

		const topNav = new TopNav({
			parent: screen,
			activeTab,
			projectLabel: initialLabel,
			hasProjectSwitcher: hasWorkspaceSwitcher(),
			onSelectTab: (tab) => {
				if (!isNavigationBlocked()) void switchToTab(tab);
			},
			onOpenProjectSwitcher: () => {
				if (!isNavigationBlocked()) void openProjectSwitcherModal();
			},
			onOpenCommandPalette: () => {
				if (!shellModalOpen) openPalette();
			},
			onOpenHelp: () => {
				if (!isNavigationBlocked()) void openShellHelp();
			},
		});

		const viewport = box({
			parent: screen,
			top: 1,
			left: 0,
			width: "100%",
			height: "100%-1",
			style: { bg: "default" },
		}) as BoxInterface;

		const palette = commandpalette({
			parent: screen,
			screen,
			hidden: true,
			maxResults: 12,
			placeholder: "Jump to view, switch project, or change theme...",
		}) as unknown as CommandPaletteWidget;

		palette.on("open", () => {
			paletteOpen = true;
		});
		palette.on("close", () => {
			paletteOpen = false;
			activeController?.focus();
			screen.render();
		});

		const refreshBadges = async () => {
			const badges = await computeShellBadges(activeCore, currentScopeRoot, activeProjectId);
			if (shellClosed) return;
			topNav.update({ badges });
			screen.render();
		};

		const refreshTheme = () => {
			const theme = getTuiTheme();
			applyBacklogTheme(screen, theme);
			palette.applyTheme?.(toBlessedWidgetTheme(theme));
			topNav.render();
			screen.render();
		};

		const quitShell = () => {
			if (shellClosed) return;
			shellClosed = true;
			activeController?.destroy();
			activeController = null;
			taskSession?.dispose();
			taskSession = null;
			palette.destroy();
			topNav.destroy();
			viewport.destroy();
			if (ownsScreen) screen.destroy();
			resolveShell();
			if (options.exitOnQuit ?? ownsScreen) process.exit(0);
		};

		const openShellHelp = async () => {
			if (shellModalOpen || paletteOpen) return;
			shellModalOpen = true;
			try {
				await openHelpPopup(screen, "shell");
			} finally {
				shellModalOpen = false;
				activeController?.focus();
				screen.render();
			}
		};

		const loadSwitcherChoices = async (): Promise<FilterPopupChoice[]> => {
			if (currentScopeRoot) return buildSubprojectSwitcherChoices(currentScopeRoot, true);
			return options.superprojectSwitcher ? options.superprojectSwitcher.loadChoices() : [];
		};

		const openProjectSwitcherModal = async () => {
			if (!hasWorkspaceSwitcher() || shellModalOpen || paletteOpen) return;
			shellModalOpen = true;
			let chosen: string | null = null;
			const selectedValue = activeProjectId ?? "__projects__";
			try {
				const choices = await loadSwitcherChoices();
				chosen = await openSingleSelectFilterPopup({
					screen,
					title: "Switch Project",
					choices,
					selectedValue,
				});
			} finally {
				shellModalOpen = false;
			}
			if (chosen && chosen !== selectedValue) {
				const targetTab = await switchWorkspaceSubproject(chosen);
				await switchToTab(targetTab, {}, true);
				return;
			}
			activeController?.focus();
			screen.render();
		};

		const openPalette = () => {
			if (paletteOpen) {
				palette.close();
				return;
			}
			const cmds: CommandPaletteCommand[] = TUI_TABS.map((tab, idx) => ({
				id: `tab-${tab.id}`,
				title: `Go to ${tab.label}`,
				category: "Navigate",
				shortcut: `Alt+${idx + 1}`,
				keywords: [tab.id, tab.shortLabel.toLowerCase()],
				action: () => void switchToTab(tab.id),
			}));

			if (hasWorkspaceSwitcher()) {
				cmds.push({
					id: "switch-project",
					title: "Switch Workspace Project...",
					category: "Workspace",
					shortcut: "R",
					keywords: ["repo", "subproject", "workspace"],
					action: () => void openProjectSwitcherModal(),
				});
				if (currentScopeRoot && activeProjectId) {
					cmds.push({
						id: "workspace-home",
						title: "Workspace Projects Home",
						category: "Workspace",
						keywords: ["overview", "root", "portfolio"],
						action: () => void switchWorkspaceSubproject("__projects__").then((t) => switchToTab(t, {}, true)),
					});
				}
			}

			cmds.push({
				id: "theme-cycle",
				title: "Cycle TUI Color Theme",
				category: "Theme",
				keywords: ["color", "accent", "dark", "light"],
				action: () => {
					cycleTuiColorMode();
					refreshTheme();
					void switchToTab(activeTab, {}, true);
				},
			});
			for (const entry of THEME_MODES) {
				cmds.push({
					id: `theme-${entry.mode}`,
					title: `Set Theme: ${entry.label}`,
					category: "Theme",
					keywords: ["color", entry.mode],
					action: () => {
						setTuiColorMode(entry.mode);
						refreshTheme();
						void switchToTab(activeTab, {}, true);
					},
				});
			}

			cmds.push(
				{
					id: "help",
					title: "Keyboard & Mouse Shortcuts",
					category: "Help",
					shortcut: "?",
					action: () => void openShellHelp(),
				},
				{
					id: "quit",
					title: "Quit Backlog TUI",
					category: "Session",
					shortcut: "q",
					action: () => quitShell(),
				},
			);

			palette.setCommands(cmds);
			palette.open();
			screen.render();
		};

		const handleNavigate = (req: ShellNavigateRequest) => {
			if (shellClosed) return;
			if (req.tab === "workspace-domain") {
				if (currentScopeRoot) scopeStack.push(currentScopeRoot);
				currentScopeRoot = req.root;
				activeProjectId = undefined;
				projectBadge = undefined;
				activeCore = new Core(req.root);
				void switchToTab("overview", {}, true);
				return;
			}
			if (req.tab === "workspace-parent") {
				const parent = scopeStack.pop();
				if (!parent) return;
				currentScopeRoot = parent;
				activeProjectId = undefined;
				projectBadge = undefined;
				activeCore = new Core(parent);
				void switchToTab("overview", {}, true);
				return;
			}
			if (req.tab === "workspace-project") {
				void (async () => {
					await switchWorkspaceSubproject(req.projectId);
					const session = await ensureTaskSession();
					if (req.selectedTask) session.selectedTask = req.selectedTask;
					await switchToTab(
						req.targetTab ?? "kanban",
						{
							selectedTaskId: req.selectedTask?.id,
							startWithDetailFocus: Boolean(req.selectedTask && req.targetTab === "tasks"),
						},
						true,
					);
				})();
				return;
			}

			void (async () => {
				if (req.milestoneFilter !== undefined || req.needsFeedback !== undefined || req.selectedTaskId) {
					if (currentScopeRoot && !activeProjectId) await ensureWorkspaceProject();
					const session = await ensureTaskSession();
					if (req.milestoneFilter !== undefined) session.filters.milestoneFilter = req.milestoneFilter;
					if (req.needsFeedback !== undefined) session.filters.needsFeedback = req.needsFeedback;
					if (req.selectedTaskId) {
						const found = session.tasks.find((t) => t.id.toLowerCase() === req.selectedTaskId?.toLowerCase());
						if (found) session.selectedTask = found;
					}
				}
				await switchToTab(
					req.tab,
					{
						selectedTaskId: req.selectedTaskId,
						selectedDraftId: req.selectedDraftId,
						selectedDocId: req.selectedDocId,
						selectedDecisionId: req.selectedDecisionId,
					},
					true,
				);
			})();
		};

		const buildTabContext = (): ShellTabContext => ({
			screen,
			viewport,
			core: activeCore,
			workspaceRoot: currentScopeRoot,
			parentWorkspaceRoot: scopeStack.at(-1),
			activeProjectId,
			navigate: handleNavigate,
			onDataChanged: () => {
				if (taskSession && taskSession.root === activeCore.filesystem.rootDir) {
					taskSession.dispose();
					taskSession = null;
				}
				void refreshBadges();
			},
			onConfigChanged: () => {
				if (taskSession && taskSession.root === activeCore.filesystem.rootDir) {
					taskSession.dispose();
					taskSession = null;
				}
				void resolveProjectLabel().then((lbl) => {
					if (!shellClosed) {
						topNav.update({ projectLabel: lbl });
						screen.render();
					}
				});
			},
			onThemeChanged: refreshTheme,
			onOpenHelp: () => void openShellHelp(),
			onQuit: quitShell,
		});

		const mountTab = async (tab: TuiTabId, params: TabMountParams): Promise<MountedTabController> => {
			const ctx = buildTabContext();
			const switcher = hasWorkspaceSwitcher()
				? { currentId: activeProjectId ?? "__projects__", loadChoices: loadSwitcherChoices }
				: undefined;
			const onSwitchSubproject = (chosen: string) => {
				void switchWorkspaceSubproject(chosen).then((t) => switchToTab(t, {}, true));
			};
			const factories: Record<TuiTabId, () => Promise<MountedTabController>> = {
				overview: () => mountOverviewTab(ctx),
				kanban: async () =>
					mountEmbeddedKanban({
						session: await ensureTaskSession(),
						core: activeCore,
						screen,
						viewport,
						params,
						projectBadge,
						switcher,
						sort: options.filter?.sort,
						milestoneMode: options.milestoneMode,
						onSwitchSubproject,
						onOpenStats: () => switchToTab("statistics"),
						onRefreshBadges: () => void refreshBadges(),
						onQuit: quitShell,
					}),
				tasks: async () =>
					mountEmbeddedTasks({
						session: await ensureTaskSession(),
						core: activeCore,
						screen,
						viewport,
						params,
						title: options.filter?.title || options.title || "Tasks",
						filterDescription: options.filter?.filterDescription,
						readyFilter: options.filter?.ready,
						sort: options.filter?.sort,
						projectBadge,
						switcher,
						onSwitchSubproject,
						onQuit: quitShell,
					}),
				milestones: () => mountMilestonesTab(ctx),
				drafts: () => mountDraftsTab(ctx, { initialDraftId: params.selectedDraftId }),
				docs: () => mountDocsTab(ctx, { initialDocId: params.selectedDocId }),
				decisions: () => mountDecisionsTab(ctx, { initialDecisionId: params.selectedDecisionId }),
				statistics: () => {
					const useInitialStats = !initialStatsConsumed && options.initialStatisticsSnapshot;
					initialStatsConsumed = true;
					return mountStatisticsTab(ctx, {
						initialSnapshot: useInitialStats ? options.initialStatisticsSnapshot : undefined,
						initialWindowDays: options.initialStatisticsWindowDays,
					});
				},
				settings: () => mountSettingsTab(ctx),
			};
			return factories[tab]();
		};

		const switchToTab = async (nextTab: TuiTabId, params: TabMountParams = {}, forceRemount = false) => {
			if (shellClosed) return;
			if (!forceRemount && nextTab === activeTab && activeController) return;

			let resolvedTab = nextTab;
			if (currentScopeRoot && !activeProjectId && resolvedTab !== "overview" && resolvedTab !== "statistics") {
				const hasRepo = await ensureWorkspaceProject();
				if (!hasRepo) {
					resolvedTab = "overview";
					if (activeTab === "overview" && activeController && !forceRemount) return;
				}
			}

			const gen = ++mountGeneration;
			if (taskSession && activeController) {
				const getter = activeController as Partial<BoardMountedController & TasksMountedController>;
				const picked = getter.getSelectedTask?.();
				if (picked) taskSession.selectedTask = picked;
				taskSession.boardUpdater = null;
				taskSession.taskListUpdater = null;
			}
			activeController?.destroy();
			activeController = null;
			const children = Array.isArray(viewport.children) ? [...(viewport.children as Array<{ destroy(): void }>)] : [];
			for (const child of children) child.destroy();

			activeTab = resolvedTab;
			const label = await resolveProjectLabel();
			if (shellClosed || gen !== mountGeneration) return;

			const tabTitle = TUI_TABS.find((t) => t.id === resolvedTab)?.label ?? "Backlog";
			const mounted = await mountTab(resolvedTab, params);
			if (shellClosed || gen !== mountGeneration) {
				mounted.destroy();
				return;
			}
			activeController = mounted;
			screen.title = formatTuiTitle(tabTitle, label);
			topNav.update({ activeTab: resolvedTab, projectLabel: label, hasProjectSwitcher: hasWorkspaceSwitcher() });
			screen.render();
			void refreshBadges();
		};

		screen.key(["tab"], () => {
			if (!isNavigationBlocked()) void switchToTab(nextTuiTab(activeTab, 1));
		});
		screen.key(["S-tab"], () => {
			if (!isNavigationBlocked()) void switchToTab(nextTuiTab(activeTab, -1));
		});
		TUI_TABS.forEach((spec, idx) => {
			screen.key([`M-${idx + 1}`], () => {
				if (!isNavigationBlocked()) void switchToTab(spec.id);
			});
		});
		screen.key(["C-p"], () => {
			if (!shellClosed && !shellModalOpen && !activeController?.isModalActive()) openPalette();
		});
		screen.key(["?"], () => {
			if (activeTab !== "kanban" && activeTab !== "tasks" && !isNavigationBlocked()) void openShellHelp();
		});
		screen.key(["q", "C-c"], () => {
			if (activeTab !== "kanban" && activeTab !== "tasks" && !isNavigationBlocked()) quitShell();
		});
		screen.on("resize", () => {
			topNav.render();
			activeController?.onResize?.();
			screen.render();
		});
		screen.on("destroy", () => {
			if (!shellClosed) {
				shellClosed = true;
				resolveShell();
			}
		});

		await switchToTab(
			activeTab,
			{
				selectedTaskId: options.selectedTask?.id,
				startWithDetailFocus: options.startWithDetailFocus,
				startWithSearchFocus: options.startWithSearchFocus,
			},
			true,
		);
		await shellDone;
	} finally {
		(taskSession as ProjectTaskSession | null)?.dispose();
		releaseInput();
	}
}
