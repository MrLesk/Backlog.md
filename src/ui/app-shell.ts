import { box, commandpalette } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import { countWaiting } from "../core/overview.ts";
import type { StatisticsSnapshot } from "../core/statistics.ts";
import {
	computeStatisticsFromLoadedInput,
	readProjectStatisticsInput,
	readWorkspaceStatisticsInput,
} from "../core/statistics-loader.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import type { Milestone, Task } from "../types/index.ts";
import { collectAvailableLabels } from "../utils/label-filter.ts";
import { hasAnyPrefix } from "../utils/prefix-config.ts";
import { needsFeedback } from "../utils/task-questions.ts";
import { watchTasks } from "../utils/task-watcher.ts";
import { type BoardMountedController, renderBoardTui } from "./board.ts";
import { type FilterPopupChoice, openSingleSelectFilterPopup } from "./components/filter-popup.ts";
import { openHelpPopup } from "./components/help-popup.ts";
import { openSplashPopup } from "./components/splash-popup.ts";
import { nextTuiTab, TopNav, type TopNavBadges, TUI_TABS, type TuiTabId } from "./components/top-nav.ts";
import { mountStatisticsTab } from "./statistics-tui.ts";
import { buildSubprojectSwitcherChoices, loadWorkspaceOverviewViewModel } from "./superproject-overview-model.ts";
import { createTaskSort } from "./task-sort.ts";
import {
	buildTaskViewerMilestoneFilterModel,
	type TasksMountedController,
	viewTaskEnhanced,
} from "./task-viewer-with-search.ts";
import {
	applyBacklogTheme,
	cycleTuiColorMode,
	getTuiTheme,
	ROUNDED_BORDER,
	setTuiColorMode,
	type TuiColorMode,
	toBlessedWidgetTheme,
	tuiFg,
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
import { mountWorkspaceBoardTab } from "./views/workspace-board-view.ts";
import { mountWorkspaceMilestonesTab } from "./views/workspace-milestones-view.ts";

export interface BacklogTuiShellOptions {
	core: Core;
	reopened?: boolean;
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
	card?: BoxInterface;
	options?: { autoFocus?: boolean };
	resultsBox?: { options?: { autoFocus?: boolean } };
	searchInput?: { focus(): void };
	setCommands(commands: CommandPaletteCommand[]): void;
	open(initialQuery?: string): void;
	close(): void;
	applyTheme?(theme: unknown): void;
	on(event: string, listener: (...args: unknown[]) => void): void;
	destroy(): void;
}

const TEXT_INPUT_WIDGET_TYPES = new Set(["textbox", "textarea", "textinput", "input"]);

function isTextInputFocused(screen: ScreenInterface): boolean {
	const focused = screen.focused as { type?: string; _reading?: boolean } | undefined;
	if (!focused) return false;
	if (focused._reading) return true;
	return typeof focused.type === "string" && TEXT_INPUT_WIDGET_TYPES.has(focused.type);
}

interface ProjectTaskSession {
	root: string;
	listSort: ReturnType<typeof createTaskSort>;
	core: Core;
	tasks: Task[];
	statuses: string[];
	readinessTasks?: Task[];
	configuredLabels: string[];
	milestoneEntities: Milestone[];
	archivedMilestones: Milestone[];
	availableMilestoneTitles: string[];
	startupWarning?: string;
	selectedTask?: Task;
	filters: UnifiedViewFilters;
	boardUpdater: ((nextTasks: Task[], nextStatuses: string[]) => void) | null;
	taskListUpdater:
		| ((
				nextTasks: Task[],
				nextStatuses: string[],
				nextLabels: string[],
				nextSelectedTask?: Task,
				readinessTasks?: Task[],
		  ) => void)
		| null;
	dispose(): void;
}

interface TabMountParams {
	selectedTaskId?: string;
	selectedDraftId?: string;
	selectedDocId?: string;
	selectedDecisionId?: string;
	readyFilter?: boolean;
	startWithDetailFocus?: boolean;
	startWithSearchFocus?: boolean;
}

// The tabs that can show a whole workspace. Every other tab shows one project, so at a workspace
// scope with no project open the shell asks which project to open (see needsProjectChoice).
const WORKSPACE_SCOPE_TABS: ReadonlySet<TuiTabId> = new Set(["overview", "kanban", "milestones", "statistics"]);

const THEME_MODES: ReadonlyArray<{ mode: TuiColorMode; label: string }> = [
	{ mode: "auto", label: "Auto (Terminal Polarity)" },
	{ mode: "dark", label: "Dark (Backlog Teal #00C0C9)" },
	{ mode: "light", label: "Light (Backlog Teal #008A93)" },
	{ mode: "ansi", label: "ANSI 16-Color" },
	{ mode: "none", label: "Monochrome (No Color)" },
];

const SHELL_SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

async function mountStatisticsWithLoader(
	ctx: ShellTabContext,
	options: { initialSnapshot?: StatisticsSnapshot; initialWindowDays?: number | null },
): Promise<MountedTabController> {
	if (options.initialSnapshot) {
		return mountStatisticsTab(ctx, options);
	}

	const theme = getTuiTheme();
	let cancelled = false;
	let frameIdx = 0;
	let progressMessage =
		ctx.workspaceRoot && !ctx.activeProjectId ? "Loading workspace statistics..." : "Loading project statistics...";
	let innerController: MountedTabController | null = null;

	const renderContent = () => {
		const curTheme = getTuiTheme();
		const glyph = tuiFg(SHELL_SPINNER_FRAMES[frameIdx % SHELL_SPINNER_FRAMES.length] ?? "⠋", curTheme.accentText, {
			bold: true,
		});
		return `\n  ${glyph} ${progressMessage}`;
	};

	let loadingBox: BoxInterface | null = box({
		parent: ctx.viewport,
		top: 1,
		left: 2,
		right: 2,
		height: 5,
		border: ROUNDED_BORDER,
		tags: true,
		label: " Statistics ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
		content: renderContent(),
	}) as BoxInterface;

	let spinnerTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
		if (cancelled || !loadingBox) return;
		frameIdx += 1;
		loadingBox.setContent(renderContent());
		ctx.screen.render();
	}, 90);

	const clearLoadingUi = () => {
		if (spinnerTimer) {
			clearInterval(spinnerTimer);
			spinnerTimer = null;
		}
		loadingBox?.destroy();
		loadingBox = null;
	};

	const onProgress = (msg: string) => {
		progressMessage = msg;
		if (loadingBox && !cancelled) {
			loadingBox.setContent(renderContent());
			ctx.screen.render();
		}
	};

	void (async () => {
		try {
			const loaded =
				ctx.workspaceRoot && !ctx.activeProjectId
					? await readWorkspaceStatisticsInput(ctx.workspaceRoot, { progressCallback: onProgress })
					: {
							kind: "project" as const,
							input: await readProjectStatisticsInput(ctx.core, {
								includeCrossBranch: true,
								progressCallback: onProgress,
							}),
						};
			if (cancelled) return;
			const snapshot = computeStatisticsFromLoadedInput(loaded, options.initialWindowDays ?? null);
			clearLoadingUi();
			const mounted = await mountStatisticsTab(ctx, {
				initialSnapshot: snapshot,
				initialWindowDays: options.initialWindowDays,
			});
			if (cancelled) {
				mounted.destroy();
				return;
			}
			innerController = mounted;
			if (!ctx.isOverlayOpen?.()) innerController.focus();
			ctx.screen.render();
		} catch (error) {
			if (cancelled || !loadingBox) return;
			if (spinnerTimer) {
				clearInterval(spinnerTimer);
				spinnerTimer = null;
			}
			const curTheme = getTuiTheme();
			const msg = error instanceof Error ? error.message : String(error);
			loadingBox.setContent(`\n  ${tuiFg("Failed to load statistics:", curTheme.danger, { bold: true })} ${msg}`);
			ctx.screen.render();
		}
	})();

	return {
		isModalActive: () => Boolean(innerController?.isModalActive()),
		focus: () => innerController?.focus(),
		onResize: () => innerController?.onResize?.(),
		destroy: () => {
			cancelled = true;
			clearLoadingUi();
			innerController?.destroy();
			innerController = null;
		},
	};
}

async function computeShellBadges(
	core: Core,
	workspaceRoot: string | undefined,
	activeProjectId: string | undefined,
): Promise<TopNavBadges> {
	try {
		if (workspaceRoot && !activeProjectId) {
			const vm = await loadWorkspaceOverviewViewModel(workspaceRoot);
			const waiting = vm.waitingCount;
			return waiting > 0 ? { overview: waiting } : {};
		}
		const [tasks, drafts, decisions] = await Promise.all([
			core.queryTasks(),
			core.filesystem.listDrafts(),
			core.listDecisions(),
		]);
		const openQuestions = tasks.filter(needsFeedback).length;
		const proposedDecisions = decisions.filter(
			(d) => !d.archived && d.status.trim().toLowerCase() === "proposed",
		).length;
		const waitingCount = countWaiting(openQuestions, proposedDecisions, drafts.length);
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
	milestoneMode: boolean;
	onMilestoneModeChange: (isOn: boolean) => void;
	isOverlayOpen: () => boolean;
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
			isOverlayOpen: args.isOverlayOpen,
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
			sort: session.listSort.field,
			types: cfg?.types,
			onFilterChange: (next) => {
				session.filters = mergeUnifiedViewFilters(session.filters, {
					...next,
					statusFilter: session.filters.statusFilter,
				});
			},
			milestoneMode: args.milestoneMode,
			onMilestoneModeChange: args.onMilestoneModeChange,
			milestoneEntities: session.milestoneEntities,
			archivedMilestones: session.archivedMilestones,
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
	projectBadge?: string;
	switcher?: { currentId: string; loadChoices: () => Promise<FilterPopupChoice[]> };
	isOverlayOpen: () => boolean;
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
			isOverlayOpen: args.isOverlayOpen,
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
			readyFilter: params.readyFilter ?? args.readyFilter,
			needsFeedbackFilter: session.filters.needsFeedback,
			readinessTasks: session.readinessTasks,
			limit: session.filters.limit,
			listSort: session.listSort,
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

function showReopenedNotice(screen: ScreenInterface, label: string): void {
	const theme = getTuiTheme();
	const notice = box({
		parent: screen,
		content: ` Reopened ${label} `,
		bottom: 2,
		left: "center",
		width: "shrink",
		height: 3,
		border: ROUNDED_BORDER,
		style: { fg: theme.success, border: { fg: theme.success }, bold: true },
	}) as BoxInterface;
	screen.render();
	// Terminals have no opacity. Step through the theme's dimmer colors.
	const fade = (color: string) => {
		notice.style.bold = false;
		notice.style.fg = color;
		notice.style.border = { fg: color };
		screen.render();
	};
	const timers = [
		setTimeout(() => fade(theme.muted), 2000),
		setTimeout(() => fade(theme.borderMuted), 2300),
		setTimeout(() => {
			notice.destroy();
			screen.render();
		}, 2600),
	];
	screen.on("destroy", () => timers.forEach(clearTimeout));
}

export async function runBacklogTuiShell(options: BacklogTuiShellOptions): Promise<void> {
	const ownsScreen = !options.screen;
	const releaseInput = ownsScreen ? keepTuiInputAlive() : () => {};

	const workspaceRoot = options.workspaceRoot ?? process.env.BACKLOG_SUPERPROJECT_ROOT;
	// Drilling into a project changes navigation. Shared record IDs still belong to the launch workspace.
	let currentScopeRoot = workspaceRoot;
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
	// Not in the task session, which ends when a milestone or a setting changes.
	let milestoneMode = options.milestoneMode ?? false;
	const closeProject = () => {
		taskSession?.dispose();
		taskSession = null;
		activeCore.disposeSearchService();
		activeCore.disposeContentStore();
	};
	const selectProject = (root: string) => {
		closeProject();
		activeCore = new Core(root, { workspaceRoot });
	};

	/** The root of the workspace while the workspace itself is open, or undefined while one project is open. */
	const getOpenWorkspaceRoot = (): string | undefined => (activeProjectId ? undefined : currentScopeRoot);

	const resolveProjectLabel = async (): Promise<string> => {
		const workspace = getOpenWorkspaceRoot();
		if (workspace) {
			const cfg = await new Core(workspace).filesystem.loadConfig();
			return cfg?.projectName || "Workspace";
		}
		if (projectBadge) return projectBadge;
		const cfg = await activeCore.filesystem.loadConfig();
		return cfg?.projectName || activeProjectId || "Backlog";
	};

	// The one rule for opening a tab while the workspace itself is open. Like the CLI and the browser, the
	// shell never guesses a project: a tab that shows one project first asks which one (chooseWorkspaceProject).
	// Number keys, Tab, clicks and the command palette reach this through switchToTab; drill-downs from
	// other tabs, such as workspace Statistics, through handleNavigate.
	const needsProjectChoice = (tab: TuiTabId): boolean =>
		Boolean(getOpenWorkspaceRoot()) && !WORKSPACE_SCOPE_TABS.has(tab);

	const switchWorkspaceSubproject = async (chosenId: string): Promise<TuiTabId> => {
		if (!currentScopeRoot) return activeTab;
		if (chosenId === "__projects__" || chosenId === "__overview__") {
			activeProjectId = undefined;
			projectBadge = undefined;
			selectProject(currentScopeRoot);
			return "overview";
		}
		const entries = await readWorkspaceProjects(currentScopeRoot);
		const entry = entries.find((item) => item.id === chosenId);
		const targetPath = chosenId === "." ? currentScopeRoot : entry?.path;
		if (!targetPath) return "overview";
		activeProjectId = chosenId;
		selectProject(targetPath);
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

		const store = await activeCore.openLiveSession();
		const loader = useInitial ? options.tasksLoader : undefined;
		const loaded = await loadTasksForUnifiedView(activeCore, {
			tasks: useInitial && !loader ? options.tasks : undefined,
			tasksLoader: loader,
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
			listSort: createTaskSort(root, "list", useInitial ? options.filter?.sort : undefined),
			core: activeCore,
			tasks: baseTasks,
			statuses: loaded.statuses ?? cfg?.statuses ?? ["To Do", "In Progress", "Done"],
			readinessTasks: loaded.readinessTasks,
			configuredLabels: cfg?.labels ?? [],
			milestoneEntities,
			archivedMilestones,
			availableMilestoneTitles: milestoneModel.availableMilestoneTitles,
			startupWarning,
			selectedTask: useInitial ? options.selectedTask : baseTasks[0],
			filters: createUnifiedViewFilters(useInitial ? options.filter : undefined),
			boardUpdater: null,
			taskListUpdater: null,
			dispose: () => {},
		};

		const renderable = () => session.tasks.filter((t) => t.id && t.id.trim() !== "" && hasAnyPrefix(t.id));
		const redraw = () => {
			const tasks = renderable();
			session.boardUpdater?.(tasks, session.statuses);
			session.taskListUpdater?.(
				tasks,
				session.statuses,
				session.configuredLabels,
				session.selectedTask,
				session.readinessTasks,
			);
		};
		const callbacks = createUnifiedTaskUpdateCallbacks(
			() => ({ tasks: session.tasks, selectedTask: session.selectedTask }),
			(next) => {
				session.tasks = next.tasks;
				session.selectedTask = next.selectedTask;
				redraw();
			},
		);
		callbacks.onConfigChanged = (config) => {
			session.statuses = config.statuses;
			session.configuredLabels = config.labels ?? [];
			redraw();
		};
		const reload = loader
			? async () => {
					const result = await loader(() => {});
					session.readinessTasks = result.readinessTasks;
					return result.tasks;
				}
			: undefined;
		session.dispose = watchTasks(store, callbacks, baseTasks, reload).stop;
		taskSession = session;
		return session;
	};

	// The screen does not exist yet, so there is nothing to ask on: start on the workspace Overview instead.
	if (needsProjectChoice(activeTab)) activeTab = "overview";
	// Read the tasks of the open project before the screen appears. The Kanban of a workspace reads its tasks itself.
	if (!getOpenWorkspaceRoot() && (activeTab === "kanban" || activeTab === "tasks")) await ensureTaskSession();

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
		const isOverlayOpen = () => shellClosed || shellModalOpen || paletteOpen;
		const isNavigationBlocked = () =>
			isOverlayOpen() || Boolean(activeController?.isModalActive()) || isTextInputFocused(screen);

		const topNav = new TopNav({
			parent: screen,
			activeTab,
			projectLabel: initialLabel,
			hasProjectSwitcher: hasWorkspaceSwitcher(),
			isInteractionBlocked: () => shellClosed || shellModalOpen || Boolean(activeController?.isModalActive()),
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
		if (palette.options) palette.options.autoFocus = false;
		if (palette.resultsBox?.options) palette.resultsBox.options.autoFocus = false;

		if (palette.card) {
			const paletteCloseBadge = box({
				parent: palette.card,
				content: " [Esc]Close ",
				top: -1,
				right: 1,
				width: 12,
				height: 1,
				mouse: true,
				style: { inverse: true, bold: true },
			}) as BoxInterface;
			paletteCloseBadge.on("click", () => {
				palette.close();
			});
		}

		palette.on("open", () => {
			paletteOpen = true;
			topNav.clearHover();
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
			topNav.clearHover();
			try {
				await openHelpPopup(screen, activeController?.helpContext ?? "shell");
			} finally {
				shellModalOpen = false;
				activeController?.focus();
				screen.render();
			}
		};

		const openShellSplash = async () => {
			if (shellModalOpen || paletteOpen) return;
			shellModalOpen = true;
			topNav.clearHover();
			try {
				const label = await resolveProjectLabel();
				await openSplashPopup({
					screen,
					isWorkspace: Boolean(getOpenWorkspaceRoot()),
					projectLabel: label,
					onClose: () => {
						shellModalOpen = false;
						activeController?.focus();
					},
				});
			} finally {
				if (shellModalOpen) {
					shellModalOpen = false;
					activeController?.focus();
					screen.render();
				}
			}
		};

		const loadSwitcherChoices = async (): Promise<FilterPopupChoice[]> => {
			if (currentScopeRoot) return buildSubprojectSwitcherChoices(currentScopeRoot);
			return options.superprojectSwitcher ? options.superprojectSwitcher.loadChoices() : [];
		};

		// Shows the Switch Project list. Returns the chosen ID, or null when the person closes the list
		// with Esc or picks the project that is already open. "__projects__" (Projects Home) always comes
		// back, even at the workspace, because it opens the workspace Overview tab.
		const pickProjectFromSwitcher = async (): Promise<string | null> => {
			if (!hasWorkspaceSwitcher() || shellModalOpen || paletteOpen) return null;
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
			if (chosen === "__projects__" || (chosen && chosen !== selectedValue)) return chosen;
			activeController?.focus();
			screen.render();
			return null;
		};

		const openProjectSwitcherModal = async () => {
			const chosen = await pickProjectFromSwitcher();
			if (chosen) await switchToTab(await switchWorkspaceSubproject(chosen), {}, true);
		};

		// Asks with the Switch Project list which project to open and opens it, leaving the tab to the
		// caller. Returns false when no project was chosen: Esc keeps the current tab, and Projects Home
		// opens the workspace Overview tab.
		const chooseWorkspaceProject = async (): Promise<boolean> => {
			const chosen = await pickProjectFromSwitcher();
			if (chosen === "__projects__") {
				await switchToTab("overview", {}, true);
				return false;
			}
			if (!chosen) return false;
			await switchWorkspaceSubproject(chosen);
			return activeProjectId === chosen;
		};

		const openPalette = () => {
			if (paletteOpen) {
				palette.close();
				return;
			}
			const cmds: CommandPaletteCommand[] = TUI_TABS.map((tab, idx) => ({
				id: `tab-${tab.id}`,
				title: `Go to ${tab.label}`,
				shortcut: `[${idx + 1}]`,
				keywords: ["navigate", tab.id, tab.shortLabel.toLowerCase(), `alt+${idx + 1}`],
				action: () => void switchToTab(tab.id),
			}));

			if (hasWorkspaceSwitcher()) {
				cmds.push({
					id: "switch-project",
					title: "Workspace: Switch Project...",
					shortcut: "[R]",
					keywords: ["workspace", "repo", "subproject"],
					action: () => void openProjectSwitcherModal(),
				});
				if (currentScopeRoot && activeProjectId) {
					cmds.push({
						id: "workspace-home",
						title: "Workspace: Projects Home",
						keywords: ["workspace", "overview", "root", "portfolio"],
						action: () => void switchWorkspaceSubproject("__projects__").then((t) => switchToTab(t, {}, true)),
					});
				}
			}

			cmds.push({
				id: "theme-cycle",
				title: "Theme: Cycle Color Mode",
				keywords: ["theme", "color", "accent", "dark", "light"],
				action: () => {
					cycleTuiColorMode();
					refreshTheme();
					void switchToTab(activeTab, {}, true);
				},
			});
			for (const entry of THEME_MODES) {
				cmds.push({
					id: `theme-${entry.mode}`,
					title: `Theme: ${entry.label}`,
					keywords: ["theme", "color", entry.mode],
					action: () => {
						setTuiColorMode(entry.mode);
						refreshTheme();
						void switchToTab(activeTab, {}, true);
					},
				});
			}

			cmds.push(
				{
					id: "intro-splash",
					title: "Intro: Backlog.md Splash & CLI Guides",
					shortcut: "[0]",
					keywords: ["intro", "splash", "instructions", "guides", "welcome", "cli"],
					action: () => void openShellSplash(),
				},
				{
					id: "help",
					title: "Help: Keyboard & Mouse Shortcuts",
					shortcut: "[?]",
					keywords: ["help", "keys", "mouse"],
					action: () => void openShellHelp(),
				},
				{
					id: "quit",
					title: "Quit Backlog TUI",
					shortcut: "[q]",
					keywords: ["session", "exit", "close"],
					action: () => quitShell(),
				},
			);

			paletteOpen = true;
			topNav.clearHover();
			palette.setCommands(cmds);
			palette.open();
			palette.searchInput?.focus();
			screen.render();
			setImmediate(() => {
				if (paletteOpen && !shellClosed) {
					palette.searchInput?.focus();
					screen.render();
				}
			});
		};

		const handleNavigate = (req: ShellNavigateRequest) => {
			if (shellClosed) return;
			if (req.tab === "workspace-domain") {
				if (currentScopeRoot) scopeStack.push(currentScopeRoot);
				currentScopeRoot = req.root;
				activeProjectId = undefined;
				projectBadge = undefined;
				selectProject(req.root);
				void switchToTab("overview", {}, true);
				return;
			}
			if (req.tab === "workspace-parent") {
				const parent = scopeStack.pop();
				if (!parent) return;
				currentScopeRoot = parent;
				activeProjectId = undefined;
				projectBadge = undefined;
				selectProject(parent);
				void switchToTab("overview", {}, true);
				return;
			}
			if (req.tab === "workspace-project") {
				void (async () => {
					await switchWorkspaceSubproject(req.projectId);
					if (activeProjectId !== req.projectId) return;
					const params: TabMountParams = {};
					if (req.targetTab === "tasks" && req.selectedTask) {
						const session = await ensureTaskSession();
						session.selectedTask = req.selectedTask;
						params.selectedTaskId = req.selectedTask.id;
						params.startWithDetailFocus = true;
					} else if (req.targetTab === "drafts") {
						params.selectedDraftId = req.recordId;
					} else if (req.targetTab === "decisions") {
						params.selectedDecisionId = req.recordId;
					}
					await switchToTab(req.targetTab, params, true);
				})();
				return;
			}

			void (async () => {
				// Ask before applying task filters: they belong to the chosen project's task session.
				if (needsProjectChoice(req.tab) && !(await chooseWorkspaceProject())) return;
				const hasTaskFilterMutation =
					Boolean(req.resetFilters) ||
					req.milestoneFilter !== undefined ||
					req.needsFeedback !== undefined ||
					req.statusFilter !== undefined ||
					req.priorityFilter !== undefined ||
					req.labelFilter !== undefined ||
					req.searchQuery !== undefined ||
					Boolean(req.selectedTaskId);
				if (hasTaskFilterMutation) {
					const session = await ensureTaskSession();
					if (req.resetFilters) {
						session.filters = createUnifiedViewFilters(undefined);
					}
					if (req.milestoneFilter !== undefined) session.filters.milestoneFilter = req.milestoneFilter;
					if (req.needsFeedback !== undefined) session.filters.needsFeedback = req.needsFeedback;
					if (req.statusFilter !== undefined) session.filters.statusFilter = req.statusFilter;
					if (req.priorityFilter !== undefined) session.filters.priorityFilter = req.priorityFilter;
					if (req.labelFilter !== undefined) session.filters.labelFilter = req.labelFilter;
					if (req.searchQuery !== undefined) session.filters.searchQuery = req.searchQuery;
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
						readyFilter: req.ready,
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
			isOverlayOpen,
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
			onOpenProjectSwitcher: () => void openProjectSwitcherModal(),
			onOpenSplash: () => void openShellSplash(),
			onQuit: quitShell,
		});

		const mountTab = async (tab: TuiTabId, params: TabMountParams): Promise<MountedTabController> => {
			if (tab === "docs" || tab === "decisions") await activeCore.openLiveSession();
			const ctx = buildTabContext();
			const switcher = hasWorkspaceSwitcher()
				? { currentId: activeProjectId ?? "__projects__", loadChoices: loadSwitcherChoices }
				: undefined;
			const onSwitchSubproject = (chosen: string) => {
				void switchWorkspaceSubproject(chosen).then((t) => switchToTab(t, {}, true));
			};
			const factories: Record<TuiTabId, () => Promise<MountedTabController>> = {
				overview: () => mountOverviewTab(ctx),
				kanban: async () => {
					const lanes = {
						milestoneMode,
						onMilestoneModeChange: (isOn: boolean) => {
							milestoneMode = isOn;
						},
					};
					const workspace = getOpenWorkspaceRoot();
					if (workspace) return mountWorkspaceBoardTab(ctx, workspace, lanes);
					return mountEmbeddedKanban({
						session: await ensureTaskSession(),
						core: activeCore,
						screen,
						viewport,
						params,
						projectBadge,
						switcher,
						...lanes,
						isOverlayOpen,
						onSwitchSubproject,
						onOpenStats: () => switchToTab("statistics"),
						onRefreshBadges: () => void refreshBadges(),
						onQuit: quitShell,
					});
				},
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
						projectBadge,
						switcher,
						isOverlayOpen,
						onSwitchSubproject,
						onQuit: quitShell,
					}),
				milestones: async () => {
					const workspace = getOpenWorkspaceRoot();
					return workspace ? mountWorkspaceMilestonesTab(ctx, workspace) : mountMilestonesTab(ctx);
				},
				drafts: () => mountDraftsTab(ctx, { initialDraftId: params.selectedDraftId }),
				docs: () => mountDocsTab(ctx, { initialDocId: params.selectedDocId }),
				decisions: () => mountDecisionsTab(ctx, { initialDecisionId: params.selectedDecisionId }),
				statistics: () => {
					const useInitialStats = !initialStatsConsumed && options.initialStatisticsSnapshot;
					initialStatsConsumed = true;
					return mountStatisticsWithLoader(ctx, {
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
			// Await only when asking: activeTab must change before the first await, so the second key of a
			// quick burst (Shift+Tab twice) moves on from the tab the first key chose.
			if (needsProjectChoice(nextTab) && !(await chooseWorkspaceProject())) return;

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

			activeTab = nextTab;
			const label = await resolveProjectLabel();
			if (shellClosed || gen !== mountGeneration) return;

			const tabTitle = TUI_TABS.find((t) => t.id === nextTab)?.label ?? "Backlog";
			const mounted = await mountTab(nextTab, params);
			if (shellClosed || gen !== mountGeneration) {
				mounted.destroy();
				return;
			}
			activeController = mounted;
			screen.title = formatTuiTitle(tabTitle, label);
			topNav.update({ activeTab: nextTab, projectLabel: label, hasProjectSwitcher: hasWorkspaceSwitcher() });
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
			const numKey = String(idx + 1);
			screen.key([numKey, `M-${numKey}`], () => {
				if (!isNavigationBlocked()) void switchToTab(spec.id);
			});
		});
		screen.key(["0", "M-0"], () => {
			if (!isNavigationBlocked()) void openShellSplash();
		});
		screen.key(["C-p"], () => {
			if (!shellClosed && !shellModalOpen && !activeController?.isModalActive()) openPalette();
		});
		screen.key(["?"], () => {
			if (!activeController?.bindsHelpAndQuit && !isNavigationBlocked()) void openShellHelp();
		});
		screen.key(["q", "C-c"], () => {
			if (!activeController?.bindsHelpAndQuit && !isNavigationBlocked()) quitShell();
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
		if (options.reopened && !shellClosed) showReopenedNotice(screen, initialLabel);
		await shellDone;
	} finally {
		closeProject();
		releaseInput();
	}
}
