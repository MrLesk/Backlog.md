/*
 * Core wrapper around the `neo-neo-bblessed` 2.0 terminal UI engine.
 *
 * With Bun's `--compile` the zero-dependency package is bundled directly,
 * falling back to plain text when not running in a TTY.
 */

import { stdin as input, stdout as output } from "node:process";
import { screen as blessedScreen, box, program as createBlessedProgram, markdownview } from "neo-neo-bblessed";
import { runUiStartup } from "./startup.ts";
import { applyBacklogTheme, getTuiTheme, tuiFg } from "./theme.ts";

export interface MouseEventData {
	x: number;
	y: number;
	action?: "mousedown" | "mouseup" | "mousemove" | "wheelup" | "wheeldown";
	button?: "left" | "middle" | "right" | "unknown";
	shift?: boolean;
	ctrl?: boolean;
	meta?: boolean;
}

export interface ProgramInterface {
	emit(
		event: "keypress",
		ch: string,
		key: { name: string; full: string; shift: boolean; ctrl: boolean; meta: boolean },
	): void;
	destroy(): void;
	mouseEnabled?: boolean;
	disableMouse(): void;
	enableMouse(): void;
	hideCursor(): void;
	showCursor(): void;
	copyToClipboard?(text: string): boolean;
	input: NodeJS.EventEmitter;
	tmux: boolean;
	write(text: string): boolean;
	pause?: () => (() => void) | undefined;
	flush?: () => void;
	put?: {
		keypad_local?: () => void;
		keypad_xmit?: () => void;
	};
}

export interface ScreenOptions {
	smartCSR?: boolean;
	fullUnicode?: boolean;
	syncOutput?: boolean;
	bracketedPaste?: boolean;
	program?: ProgramInterface;
	title?: string;
	[key: string]: unknown;
}

export interface ElementInterface {
	setContent(content: string): void;
	focus(): void;
	key(keys: string | string[], callback: (...args: unknown[]) => unknown): void;
	unkey(keys: string | string[], callback: (...args: unknown[]) => unknown): void;
	// biome-ignore lint/suspicious/noExplicitAny: Blessed event listeners take heterogeneous event payloads.
	on(event: string, callback: (...args: any[]) => unknown): void;
	removeListener?(event: string, callback: (...args: unknown[]) => unknown): void;
	destroy(): void;
	hide?(): void;
	show?(): void;
	setFront?: () => void;
	setBack?: () => void;
	setScroll?(offset: number): void;
	setScrollPerc?: (value: number) => void;
	scroll?(offset: number): void;
	getScroll?(): number;
	getScrollHeight?(): number;
	getLines: () => string[];
	/** The lines after wrapping to the width of the element. */
	getScreenLines: () => string[];
	width?: number | string;
	height?: number | string;
	top?: number | string;
	left?: number | string;
	bottom?: number | string;
	right?: number | string;
	aleft?: number;
	atop?: number;
	lpos?: { xi: number; xl: number; yi: number; yl: number };
	children?: ElementInterface[];
	parent?: ElementInterface | ScreenInterface | null;
	screen?: ScreenInterface;
	content?: string;
	options: { wrap?: boolean; label?: string; [key: string]: unknown };
	style: { border?: { fg?: string; bg?: string }; [key: string]: unknown };
	[key: string]: unknown;
}

export interface ScreenInterface {
	program: ProgramInterface;
	focused?: ElementInterface;
	children?: ElementInterface[];
	key(keys: string | string[], callback: (...args: unknown[]) => unknown): void;
	unkey(keys: string | string[], callback: (...args: unknown[]) => unknown): void;
	on(event: string, callback: (...args: unknown[]) => unknown): void;
	removeListener?(event: string, callback: (...args: unknown[]) => unknown): void;
	append(el: ElementInterface): void;
	render(): void;
	requestRender?(): void;
	destroy(): void;
	clearRegion(x1: number, x2: number, y1: number, y2: number): void;
	copyToClipboard?(text: string): boolean;
	width: number;
	height: number;
	emit(event: string, ...args: unknown[]): void;
	title?: string;
	/** While true, keys, clicks and the wheel do nothing. */
	lockKeys: boolean;
	leave(): void;
	enter(): void;
}

export interface BoxInterface extends ElementInterface {
	setLabel?(label: string): void;
}

export interface LineInterface extends ElementInterface {}

export interface ListSelectedStyle {
	bg?: string;
	fg?: string;
	inverse?: boolean;
	bold?: boolean;
}

export interface ListInterface extends ElementInterface {
	setItems(items: string[]): void;
	setItem?(index: number, content: string): void;
	select(i: number): void;
	selected?: number;
	items: ElementInterface[];
	style: { selected?: ListSelectedStyle } & Record<string, unknown>;
}

export interface ScrollableTextInterface extends ElementInterface {}

export interface ScrollableBoxInterface extends BoxInterface {
	childBase: number;
	getScroll(): number;
	getScrollHeight(): number;
	scrollTo(index: number): void;
}

export interface LogInterface extends ElementInterface {
	log(message: string): void;
}

export interface TextboxInterface extends ElementInterface {
	value?: string;
	getValue(): string;
	setValue(value: string): void;
	clearValue(): void;
	submit(): void;
	cancel(): void;
	readInput(callback?: (error?: Error, value?: string) => void): void;
}

export interface TextareaInterface extends TextboxInterface {
	getCursor(): { x: number; y: number };
}

export interface TextInputInterface extends BoxInterface {
	getValue(): string;
	setValue(value: string): void;
	clearValue(): void;
}

export interface MarkdownViewInterface extends ScrollableBoxInterface {
	setMarkdown(markdown: string): void;
	refreshMarkdown(width?: number): void;
}

function configureSgrMouse(program: ProgramInterface): ProgramInterface {
	const internal = program as ProgramInterface & {
		isVTE?: boolean;
		_sgrConfigured?: boolean;
		setMouse?: (opt: Record<string, boolean>, enable: boolean) => void;
	};
	if (internal._sgrConfigured) return program;
	internal._sgrConfigured = true;
	// Treat button-held motion codes (32/36/40/48) as mousemove rather than spurious mousedown events.
	internal.isVTE = true;
	if (typeof internal.setMouse === "function") {
		const setMouse = internal.setMouse.bind(internal);
		program.enableMouse = () => {
			setMouse(
				{
					vt200Mouse: true,
					cellMotion: true,
					allMotion: true,
					utfMouse: false,
					sgrMouse: true,
				},
				true,
			);
		};
	}
	return program;
}

export function createProgram(options?: Record<string, unknown>): ProgramInterface {
	return configureSgrMouse(
		(createBlessedProgram as unknown as (opts?: Record<string, unknown>) => ProgramInterface)(options),
	);
}

type ErrorConstructor = new () => unknown;

function constructError(value: unknown): Error | undefined {
	if (typeof value !== "function") {
		return undefined;
	}

	try {
		const candidate = new (value as ErrorConstructor)();
		return candidate instanceof Error ? candidate : undefined;
	} catch {
		return undefined;
	}
}

function normalizeToError(value: unknown): Error {
	if (value instanceof Error) {
		return value;
	}

	const constructed = constructError(value);
	if (constructed) {
		return constructed;
	}

	return new Error(String(value ?? "Unknown screen error"));
}

/**
 * Add pageup/pagedown/home/end scroll keybindings to a scrollable widget.
 * Blessed's built-in `keys: true` / `vi: true` only handle arrow keys and
 * Ctrl+D/U; this fills in standard terminal navigation keys.
 */
export function addScrollKeys(
	widget: { height?: number | string; key: (keys: string[], fn: () => boolean | undefined) => void },
	screen: ScreenInterface,
): void {
	const scrollable = widget as unknown as {
		scroll?: (offset: number) => void;
		setScroll?: (offset: number) => void;
		setScrollPerc?: (perc: number) => void;
	};

	const pageAmount = () => {
		const height = typeof widget.height === "number" ? widget.height : 0;
		return height > 0 ? Math.max(1, height - 3) : 0;
	};

	widget.key(["pageup"], () => {
		const delta = pageAmount();
		if (delta > 0) {
			scrollable.scroll?.(-delta);
			screen.render();
		}
		return false;
	});
	widget.key(["pagedown"], () => {
		const delta = pageAmount();
		if (delta > 0) {
			scrollable.scroll?.(delta);
			screen.render();
		}
		return false;
	});
	widget.key(["home"], () => {
		scrollable.setScroll?.(0);
		screen.render();
		return false;
	});
	widget.key(["end"], () => {
		scrollable.setScrollPerc?.(100);
		screen.render();
		return false;
	});
}

/** Remove C0 controls, DEL, and C1 controls so they can never reach the terminal title. */
function stripControlCharacters(value: string): string {
	return Array.from(value)
		.filter((character) => {
			const code = character.codePointAt(0) ?? 0;
			return code > 0x1f && code !== 0x7f && !(code >= 0x80 && code <= 0x9f);
		})
		.join("");
}

/**
 * Terminal/window title for a TUI surface, so parallel terminals can be told apart.
 */
export function formatTuiTitle(view: string, projectName?: string): string {
	const name = stripControlCharacters(projectName ?? "").trim();
	const usableName = name && name.toLowerCase() !== "untitled project" ? name : "";
	return stripControlCharacters(usableName ? `${usableName} - ${view}` : `Backlog ${view}`);
}

const PUSH_WINDOW_TITLE = "\x1b[22;0t";
const POP_WINDOW_TITLE = "\x1b[23;0t";
const CLEAR_WINDOW_TITLE = "\x1b]0;\x07";

function writeTerminalControl(program: ProgramInterface, sequence: string): void {
	program.write(program.tmux ? `\x1bPtmux;\x1b${sequence.replaceAll("\x1b\\", "\x07")}\x1b\\` : sequence);
}

/**
 * Keep shared stdin listeners alive while a TUI session suspends or replaces a screen.
 */
export function keepTuiInputAlive(
	sessionInput: NodeJS.ReadStream = input,
	sessionOutput: NodeJS.WriteStream = output,
): () => void {
	const program: ProgramInterface = createProgram({
		tput: false,
		input: sessionInput,
		output: sessionOutput,
	});
	let released = false;

	const release = () => {
		if (released) return;
		released = true;
		process.removeListener("exit", release);
		program.destroy();
	};

	process.once("exit", release);
	return release;
}

const ASCII_ARROWS = { "↑": "^", "→": ">", "↓": "v", "←": "<" };

export function createScreen(
	options: Partial<ScreenOptions> = {},
	kind: "interactive" | "loading" = "interactive",
): ScreenInterface {
	if (kind === "interactive") runUiStartup();
	const program: ProgramInterface = configureSgrMouse(options.program ?? createProgram({ tput: false }));

	const managesWindowTitle = typeof options.title === "string" && options.title.length > 0;
	if (managesWindowTitle) {
		writeTerminalControl(program, PUSH_WINDOW_TITLE);
	}

	const screen = blessedScreen({
		smartCSR: true,
		fullUnicode: true,
		syncOutput: true,
		bracketedPaste: true,
		program,
		...options,
	}) as ScreenInterface;

	applyBacklogTheme(screen);

	const maybeTput = (screen as unknown as { tput?: { utoa?: Record<string, string>; colors?: number } }).tput;
	if (maybeTput?.utoa) {
		Object.assign(maybeTput.utoa, ASCII_ARROWS);
	}

	if (managesWindowTitle) {
		let restoredWindowTitle = false;
		screen.on("destroy", () => {
			if (restoredWindowTitle) {
				return;
			}
			restoredWindowTitle = true;
			writeTerminalControl(program, CLEAR_WINDOW_TITLE);
			writeTerminalControl(program, POP_WINDOW_TITLE);
		});
	}

	if (process.env.DEBUG) {
		console.error(`[TUI debug] tput.colors=${maybeTput?.colors}, TERM=${process.env.TERM}`);
	}

	screen.on("error", (err: unknown) => {
		const normalizedError = normalizeToError(err);
		if (process.env.DEBUG) {
			console.warn("TUI screen error", normalizedError);
		}
		throw normalizedError;
	});

	return screen;
}

// Display Markdown or long content in a rich scrollable viewer with keyboard and mouse controls.
export async function scrollableViewer(content: string, editable = false): Promise<"close" | "edit"> {
	if (output.isTTY === false) {
		console.log(content);
		return "close";
	}

	return new Promise((resolve) => {
		const theme = getTuiTheme();
		const screen = createScreen({
			style: { bg: "default", fg: "default" },
		});

		let settled = false;
		const finish = (action: "edit" | "close") => {
			if (settled) return;
			settled = true;
			screen.destroy();
			resolve(action);
		};
		screen.key(["escape", "q", "C-c"], () => finish("close"));
		if (editable) {
			screen.key(["e", "E"], () => finish("edit"));
			const footer = box({
				parent: screen,
				left: 0,
				bottom: 0,
				width: "100%",
				height: 1,
				tags: true,
				mouse: true,
				content: ` ${tuiFg("[e]", theme.accentText)}Edit   ${tuiFg("[q]", theme.accentText)}Close`,
			}) as BoxInterface;
			footer.on("click", (mouse: MouseEventData) => {
				const relX = mouse.x - (footer.aleft ?? 0);
				if (relX >= 0 && relX <= 9) finish("edit");
				else if (relX >= 10 && relX <= 20) finish("close");
			});
		}

		const viewer = markdownview({
			parent: screen,
			markdown: content,
			keys: true,
			vi: true,
			mouse: true,
			width: "100%",
			height: editable ? "100%-1" : "100%",
			padding: { left: 1, right: 1 },
			wrap: true,
			scrollbar: { ch: " ", inverse: true },
			style: { bg: "default", fg: "default", scrollbar: { bg: theme.borderMuted } },
		}) as MarkdownViewInterface;

		addScrollKeys(viewer, screen);
		viewer.focus();
		screen.render();
	});
}
