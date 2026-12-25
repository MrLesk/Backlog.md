/**
 * FilterHeader component with CSS flexbox-like wrap behavior.
 * Filter items flow left-to-right and wrap to new rows when they don't fit.
 */

import blessed, { box, textinput } from "neo-neo-bblessed";
import { formatLabelSummary } from "../../utils/label-filter.ts";
import { NO_MILESTONE_FILTER_LABEL, NO_MILESTONE_FILTER_VALUE } from "../../utils/milestone-filter.ts";
import { clipTitle } from "../task-row.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../theme.ts";
import type { BoxInterface, ListSelectedStyle, ScreenInterface, TextInputInterface } from "../tui.ts";

export type FilterControlId = "search" | "status" | "type" | "priority" | "labels" | "milestone";

export interface FilterState {
	search: string;
	status: string[];
	taskTypes: string[];
	priority: string;
	labels: string[];
	milestone: string;
}

export interface FilterHeaderOptions {
	parent: BoxInterface | ScreenInterface;
	statuses: string[];
	availableLabels: string[];
	availableMilestones: string[];
	projectBadge?: string;
	initialFilters?: Partial<FilterState>;
	visibleFilters?: FilterControlId[];
	/** The title of a chosen milestone. Without it, the milestone filter holds the title itself. */
	titleOfMilestone?: (value: string) => string | undefined;
	onFilterChange: (filters: FilterState) => void;
	onFilterPickerOpen: (filterId: Exclude<FilterControlId, "search">) => void;
}

interface FilterItem {
	id: FilterControlId;
	labelText: string;
	labelWidth: number;
	minWidth: number;
	flexGrow: boolean; // If true, takes remaining space in row
}

interface LayoutRow {
	items: FilterItem[];
	y: number;
	extraSpace: number;
}

interface LayoutResult {
	rows: LayoutRow[];
	height: number;
}

const ALL_FILTER_ITEMS: FilterItem[] = [
	{ id: "search", labelText: "Search:", labelWidth: 8, minWidth: 28, flexGrow: true },
	{ id: "status", labelText: "Status:", labelWidth: 8, minWidth: 22, flexGrow: false },
	{ id: "type", labelText: "Type:", labelWidth: 6, minWidth: 18, flexGrow: false },
	{ id: "priority", labelText: "Priority:", labelWidth: 10, minWidth: 20, flexGrow: false },
	{ id: "milestone", labelText: "Milestone:", labelWidth: 11, minWidth: 25, flexGrow: false },
	{ id: "labels", labelText: "Labels:", labelWidth: 8, minWidth: 18, flexGrow: false },
];

const PADDING = 1; // Left padding inside header box
const GAP = 2; // Gap between filter items

function normalizeVisibleFilters(visible: FilterControlId[] | undefined): FilterControlId[] {
	if (!visible || visible.length === 0) {
		return ALL_FILTER_ITEMS.map((item) => item.id);
	}
	const allowed = new Set(visible);
	const ordered = ALL_FILTER_ITEMS.map((item) => item.id).filter((id) => allowed.has(id));
	return ordered.length > 0 ? ordered : ALL_FILTER_ITEMS.map((item) => item.id);
}

function visibleFilterItems(ids: FilterControlId[]): FilterItem[] {
	const allowed = new Set(ids);
	return ALL_FILTER_ITEMS.filter((item) => allowed.has(item.id));
}

/**
 * Compute row layout using flex-wrap algorithm
 */
function computeLayout(items: FilterItem[], availableWidth: number): LayoutResult {
	const rows: LayoutRow[] = [];
	let currentRow: FilterItem[] = [];
	let currentRowWidth = 0;

	for (const item of items) {
		const itemWidth = item.minWidth;
		const widthWithGap = currentRow.length > 0 ? itemWidth + GAP : itemWidth;

		if (currentRowWidth + widthWithGap > availableWidth && currentRow.length > 0) {
			rows.push({ items: currentRow, y: rows.length, extraSpace: Math.max(0, availableWidth - currentRowWidth) });
			currentRow = [item];
			currentRowWidth = itemWidth;
		} else {
			currentRow.push(item);
			currentRowWidth += widthWithGap;
		}
	}

	if (currentRow.length > 0) {
		rows.push({ items: currentRow, y: rows.length, extraSpace: Math.max(0, availableWidth - currentRowWidth) });
	}

	const height = 2 + rows.length; // top border + content rows + bottom border
	return { rows, height };
}

export class FilterHeader {
	private container: BoxInterface;
	private parent: BoxInterface | ScreenInterface;
	private options: FilterHeaderOptions;
	private state: FilterState;
	private visibleFilterIds: FilterControlId[];

	// Element references for focus management and updates
	private searchInput: TextInputInterface | null = null;
	private readonly widgets = new Map<
		FilterControlId,
		{ label: BoxInterface; control: BoxInterface | TextInputInterface }
	>();

	// Focus tracking
	private currentFocus: FilterControlId | null = null;
	private onFocusChange?: (focus: FilterControlId | null) => void;
	private onExitRequest?: (direction: "up" | "down" | "escape") => void;
	private searchTimeout?: ReturnType<typeof setTimeout>;

	constructor(options: FilterHeaderOptions) {
		this.options = options;
		this.parent = options.parent;
		this.visibleFilterIds = normalizeVisibleFilters(options.visibleFilters);
		this.state = {
			search: options.initialFilters?.search ?? "",
			status: options.initialFilters?.status ?? [],
			taskTypes: options.initialFilters?.taskTypes ?? [],
			priority: options.initialFilters?.priority ?? "",
			labels: options.initialFilters?.labels ?? [],
			milestone: options.initialFilters?.milestone ?? "",
		};

		const layout = this.measureLayout();
		const theme = getTuiTheme();
		this.container = box({
			parent: this.parent,
			top: 0,
			left: 0,
			width: "100%",
			height: layout.height,
			border: ROUNDED_BORDER,
			style: { bg: "default", border: { fg: theme.borderMuted } },
			label: options.projectBadge ? `\u00A0${options.projectBadge} · Filters\u00A0` : "\u00A0Filters\u00A0",
		}) as BoxInterface;

		for (const row of layout.rows) this.layoutRow(row);
	}

	/**
	 * Get current header height (for positioning elements below)
	 */
	getHeight(): number {
		return Number(this.container.height);
	}

	/**
	 * Get current filter state
	 */
	getFilters(): FilterState {
		return { ...this.state };
	}

	/**
	 * Update filter state externally
	 */
	setFilters(filters: Partial<FilterState>): void {
		if (filters.search !== undefined) {
			this.state.search = filters.search;
			this.searchInput?.setValue(filters.search);
		}
		if (filters.status !== undefined) {
			this.state.status = [...filters.status];
			this.updateButton("status");
		}
		if (filters.taskTypes !== undefined) {
			this.state.taskTypes = filters.taskTypes;
			this.updateButton("type");
		}
		if (filters.priority !== undefined) {
			this.state.priority = filters.priority;
			this.updateButton("priority");
		}
		if (filters.labels !== undefined) {
			this.state.labels = filters.labels;
			this.updateButton("labels");
		}
		if (filters.milestone !== undefined) {
			this.state.milestone = filters.milestone;
			this.updateButton("milestone");
		}
	}

	private measureLayout(): LayoutResult {
		const width = typeof this.parent.width === "number" ? this.parent.width : 80;
		return computeLayout(visibleFilterItems(this.visibleFilterIds), width - 2 - PADDING * 2);
	}

	rebuild(): void {
		const layout = this.measureLayout();
		this.container.height = layout.height;
		for (const row of layout.rows) this.layoutRow(row);
	}

	focus(id: FilterControlId): void {
		this.widgets.get(id)?.control.focus();
	}

	isSearching(): boolean {
		return this.searchInput !== null && this.searchInput.screen?.focused === this.searchInput;
	}

	/** Whether the search or a filter has the keys. */
	hasFocus(): boolean {
		return [...this.widgets.values()].some(({ control }) => control.screen?.focused === control);
	}

	setFocusChangeHandler(handler: (focus: FilterControlId | null) => void): void {
		this.onFocusChange = handler;
	}

	setExitRequestHandler(handler: (direction: "up" | "down" | "escape") => void): void {
		this.onExitRequest = handler;
	}

	setBorderColor(color: string): void {
		const style = this.container.style as { border?: { fg?: string } };
		style.border = { ...(style.border ?? {}), fg: color };
	}

	getContainer(): BoxInterface {
		return this.container;
	}

	getCurrentFocus(): FilterControlId | null {
		return this.currentFocus;
	}

	cycleNext(): void {
		const order = this.visibleFilterIds;
		const currentIndex = this.currentFocus ? order.indexOf(this.currentFocus) : -1;
		const nextIndex = (currentIndex + 1) % order.length;
		const nextFocus = order[nextIndex];
		if (nextFocus) {
			this.focus(nextFocus);
		}
	}

	cyclePrev(): void {
		const order = this.visibleFilterIds;
		const currentIndex = this.currentFocus ? order.indexOf(this.currentFocus) : 0;
		const prevIndex = (currentIndex - 1 + order.length) % order.length;
		const prevFocus = order[prevIndex];
		if (prevFocus) {
			this.focus(prevFocus);
		}
	}

	destroy(): void {
		clearTimeout(this.searchTimeout);
		this.widgets.clear();
		this.searchInput = null;
		this.container.destroy();
	}

	setLabels(labels: string[]): void {
		this.state.labels = labels;
		this.updateButton("labels");
		this.emitFilterChange();
	}

	private requestExit(direction: "up" | "down" | "escape"): void {
		this.onExitRequest?.(direction);
		this.onFocusChange?.(null);
	}

	private commitSearchValue(): void {
		clearTimeout(this.searchTimeout);
		const value = this.searchInput?.getValue();
		if (value !== undefined && value !== this.state.search) {
			this.state.search = value;
			this.emitFilterChange();
		}
	}

	private layoutRow(row: LayoutRow): void {
		let x = PADDING;
		for (const item of row.items) {
			const itemWidth = item.minWidth + (item.flexGrow ? row.extraSpace : 0);
			this.layoutFilterItem(item, x, row.y, itemWidth);
			x += itemWidth + GAP;
		}
	}

	private layoutFilterItem(item: FilterItem, x: number, y: number, width: number): void {
		const controlX = x + item.labelWidth;
		const controlWidth = width - item.labelWidth;
		// Moving a live input keeps its focus, cursor and pending search intact.
		const existing = this.widgets.get(item.id);
		if (existing) {
			existing.label.left = x;
			existing.label.top = y;
			existing.control.left = controlX;
			existing.control.top = y;
			existing.control.width = controlWidth;
			return;
		}

		const label = box({
			parent: this.container,
			content: item.labelText,
			top: y,
			left: x,
			width: item.labelWidth,
			height: 1,
			tags: true,
			mouse: true,
		}) as BoxInterface;
		label.on("click", () => {
			if (item.id === "search") this.focus("search");
			else this.options.onFilterPickerOpen(item.id);
		});
		const control =
			item.id === "search"
				? this.buildSearchInput(controlX, y, controlWidth)
				: this.buildPopupButton(item.id, controlX, y, controlWidth);
		this.widgets.set(item.id, { label, control });
	}

	private buildSearchInput(x: number, y: number, width: number): TextInputInterface {
		const input = textinput({
			parent: this.container,
			value: this.state.search,
			top: y,
			left: x,
			width,
			height: 1,
			border: false,
			style: { bg: "default", fg: "default" },
		}) as TextInputInterface & { cursor: number };
		this.searchInput = input;

		// Check the edge before TextInput moves its cursor, using the same grapheme count.
		const previousAtStart = () => {
			if (input.cursor === 0) this.cyclePrev();
		};
		const nextAtEnd = () => {
			if (input.cursor === blessed.unicode.segmentGraphemes(input.getValue()).length) this.cycleNext();
		};
		input.on("focus", () => {
			this.currentFocus = "search";
			this.setBorderColor(getTuiTheme().borderFocus);
			input.screen?.key("left", previousAtStart);
			input.screen?.key("right", nextAtEnd);
			this.onFocusChange?.("search");
		});
		input.on("blur", () => {
			input.screen?.unkey("left", previousAtStart);
			input.screen?.unkey("right", nextAtEnd);
			this.commitSearchValue();
		});
		input.on("change", () => {
			clearTimeout(this.searchTimeout);
			this.searchTimeout = setTimeout(() => this.commitSearchValue(), 150);
		});
		const exit = (direction: "up" | "down" | "escape") => {
			this.commitSearchValue();
			this.requestExit(direction);
		};
		input.on("submit", () => exit("down"));
		input.on("cancel", () => exit("escape"));
		input.key("down", () => exit("down"));
		input.key("up", () => exit("up"));
		return input;
	}

	private buildPopupButton(
		field: Exclude<FilterControlId, "search">,
		x: number,
		y: number,
		width: number,
	): BoxInterface {
		const button = box({
			parent: this.container,
			content: this.getPopupButtonContent(field, width),
			top: y,
			left: x,
			width,
			height: 1,
			mouse: true,
			keys: true,
			style: {
				focus: { inverse: true, bold: true },
			},
		});

		button.on("click", () => {
			this.options.onFilterPickerOpen(field);
		});

		button.on("focus", () => {
			this.currentFocus = field;
			this.setBorderColor(getTuiTheme().borderFocus);
			const style = button.style as ListSelectedStyle;
			style.inverse = true;
			style.bold = true;
			this.onFocusChange?.(field);
		});

		button.on("blur", () => {
			const style = button.style as ListSelectedStyle;
			style.inverse = false;
			style.bold = false;
		});

		button.key(["enter", "space"], () => {
			this.options.onFilterPickerOpen(field);
			return false;
		});

		button.key(["right"], () => {
			this.cycleNext();
			return false;
		});

		button.key(["left"], () => {
			this.cyclePrev();
			return false;
		});

		button.key(["escape"], () => {
			this.requestExit("escape");
			return false;
		});

		button.key(["down"], () => {
			this.requestExit("down");
			return false;
		});
		return button as BoxInterface;
	}

	private getPopupButtonLabel(field: Exclude<FilterControlId, "search">): string {
		switch (field) {
			case "status":
			case "type": {
				const selected = field === "status" ? this.state.status : this.state.taskTypes;
				return selected.length > 1 ? `${selected.length} selected` : selected[0] || "All";
			}
			case "priority":
				return this.state.priority || "All";
			case "milestone": {
				const { milestone } = this.state;
				if (!milestone) return "All";
				if (milestone === NO_MILESTONE_FILTER_VALUE) return NO_MILESTONE_FILTER_LABEL;
				return this.options.titleOfMilestone?.(milestone) ?? milestone;
			}
			case "labels":
				return formatLabelSummary(this.state.labels).replace(/^Labels:\s*/, "");
		}
	}

	private getPopupButtonContent(field: Exclude<FilterControlId, "search">, width: number): string {
		const label = clipTitle(this.getPopupButtonLabel(field), width - 2);
		return `${label} ▼`;
	}

	private updateButton(id: Exclude<FilterControlId, "search">): void {
		const button = this.widgets.get(id)?.control;
		if (button) button.setContent(this.getPopupButtonContent(id, Number(button.width)));
	}

	private emitFilterChange(): void {
		this.options.onFilterChange({ ...this.state });
	}
}

/**
 * Factory function for creating FilterHeader
 */
export function createFilterHeader(options: FilterHeaderOptions): FilterHeader {
	return new FilterHeader(options);
}
