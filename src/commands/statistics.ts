import { Core } from "../core/backlog.ts";
import { loadSingleProjectStatistics, loadWorkspaceStatistics } from "../core/statistics-loader.ts";
import { printJson, statisticsJson } from "../formatters/json-output.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { createLoadingScreen } from "../ui/loading.ts";
import type { ReadOutputMode } from "../utils/read-output-mode.ts";

export interface RunStatisticsCommandOptions {
	kind: "project" | "workspace";
	root: string;
	outputMode: ReadOutputMode;
	windowDays?: number;
}

export function parseStatisticsWindowDays(raw: unknown): number | null {
	if (raw === undefined || raw === null || raw === "") return 30;
	const text = String(raw).trim().toLowerCase();
	if (text === "all") return 365;
	if (!/^\d+$/.test(text)) return null;
	const parsed = Number.parseInt(text, 10);
	if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3650) return null;
	return parsed;
}

export async function runStatisticsCommand(options: RunStatisticsCommandOptions): Promise<void> {
	const loadingScreen =
		options.outputMode === "interactive"
			? await createLoadingScreen(
					options.kind === "workspace" ? "Loading workspace statistics" : "Loading project statistics",
				)
			: null;

	try {
		const progressCallback = loadingScreen ? (msg: string) => loadingScreen.update(msg) : undefined;
		const snapshot =
			options.kind === "workspace"
				? await loadWorkspaceStatistics(options.root, {
						windowDays: options.windowDays,
						progressCallback,
					})
				: await loadSingleProjectStatistics(new Core(options.root), {
						windowDays: options.windowDays,
						progressCallback,
					});

		await loadingScreen?.close();

		if (options.outputMode === "json") {
			printJson(statisticsJson(snapshot));
			return;
		}
		if (options.outputMode === "plain") {
			process.stdout.write(formatStatisticsPlainText(snapshot));
			return;
		}

		const { renderStatisticsTui } = await import("../ui/statistics-tui.ts");
		await renderStatisticsTui(snapshot, {
			root: options.root,
			reloadSnapshot: (days) =>
				options.kind === "workspace"
					? loadWorkspaceStatistics(options.root, { windowDays: days })
					: loadSingleProjectStatistics(new Core(options.root), { windowDays: days }),
		});
	} catch (error) {
		await loadingScreen?.close();
		throw error;
	}
}
