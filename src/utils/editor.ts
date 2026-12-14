import { writeSync } from "node:fs";
import { platform } from "node:os";
import { basename, isAbsolute } from "node:path";
import type { BacklogConfig } from "../types/index.ts";

export interface EditorScreen {
	program: {
		input?: NodeJS.EventEmitter & { setRawMode?(enabled: boolean): void };
		mouseEnabled?: boolean;
		enableMouse(): void;
		pause?: () => (() => void) | undefined;
		flush?: () => void;
		put?: {
			keypad_local?: () => void;
			keypad_xmit?: () => void;
		};
	};
	leave(): void;
	enter(): void;
	render(): void;
}

/** Give the editor the terminal until the view can accept input again. A
 * confirmation may need the screen back before the edit finishes. */
export function releaseTerminalForEditor(screen: EditorScreen) {
	const { program } = screen;
	// leave() turns off mouse reporting. enter() does not restore it.
	const mouseWasEnabled = program.mouseEnabled === true;
	screen.leave();
	program.put?.keypad_local?.();
	program.flush?.();
	// Reset formatting, cursor visibility, cursor keys and numeric keypad.
	writeSync(1, "\u001b[0m\u001b[?25h\u001b[?1l\u001b>");
	const resume = program.pause?.();
	let restored = false;
	return {
		// Keep the stream paused until the screen is ready. In normal
		// terminal mode Ctrl+C would discard any keys typed during the save.
		bufferInput() {
			program.input?.setRawMode?.(true);
		},
		restore() {
			if (restored) return;
			restored = true;
			resume?.();
			screen.enter();
			if (mouseWasEnabled) program.enableMouse();
			program.put?.keypad_xmit?.();
			program.flush?.();
			screen.render();
		},
	};
}

/**
 * Get the default editor based on the operating system
 */
function getPlatformDefaultEditor(): string {
	const os = platform();
	switch (os) {
		case "win32":
			return "notepad";
		case "darwin":
			// macOS typically has nano available
			return "nano";
		case "linux":
			return "nano";
		default:
			// Fallback to vi which is available on most unix systems
			return "vi";
	}
}

/** Where the editor command came from: the EDITOR variable, the defaultEditor setting, or the platform default. */
type EditorSource = "EDITOR" | "defaultEditor" | "platform";

/**
 * Resolve the editor command based on configuration, environment, and platform defaults
 * Priority: EDITOR env var -> config.defaultEditor -> platform default
 */
export function resolveEditor(config?: BacklogConfig | null): { command: string; source: EditorSource } {
	// First check environment variable
	const editorEnv = process.env.EDITOR;
	if (editorEnv) {
		return { command: editorEnv, source: "EDITOR" };
	}

	// Then check config
	if (config?.defaultEditor) {
		return { command: config.defaultEditor, source: "defaultEditor" };
	}

	// Finally use platform default
	return { command: getPlatformDefaultEditor(), source: "platform" };
}

/** The program and its arguments in an editor setting such as "code --wait". Every editor launch splits it this way. */
function editorCommand(editor: string): [program: string, ...args: string[]] {
	const [program = editor, ...args] = editor.split(" ");
	return [program, ...args];
}

/**
 * Check if an editor command is available on the system
 */
type EditorCommandLookup = (command: string) => Promise<boolean>;

async function lookupEditorCommand(command: string): Promise<boolean> {
	return Bun.which(command) !== null;
}

export async function isEditorAvailable(
	editor: string,
	lookupCommand: EditorCommandLookup = lookupEditorCommand,
): Promise<boolean> {
	try {
		const [program] = editorCommand(editor);
		return await lookupCommand(program);
	} catch {
		return false;
	}
}

/** Wait for the edit to finish before the terminal reads or removes the file. */
export async function openInEditor(filePath: string, config?: BacklogConfig | null): Promise<boolean> {
	const editor = resolveEditor(config).command;

	try {
		const [command, ...args] = editorCommand(editor);

		// Rider's launcher otherwise exits as soon as the window opens.
		if (programName(command).toLowerCase() === "rider" && !args.includes("--wait") && !args.includes("-w")) {
			args.unshift("--wait");
		}

		const subprocess = Bun.spawn([command, ...args, filePath], {
			stdin: "inherit",
			stdout: "inherit",
			stderr: "inherit",
		});

		const exitCode = await subprocess.exited;
		return exitCode === 0;
	} catch (error) {
		console.error(`Failed to open editor: ${error}`);
		return false;
	}
}

/** The name of an editor's program, without its folder or a Windows .exe: "/usr/bin/vim" is "vim". */
function programName(program: string): string {
	return basename(program).replace(/\.exe$/i, "");
}

/** Editors that only run inside a terminal, by program name. */
const TERMINAL_EDITORS = new Set(["vi", "vim", "nvim", "nano", "pico", "micro", "hx", "kak", "joe", "ne", "mg", "ed"]);

/** Whether an editor command needs a terminal: a terminal editor, or Emacs told to run in the terminal. */
function needsTerminal([program, ...args]: string[]): boolean {
	const name = programName(program ?? "");
	if (TERMINAL_EDITORS.has(name)) return true;
	if (name === "emacs") return args.includes("-nw") || args.includes("--no-window-system");
	if (name === "emacsclient") return args.includes("-t") || args.includes("-nw") || args.includes("--tty");
	return false;
}

/** How long the browser server waits for an editor that fails as soon as it starts. */
const FAILED_START_WAIT_MS = 1000;

type EditorStart = { started: true } | { started: false; reason: string };

/**
 * Opens a file for a request from the browser, with the editor the CLI would use (resolveEditor). The browser server
 * has no terminal to lend, so a terminal editor is not started; the reason names it and where it came from. Any other
 * editor starts in its own process group with no input or output, so the request never waits for it to close and
 * stopping the server does not close it. An editor that exits with an error within a second is reported; one that is
 * still running then is the editor the person asked for, and is left alone.
 *
 * `filePath` must be an absolute path that the caller has checked: a file of the project from resolveProjectFile, or
 * the file of a record that core found. It is given to the editor as its last argument, and an absolute path cannot be
 * taken for an option of the editor. The editor runs in `workingDirectory`, the project root, rather than the server's
 * own working directory, which the server can change (BACKLOG_BUNDLE_ASSET_DIR).
 */
export async function startEditorWithoutTerminal(
	filePath: string,
	config: BacklogConfig | null,
	workingDirectory: string,
): Promise<EditorStart> {
	if (!isAbsolute(filePath)) throw new Error(`The editor opens absolute paths only: ${filePath}`);
	const editor = resolveEditor(config);
	const [program, ...args] = editorCommand(editor.command);
	const origin = {
		EDITOR: "It is set by the EDITOR environment variable.",
		defaultEditor: "It is set by defaultEditor in the Backlog.md configuration.",
		platform: "It is the default editor when neither EDITOR nor defaultEditor is set.",
	}[editor.source];

	if (needsTerminal([program, ...args])) {
		return {
			started: false,
			reason: `${programName(program)} runs in a terminal, so the browser cannot open it. ${origin}`,
		};
	}
	const executable = Bun.which(program, { cwd: workingDirectory });
	if (!executable) {
		return { started: false, reason: `${program} is not installed or not on the PATH of the server. ${origin}` };
	}

	let editorProcess: Bun.Subprocess;
	try {
		editorProcess = Bun.spawn([executable, ...args, filePath], {
			cwd: workingDirectory,
			stdin: "ignore",
			stdout: "ignore",
			stderr: "ignore",
			detached: true,
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { started: false, reason: `${program} could not be started: ${message}. ${origin}` };
	}
	editorProcess.unref();

	const exitCode = await Promise.race([editorProcess.exited, Bun.sleep(FAILED_START_WAIT_MS).then(() => null)]);
	if (exitCode !== null && exitCode !== 0) {
		return { started: false, reason: `${program} stopped with exit code ${exitCode}. ${origin}` };
	}
	return { started: true };
}
