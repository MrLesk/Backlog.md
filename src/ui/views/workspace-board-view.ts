/**
 * The Kanban of a workspace: one board with the tasks of all its projects. The board only reads. A task is changed in
 * its own project, which Enter or a click opens. The Kanban of one project is board.ts.
 */

import blessed, { box } from "neo-neo-bblessed";
import { collectSuperprojectTasks, type ScopedTask } from "../../core/superproject-queries.ts";
import { mergeWorkspaceBoardColumns } from "../../core/workspace-board.ts";
import { watchTerminalWorkspace } from "../../core/workspace-watch.ts";
import type { Task } from "../../types/index.ts";
import {
	applyTaskFilters,
	createTaskSearchIndex,
	type TaskFilterOptions,
	type TaskSearchIndex,
} from "../../utils/task-search.ts";
import { createTaskHierarchy, type TaskHierarchy } from "../../utils/task-subtasks.ts";
import { ActionBar } from "../components/action-bar.ts";
import { type BoardColumn, createBoardColumn, orderColumnTasks } from "../components/board-column.ts";
import { createFilterHeader } from "../components/filter-header.ts";
import type { BoundaryNavigationKey } from "../components/generic-list.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { clipTitle, createTaskRowFormatter } from "../task-row.ts";
import {
	type PendingSearchWrap,
	resolveListBoundaryNavigation,
	resolveSearchExitTargetIndex,
} from "../task-viewer-with-search.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { BoxInterface, ElementInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

/** Below this width most titles are cut. When not all columns fit, the board shows as many as do. */
const MIN_COLUMN_WIDTH = 24;

/** The columns are narrow, so the title of a task gets two lines. A project name takes the same height. */
const ROW_HEIGHT = 2;

/** A project that has tasks. Its statuses and task IDs only have a meaning inside this project. */
interface BoardProject {
	/** The key that opens the project from the workspace. */
	id: string;
	name: string;
	statuses: string[];
	dateFormat?: string;
	tasks: Task[];
	hierarchy: TaskHierarchy;
	searchIndex: TaskSearchIndex;
}

/** A task on the board. */
interface Card {
	project: BoardProject;
	task: Task;
}

/** What one column shows. */
interface ColumnContent {
	title: string;
	completed: boolean;
	/** From top to bottom. The cards of one project stand together, below its name. */
	cards: Card[];
}

/** The rows of a column: the name of each project and below it the cards of that project. */
interface ColumnRows {
	/** The text of every row. */
	texts: string[];
	/** The rows that are project names. */
	headingRows: Set<number>;
	/** The row of every card, in the order of the cards. */
	cardRows: number[];
}

/** A column on the screen. */
interface ShownColumn {
	column: BoardColumn;
	cardRows: number[];
}

function groupByProject(rows: ScopedTask[]): BoardProject[] {
	const projects: BoardProject[] = [];
	for (const [id, projectRows] of Map.groupBy(rows, (row) => row.subproject)) {
		const [first] = projectRows;
		if (!first) continue;
		const tasks = projectRows.map((row) => row.task);
		projects.push({
			id,
			name: first.projectName,
			statuses: first.statuses,
			dateFormat: first.dateFormat,
			tasks,
			hierarchy: createTaskHierarchy(tasks),
			searchIndex: createTaskSearchIndex(tasks),
		});
	}
	return projects;
}

/** The columns come from all tasks and the cards from the tasks that match, so a search never changes the columns. */
function buildColumns(projects: BoardProject[], filters: TaskFilterOptions): ColumnContent[] {
	const { titles, columnOf } = mergeWorkspaceBoardColumns(projects.map((project) => project.statuses));
	const matches = projects.map((project) => applyTaskFilters(project.tasks, filters, project.searchIndex));
	return titles.map((title, column) => {
		const completed = column === titles.length - 1;
		const cards = projects.flatMap((project, index): Card[] => {
			const tasks = (matches[index] ?? []).filter((task) => columnOf(task.status, project.statuses) === column);
			return orderColumnTasks(tasks, completed).map((task) => ({ project, task }));
		});
		return { title, completed, cards };
	});
}

/** The one place that decides which row a card has. Clicks, the wheel and the selection use its `cardRows`. */
function formatRows(cards: Card[], width: number): ColumnRows {
	const theme = getTuiTheme();
	const texts: string[] = [];
	const headingRows = new Set<number>();
	const cardRows: number[] = [];
	for (const [project, projectCards] of Map.groupBy(cards, (card) => card.project)) {
		const name = clipTitle(project.name, width);
		const line = "─".repeat(Math.max(0, width - blessed.unicode.stringDisplayWidth(name) - 1));
		headingRows.add(texts.length);
		texts.push(
			`\n${tuiFg(blessed.helpers.escape(name), theme.accentText, { bold: true })} ${tuiFg(line, theme.borderMuted)}`,
		);

		const tasks = projectCards.map((card) => card.task);
		const formatTask = createTaskRowFormatter(tasks, {
			view: "board",
			width,
			cardHeight: ROW_HEIGHT,
			hierarchy: project.hierarchy,
			statuses: project.statuses,
			dateFormat: project.dateFormat,
		});
		for (const card of projectCards) {
			cardRows[cards.indexOf(card)] = texts.length;
			texts.push(formatTask(card.task));
		}
	}
	return { texts, headingRows, cardRows };
}

/** The place of a card in new columns, after its task moved or other tasks came and went. */
function findCard(columns: ColumnContent[], { project, task }: Card): { column: number; card: number } | undefined {
	for (const [column, { cards }] of columns.entries()) {
		// Two projects can use the same task ID.
		const card = cards.findIndex((other) => other.project.id === project.id && other.task.id === task.id);
		if (card !== -1) return { column, card };
	}
	return undefined;
}

/** The column with tasks that is closest to a column, or that column itself when no column has tasks. */
function closestColumnWithCards(columns: ColumnContent[], from: number): number {
	const candidates = [...columns.keys()].filter((column) => columns[column]?.cards.length);
	return candidates.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] ?? from;
}

export function mountWorkspaceBoardTab(ctx: ShellTabContext, workspaceRoot: string): MountedTabController {
	const theme = getTuiTheme();
	const isOverlayOpen = () => Boolean(ctx.isOverlayOpen?.());

	let projects: BoardProject[] = [];
	let columns: ColumnContent[] = [];
	const filters = { query: "", needsFeedback: false };

	// The selection is a column and a place in its cards, so a project name can never be selected.
	let selectedColumn = 0;
	let selectedCard = 0;
	const getSelectedCard = () => columns[selectedColumn]?.cards[selectedCard];

	// The columns on the screen: `shown[0]` is `columns[firstShown]`.
	let firstShown = 0;
	let shown: ShownColumn[] = [];

	// Set when an arrow key at the end of a column moved the focus to the search. The next arrow key goes on from there.
	let pendingSearchWrap: PendingSearchWrap = null;

	const container = box({ parent: ctx.viewport, top: 0, left: 0, width: "100%", height: "100%" }) as BoxInterface;
	const filterHeader = createFilterHeader({
		parent: container,
		statuses: [],
		availableLabels: [],
		availableMilestones: [],
		visibleFilters: ["search"],
		onFilterChange: ({ search }) => {
			filters.query = search;
			showMatches();
		},
		onFilterPickerOpen: () => {},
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

	const focusBoard = () => {
		pendingSearchWrap = null;
		boardArea.focus();
		filterHeader.setBorderColor(theme.borderMuted);
	};

	const openCard = ({ project, task }: Card) => {
		ctx.navigate({ tab: "workspace-project", projectId: project.id, targetTab: "tasks", selectedTask: task });
	};

	const setSelection = (column: number, card: number) => {
		selectedColumn = Math.max(0, Math.min(column, columns.length - 1));
		selectedCard = Math.max(0, Math.min(card, (columns[selectedColumn]?.cards.length ?? 0) - 1));
	};

	const select = (column: number, card: number) => {
		setSelection(column, card);
		if (selectedColumn < firstShown || selectedColumn >= firstShown + shown.length) drawColumns();
		showSelection();
	};

	/** Builds the columns again and selects the same task in them. Returns false when that task is not there any more. */
	const rebuildColumns = (): boolean => {
		const card = getSelectedCard();
		columns = buildColumns(projects, filters);
		const found = card && findCard(columns, card);
		if (found) setSelection(found.column, found.card);
		return Boolean(found);
	};

	/** Shows the tasks after they changed. Every column stays scrolled where it was. */
	const showTasks = (rows: ScopedTask[]) => {
		const wasInEmptyColumn = columns.length > 0 && !getSelectedCard();
		projects = groupByProject(rows);
		// When the selected task is gone, the one that takes its place is selected.
		if (!rebuildColumns()) {
			setSelection(wasInEmptyColumn ? selectedColumn : closestColumnWithCards(columns, selectedColumn), selectedCard);
		}
		boardArea.setContent(columns.length === 0 ? " No tasks in this workspace yet" : "");
		drawColumns();
		showSelection();
	};

	/** Shows the tasks that match after the filters changed. Every column starts at its first match. */
	const showMatches = () => {
		if (!rebuildColumns()) setSelection(closestColumnWithCards(columns, selectedColumn), 0);
		removeColumns();
		drawColumns();
		showSelection();
	};

	/** Draws the columns that fit, among them the selected one. */
	const drawColumns = () => {
		const boardWidth = Number(boardArea.width);
		const count = Math.min(columns.length, Math.max(1, Math.floor(boardWidth / MIN_COLUMN_WIDTH)));
		// Scroll only as far as needed to show the selected column, and leave no empty space on the right.
		const first = Math.max(selectedColumn - count + 1, Math.min(firstShown, selectedColumn, columns.length - count));
		// The same columns stay in place, so a live update does not scroll them.
		if (first !== firstShown || count !== shown.length) {
			removeColumns();
			firstShown = first;
			const width = Math.floor(boardWidth / count);
			for (let place = 0; place < count; place++) {
				const left = place * width;
				const isLast = place === count - 1;
				shown.push(createColumn(first + place, left, isLast ? boardWidth - left : width));
			}
		}
		for (const [place, shownColumn] of shown.entries()) {
			const content = columns[firstShown + place];
			if (!content) continue;
			const { column } = shownColumn;
			const { texts, headingRows, cardRows } = formatRows(content.cards, Number(column.list.width));
			column.setRows(texts, headingRows);
			column.setTitle(content.title, content.cards.length, content.completed);
			shownColumn.cardRows = cardRows;
		}
	};

	const removeColumns = () => {
		for (const { column } of shown) column.box.destroy();
		shown = [];
	};

	const createColumn = (index: number, left: number, width: number): ShownColumn => {
		// The first row is the name of a project, which starts with a blank line.
		const column = createBoardColumn({ parent: boardArea, left, width, rowHeight: ROW_HEIGHT, topPadding: 0 });
		const shownColumn: ShownColumn = { column, cardRows: [] };

		column.box.on("element click", (element: ElementInterface) => {
			if (isOverlayOpen()) return;
			const clicked = shownColumn.cardRows.findIndex((row) => column.list.items[row] === element);
			focusBoard();
			select(index, clicked === -1 ? selectedCard : clicked);
			const card = columns[index]?.cards[clicked];
			if (card) openCard(card);
		});

		// The list has already moved its own selection, maybe to the name of a project. Go on to the next card.
		const listRow = () => column.list.selected ?? 0;
		column.box.on("element wheelup", () => {
			if (isOverlayOpen()) return;
			const previous = shownColumn.cardRows.findLastIndex((row) => row <= listRow());
			select(index, previous);
		});
		column.box.on("element wheeldown", () => {
			if (isOverlayOpen()) return;
			const next = shownColumn.cardRows.findIndex((row) => row >= listRow());
			select(index, next === -1 ? shownColumn.cardRows.length - 1 : next);
		});
		return shownColumn;
	};

	const showSelection = () => {
		for (const [place, { column, cardRows }] of shown.entries()) {
			const isSelected = firstShown + place === selectedColumn;
			const row = isSelected ? cardRows[selectedCard] : undefined;
			if (row !== undefined) column.list.select(row);
			column.setActive(isSelected && !filterHeader.isSearching());
		}
		showFooter();
		ctx.screen.render();
	};

	const showFooter = () => {
		const key = (keys: string, label: string) => `${tuiFg(`[${keys}]`, theme.accentText)}${label}`;
		const parts: string[] = [];
		if (shown.length < columns.length) {
			const range = `Columns ${firstShown + 1}-${firstShown + shown.length} of ${columns.length}`;
			parts.push(tuiFg(range, theme.waiting));
		}
		if (filters.needsFeedback) parts.push(tuiFg("Needs feedback", theme.waiting));
		if (filterHeader.isSearching()) {
			parts.push(key("↑/↓/Esc", "Back to Board"), tuiFg("(Live search)", theme.muted));
		} else {
			parts.push(key("Tab", "Next Tab"), key("R", "Project"), key("/", "Search"), key("U", "Needs feedback"));
			parts.push(key("←→/↑↓", "Nav"));
			if (getSelectedCard()) parts.push(key("Enter/Click", "Open"));
			parts.push(formatShellKeyHints(theme));
		}
		actionBar.setContent(` ${parts.join(" | ")}`);
	};

	filterHeader.setFocusChangeHandler((focus) => {
		if (focus) showSelection();
	});
	filterHeader.setExitRequestHandler((direction) => {
		const cardCount = columns[selectedColumn]?.cards.length ?? 0;
		const card = resolveSearchExitTargetIndex(direction, pendingSearchWrap, cardCount, selectedCard);
		focusBoard();
		select(selectedColumn, card ?? 0);
	});

	const keys = createScopedKeyBinder(ctx.screen, () => isOverlayOpen() || filterHeader.isSearching());

	const moveUpOrDown = (direction: "up" | "down", key: BoundaryNavigationKey) => {
		const cardCount = columns[selectedColumn]?.cards.length ?? 0;
		const navigation = resolveListBoundaryNavigation(direction, selectedCard, cardCount, key);
		if (navigation === "move") select(selectedColumn, selectedCard + (direction === "up" ? -1 : 1));
		if (navigation !== "search") return;
		pendingSearchWrap = direction === "up" ? "to-last" : "to-first";
		filterHeader.focus("search");
	};
	const pageSize = () => shown[selectedColumn - firstShown]?.column.pageSize() ?? 0;

	keys.bind(["left", "h"], () => select(selectedColumn - 1, selectedCard));
	keys.bind(["right", "l"], () => select(selectedColumn + 1, selectedCard));
	keys.bind(["up"], () => moveUpOrDown("up", "arrow"));
	keys.bind(["k"], () => moveUpOrDown("up", "vim"));
	keys.bind(["down"], () => moveUpOrDown("down", "arrow"));
	keys.bind(["j"], () => moveUpOrDown("down", "vim"));
	keys.bind(["pageup", "C-u"], () => select(selectedColumn, selectedCard - pageSize()));
	keys.bind(["pagedown", "C-d"], () => select(selectedColumn, selectedCard + pageSize()));
	keys.bind(["home"], () => select(selectedColumn, 0));
	keys.bind(["end"], () => select(selectedColumn, Number.POSITIVE_INFINITY));
	keys.bind(["enter", "linefeed"], () => {
		const card = getSelectedCard();
		if (card) openCard(card);
	});
	keys.bind(["/", "C-f"], () => filterHeader.focus("search"));
	keys.bind(["u", "U"], () => {
		filters.needsFeedback = !filters.needsFeedback;
		showMatches();
	});
	keys.bind(["r", "R"], () => ctx.onOpenProjectSwitcher?.());

	fitBoardArea();
	showFooter();
	focusBoard();

	// The first load is the first refresh.
	const stopWatching = watchTerminalWorkspace(
		workspaceRoot,
		async () => {
			const rows = await collectSuperprojectTasks({ root: workspaceRoot }, {}, { unreadable: "skip" });
			if (!container.detached) showTasks(rows);
		},
		(message) => {
			const text = ` ${tuiFg(blessed.helpers.escape(message), theme.danger)}`;
			if (columns.length === 0) boardArea.setContent(text);
			actionBar.showNotice(text);
		},
	);

	return {
		helpContext: "workspace-board",
		isModalActive: () => filterHeader.isSearching(),
		focus: focusBoard,
		onResize: () => {
			filterHeader.rebuild();
			actionBar.refresh();
			fitBoardArea();
			removeColumns();
			drawColumns();
			showSelection();
		},
		destroy: () => {
			stopWatching();
			keys.unbindAll();
			actionBar.destroy();
			filterHeader.destroy();
			container.destroy();
		},
	};
}
