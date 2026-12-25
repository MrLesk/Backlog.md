import { applyTheme, createTheme, type Theme } from "neo-neo-bblessed";

export type TuiColorMode = "auto" | "dark" | "light" | "ansi" | "none";
export type ResolvedTuiColorMode = "dark" | "light" | "ansi" | "none";

export interface BacklogTuiTheme {
	readonly mode: ResolvedTuiColorMode;
	readonly configuredMode: TuiColorMode;
	readonly canvasBg: "default";
	readonly ink: "default";
	readonly muted: string;
	readonly accent: string;
	readonly accentText: string;
	readonly accentPillBg: string;
	readonly accentPillFg: string;
	readonly borderMuted: string;
	readonly borderFocus: string;
	readonly waiting: string;
	readonly danger: string;
	readonly success: string;
	readonly info: string;
	readonly chartPalette: readonly string[];
}

export const ROUNDED_BORDER = { type: "rounded" as const };

const TRUECOLOR_TERMS = ["kitty", "ghostty", "wezterm", "alacritty", "direct", "truecolor", "foot", "contour"];
const TRUECOLOR_PROGRAMS = new Set([
	"ghostty",
	"WezTerm",
	"iTerm.app",
	"vscode",
	"Hyper",
	"Alacritty",
	"WarpTerminal",
	"Rio",
	"Tabby",
]);

let configuredColorMode: TuiColorMode = "auto";

export function detectTrueColorSupport(env: NodeJS.ProcessEnv = process.env): boolean {
	const colorTerm = (env.COLORTERM ?? "").toLowerCase();
	if (colorTerm.includes("truecolor") || colorTerm.includes("24bit")) return true;
	if (env.TERM_PROGRAM && TRUECOLOR_PROGRAMS.has(env.TERM_PROGRAM)) return true;
	if (env.WT_SESSION) return true;
	const term = (env.TERM ?? "").toLowerCase();
	return TRUECOLOR_TERMS.some((token) => term.includes(token));
}

export function detectTerminalPolarity(env: NodeJS.ProcessEnv = process.env): "dark" | "light" {
	const explicitHint = `${env.TERMINAL_THEME ?? ""} ${env.APPLE_TERMINAL_THEME ?? ""} ${env.ITERM_PROFILE ?? ""}`
		.trim()
		.toLowerCase();
	if (explicitHint.includes("light") || explicitHint.includes("paper") || explicitHint.includes("day")) {
		return "light";
	}
	const colorFgBg = env.COLORFGBG?.trim();
	if (colorFgBg) {
		const parts = colorFgBg
			.split(";")
			.map((part) => Number.parseInt(part, 10))
			.filter((n) => !Number.isNaN(n));
		const bg = parts.at(-1);
		if (bg !== undefined && (bg === 7 || bg === 15 || (bg >= 224 && bg <= 231) || bg >= 250)) {
			return "light";
		}
	}
	return "dark";
}

export function resolveTuiColorMode(
	mode: TuiColorMode = configuredColorMode,
	env: NodeJS.ProcessEnv = process.env,
): ResolvedTuiColorMode {
	if (env.NO_COLOR || env.TERM === "dumb") return "none";
	const envOverride = env.BACKLOG_TUI_THEME?.trim().toLowerCase();
	const effective =
		mode === "auto" &&
		(envOverride === "dark" || envOverride === "light" || envOverride === "ansi" || envOverride === "none")
			? (envOverride as ResolvedTuiColorMode)
			: mode;
	if (effective !== "auto") return effective;
	const term = (env.TERM ?? "").toLowerCase();
	if (term === "linux" || term === "vt100" || term.endsWith("-16color")) {
		return "ansi";
	}
	if (!detectTrueColorSupport(env) && !term.includes("256color")) {
		return "ansi";
	}
	return detectTerminalPolarity(env);
}

const DARK_PALETTE = {
	muted: "#8499AA",
	accent: "#00C0C9",
	accentText: "#2ED3DB",
	accentPillBg: "#008A93",
	accentPillFg: "#FFFFFF",
	borderMuted: "#2E475C",
	borderFocus: "#00C0C9",
	waiting: "#F2B552",
	danger: "#F28B82",
	success: "#34D399",
	info: "#79C0FF",
	chartPalette: ["#00C0C9", "#34D399", "#F2B552", "#79C0FF", "#F28B82", "#A78BFA"] as const,
};

const LIGHT_PALETTE = {
	muted: "#54687A",
	accent: "#008A93",
	accentText: "#00717A",
	accentPillBg: "#00717A",
	accentPillFg: "#FFFFFF",
	borderMuted: "#94A3B8",
	borderFocus: "#008A93",
	waiting: "#8A5200",
	danger: "#B3261E",
	success: "#0E7B54",
	info: "#2461E6",
	chartPalette: ["#008A93", "#0E7B54", "#8A5200", "#2461E6", "#B3261E", "#6D28D9"] as const,
};

const ANSI_PALETTE = {
	muted: "gray",
	accent: "cyan",
	accentText: "cyan",
	accentPillBg: "cyan",
	accentPillFg: "black",
	borderMuted: "gray",
	borderFocus: "cyan",
	waiting: "yellow",
	danger: "red",
	success: "green",
	info: "blue",
	chartPalette: ["cyan", "green", "yellow", "blue", "red", "magenta"] as const,
};

const NONE_PALETTE = {
	muted: "default",
	accent: "default",
	accentText: "default",
	accentPillBg: "default",
	accentPillFg: "default",
	borderMuted: "default",
	borderFocus: "default",
	waiting: "default",
	danger: "default",
	success: "default",
	info: "default",
	chartPalette: ["default"] as const,
};

export function getTuiTheme(
	mode: TuiColorMode = configuredColorMode,
	env: NodeJS.ProcessEnv = process.env,
): BacklogTuiTheme {
	const resolved = resolveTuiColorMode(mode, env);
	const palette =
		resolved === "light"
			? LIGHT_PALETTE
			: resolved === "ansi"
				? ANSI_PALETTE
				: resolved === "none"
					? NONE_PALETTE
					: DARK_PALETTE;
	return {
		mode: resolved,
		configuredMode: mode,
		canvasBg: "default",
		ink: "default",
		...palette,
	};
}

export function getTuiColorMode(): TuiColorMode {
	return configuredColorMode;
}

export function setTuiColorMode(mode: TuiColorMode): BacklogTuiTheme {
	configuredColorMode = mode;
	return getTuiTheme();
}

const MODE_CYCLE: readonly TuiColorMode[] = ["auto", "dark", "light", "ansi"];

export function cycleTuiColorMode(): BacklogTuiTheme {
	const index = MODE_CYCLE.indexOf(configuredColorMode);
	const next = MODE_CYCLE[(index + 1) % MODE_CYCLE.length] ?? "auto";
	return setTuiColorMode(next);
}

/** Wrap text in a foreground color tag while respecting NO_COLOR ("none" mode). */
export function tuiFg(text: string, color: string, options: { bold?: boolean; underline?: boolean } = {}): string {
	if (!text) return "";
	let out = text;
	if (color && color !== "default") {
		out = `{${color}-fg}${out}{/${color}-fg}`;
	}
	const flags: string[] = [];
	if (options.bold) flags.push("bold");
	if (options.underline) flags.push("underline");
	if (flags.length > 0) {
		const flagTag = flags.join(",");
		out = `{${flagTag}}${out}{/${flagTag}}`;
	}
	return out;
}

/** Wrap text as a highlighted Backlog accent pill (or inverse bold in NO_COLOR mode). */
export function tuiPill(text: string, active: boolean, theme: BacklogTuiTheme = getTuiTheme()): string {
	if (!active) {
		return tuiFg(text, theme.muted);
	}
	if (theme.mode === "none" || theme.accentPillBg === "default") {
		return `{inverse,bold}${text}{/inverse,bold}`;
	}
	return `{bold}{${theme.accentPillBg}-bg}{${theme.accentPillFg}-fg}${text}{/${theme.accentPillFg}-fg}{/${theme.accentPillBg}-bg}{/bold}`;
}

/** Build a neo-neo-bblessed Theme that keeps native terminal backgrounds while injecting Backlog brand accents. */
export function toBlessedWidgetTheme(theme: BacklogTuiTheme = getTuiTheme()): Theme {
	const isLight = theme.mode === "light";
	return createTheme(isLight ? "paperLight" : "obsidian", {
		name: `backlog-${theme.mode}`,
		label: `Backlog (${theme.mode})`,
		mode: isLight ? "light" : "dark",
		bg: "default",
		surface: "default",
		surfaceAlt: "default",
		surfaceElevated: theme.mode === "none" ? "default" : isLight ? "#E6EEF2" : "#132433",
		border: theme.borderMuted,
		borderFocus: theme.borderFocus,
		text: "default",
		textMuted: theme.muted,
		accent: theme.accent,
		accentMuted: theme.accentPillBg,
		success: theme.success,
		warning: theme.waiting,
		danger: theme.danger,
		info: theme.info,
		selectionBg: theme.accentPillBg,
		selectionFg: theme.accentPillFg,
		chartPalette: [...theme.chartPalette],
	});
}

export function applyBacklogTheme(screen: unknown, theme: BacklogTuiTheme = getTuiTheme()): void {
	try {
		applyTheme(screen, toBlessedWidgetTheme(theme));
	} catch {
		// Mocked screens in unit tests may omit widget children arrays.
	}
}
