import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const BACKLOG_GROMA_LIGHT_THEME_ID = "backlog-light";
export const BACKLOG_GROMA_DARK_THEME_ID = "backlog-dark";

/**
 * Groma 0.8 ThemeDefinition JSON matching Backlog 2.0 light tokens in src/web/styles/source.css.
 * Every palette field except `hover` uses 6-digit hex values so Groma cover mixing also works.
 */
export const BACKLOG_GROMA_LIGHT_THEME = {
	title: "Backlog Light",
	scheme: "light",
	chromeOpacity: 0.82,
	palette: {
		paper: "#FFFFFF",
		ink: "#0E3149",
		muted: "#54687A",
		accentText: "#00717A",
		highlight: "#008A93",
		highlightText: "#00717A",
		hairline: "#D6DEE5",
		hover: "rgba(14, 49, 73, 0.05)",
		line: "#7D95A8",
		hatch: "#C3CFD9",
		syntaxComment: "#54687A",
		syntaxFunction: "#00717A",
		syntaxKeyword: "#2461E6",
		syntaxNumber: "#C0400C",
		syntaxString: "#0E7B54",
		syntaxType: "#2461E6",
		diffAdded: "#008A93",
		diffModified: "#8A5200",
		diffRemoved: "#B3261E",
		colors: {
			red: "#C93B2B",
			orange: "#D96A1B",
			yellow: "#B88700",
			blue: "#2461E6",
			violet: "#6E4ED4",
			pink: "#C43C8A",
		},
	},
} as const;

/**
 * Groma 0.8 ThemeDefinition JSON matching Backlog 2.0 dark tokens in src/web/styles/source.css.
 */
export const BACKLOG_GROMA_DARK_THEME = {
	title: "Backlog Dark",
	scheme: "dark",
	chromeOpacity: 0.78,
	palette: {
		paper: "#0D1A26",
		ink: "#E4EDF3",
		muted: "#8499AA",
		accentText: "#2ED3DB",
		highlight: "#00C0C9",
		highlightText: "#2ED3DB",
		hairline: "#22384C",
		hover: "rgba(228, 237, 243, 0.07)",
		line: "#52728C",
		hatch: "#2B465D",
		syntaxComment: "#8499AA",
		syntaxFunction: "#E2B86B",
		syntaxKeyword: "#79C0FF",
		syntaxNumber: "#FFA657",
		syntaxString: "#7EE787",
		syntaxType: "#2ED3DB",
		diffAdded: "#2ED3DB",
		diffModified: "#F2B552",
		diffRemoved: "#F28B82",
		colors: {
			red: "#F28B82",
			orange: "#FFA657",
			yellow: "#F2B552",
			blue: "#6CB6FF",
			violet: "#B392F0",
			pink: "#F47CA8",
		},
	},
} as const;

export interface EphemeralGromaThemes {
	directory: string;
	files: [string, string];
	cleanup(): Promise<void>;
}

export async function writeEphemeralGromaThemes(): Promise<EphemeralGromaThemes> {
	const directory = await mkdtemp(join(tmpdir(), "backlog-groma-themes-"));
	const lightFile = join(directory, `${BACKLOG_GROMA_LIGHT_THEME_ID}.theme.json`);
	const darkFile = join(directory, `${BACKLOG_GROMA_DARK_THEME_ID}.theme.json`);
	await Promise.all([
		writeFile(lightFile, `${JSON.stringify(BACKLOG_GROMA_LIGHT_THEME, null, 2)}\n`, "utf8"),
		writeFile(darkFile, `${JSON.stringify(BACKLOG_GROMA_DARK_THEME, null, 2)}\n`, "utf8"),
	]);
	return {
		directory,
		files: [lightFile, darkFile],
		async cleanup() {
			await rm(directory, { recursive: true, force: true }).catch(() => {});
		},
	};
}
