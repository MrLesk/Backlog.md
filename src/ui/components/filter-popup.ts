import { box, list, scrollablebox, stripBlessedTags, visibleWidth } from "neo-neo-bblessed";
import { NO_MILESTONE_FILTER_LABEL, NO_MILESTONE_FILTER_VALUE } from "../../utils/milestone-filter.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import type {
	BoxInterface,
	ElementInterface,
	ListInterface,
	MouseEventData,
	ScreenInterface,
	ScrollableBoxInterface,
} from "../tui.ts";
import { createGenericList } from "./generic-list.ts";

export interface FilterPopupChoice {
	label: string;
	value: string;
	/** A letter that picks this choice directly, shown in front of the label. The popup itself uses J, K and Q. */
	key?: string;
}

/** The choices of a list whose values are also what the person reads, such as labels. */
export function textChoices(values: readonly string[]): FilterPopupChoice[] {
	return values.map((value) => ({ label: value, value }));
}

export interface PopupChromeOptions {
	screen: ScreenInterface;
	title: string;
	helpText: string;
	width?: string | number;
	height?: string | number;
	onDismiss?: () => void;
	onHelpClick?: (relativeX: number) => void;
}

function resolveDimension(value: string | number, total: number): number {
	if (typeof value === "number") {
		return value;
	}
	if (value.endsWith("%")) {
		const percent = Number.parseFloat(value.slice(0, -1));
		if (!Number.isNaN(percent)) {
			return Math.floor((percent / 100) * total);
		}
	}
	const parsed = Number.parseInt(value, 10);
	return Number.isNaN(parsed) ? total : parsed;
}

/** A viewport that clips its content, with `childBase` as the first visible row. */
export type ScrollableViewport = ScrollableBoxInterface;

export function createScrollableViewport(options: Record<string, unknown>): ScrollableViewport {
	return scrollablebox(options) as ScrollableViewport;
}

function fitToScreen(value: string | number, total: number): string | number {
	return resolveDimension(value, total) > total ? total : value;
}

export function createPopupChrome(options: PopupChromeOptions): {
	popup: BoxInterface;
	backdrop: BoxInterface;
	close: () => void;
	reflow: (width: string | number, height: string | number, helpText?: string) => void;
} {
	const theme = getTuiTheme();
	const screenWidth = typeof options.screen.width === "number" ? options.screen.width : 120;
	const screenHeight = typeof options.screen.height === "number" ? options.screen.height : 40;
	const width = fitToScreen(options.width ?? "50%", screenWidth);
	const height = fitToScreen(options.height ?? "70%", screenHeight);

	const useTranslucentDim = theme.mode === "dark" || theme.mode === "light";
	const backdrop = box({
		parent: options.screen,
		top: 0,
		left: 0,
		width: "100%",
		height: "100%",
		mouse: Boolean(options.onDismiss),
		// A click on the popup's border or title lands here too. It must not take the keyboard from the popup.
		autoFocus: false,
		style: useTranslucentDim ? { bg: "#000000", transparent: true, opacity: 0.45 } : { bg: "default" },
	}) as BoxInterface;

	const popup = box({
		parent: options.screen,
		top: "center",
		left: "center",
		width,
		height,
		border: ROUNDED_BORDER,
		style: {
			border: { fg: theme.borderFocus },
			bg: "default",
		},
		label: ` ${options.title} `,
	}) as BoxInterface;

	popup.setFront?.();

	const closeBadgeContent = resolveDimension(width, screenWidth) >= 36 ? " [Esc]Close " : " [Esc] ";
	const escBadge = box({
		parent: popup,
		content: closeBadgeContent,
		top: -1,
		right: 1,
		width: closeBadgeContent.length,
		height: 1,
		mouse: true,
		style: { inverse: true, bold: true },
	}) as BoxInterface;

	const helpBox = box({
		parent: popup,
		bottom: 0,
		left: 1,
		right: 1,
		height: 1,
		tags: true,
		mouse: Boolean(options.onHelpClick),
		style: { fg: theme.muted, bg: "default" },
		content: options.helpText,
	}) as BoxInterface;

	// Blessed gives the keyboard to any part that is clicked, and then the popup's own keys do nothing. Returning false
	// ends the click here, after the clicked part has handled it. A popup with several fields moves the keyboard itself.
	popup.on("element click", () => false);

	if (options.onDismiss) {
		escBadge.on("click", () => {
			options.onDismiss?.();
		});
		backdrop.on("click", (mouse: MouseEventData) => {
			const bounds = popup.lpos;
			if (bounds && mouse.x >= bounds.xi && mouse.x < bounds.xl && mouse.y >= bounds.yi && mouse.y < bounds.yl) {
				return;
			}
			options.onDismiss?.();
		});
	}

	if (options.onHelpClick) {
		helpBox.on("click", (mouse: MouseEventData) => {
			const relX = mouse.x - (helpBox.lpos?.xi ?? helpBox.aleft ?? 0);
			options.onHelpClick?.(Math.max(0, relX));
		});
	}

	const reflow = (nextWidth: string | number, nextHeight: string | number, helpText?: string) => {
		const nextScreenWidth = typeof options.screen.width === "number" ? options.screen.width : 120;
		const nextScreenHeight = typeof options.screen.height === "number" ? options.screen.height : 40;
		const fittedWidth = fitToScreen(nextWidth, nextScreenWidth);
		popup.width = fittedWidth;
		popup.height = fitToScreen(nextHeight, nextScreenHeight);
		popup.top = "center";
		popup.left = "center";
		const nextBadge = resolveDimension(fittedWidth, nextScreenWidth) >= 36 ? " [Esc]Close " : " [Esc] ";
		escBadge.width = nextBadge.length;
		escBadge.setContent(nextBadge);
		if (helpText !== undefined) helpBox.setContent(helpText);
		popup.setFront?.();
	};

	const close = () => {
		escBadge.destroy();
		helpBox.destroy();
		popup.destroy();
		backdrop.destroy();
	};

	return { popup, backdrop, close, reflow };
}

function createPickerPopup(options: PopupChromeOptions) {
	// Leave room for both side borders and padding, and the Close button beside the title.
	const minWidth = Math.max(visibleWidth(options.helpText) + 4, visibleWidth(options.title) + 16);
	const width = Math.max(minWidth, resolveDimension(options.width ?? "50%", options.screen.width));
	const { popup, close } = createPopupChrome({ ...options, width });
	const contentBox = box({
		parent: popup,
		top: 1,
		left: 1,
		right: 1,
		bottom: 2,
		style: { bg: "default" },
	}) as BoxInterface;
	return { popup, contentBox, close };
}

export async function openSingleSelectFilterPopup(options: {
	screen: ScreenInterface;
	title: string;
	choices: FilterPopupChoice[];
	selectedValue: string;
	helpText?: string;
}): Promise<string | null> {
	if (options.choices.length === 0) {
		return null;
	}

	return new Promise<string | null>((resolve) => {
		const theme = getTuiTheme();
		let settled = false;
		let finish: (value: string | null) => void = () => {};
		const helpText =
			options.helpText ??
			` ${tuiFg("[↑↓/jk]", theme.accentText)}Navigate | ${tuiFg("[Enter/Click]", theme.accentText)}Select | ${tuiFg("[Esc]", theme.accentText)}Cancel`;
		const { popup, contentBox, close } = createPickerPopup({
			screen: options.screen,
			title: options.title,
			helpText,
			width: "48%",
			height: "60%",
			onDismiss: () => finish(null),
		});

		const selectedIndex = Math.max(
			0,
			options.choices.findIndex((choice) => choice.value === options.selectedValue),
		);

		const picker = list({
			parent: contentBox,
			top: 0,
			left: 0,
			width: "100%",
			height: "100%",
			items: options.choices.map(({ key, label }) => (key ? `${tuiFg(`[${key}]`, theme.accentText)} ${label}` : label)),
			selected: selectedIndex,
			keys: true,
			mouse: true,
			tags: true,
			scrollable: true,
			style: {
				bg: "default",
				selected: { inverse: true, bold: true },
				item: { bg: "default" },
			},
		}) as ListInterface;
		picker.select(selectedIndex);

		finish = (value: string | null) => {
			if (settled) return;
			settled = true;
			picker.destroy();
			contentBox.destroy();
			close();
			options.screen.render();
			resolve(value);
		};

		popup.key(["escape", "q"], () => {
			finish(null);
			return false;
		});

		picker.key(["escape", "q"], () => {
			finish(null);
			return false;
		});

		picker.key(["enter"], () => {
			const index = picker.selected ?? 0;
			const choice = options.choices[index];
			finish(choice?.value ?? null);
			return false;
		});

		const moveBy = (offset: number) => {
			picker.select((picker.selected ?? 0) + offset);
			options.screen.render();
		};
		picker.key(["j"], () => moveBy(1));
		picker.key(["k"], () => moveBy(-1));

		for (const { key, value } of options.choices) {
			if (!key) continue;
			const letter = key.toLowerCase();
			// Shift may still be held from the shortcut that opened the popup. Shift+R arrives as "S-r".
			picker.key([letter, `S-${letter}`], () => {
				finish(value);
				return false;
			});
		}

		picker.on("select", (...args: unknown[]) => {
			const index =
				typeof args[1] === "number" ? args[1] : typeof args[0] === "number" ? args[0] : (picker.selected ?? 0);
			const choice = options.choices[index];
			finish(choice?.value ?? null);
		});

		picker.items.forEach((item, index) => {
			(item as ElementInterface).on("click", () => {
				picker.select(index);
				finish(options.choices[index]?.value ?? null);
			});
		});

		setImmediate(() => {
			picker.focus();
			options.screen.render();
		});
	});
}

/** Resolves to the values of the checked choices, or to null after Esc. Without choices there is nothing to ask. */
export async function openMultiSelectFilterPopup(options: {
	screen: ScreenInterface;
	title: string;
	choices: FilterPopupChoice[];
	selectedValues: string[];
	helpText?: string;
}): Promise<string[] | null> {
	if (options.choices.length === 0) {
		return [];
	}

	return new Promise<string[] | null>((resolve) => {
		const theme = getTuiTheme();
		let settled = false;
		let finish: (value: string[] | null) => void = () => {};
		let applyCurrentSelection: () => void = () => {};
		const defaultHelp = ` ${tuiFg("[↑↓/jk]", theme.accentText)}Nav | ${tuiFg("[Space/Click]", theme.accentText)}Toggle | ${tuiFg("[Enter]", theme.accentText)}Apply | ${tuiFg("[Esc]", theme.accentText)}Cancel`;
		const effectiveHelp = options.helpText ?? defaultHelp;
		const plainHelp = stripBlessedTags(effectiveHelp);
		const applyCol = plainHelp.indexOf("[Enter]");
		const cancelCol = plainHelp.indexOf("[Esc]");

		const { popup, contentBox, close } = createPickerPopup({
			screen: options.screen,
			title: options.title,
			helpText: effectiveHelp,
			width: "52%",
			height: "72%",
			onDismiss: () => finish(null),
			onHelpClick: (relX) => {
				if (applyCol >= 0 && relX >= applyCol && (cancelCol < 0 || relX < cancelCol - 1)) applyCurrentSelection();
				else if (cancelCol >= 0 && relX >= cancelCol - 1) finish(null);
			},
		});

		const selectedSet = new Set(options.selectedValues.map((value) => value.toLowerCase()));
		const selectableItems = options.choices.map(({ label, value }) => ({ id: value, title: label }));
		const selectedIndices = selectableItems
			.map((item, index) => (selectedSet.has(item.id.toLowerCase()) ? index : -1))
			.filter((index) => index >= 0);

		const picker = createGenericList({
			parent: contentBox,
			title: "",
			items: selectableItems,
			multiSelect: true,
			itemRenderer: (item) => item.title,
			selectedIndices,
			top: 0,
			left: 0,
			width: "100%",
			height: "100%",
			border: false,
			showHelp: false,
			style: {
				bg: "default",
				item: { bg: "default" },
				selected: { inverse: true, bold: true },
			},
			keys: {
				cancel: ["C-]"],
			},
			onSelect: (selected) => {
				const chosen = Array.isArray(selected) ? selected.map((item) => item.id) : [];
				finish(chosen);
			},
		});

		applyCurrentSelection = () => {
			const selected = picker.getSelected();
			const chosen = Array.isArray(selected) ? selected.map((item) => item.id) : [];
			finish(chosen);
		};

		finish = (value: string[] | null) => {
			if (settled) return;
			settled = true;
			picker.destroy();
			contentBox.destroy();
			close();
			options.screen.render();
			resolve(value);
		};

		popup.key(["escape", "q"], () => {
			finish(null);
			return false;
		});

		const pickerList = picker.getListBox();
		pickerList.key(["escape", "q"], () => {
			finish(null);
			return false;
		});

		setImmediate(() => {
			picker.focus();
			options.screen.render();
		});
	});
}

export type SharedFilterFieldId = "status" | "type" | "priority" | "milestone" | "labels";

export interface SharedFilterPickerContext {
	screen: ScreenInterface;
	field: SharedFilterFieldId;
	statuses?: readonly string[];
	selectedStatuses?: readonly string[];
	taskTypes: readonly string[];
	selectedTypes: readonly string[];
	priorities: ReadonlyArray<{ label: string; value: string }>;
	selectedPriority: string;
	milestones: readonly string[];
	selectedMilestone: string;
	labels: readonly string[];
	selectedLabels: readonly string[];
}

export type SharedFilterPickerResult =
	| { kind: "cancelled" }
	| { kind: "status"; values: string[] }
	| { kind: "type"; values: string[] }
	| { kind: "labels"; values: string[] }
	| { kind: "priority"; value: string }
	| { kind: "milestone"; value: string };

/** Shared filter picker flow across Kanban Board and Tasks List. */
export async function openSharedTaskFilterPicker(ctx: SharedFilterPickerContext): Promise<SharedFilterPickerResult> {
	if (ctx.field === "status") {
		const values = await openMultiSelectFilterPopup({
			screen: ctx.screen,
			title: "Status Filter",
			choices: textChoices(ctx.statuses ?? []),
			selectedValues: [...(ctx.selectedStatuses ?? [])],
		});
		return values === null ? { kind: "cancelled" } : { kind: "status", values };
	}

	if (ctx.field === "type") {
		const values = await openMultiSelectFilterPopup({
			screen: ctx.screen,
			title: "Task Type Filter",
			choices: textChoices(ctx.taskTypes),
			selectedValues: [...ctx.selectedTypes],
		});
		return values === null ? { kind: "cancelled" } : { kind: "type", values };
	}

	if (ctx.field === "labels") {
		const values = await openMultiSelectFilterPopup({
			screen: ctx.screen,
			title: "Label Filter",
			choices: textChoices([...ctx.labels].sort((a, b) => a.localeCompare(b))),
			selectedValues: [...ctx.selectedLabels],
		});
		return values === null ? { kind: "cancelled" } : { kind: "labels", values };
	}

	if (ctx.field === "priority") {
		const value = await openSingleSelectFilterPopup({
			screen: ctx.screen,
			title: "Priority Filter",
			selectedValue: ctx.selectedPriority,
			choices: [
				{ label: "All", value: "" },
				...ctx.priorities.map((priority) => ({ label: priority.label, value: priority.value })),
			],
		});
		return value === null ? { kind: "cancelled" } : { kind: "priority", value };
	}

	const value = await openMilestoneFilterPopup(ctx.screen, textChoices(ctx.milestones), ctx.selectedMilestone);
	return value === null ? { kind: "cancelled" } : { kind: "milestone", value };
}

/** Resolves to "" for all milestones, NO_MILESTONE_FILTER_VALUE or the value of a milestone, or to null after Esc. */
export async function openMilestoneFilterPopup(
	screen: ScreenInterface,
	milestones: FilterPopupChoice[],
	selectedValue: string,
): Promise<string | null> {
	return await openSingleSelectFilterPopup({
		screen,
		title: "Milestone Filter",
		selectedValue,
		choices: [
			{ label: "All", value: "" },
			{ label: NO_MILESTONE_FILTER_LABEL, value: NO_MILESTONE_FILTER_VALUE },
			...milestones,
		],
	});
}
