/**
 * The Kanban of a workspace: one board with the tasks of all its projects. The board only reads. A task is changed in
 * its own project, which Enter or a click opens. The Kanban of one project is board.ts.
 *
 * This file reads the workspace, filters its tasks and binds the keys. workspace-board-cards.ts puts the tasks into
 * status columns. They are drawn by workspace-board-columns.ts, or with milestone lanes by components/board-lanes.ts.
 */

import blessed, { box } from "neo-neo-bblessed";
import { listMilestones } from "../../core/milestone-progress.ts";
import { collectSuperprojectTasks, openWorkspaceProjects } from "../../core/superproject-queries.ts";
import {
	type BoardMilestone,
	buildWorkspaceMilestoneLanes,
	countsTask,
	groupByMilestoneLane,
	hasNoMilestone,
	toBoardMilestone,
} from "../../core/workspace-milestone-lanes.ts";
import { watchTerminalWorkspace } from "../../core/workspace-watch.ts";
import { readWorkspaceProjects } from "../../file-system/workspace.ts";
import { NO_MILESTONE_FILTER_VALUE } from "../../utils/milestone-filter.ts";
import { projectReference } from "../../utils/record-reference.ts";
import { needsFeedback } from "../../utils/task-questions.ts";
import { applyTaskFilters } from "../../utils/task-search.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { ActionBar } from "../components/action-bar.ts";
import type { ShownColumns } from "../components/board-column.ts";
import { type BoardView, createLaneBoard, type LaneBoardContent } from "../components/board-lanes.ts";
import { createFilterHeader } from "../components/filter-header.ts";
import { openMilestoneFilterPopup } from "../components/filter-popup.ts";
import type { BoundaryNavigationKey } from "../components/generic-list.ts";
import { formatShellKeyHints, formatWaitingHint } from "../footer-content.ts";
import { nameMilestoneProject, type ProjectNames } from "../milestone-title.ts";
import { createTaskSort } from "../task-sort.ts";
import {
	type PendingSearchWrap,
	resolveListBoundaryNavigation,
	resolveSearchExitTargetIndex,
} from "../task-viewer-with-search.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { BoxInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";
import {
	type BoardProject,
	buildColumns,
	CARD_HEIGHT,
	type Card,
	type CardColumn,
	cardId,
	createCardFormatter,
	MIN_COLUMN_WIDTH,
	projectHeadingGroups,
	toBoardProjects,
} from "./workspace-board-cards.ts";
import { createCardColumnsView } from "./workspace-board-columns.ts";

/** A milestone that the filter offers and that has a lane. */
interface ListedMilestone extends BoardMilestone {
	/** The project to name after the title. A milestone of the open workspace itself needs none. */
	project?: ProjectNames;
}

/** The columns or the lanes of this board. */
interface WorkspaceBoardView extends BoardView<Card> {
	getShownColumns(): ShownColumns;
}

/** Reads the tasks and the milestones of all projects. */
async function readWorkspace(root: string): Promise<{ projects: BoardProject[]; milestones: ListedMilestone[] }> {
	// A printed warning would be written over the board, so a project that cannot be read is only left out.
	const unreadable = "skip";
	const openProjects = await openWorkspaceProjects(root, unreadable);
	const [taskRows, milestoneRows, workspaceProjects] = await Promise.all([
		collectSuperprojectTasks({ root }, {}, { unreadable, openProjects }),
		listMilestones({ workspace: { root }, ownRecordsOnly: false, unreadable }, openProjects),
		readWorkspaceProjects(root),
	]);
	const milestones = milestoneRows.map((row): ListedMilestone => {
		if (row.treePath === ".") return toBoardMilestone(row, row.id);
		const reference = projectReference(row.treePath, row.id);
		return { ...toBoardMilestone(row, reference), project: nameMilestoneProject(row, workspaceProjects) };
	});
	return { projects: toBoardProjects(taskRows), milestones };
}

export function mountWorkspaceBoardTab(
	ctx: ShellTabContext,
	workspaceRoot: string,
	options: { milestoneMode: boolean; onMilestoneModeChange: (isOn: boolean) => void },
): MountedTabController {
	const theme = getTuiTheme();

	let projects: BoardProject[] = [];
	let milestones: ListedMilestone[] = [];
	const findMilestone = (reference: string) => milestones.find((milestone) => milestone.reference === reference);
	let columns: CardColumn[] = [];
	/** `milestone` is a reference, NO_MILESTONE_FILTER_VALUE, or "" for all milestones. */
	const filters = { query: "", needsFeedback: false, milestone: "" };
	let areLanesOn = options.milestoneMode;
	const boardSort = createTaskSort(workspaceRoot, "workspace-board");

	let isPickerOpen = false;
	const isPopupOpen = () => isPickerOpen || Boolean(ctx.isOverlayOpen?.());

	// Set when an arrow key at the end of a column moved the focus to the search. The next arrow key goes on from there.
	let pendingSearchWrap: PendingSearchWrap = null;

	const container = box({ parent: ctx.viewport, top: 0, left: 0, width: "100%", height: "100%" }) as BoxInterface;
	const filterHeader = createFilterHeader({
		parent: container,
		statuses: [],
		availableLabels: [],
		availableMilestones: [],
		visibleFilters: ["search", "milestone"],
		titleOfMilestone: (reference) => findMilestone(reference)?.title,
		onFilterChange: ({ search }) => {
			filters.query = search;
			showBoard();
		},
		onFilterPickerOpen: () => void openMilestoneFilter(),
	});
	const boardArea = box({
		parent: container,
		left: 0,
		width: "100%",
		tags: true,
		content: " Loading tasks...",
		style: { bg: "default", fg: "default" },
	}) as BoxInterface;
	const actionBar = new ActionBar({ parent: container, screen: ctx.screen, onLayoutChange: () => fitBoardArea() });

	const fitBoardArea = () => {
		boardArea.top = filterHeader.getHeight();
		boardArea.height = `100%-${filterHeader.getHeight() + actionBar.getHeight()}`;
	};

	const openCard = ({ project, task }: Card) => {
		ctx.navigate({ tab: "workspace-project", projectId: project.id, targetTab: "tasks", selectedTask: task });
	};

	// --- What the board shows ---

	/** Call it after the selection changed or the board got the keys. */
	const showSelection = () => {
		if (!filterHeader.hasFocus()) {
			pendingSearchWrap = null;
			filterHeader.setBorderColor(theme.borderMuted);
		}
		showFooter();
		ctx.screen.render();
	};

	const viewOptions = {
		parent: boardArea,
		canUseMouse: () => !isPopupOpen(),
		onSelect: showSelection,
		onCardClick: openCard,
	};
	const columnsView = createCardColumnsView(viewOptions);
	const laneBoard = createLaneBoard({ ...viewOptions, idOf: cardId, minColumnWidth: MIN_COLUMN_WIDTH });
	const currentView = (): WorkspaceBoardView => (areLanesOn ? laneBoard : columnsView);

	const matchesMilestoneFilter = (card: Card): boolean => {
		if (!filters.milestone) return true;
		if (filters.milestone === NO_MILESTONE_FILTER_VALUE) return hasNoMilestone(milestones, card);
		const milestone = findMilestone(filters.milestone);
		return milestone !== undefined && countsTask(milestone, card);
	};

	const findMatches = (): Card[] => {
		const { query, needsFeedback } = filters;
		return projects
			.flatMap((project) => {
				const tasks = applyTaskFilters(project.tasks, { query, needsFeedback }, project.searchIndex);
				return tasks.map((task) => ({ project, task }));
			})
			.filter(matchesMilestoneFilter);
	};

	/** What the lanes show in place of the columns. */
	const getLaneContent = (matches: Card[], filterKey: string): LaneBoardContent<Card> => {
		const allCards = projects.flatMap((project) => project.tasks.map((task) => ({ project, task })));
		const isCompleted = ({ project, task }: Card) => isTerminalStatus(task.status, project.statuses);
		const matchesOfLane = groupByMilestoneLane(matches, milestones);
		return {
			lanes: buildWorkspaceMilestoneLanes(allCards, milestones, isCompleted),
			countVisible: (laneKey) => matchesOfLane.get(laneKey)?.length ?? 0,
			projectOf: (reference) => findMilestone(reference)?.project,
			columns: columns.map(({ title, completed, cards }) => {
				const cardsOfLane = groupByMilestoneLane(cards, milestones);
				return {
					title,
					completed,
					cardCount: cards.length,
					lanes: new Map([...cardsOfLane].map(([laneKey, laneCards]) => [laneKey, projectHeadingGroups(laneCards)])),
					createFormatter: (width) => createCardFormatter(cards, width),
				};
			}),
			filterKey,
			focusMilestone: filters.milestone !== "",
			cardHeight: CARD_HEIGHT,
		};
	};

	/** Shows the tasks that match. Selects the card with this ID, or keeps the selection. */
	const showBoard = (selectedId?: string) => {
		const isFiltering = filters.query.trim() !== "" || filters.needsFeedback || filters.milestone !== "";
		const filterKey = isFiltering ? JSON.stringify(filters) : "";
		const matches = findMatches();
		columns = buildColumns(projects, matches, boardSort.order);
		if (areLanesOn) {
			columnsView.clear();
			laneBoard.update(getLaneContent(matches, filterKey), selectedId);
		} else {
			columnsView.update({ columns, filterKey }, selectedId);
		}
		// Without columns, the message of the board area stands here.
		laneBoard.box.hidden = !areLanesOn || columns.length === 0;
		showSelection();
	};

	const showFooter = () => {
		const key = (keys: string, label: string) => `${tuiFg(`[${keys}]`, theme.accentText)}${label}`;
		const parts: string[] = [];
		const { first, count } = currentView().getShownColumns();
		if (count < columns.length) {
			parts.push(tuiFg(`Columns ${first + 1}-${first + count} of ${columns.length}`, theme.waiting));
		}
		if (filterHeader.isSearching()) {
			parts.push(key("↑/↓/Esc", "Back to Board"), tuiFg("(Live search)", theme.muted));
		} else if (filterHeader.hasFocus()) {
			parts.push(key("Enter/Space", "Open Picker"), key("←/→", "Prev/Next"), key("Esc", "Back"));
		} else {
			parts.push(key("Tab", "Next Tab"), key("R", "Project"), key("G", "Lanes"));
			parts.push(key("/", "Search"), key("Z", boardSort.shortcutLabel), key("I", "Filter"));
			const waitingCount = projects.flatMap((project) => project.tasks).filter(needsFeedback).length;
			const waitingHint = formatWaitingHint(waitingCount, filters.needsFeedback);
			if (waitingHint) parts.push(waitingHint);
			parts.push(key("←→/↑↓", "Nav"));
			if (currentView().getSelectedCard()) parts.push(key("Enter/Click", "Open"));
			if (areLanesOn && laneBoard.getSelectedLine()) parts.push(key("Enter", "Open/Fold"));
			parts.push(formatShellKeyHints(theme));
		}
		actionBar.setContent(` ${parts.join(" | ")}`);
	};

	// --- The filters ---

	/** A milestone that is not in the list any more cannot be chosen, so the board shows all milestones again. */
	const setMilestoneFilter = (value: string) => {
		const isListed = value === NO_MILESTONE_FILTER_VALUE || findMilestone(value) !== undefined;
		filters.milestone = isListed ? value : "";
		filterHeader.setFilters({ milestone: filters.milestone });
	};

	const openMilestoneFilter = async () => {
		if (isPopupOpen()) return;
		isPickerOpen = true;
		const activeFirst = [
			...milestones.filter((milestone) => !milestone.isCompleted),
			...milestones.filter((milestone) => milestone.isCompleted),
		];
		const choices = activeFirst.map(({ reference, title, project }) => ({
			value: reference,
			label: blessed.helpers.escape(project ? `${title} · ${project.full}` : title),
		}));
		const chosen = await openMilestoneFilterPopup(ctx.screen, choices, filters.milestone);
		isPickerOpen = false;
		if (container.detached) return;
		filterHeader.focus("milestone");
		if (chosen === null) return;
		setMilestoneFilter(chosen);
		showBoard();
	};

	filterHeader.setFocusChangeHandler((focus) => {
		if (!focus) return;
		currentView().blur();
		showFooter();
		ctx.screen.render();
	});
	filterHeader.setExitRequestHandler((direction) => {
		const { selected, total } = currentView().getStops();
		const target = resolveSearchExitTargetIndex(direction, pendingSearchWrap, total, selected);
		currentView().focus();
		if (target !== undefined) currentView().selectStop(target);
	});

	// --- The keys ---

	const keys = createScopedKeyBinder(ctx.screen, () => isPopupOpen() || filterHeader.isSearching());
	keys.bind(["/", "C-f"], () => filterHeader.focus("search"));
	keys.bind(["i", "I"], () => void openMilestoneFilter());
	keys.bind(["r", "R"], () => ctx.onOpenProjectSwitcher?.());

	// These keys act on the board, so they do nothing while the search or the milestone filter has the focus.
	const boardKeys = createScopedKeyBinder(ctx.screen, () => isPopupOpen() || filterHeader.hasFocus());

	const moveUpOrDown = (direction: "up" | "down", key: BoundaryNavigationKey) => {
		const { selected, total } = currentView().getStops();
		const navigation = resolveListBoundaryNavigation(direction, selected, total, key);
		if (navigation === "move") currentView().selectStop(selected + (direction === "up" ? -1 : 1));
		if (navigation !== "search") return;
		pendingSearchWrap = direction === "up" ? "to-last" : "to-first";
		filterHeader.focus("search");
	};

	boardKeys.bind(["left", "h"], () => currentView().selectBeside(-1));
	boardKeys.bind(["right", "l"], () => currentView().selectBeside(1));
	boardKeys.bind(["up"], () => moveUpOrDown("up", "arrow"));
	boardKeys.bind(["k"], () => moveUpOrDown("up", "vim"));
	boardKeys.bind(["down"], () => moveUpOrDown("down", "arrow"));
	boardKeys.bind(["j"], () => moveUpOrDown("down", "vim"));
	boardKeys.bind(["pageup", "C-u"], () => currentView().selectPage(-1));
	boardKeys.bind(["pagedown", "C-d"], () => currentView().selectPage(1));
	boardKeys.bind(["home"], () => currentView().selectStop(0));
	boardKeys.bind(["end"], () => {
		const view = currentView();
		view.selectStop(view.getStops().total - 1);
	});
	boardKeys.bind(["enter", "linefeed"], () => {
		if (areLanesOn && laneBoard.toggleSelectedLine()) return;
		const card = currentView().getSelectedCard();
		if (card) openCard(card);
	});
	boardKeys.bind(["u", "U"], () => {
		filters.needsFeedback = !filters.needsFeedback;
		showBoard();
	});
	boardKeys.bind(["z", "Z", "S-z"], async () => {
		isPickerOpen = true;
		const changed = await boardSort.choose(ctx.screen);
		isPickerOpen = false;
		if (container.detached) return;
		if (changed) showBoard();
		currentView().focus();
	});
	boardKeys.bind(["g", "G", "S-g"], () => {
		const card = columnsView.getSelectedCard();
		const selectedId = areLanesOn ? laneBoard.getLastSelectedCardId() : card && cardId(card);
		areLanesOn = !areLanesOn;
		options.onMilestoneModeChange(areLanesOn);
		showBoard(selectedId);
		currentView().focus();
	});

	fitBoardArea();
	currentView().focus();

	// The first load is the first refresh.
	const stopWatching = watchTerminalWorkspace(
		workspaceRoot,
		async () => {
			const workspace = await readWorkspace(workspaceRoot);
			if (container.detached) return;
			({ projects, milestones } = workspace);
			boardArea.setContent(projects.length === 0 ? " No tasks in this workspace yet" : "");
			setMilestoneFilter(filters.milestone);
			showBoard();
		},
		(message) => {
			const text = ` ${tuiFg(blessed.helpers.escape(message), theme.danger)}`;
			if (columns.length === 0) boardArea.setContent(text);
			actionBar.showNotice(text);
		},
	);

	return {
		helpContext: "workspace-board",
		isModalActive: () => isPickerOpen || filterHeader.isSearching(),
		focus: () => currentView().focus(),
		onResize: () => {
			filterHeader.rebuild();
			actionBar.refresh();
			fitBoardArea();
			// The columns on the screen still have the old width.
			columnsView.clear();
			showBoard();
		},
		destroy: () => {
			stopWatching();
			keys.unbindAll();
			boardKeys.unbindAll();
			actionBar.destroy();
			filterHeader.destroy();
			container.destroy();
		},
	};
}
