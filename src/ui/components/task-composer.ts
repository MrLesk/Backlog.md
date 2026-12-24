import { box, textarea, textbox } from "neo-neo-bblessed";
import { DEFAULT_STATUSES } from "../../constants/index.ts";
import type { Task, TaskCreateInput } from "../../types/index.ts";
import { normalizeDueDate } from "../../utils/due-date.ts";
import { getPriorityOptions } from "../../utils/priority-config.ts";
import { getTaskTypeValues } from "../../utils/task-type-config.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../theme.ts";
import type { BoxInterface, ScreenInterface, TextboxInterface } from "../tui.ts";
import { saveWithCompletionPrompt } from "./completion-prompt.ts";
import { bindComposerInput, type ComposerInput } from "./composer-input.ts";
import { confirmDiscard } from "./confirm-popup.ts";
import {
	createPopupChrome,
	createScrollableViewport,
	type FilterPopupChoice,
	openSingleSelectFilterPopup,
} from "./filter-popup.ts";

const DRAFT_STATUS = "Draft";

/** Tab order, matching the top-to-bottom reading order of the composer. */
const FIELD_ORDER = ["title", "description", "dueDate", "status", "type", "priority", "create", "cancel"] as const;

export type TaskComposerValues = {
	title: string;
	description: string;
	status: string;
	type: string;
	priority: string;
	dueDate: string;
};

export type TaskComposerLayout = {
	compact: boolean;
	stackSelectors: boolean;
	popupWidth: number;
	popupHeight: number;
	descriptionHeight: number;
	detailsTop: number;
	detailsHeight: number;
	actionsTop: number;
	contentHeight: number;
};

export type TaskComposerLayoutOptions = {
	statuses?: readonly string[];
	types?: readonly string[];
	priorities?: readonly string[];
};

const TEXT_INPUT_HEIGHT = 3;
// Two popup borders, then the form's top offset and two reserved footer rows.
const POPUP_FORM_VERTICAL_CHROME = 5;
// Two popup borders and the form's one-column inset on each side.
const POPUP_FORM_HORIZONTAL_CHROME = 4;
// createPopupChrome's backdrop extends two columns beyond each side of the popup.
const POPUP_OUTER_HORIZONTAL_MARGIN = 4;
const PREFERRED_POPUP_WIDTH = 72;
const NORMAL_SELECTOR_WIDTH_RATIO = 0.3;
const COMPACT_SELECTOR_WIDTH_RATIO = 0.44;

function selectorContent(label: string, value: string): string {
	return `${label}: ${displayChoice(value)} ▼`;
}

function getSelectorContentWidths(options: TaskComposerLayoutOptions): {
	longest: number;
	longestCompactColumn: number;
} {
	const selectors: Array<[string, FilterPopupChoice[]]> = [
		["Status", getTaskComposerStatusChoices(options.statuses ?? DEFAULT_STATUSES)],
		["Type", getTaskComposerTypeChoices(options.types)],
		["Priority", getTaskComposerPriorityChoices(options.priorities)],
	];
	let longest = 0;
	let longestCompactColumn = 0;
	for (const [label, choices] of selectors) {
		for (const choice of choices) {
			const width = Bun.stringWidth(selectorContent(label, choice.value));
			longest = Math.max(longest, width);
			if (label === "Type" || label === "Priority") longestCompactColumn = Math.max(longestCompactColumn, width);
		}
	}
	return { longest, longestCompactColumn };
}

export function getTaskComposerLayout(
	screenWidth: number,
	screenHeight: number,
	options: TaskComposerLayoutOptions = {},
): TaskComposerLayout {
	const { longest: longestSelectorWidth, longestCompactColumn } = getSelectorContentWidths(options);
	const requiredPopupWidth =
		Math.ceil(longestSelectorWidth / NORMAL_SELECTOR_WIDTH_RATIO) + POPUP_FORM_HORIZONTAL_CHROME;
	const availablePopupWidth = Math.max(1, screenWidth - POPUP_OUTER_HORIZONTAL_MARGIN);
	const popupWidth = Math.min(availablePopupWidth, Math.max(PREFERRED_POPUP_WIDTH, requiredPopupWidth));
	const popupHeight = Math.min(
		20,
		screenHeight,
		Math.max(screenHeight - 2, POPUP_FORM_VERTICAL_CHROME + TEXT_INPUT_HEIGHT),
	);
	const normalSelectorWidth = Math.floor(
		Math.max(0, popupWidth - POPUP_FORM_HORIZONTAL_CHROME) * NORMAL_SELECTOR_WIDTH_RATIO,
	);
	const compactSelectorWidth = Math.floor(
		Math.max(0, popupWidth - POPUP_FORM_HORIZONTAL_CHROME) * COMPACT_SELECTOR_WIDTH_RATIO,
	);
	const expandedDescriptionHeight = 6;
	const expandedDetailsHeight = 3;
	const expandedActionsHeight = 2;
	const expandedContentHeight =
		TEXT_INPUT_HEIGHT + expandedDescriptionHeight + TEXT_INPUT_HEIGHT + expandedDetailsHeight + expandedActionsHeight;
	const visibleFormHeight = Math.max(0, popupHeight - POPUP_FORM_VERTICAL_CHROME);
	const compact = normalSelectorWidth < longestSelectorWidth || visibleFormHeight < expandedContentHeight;
	const stackSelectors = compact && longestCompactColumn > compactSelectorWidth;
	const descriptionHeight = compact ? 3 : expandedDescriptionHeight;
	const detailsTop = TEXT_INPUT_HEIGHT + descriptionHeight + TEXT_INPUT_HEIGHT;
	const detailsHeight = compact ? (stackSelectors ? 5 : 4) : expandedDetailsHeight;
	const actionsTop = detailsTop + detailsHeight;
	return {
		compact,
		stackSelectors,
		popupWidth,
		// The popup must never be taller than the screen: blessed centers it by subtracting
		// half its height. At extreme sizes it also needs enough rows for popup chrome and one
		// complete bordered input, otherwise the editable row and cursor are both clipped.
		popupHeight,
		descriptionHeight,
		detailsTop,
		detailsHeight,
		actionsTop,
		// Compact hides the "Actions" caption, so the buttons are the last row instead of the second-last.
		contentHeight: actionsTop + (compact ? 1 : 2),
	};
}

function getTaskComposerHelpText(screenWidth: number, compact: boolean): string {
	// Each variant has to fit the popup width it is shown at, so drop hints as the screen narrows.
	if (screenWidth < 60) {
		return " {cyan-fg}[↑↓←→/Tab]{/}Nav | {cyan-fg}[Enter]{/}Choose";
	}
	if (compact) {
		return " {cyan-fg}[↑↓←→/Tab]{/}Nav | {cyan-fg}[Enter]{/}Choose | {cyan-fg}[Esc]{/}Cancel";
	}
	return " {cyan-fg}[↑↓/←→/Tab]{/}Navigate | {cyan-fg}[Enter/Space]{/}Choose | {cyan-fg}[Esc]{/}Cancel";
}

type TaskComposerField = "title" | "description" | "dueDate" | "status" | "type" | "priority" | "create" | "cancel";

function uniqueChoices(values: readonly string[], excludedValue?: string): string[] {
	const choices: string[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		const trimmed = String(value ?? "").trim();
		const normalized = trimmed.toLowerCase();
		if (!trimmed || normalized === excludedValue?.toLowerCase() || seen.has(normalized)) continue;
		seen.add(normalized);
		choices.push(trimmed);
	}
	return choices;
}

export function getTaskComposerWorkflowStatuses(statuses: readonly string[]): string[] {
	const configured = uniqueChoices(statuses, DRAFT_STATUS);
	return configured.length > 0 ? configured : ["To Do"];
}

export function getTaskComposerStatusChoices(statuses: readonly string[]): FilterPopupChoice[] {
	return [
		{ label: DRAFT_STATUS, value: DRAFT_STATUS },
		...getTaskComposerWorkflowStatuses(statuses).map((status) => ({ label: status, value: status })),
	];
}

export function getTaskComposerTypeChoices(types?: readonly string[]): FilterPopupChoice[] {
	return [{ label: "None", value: "" }, ...getTaskTypeValues(types).map((type) => ({ label: type, value: type }))];
}

export function getTaskComposerPriorityChoices(priorities?: readonly string[]): FilterPopupChoice[] {
	return [
		{ label: "None", value: "" },
		...getPriorityOptions(priorities).map((priority) => ({ label: priority.label, value: priority.value })),
	];
}

export function createTaskComposerValues(statuses: readonly string[], initialStatus?: string): TaskComposerValues {
	return {
		title: "",
		description: "",
		status: initialStatus || (getTaskComposerWorkflowStatuses(statuses)[0] ?? "To Do"),
		type: "",
		priority: "",
		dueDate: "",
	};
}

export function toTaskCreateInput(values: TaskComposerValues): TaskCreateInput {
	const title = values.title.trim();
	if (!title) throw new Error("Title is required.");
	const description = values.description.trim();
	const dueDate = normalizeDueDate(values.dueDate, "Due date");
	return {
		title,
		status: values.status,
		...(description && { description }),
		...(dueDate && { dueDate }),
		...(values.type && { type: values.type }),
		...(values.priority && { priority: values.priority }),
	};
}

export class TaskComposerController {
	readonly values: TaskComposerValues;
	private readonly openedWith: TaskComposerValues;
	error = "";
	submitting = false;

	constructor(statuses: readonly string[], initialStatus?: string) {
		this.values = createTaskComposerValues(statuses, initialStatus);
		this.openedWith = { ...this.values };
	}

	/** Nothing is saved before Create, so any field that differs from how the composer opened would be lost. */
	hasUnsavedInput(): boolean {
		return (Object.keys(this.values) as Array<keyof TaskComposerValues>).some(
			(field) => this.values[field].trim() !== this.openedWith[field].trim(),
		);
	}

	/** Resolves null when nothing was created. `error` then says why, or is empty when `persist` was declined. */
	async create(persist: (input: TaskCreateInput) => Promise<Task | undefined>): Promise<Task | null> {
		if (this.submitting) return null;
		this.error = "";
		let input: TaskCreateInput;
		try {
			input = toTaskCreateInput(this.values);
		} catch (error) {
			this.error = error instanceof Error ? error.message : "Task creation failed.";
			return null;
		}

		this.submitting = true;
		try {
			return (await persist(input)) ?? null;
		} catch (error) {
			this.error = error instanceof Error ? error.message : "Task creation failed.";
			return null;
		} finally {
			this.submitting = false;
		}
	}
}

function displayChoice(value: string): string {
	return value || "None";
}

export type TaskComposerOptions = {
	screen: ScreenInterface;
	statuses: readonly string[];
	initialStatus?: string;
	title?: string;
	types?: readonly string[];
	priorities?: readonly string[];
	persist: (input: TaskCreateInput) => Promise<Task>;
};

export async function openTaskComposer(options: TaskComposerOptions): Promise<Task | null> {
	return new Promise<Task | null>((resolve) => {
		const theme = getTuiTheme();
		const controller = new TaskComposerController(options.statuses, options.initialStatus);
		let settled = false;
		// A picker or a question is open over the composer and owns the keys. This includes a running save, which can ask
		// about unchecked items.
		let childPopupOpen = false;
		let activeField: TaskComposerField = "title";
		let cancel: () => Promise<void> = async () => {};
		let layout = getTaskComposerLayout(options.screen.width, options.screen.height, options);
		const title = options.title ?? "Create Task";
		const { popup, close, reflow } = createPopupChrome({
			screen: options.screen,
			title,
			helpText: getTaskComposerHelpText(options.screen.width, layout.compact),
			width: layout.popupWidth,
			height: layout.popupHeight,
			onDismiss: () => void cancel(),
		});

		// Short terminals cannot show every field at once, so the fields live in a viewport
		// that clips them to the popup and scrolls the focused one into view.
		const form = createScrollableViewport({
			parent: popup,
			top: 1,
			left: 1,
			right: 1,
			bottom: 2,
			keys: false,
			mouse: true,
		});

		const titleInput = textbox({
			parent: form,
			top: 0,
			left: 1,
			right: 1,
			height: 3,
			border: ROUNDED_BORDER,
			label: " Title ",
			keys: true,
			mouse: true,
			inputOnFocus: false,
			// Suppresses the scroll key bindings this widget inherits from its scrollable base.
			ignoreKeys: true,
			style: { border: { fg: "gray" } },
		}) as TextboxInterface;

		const descriptionInput = textarea({
			parent: form,
			top: 3,
			left: 1,
			right: 1,
			height: layout.descriptionHeight,
			border: ROUNDED_BORDER,
			label: " Description ",
			keys: true,
			mouse: true,
			inputOnFocus: false,
			scrollable: true,
			style: { border: { fg: "gray" } },
		}) as TextboxInterface;

		const dueDateInput = textbox({
			parent: form,
			top: 3 + layout.descriptionHeight,
			left: 1,
			right: 1,
			height: 3,
			border: ROUNDED_BORDER,
			label: " Due ",
			keys: true,
			mouse: true,
			inputOnFocus: false,
			ignoreKeys: true,
			style: { border: { fg: "gray" } },
		}) as TextboxInterface;

		const detailsGroup = box({
			parent: form,
			top: layout.detailsTop,
			left: 1,
			right: 1,
			height: layout.detailsHeight,
			border: ROUNDED_BORDER,
			label: " Details ",
			style: { border: { fg: theme.borderMuted } },
		}) as BoxInterface;
		// The selectors and buttons sit inside the details frame visually, but stay direct
		// children of the viewport: blessed drops grandchildren of a scrolled viewport, which
		// would make them invisible on short terminals.
		const createSelector = (label: string, value: string) =>
			box({
				parent: form,
				top: 0,
				left: 3,
				height: 1,
				content: selectorContent(label, value),
				keys: true,
				mouse: true,
			});
		const statusField = createSelector("Status", controller.values.status);
		const typeField = createSelector("Type", controller.values.type);
		const priorityField = createSelector("Priority", controller.values.priority);

		const actionsLabel = box({
			parent: form,
			top: layout.actionsTop,
			left: 1,
			height: 1,
			content: "Actions",
			style: { fg: "cyan", bold: true },
		});
		const createAction = box({
			parent: form,
			top: layout.actionsTop + 1,
			left: 2,
			width: 18,
			height: 1,
			align: "center",
			content: "Create task",
			keys: true,
			mouse: true,
			style: { fg: "green" },
		});
		const cancelAction = box({
			parent: form,
			top: layout.actionsTop + 1,
			left: 22,
			width: 14,
			height: 1,
			align: "center",
			content: "Cancel",
			keys: true,
			mouse: true,
			style: { fg: "gray" },
		});

		const errorBox = box({
			parent: popup,
			bottom: 1,
			left: 2,
			right: 2,
			height: 1,
			content: "",
			style: { fg: "red" },
		});

		const widgets: Record<TaskComposerField, BoxInterface | TextboxInterface> = {
			title: titleInput,
			description: descriptionInput,
			dueDate: dueDateInput,
			status: statusField,
			type: typeField,
			priority: priorityField,
			create: createAction,
			cancel: cancelAction,
		};
		/** Row of each field inside the scrollable viewport; selectors sit inside the details frame. */
		const getFieldTops = (): Record<TaskComposerField, number> => {
			const secondSelectorRow = layout.detailsTop + (layout.compact ? 2 : 1);
			const actionsRow = layout.actionsTop + (layout.compact ? 0 : 1);
			return {
				title: 0,
				description: 3,
				dueDate: 3 + layout.descriptionHeight,
				status: layout.detailsTop + 1,
				type: secondSelectorRow,
				priority: layout.stackSelectors ? secondSelectorRow + 1 : secondSelectorRow,
				create: actionsRow,
				cancel: actionsRow,
			};
		};
		const getFieldTop = (field: TaskComposerField): number => getFieldTops()[field];
		const setFieldGeometry = (
			widget: BoxInterface,
			geometry: { top: number; left: string | number; width: string | number; height?: number },
		) => {
			widget.top = geometry.top;
			widget.left = geometry.left;
			widget.width = geometry.width;
			if (geometry.height !== undefined) widget.height = geometry.height;
		};

		const setBorder = (widget: BoxInterface | TextboxInterface, active: boolean) => {
			const style = (widget.style ?? {}) as { border?: { fg?: string }; inverse?: boolean; bold?: boolean };
			const isTextInput = widget === titleInput || widget === descriptionInput || widget === dueDateInput;
			if (isTextInput) {
				style.border ??= {};
				style.border.fg = active ? "yellow" : "gray";
			}
			style.inverse = active && !isTextInput;
			style.bold = active && !isTextInput;
			widget.style = style;
		};

		const syncInputs = () => {
			controller.values.title = titleInput.getValue();
			controller.values.description = descriptionInput.getValue();
			controller.values.dueDate = dueDateInput.getValue();
		};
		const cancelInputIfReading = (input: TextboxInterface) => {
			if ((input as TextboxInterface & { _reading?: boolean })._reading) input.cancel();
		};
		const stopReadingText = () => {
			cancelInputIfReading(titleInput);
			cancelInputIfReading(descriptionInput);
			cancelInputIfReading(dueDateInput);
		};

		const scrollFieldIntoView = (field: TaskComposerField) => {
			const visibleHeight = typeof form.height === "number" ? form.height : 12;
			const target = Math.max(0, getFieldTop(field) - Math.max(0, visibleHeight - 3));
			form.childBase = Math.min(Math.max(0, layout.contentHeight - visibleHeight), target);
		};

		const applyLayout = () => {
			layout = getTaskComposerLayout(options.screen.width, options.screen.height, options);
			reflow(layout.popupWidth, layout.popupHeight, getTaskComposerHelpText(options.screen.width, layout.compact));
			descriptionInput.height = layout.descriptionHeight;
			dueDateInput.top = 3 + layout.descriptionHeight;
			detailsGroup.top = layout.detailsTop;
			detailsGroup.height = layout.detailsHeight;
			actionsLabel.top = layout.actionsTop;
			const mutableActionsLabel = actionsLabel as BoxInterface & { hide(): void; show(): void };
			if (layout.compact) mutableActionsLabel.hide();
			else mutableActionsLabel.show();
			const tops = getFieldTops();
			if (layout.compact) {
				setFieldGeometry(statusField, { top: tops.status, left: 3, width: "100%-6" });
				if (layout.stackSelectors) {
					setFieldGeometry(typeField, { top: tops.type, left: 3, width: "100%-6" });
					setFieldGeometry(priorityField, { top: tops.priority, left: 3, width: "100%-6" });
				} else {
					setFieldGeometry(typeField, { top: tops.type, left: 3, width: "44%" });
					setFieldGeometry(priorityField, { top: tops.priority, left: "50%", width: "44%" });
				}
				setFieldGeometry(createAction, { top: tops.create, left: 3, width: "44%" });
				setFieldGeometry(cancelAction, { top: tops.cancel, left: "50%", width: "44%" });
			} else {
				setFieldGeometry(statusField, { top: tops.status, left: 3, width: "30%" });
				setFieldGeometry(typeField, { top: tops.type, left: "35%", width: "30%" });
				setFieldGeometry(priorityField, { top: tops.priority, left: "67%", width: "30%" });
				setFieldGeometry(createAction, { top: tops.create, left: 2, width: 18 });
				setFieldGeometry(cancelAction, { top: tops.cancel, left: 22, width: 14 });
			}
			statusField.setContent(selectorContent("Status", controller.values.status));
			typeField.setContent(selectorContent("Type", controller.values.type));
			priorityField.setContent(selectorContent("Priority", controller.values.priority));
			scrollFieldIntoView(activeField);
		};

		const focusField = (field: TaskComposerField) => {
			if (activeField === "title" || activeField === "description" || activeField === "dueDate") {
				syncInputs();
				cancelInputIfReading(widgets[activeField] as TextboxInterface);
			}
			activeField = field;
			for (const [name, widget] of Object.entries(widgets) as Array<
				[TaskComposerField, BoxInterface | TextboxInterface]
			>) {
				setBorder(widget, name === field);
			}
			const widget = widgets[field];
			widget.focus();
			if (field === "title" || field === "description" || field === "dueDate") {
				(widget as TextboxInterface).readInput();
			}
			// blessed scrolls a focused widget into view using its offset within its immediate
			// parent, which is wrong for the grouped selectors and buttons, so correct it after.
			scrollFieldIntoView(field);
			options.screen.render();
		};

		const navigate = (direction: "up" | "down" | "left" | "right") => {
			let next = activeField;
			if (layout.compact) {
				if (activeField === "status" && direction === "up") next = "dueDate";
				if (activeField === "status" && direction === "down") next = "type";
				if (activeField === "type" && direction === "up") next = "status";
				if (activeField === "type" && direction === "down") next = layout.stackSelectors ? "priority" : "create";
				if (activeField === "type" && direction === "right" && !layout.stackSelectors) next = "priority";
				if (activeField === "priority" && direction === "up") next = layout.stackSelectors ? "type" : "status";
				if (activeField === "priority" && direction === "down") next = layout.stackSelectors ? "create" : "cancel";
				if (activeField === "priority" && direction === "left") next = "type";
				if (activeField === "create" && direction === "up") next = layout.stackSelectors ? "priority" : "type";
				if (activeField === "cancel" && direction === "up") next = "priority";
			} else {
				if (["status", "type", "priority"].includes(activeField)) {
					if (direction === "up") next = "dueDate";
					if (direction === "down") next = activeField === "priority" ? "cancel" : "create";
				}
				if (activeField === "create" && direction === "up") next = "status";
				if (activeField === "cancel" && direction === "up") next = "priority";
			}
			if (activeField === "status" && direction === "left") next = "status";
			if (activeField === "status" && direction === "right" && !layout.compact) next = "type";
			if (activeField === "type" && direction === "left" && !layout.compact) next = "status";
			if (activeField === "type" && direction === "right" && !layout.compact) next = "priority";
			if (activeField === "priority" && direction === "left" && !layout.compact) next = "type";
			if (activeField === "create" && direction === "right") next = "cancel";
			if (activeField === "cancel" && direction === "left") next = "create";
			if (next !== activeField) focusField(next);
		};

		/** Tab traversal: reading order, wrapping at both ends. */
		const moveFocus = (step: number) => {
			const index = FIELD_ORDER.indexOf(activeField);
			const next = FIELD_ORDER[(index + step + FIELD_ORDER.length) % FIELD_ORDER.length];
			if (next) focusField(next);
		};
		const onResize = () => {
			syncInputs();
			// Applying the layout brings the composer to the front, so it waits until a child popup closes.
			if (!childPopupOpen) applyLayout();
			options.screen.render();
		};
		/** Gives the keys back to the composer when a picker or a question closes, or when a save created nothing. */
		const returnFromChildPopup = (field: TaskComposerField) => {
			childPopupOpen = false;
			applyLayout();
			focusField(field);
		};
		let escapeHandler: () => false;

		const finish = (task: Task | null) => {
			if (settled) return;
			settled = true;
			options.screen.removeListener?.("resize", onResize);
			popup.unkey(["escape"], escapeHandler);
			for (const widget of Object.values(widgets)) {
				widget.unkey(["escape"], escapeHandler);
			}
			stopReadingText();
			close();
			resolve(task);
		};

		const showError = () => {
			errorBox.setContent(controller.error ? ` ${controller.error}` : "");
			options.screen.render();
		};

		const submit = async () => {
			if (childPopupOpen) return;
			syncInputs();
			errorBox.setContent(" Creating task...");
			options.screen.render();
			childPopupOpen = true;
			stopReadingText();
			const task = await controller.create((input) =>
				saveWithCompletionPrompt(options.screen, (force) => options.persist({ ...input, ...(force && { force }) })),
			);
			if (task) {
				finish(task);
				return;
			}
			showError();
			if (controller.error.startsWith("Due date")) returnFromChildPopup("dueDate");
			else if (!controller.values.title.trim()) returnFromChildPopup("title");
			else returnFromChildPopup("create");
		};

		const openPicker = async (field: "status" | "type" | "priority") => {
			if (childPopupOpen) return;
			syncInputs();
			childPopupOpen = true;
			const currentValue = controller.values[field];
			const choices =
				field === "status"
					? getTaskComposerStatusChoices(options.statuses)
					: field === "type"
						? getTaskComposerTypeChoices(options.types)
						: getTaskComposerPriorityChoices(options.priorities);
			try {
				const selected = await openSingleSelectFilterPopup({
					screen: options.screen,
					title: field === "status" ? "Task Status" : field === "type" ? "Task Type" : "Task Priority",
					choices,
					selectedValue: currentValue,
				});
				if (selected !== null) {
					controller.values[field] = selected;
					const fieldLabel = field === "status" ? "Status" : field === "type" ? "Type" : "Priority";
					widgets[field].setContent(selectorContent(fieldLabel, selected));
				}
			} finally {
				returnFromChildPopup(field);
			}
		};

		cancel = async () => {
			if (childPopupOpen) return;
			syncInputs();
			if (controller.hasUnsavedInput()) {
				childPopupOpen = true;
				stopReadingText();
				const discard = await confirmDiscard({
					screen: options.screen,
					title,
					message: "Discard this unsaved task?",
				});
				if (!discard) {
					returnFromChildPopup(activeField);
					return;
				}
			}
			finish(null);
		};

		escapeHandler = () => {
			void cancel();
			return false;
		};
		popup.key(["escape"], escapeHandler);
		for (const widget of Object.values(widgets)) {
			widget.key(["escape"], escapeHandler);
			widget.key(["tab"], () => {
				moveFocus(1);
				return false;
			});
			widget.key(["S-tab"], () => {
				moveFocus(-1);
				return false;
			});
		}

		let cursorBeforeKey: { y: number; lines: number } | null = null;
		for (const input of [titleInput, descriptionInput, dueDateInput] as ComposerInput[]) {
			bindComposerInput(input, options.screen, syncInputs);
			input.on("keypress", () => {
				cursorBeforeKey = {
					y: input.getCursor?.().y ?? 0,
					lines: Math.max(1, input._clines?.length ?? input.getValue().split("\n").length),
				};
				controller.error = "";
				errorBox.setContent("");
			});
		}
		titleInput.key(["down"], () => {
			focusField("description");
			return false;
		});
		titleInput.on("submit", () => focusField("description"));
		descriptionInput.key(["up"], () => {
			const cursor = cursorBeforeKey;
			if (cursor && cursor.y <= -(cursor.lines - 1)) focusField("title");
			return false;
		});
		descriptionInput.key(["down"], () => {
			if (cursorBeforeKey?.y === 0) focusField("dueDate");
			return false;
		});
		dueDateInput.key(["up"], () => {
			focusField("description");
			return false;
		});
		dueDateInput.key(["down"], () => {
			focusField("status");
			return false;
		});
		dueDateInput.on("submit", () => focusField("status"));

		for (const field of ["status", "type", "priority"] as const) {
			const widget = widgets[field];
			widget.key(["enter", "space"], () => {
				void openPicker(field);
				return false;
			});
		}

		// Pointer activation uses the same transition as keyboard navigation so text inputs
		// enter read mode and every field has one source of truth for focus styling and scrolling.
		for (const field of ["title", "description", "dueDate", "status", "type", "priority"] as const) {
			widgets[field].on("click", () => {
				focusField(field);
				if (field === "status" || field === "type" || field === "priority") void openPicker(field);
				// The screen otherwise auto-focuses clickable widgets after this event bubbles,
				// which blurs a text field immediately after readInput starts.
				return false;
			});
		}

		for (const field of ["status", "type", "priority", "create", "cancel"] as const) {
			const widget = widgets[field];
			for (const direction of ["up", "down", "left", "right"] as const) {
				widget.key([direction], () => {
					navigate(direction);
					return false;
				});
			}
		}

		createAction.key(["enter", "space"], () => {
			void submit();
			return false;
		});
		createAction.on("click", () => void submit());
		cancelAction.key(["enter", "space"], () => {
			void cancel();
			return false;
		});
		cancelAction.on("click", () => void cancel());

		options.screen.on("resize", onResize);
		applyLayout();
		setImmediate(() => focusField("title"));
	});
}
