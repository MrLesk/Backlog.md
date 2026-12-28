/**
 * Generic list component providing single-select, multi-select, and grouped list patterns
 * with full keyboard and mouse parity.
 */

import { stdout as output } from "node:process";
import { list } from "neo-neo-bblessed";
import { formatHeading } from "../heading.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../theme.ts";
import {
	createScreen,
	type ElementInterface,
	type ListInterface,
	type ListSelectedStyle,
	type ScreenInterface,
} from "../tui.ts";
import { stripBlessedFgTags } from "../utils/strip-tags.ts";

export interface GenericListItem {
	id: string;
}

/**
 * Key family that drove vertical navigation. Arrow keys may hand focus off at a list
 * boundary; vim keys stay inside the list.
 */
export type BoundaryNavigationKey = "arrow" | "vim";

export interface GenericListOptions<T extends GenericListItem> {
	parent?: ElementInterface | ScreenInterface;
	title?: string;
	items: T[];
	multiSelect?: boolean;
	itemRenderer?: (item: T, index: number, selected: boolean) => string;
	groupBy?: (item: T) => string;
	selectedIndex?: number;
	selectedIndices?: number[];
	onSelect?: (selected: T | T[], index?: number | number[]) => void;
	onDoubleClick?: (selected: T, index: number) => void;
	onHighlight?: (selected: T | null, index: number) => void;
	onBoundaryNavigation?: (
		direction: "up" | "down",
		selectedIndex: number,
		total: number,
		key: BoundaryNavigationKey,
	) => boolean;
	width?: string | number;
	height?: string | number;
	top?: string | number;
	left?: string | number;
	border?: boolean;
	keys?: {
		up?: string[];
		down?: string[];
		select?: string[];
		toggle?: string[];
		cancel?: string[];
	};
	style?: {
		border?: { fg: string };
		selected?: ListSelectedStyle;
		item?: { fg?: string; bg?: string };
		focus?: { border: { fg: string } };
		bg?: string;
	};
	showHelp?: boolean;
	scrollbar?: boolean;
}

export interface GenericListController<T extends GenericListItem> {
	getSelected(): T | T[] | null;
	getSelectedIndex(): number | number[];
	setSelectedIndex(index: number): void;
	updateItems(items: T[]): void;
	focus(): void;
	getListBox(): ListInterface;
	destroy(): void;
}

export class GenericList<T extends GenericListItem> implements GenericListController<T> {
	private listBox!: ListInterface;
	private screen?: ScreenInterface;
	private items: T[];
	private selectedIndex: number;
	private selectedIndices: Set<number>;
	private isMultiSelect: boolean;
	private onSelect?: (selected: T | T[], index?: number | number[]) => void;
	private onDoubleClick?: (selected: T, index: number) => void;
	private onHighlight?: (selected: T | null, index: number) => void;
	private itemRenderer: (item: T, index: number, selected: boolean) => string;
	private groupBy?: (item: T) => string;
	private options: GenericListOptions<T>;
	private displayIndexByFilteredIndex = new Map<number, number>();
	private filteredIndexByDisplayIndex = new Map<number, number>();
	private normalDisplayByFilteredIndex = new Map<number, string>();
	private highlightedDisplayByFilteredIndex = new Map<number, string>();
	private highlightedIndex: number | null = null;
	private updatingListSelection = false;
	private lastClickIndex = -1;
	private lastClickAt = 0;

	constructor(options: GenericListOptions<T>) {
		this.options = options;
		this.items = options.items || [];
		this.isMultiSelect = options.multiSelect || false;
		this.selectedIndex = options.selectedIndex || 0;
		this.selectedIndices = new Set(options.selectedIndices || []);
		this.onSelect = options.onSelect;
		this.onDoubleClick = options.onDoubleClick;
		this.onHighlight = options.onHighlight;
		this.groupBy = options.groupBy;

		this.itemRenderer =
			options.itemRenderer ||
			((item: T) => {
				if ("title" in item && (item as Record<string, unknown>).title) {
					return `${item.id} - ${String((item as Record<string, unknown>).title)}`;
				}
				return item.id;
			});

		if (output.isTTY === false) {
			this.handleNonTTY();
			return;
		}

		this.createListComponent();
		// Embedded lists render with their parent. A standalone picker owns its first full frame.
		this.screen?.render();
	}

	private buildDisplayContent(item: T, index: number, grouped: boolean): { normal: string; highlighted: string } {
		const isSelected = this.isMultiSelect ? this.selectedIndices.has(index) : false;
		const rendered = this.itemRenderer(item, index, isSelected);
		let prefix = "";
		if (this.isMultiSelect) {
			prefix = isSelected ? "[✓] " : "[ ] ";
		} else if (grouped) {
			prefix = "  ";
		}
		const normal = prefix + rendered;
		return {
			normal,
			highlighted: stripBlessedFgTags(normal),
		};
	}

	private handleNonTTY(): void {
		if (!this.isMultiSelect && this.items.length > 0) {
			const firstItem = this.items[0];
			if (firstItem) {
				setTimeout(() => this.onSelect?.(firstItem, 0), 0);
			}
		} else {
			setTimeout(() => this.onSelect?.([], []), 0);
		}
	}

	private createListComponent(): void {
		const theme = getTuiTheme();
		if (!this.options.parent) {
			this.screen = createScreen({
				style: { bg: "default", fg: "default" },
			});
		}

		const parent = this.options.parent || this.screen;
		const defaultStyle = {
			border: { fg: theme.borderMuted },
			selected: { inverse: true, bold: true },
			item: {},
			focus: { border: { fg: theme.borderFocus } },
		};
		const style = { ...defaultStyle, ...this.options.style };
		const listBg = this.options.style?.bg ?? "default";

		this.listBox = list({
			parent,
			label: this.options.title ? `\u00A0${this.options.title}\u00A0` : undefined,
			top: this.options.top || 0,
			left: this.options.left || 0,
			width: this.options.width || (parent === this.screen ? "90%" : "100%"),
			height: this.options.height || (parent === this.screen ? "80%" : "100%"),
			border: this.options.border !== false ? ROUNDED_BORDER : undefined,
			style: {
				...style,
				bg: listBg,
			},
			tags: true,
			keys: false,
			mouse: true,
			scrollable: true,
			alwaysScroll: false,
			...(this.options.scrollbar !== false ? { scrollbar: { ch: " ", inverse: true } } : {}),
		}) as ListInterface;

		this.refreshList();
		this.setupEventHandlers();
		this.selectInitialItem();
	}

	private appendMappedRow(displayItems: string[], item: T, index: number, grouped: boolean): void {
		const displayIndex = displayItems.length;
		const content = this.buildDisplayContent(item, index, grouped);
		displayItems.push(content.normal);
		this.displayIndexByFilteredIndex.set(index, displayIndex);
		this.filteredIndexByDisplayIndex.set(displayIndex, index);
		this.normalDisplayByFilteredIndex.set(index, content.normal);
		this.highlightedDisplayByFilteredIndex.set(index, content.highlighted);
	}

	private refreshList(): void {
		if (!this.listBox) return;

		const displayItems: string[] = [];
		this.displayIndexByFilteredIndex.clear();
		this.filteredIndexByDisplayIndex.clear();
		this.normalDisplayByFilteredIndex.clear();
		this.highlightedDisplayByFilteredIndex.clear();

		if (this.groupBy) {
			const groups = new Map<string, Array<{ item: T; index: number }>>();
			for (const [index, item] of this.items.entries()) {
				const group = this.groupBy(item);
				const groupList = groups.get(group) ?? [];
				groupList.push({ item, index });
				groups.set(group, groupList);
			}
			for (const [group, groupItems] of groups) {
				displayItems.push(formatHeading(group || "No Group", 2));
				for (const { item, index } of groupItems) {
					this.appendMappedRow(displayItems, item, index, true);
				}
			}
		} else {
			for (const [index, item] of this.items.entries()) {
				if (!item) continue;
				this.appendMappedRow(displayItems, item, index, false);
			}
		}

		if (this.options.showHelp !== false) {
			displayItems.push("", this.buildHelpText());
		}

		this.listBox.setItems(displayItems);
		this.highlightedIndex = null;
		if (this.items.length === 0) return;
		const clampedIndex = Math.max(0, Math.min(this.selectedIndex, this.items.length - 1));
		this.setHighlightedIndex(clampedIndex, { emitHighlight: false });
	}

	private buildHelpText(): string {
		const parts = ["↑/↓ navigate"];
		if (this.isMultiSelect) {
			parts.push("Space/Click toggle", "Enter confirm");
		} else {
			parts.push("Enter/Click select");
		}
		parts.push("Esc/q quit");
		return `{gray-fg}${parts.join(" · ")}{/gray-fg}`;
	}

	private setupEventHandlers(): void {
		if (!this.listBox) return;
		const keys = this.options.keys || {};

		const moveUp = (key: BoundaryNavigationKey) => {
			const total = this.items.length;
			if (total === 0) return;
			const sel = typeof this.selectedIndex === "number" ? this.selectedIndex : 0;
			if (sel <= 0 && this.options.onBoundaryNavigation?.("up", sel, total, key)) return;
			this.setHighlightedIndex(sel > 0 ? sel - 1 : total - 1, { render: true });
		};

		const moveDown = (key: BoundaryNavigationKey) => {
			const total = this.items.length;
			if (total === 0) return;
			const sel = typeof this.selectedIndex === "number" ? this.selectedIndex : 0;
			if (sel >= total - 1 && this.options.onBoundaryNavigation?.("down", sel, total, key)) return;
			this.setHighlightedIndex(sel < total - 1 ? sel + 1 : 0, { render: true });
		};

		const moveTo = (nextIndex: number) => {
			const total = this.items.length;
			if (total === 0) return;
			const clamped = Math.max(0, Math.min(total - 1, nextIndex));
			this.setHighlightedIndex(clamped, { render: true });
		};

		const pageAmount = () => {
			const height = typeof this.listBox.height === "number" ? this.listBox.height : 0;
			return height > 0 ? Math.max(1, height - 3) : 5;
		};

		this.listBox.key(["up"], () => moveUp("arrow"));
		this.listBox.key(["k"], () => moveUp("vim"));
		this.listBox.key(["down"], () => moveDown("arrow"));
		this.listBox.key(["j"], () => moveDown("vim"));
		this.listBox.key(["pageup", "C-u"], () => moveTo(this.selectedIndex - pageAmount()));
		this.listBox.key(["pagedown", "C-d"], () => moveTo(this.selectedIndex + pageAmount()));
		this.listBox.key(["home"], () => moveTo(0));
		this.listBox.key(["end"], () => moveTo(this.items.length - 1));

		this.listBox.on("select item", (_item: unknown, displayIndex: unknown) => {
			if (this.updatingListSelection || typeof displayIndex !== "number") return;
			const itemIndex = this.filteredIndexByDisplayIndex.get(displayIndex);
			if (itemIndex === undefined) return;
			this.setHighlightedIndex(itemIndex, { selectList: false, render: true });
		});

		// Mouse click activation on list items
		this.listBox.on("select", (_item: unknown, displayIndex: unknown) => {
			if (typeof displayIndex !== "number") return;
			const itemIndex = this.filteredIndexByDisplayIndex.get(displayIndex);
			if (itemIndex === undefined) return;
			if (this.isMultiSelect) {
				this.toggleSelection(itemIndex);
				return;
			}
			this.selectedIndex = itemIndex;
			const now = Date.now();
			const isDouble = this.lastClickIndex === itemIndex && now - this.lastClickAt <= 400;
			this.lastClickIndex = itemIndex;
			this.lastClickAt = now;
			this.triggerSelection();
			if (isDouble && this.onDoubleClick) {
				const selected = this.items[itemIndex];
				if (selected) this.onDoubleClick(selected, itemIndex);
			}
		});

		if (this.isMultiSelect) {
			this.listBox.key(keys.toggle || ["space"], () => {
				const itemIndex = this.getItemIndexFromSelection();
				if (itemIndex !== null) this.toggleSelection(itemIndex);
			});
			this.listBox.key(keys.select || ["enter"], () => this.confirmSelection());
		} else {
			this.listBox.key(keys.select || ["enter"], () => {
				const itemIndex = this.getItemIndexFromSelection();
				if (itemIndex === null) return;
				this.selectedIndex = itemIndex;
				this.triggerSelection();
			});
		}

		this.listBox.key(keys.cancel || ["escape", "q", "C-c"], () => this.cancel());
	}

	private selectInitialItem(): void {
		if (this.items.length > 0) {
			const validIndex = Math.min(this.selectedIndex, this.items.length - 1);
			this.setHighlightedIndex(validIndex);
		}
	}

	private toggleSelection(index: number): void {
		if (this.selectedIndices.has(index)) {
			this.selectedIndices.delete(index);
		} else {
			this.selectedIndices.add(index);
		}
		const item = this.items[index];
		if (item) {
			const content = this.buildDisplayContent(item, index, Boolean(this.groupBy));
			this.normalDisplayByFilteredIndex.set(index, content.normal);
			this.highlightedDisplayByFilteredIndex.set(index, content.highlighted);
			this.setDisplayContent(index, index === this.selectedIndex);
			this.getScreen()?.render?.();
		}
	}

	private confirmSelection(): void {
		const selected = Array.from(this.selectedIndices)
			.map((i) => this.items[i])
			.filter((item): item is T => Boolean(item));
		this.onSelect?.(selected, Array.from(this.selectedIndices));
	}

	private triggerSelection(): void {
		if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
			const selected = this.items[this.selectedIndex];
			if (selected) this.onSelect?.(selected, this.selectedIndex);
		}
	}

	private cancel(): void {
		if (this.isMultiSelect) {
			this.onSelect?.([], []);
		} else {
			this.onSelect?.(null as unknown as T, -1);
		}
	}

	public getSelected(): T | T[] | null {
		if (this.isMultiSelect) {
			return Array.from(this.selectedIndices)
				.map((i) => this.items[i])
				.filter((item): item is T => Boolean(item));
		}
		return this.selectedIndex >= 0 && this.selectedIndex < this.items.length
			? (this.items[this.selectedIndex] ?? null)
			: null;
	}

	public getSelectedIndex(): number | number[] {
		return this.isMultiSelect ? Array.from(this.selectedIndices) : this.selectedIndex;
	}

	public setSelectedIndex(index: number): void {
		if (!this.listBox || this.items.length === 0) return;
		const clamped = Math.max(0, Math.min(index, this.items.length - 1));
		this.setHighlightedIndex(clamped, { render: true });
	}

	public updateItems(items: T[]): void {
		this.items = items;
		this.refreshList();
		this.selectInitialItem();
	}

	public focus(): void {
		this.listBox?.focus();
	}

	public getListBox(): ListInterface {
		return this.listBox;
	}

	public destroy(): void {
		this.listBox?.destroy();
		this.screen?.destroy();
	}

	private getScreen(): ScreenInterface | undefined {
		if (this.screen) return this.screen;
		return this.listBox?.screen;
	}

	private getItemIndexFromSelection(): number | null {
		const displayIndex = this.listBox.selected ?? 0;
		return this.filteredIndexByDisplayIndex.get(displayIndex) ?? null;
	}

	private selectDisplayRow(index: number): void {
		const displayIndex = this.displayIndexByFilteredIndex.get(index);
		if (displayIndex === undefined) return;
		this.listBox.select(displayIndex);
		this.listBox.selected = displayIndex;
	}

	private setHighlightedIndex(
		index: number,
		options: { selectList?: boolean; emitHighlight?: boolean; render?: boolean } = {},
	): void {
		if (!this.listBox || index < 0 || index >= this.items.length) return;
		const { selectList = true, emitHighlight = true, render = false } = options;
		if (this.highlightedIndex !== null && this.highlightedIndex !== index) {
			this.setDisplayContent(this.highlightedIndex, false);
		}
		this.selectedIndex = index;
		if (selectList) {
			this.updatingListSelection = true;
			try {
				this.selectDisplayRow(index);
			} finally {
				this.updatingListSelection = false;
			}
		}
		this.setDisplayContent(index, true);
		this.highlightedIndex = index;
		if (emitHighlight) {
			this.onHighlight?.(this.items[index] ?? null, index);
		}
		if (render) {
			this.getScreen()?.render?.();
		}
	}

	private setDisplayContent(index: number, highlighted: boolean): void {
		const displayIndex = this.displayIndexByFilteredIndex.get(index);
		if (displayIndex === undefined) return;
		const content = highlighted
			? this.highlightedDisplayByFilteredIndex.get(index)
			: this.normalDisplayByFilteredIndex.get(index);
		if (!content) return;
		this.listBox.setItem?.(displayIndex, content);
	}
}

export function createGenericList<T extends GenericListItem>(options: GenericListOptions<T>): GenericList<T> {
	return new GenericList<T>(options);
}

export async function genericSelectList<T extends GenericListItem>(
	title: string,
	items: T[],
	options?: Partial<GenericListOptions<T>>,
): Promise<T | null> {
	if (output.isTTY === false || items.length === 0) {
		return null;
	}

	return new Promise<T | null>((resolve) => {
		const picker = new GenericList<T>({
			title,
			items,
			multiSelect: false,
			showHelp: true,
			onSelect: (selected) => {
				picker.destroy();
				resolve(selected as T | null);
			},
			...options,
		});
	});
}
