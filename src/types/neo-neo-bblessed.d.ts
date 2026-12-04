declare module "neo-neo-bblessed" {
	/** Render literal braces in a widget with Blessed tag parsing enabled. */
	export const helpers: { escape(text: string): string };
	export interface ProgramInterface {
		destroy(): void;
		/** True while the terminal is reporting mouse events to the program. */
		mouseEnabled?: boolean;
		disableMouse(): void;
		enableMouse(): void;
		hideCursor(): void;
		showCursor(): void;
		input: NodeJS.EventEmitter;
		/** True when the process is running inside tmux, so writes need DCS passthrough. */
		tmux: boolean;
		/** Writes straight to the output stream, unbuffered. */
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
		program?: ProgramInterface;
		title?: string;
		[key: string]: unknown;
	}

	export interface ScreenInterface {
		program: ProgramInterface;
		/** The widget that receives key presses, if any widget has focus. */
		focused?: ElementInterface;
		key(keys: string | string[], callback: (...args: unknown[]) => void): void;
		unkey(keys: string | string[], callback: (...args: unknown[]) => void): void;
		on(event: string, callback: (...args: unknown[]) => void): void;
		append(el: ElementInterface): void;
		render(): void;
		destroy(): void;
		clearRegion(x1: number, x2: number, y1: number, y2: number): void;
		width: number;
		height: number;
		emit(event: string): void;
		title?: string;
		leave(): void;
		enter(): void;
	}

	export interface ElementInterface {
		setContent(content: string): void;
		focus(): void;
		key(keys: string | string[], callback: (...args: unknown[]) => void): void;
		unkey(keys: string | string[], callback: (...args: unknown[]) => void): void;
		on(
			event: string,
			callback:
				| ((ch: string, key: { name: string; ctrl?: boolean; meta?: boolean }) => void)
				| ((...args: unknown[]) => void),
		): void;
		destroy(): void;
		setFront?: () => void;
		setScrollPerc?: (value: number) => void;
		getLines: () => string[];
		width?: number | string;
		height?: number | string;
		top?: number | string;
		left?: number | string;
		bottom?: number | string;
		right?: number | string;
		options: { wrap?: boolean };
		style?: unknown;
		[key: string]: unknown;
	}

	export interface BoxInterface extends ElementInterface {
		setLabel?(label: string): void;
	}
	export interface LineInterface extends ElementInterface {}
	export interface ListInterface extends ElementInterface {
		setItems(items: string[]): void;
		select(i: number): void;
		selected?: number;
		items: Array<unknown>;
		style: { selected?: { bg?: string } } & Record<string, unknown>;
	}
	export interface ScrollableTextInterface extends ElementInterface {}
	export interface ScrollableBoxInterface extends BoxInterface {
		getScroll(): number;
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
	export interface TextareaInterface extends TextboxInterface {}

	export function screen(options?: ScreenOptions): ScreenInterface;
	export function program(options?: Record<string, unknown>): ProgramInterface;
	export function box(options?: Record<string, unknown>): BoxInterface;
	export function line(options?: Record<string, unknown>): LineInterface;
	export function list(options?: Record<string, unknown>): ListInterface;
	export function scrollablebox(options?: Record<string, unknown>): ScrollableBoxInterface;
	export function scrollabletext(options?: Record<string, unknown>): ScrollableTextInterface;
	export function log(options?: Record<string, unknown>): LogInterface;
	export function textbox(options?: Record<string, unknown>): TextboxInterface;
	export function textarea(options?: Record<string, unknown>): TextareaInterface;
}
