import { Core } from "../core/backlog.ts";
import {
	parseStatisticsSectionsParam,
	parseStatisticsWindowParam,
	type StatisticsSection,
} from "../core/statistics.ts";
import { loadSingleProjectStatistics, loadWorkspaceStatistics } from "../core/statistics-loader.ts";
import { printJson, statisticsJson } from "../formatters/json-output.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { createLoadingScreen } from "../ui/loading.ts";
import type { ReadOutputMode } from "../utils/read-output-mode.ts";

export interface RunStatisticsCommandOptions {
	kind: "project" | "workspace";
	root: string;
	outputMode: ReadOutputMode;
	windowDays?: number | null;
	sections?: readonly StatisticsSection[] | null;
	maxCount?: number;
	skip?: number;
}

export function parseStatisticsWindowDays(raw: unknown): number | null | "invalid" {
	return parseStatisticsWindowParam(raw);
}

export function parseStatisticsSections(raw: unknown): StatisticsSection[] | null | "invalid" {
	return parseStatisticsSectionsParam(raw);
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
		const includeCrossBranch = options.outputMode === "interactive";
		const snapshot =
			options.kind === "workspace"
				? await loadWorkspaceStatistics(options.root, {
						windowDays: options.windowDays,
						progressCallback,
					})
				: await loadSingleProjectStatistics(new Core(options.root), {
						windowDays: options.windowDays,
						includeCrossBranch,
						progressCallback,
					});

		await loadingScreen?.close();

		if (options.outputMode === "json") {
			printJson(
				statisticsJson(snapshot, {
					sections: options.sections,
					maxCount: options.maxCount,
					skip: options.skip,
				}),
			);
			return;
		}
		if (options.outputMode === "plain") {
			process.stdout.write(
				formatStatisticsPlainText(snapshot, {
					sections: options.sections,
					maxCount: options.maxCount,
					skip: options.skip,
				}),
			);
			return;
		}

		const { renderStatisticsTui } = await import("../ui/statistics-tui.ts");
		await renderStatisticsTui(snapshot, {
			root: options.root,
			reloadSnapshot: (days) =>
				options.kind === "workspace"
					? loadWorkspaceStatistics(options.root, { windowDays: days })
					: loadSingleProjectStatistics(new Core(options.root), { windowDays: days, includeCrossBranch: true }),
		});
	} catch (error) {
		await loadingScreen?.close();
		throw error;
	}
}
