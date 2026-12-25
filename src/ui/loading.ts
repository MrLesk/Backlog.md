import { box, log } from "neo-neo-bblessed";
import { getTuiTheme, ROUNDED_BORDER } from "./theme.ts";
import { type BoxInterface, createScreen, type LogInterface, type ScreenInterface } from "./tui.ts";

/**
 * Interface for loading screens that can be updated with progress messages.
 */
export interface LoadingScreen {
	/** Update the loading screen with a new progress message */
	update: (message: string) => void;
	/** Close the loading screen and clean up resources */
	close: () => void;
}

const SPINNER_CHARS = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_INTERVAL_MS = 100;

/**
 * Create a loading screen that can be updated with progress messages.
 * Falls back to console output in non-TTY environments.
 */
export async function createLoadingScreen(initialMessage: string): Promise<LoadingScreen | null> {
	if (!process.stdout.isTTY) {
		console.log(`${initialMessage}...`);
		return {
			update: (msg) => console.log(`  ${msg}...`),
			close: () => {},
		};
	}

	const theme = getTuiTheme();
	const screen: ScreenInterface = createScreen({ title: "Loading..." }, "loading");
	let closed = false;

	const terminalWidth = process.stdout.columns || 80;
	const boxWidth = Math.min(70, Math.max(24, terminalWidth - 8));

	const loadingBox = box({
		parent: screen,
		top: "center",
		left: "center",
		width: boxWidth,
		height: 6,
		border: ROUNDED_BORDER,
		style: {
			bg: "default",
			border: { fg: theme.borderFocus },
		},
		label: ` ${SPINNER_CHARS[0]} Loading `,
		scrollable: true,
		alwaysScroll: true,
		tags: false,
		wrap: false,
		autoPadding: false,
	}) as BoxInterface;

	let spinnerIndex = 0;
	const spinnerInterval = setInterval(() => {
		spinnerIndex = (spinnerIndex + 1) % SPINNER_CHARS.length;
		const spinnerChar = SPINNER_CHARS[spinnerIndex];
		loadingBox.setLabel?.(` ${spinnerChar} Loading `);
		screen.render();
	}, SPINNER_INTERVAL_MS);

	const close = () => {
		if (!closed) {
			closed = true;
			clearInterval(spinnerInterval);
			screen.destroy();
		}
	};

	screen.key(["escape", "C-c", "q"], () => {
		if (!closed) {
			close();
			process.exit(0);
		}
	});

	const messages = log({
		parent: loadingBox,
		top: 0,
		left: 2,
		width: "100%-6",
		height: "100%-2",
		tags: true,
		style: { bg: "default", fg: "default" },
		wrap: true,
	}) as LogInterface;

	messages.log(initialMessage);
	screen.render();

	await new Promise((resolve) => setTimeout(resolve, 10));

	return {
		update: (message: string) => {
			if (!closed) {
				messages.log(message);
				screen.render();
			}
		},
		close,
	};
}
