import { Core } from "../core/backlog.ts";
import { type AgeDistribution, formatDurationHoursOrDays, type StatisticsSnapshot } from "../core/statistics.ts";
import {
	createCachedStatisticsWindowLoader,
	type LoadedStatisticsInput,
	readProjectStatisticsInput,
	readWorkspaceStatisticsInput,
} from "../core/statistics-loader.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";

export type StatisticsSubTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";

export interface StatisticsTuiLayout {
	compact: boolean;
	shortTabs: boolean;
	cols: number;
	rows: number;
}

export interface CoreLoopBarItem {
	label: string;
	value: number;
	suffix: string;
	color: string;
}

export function resolveStatisticsTuiLayout(width: unknown, height: unknown): StatisticsTuiLayout {
	const cols = typeof width === "number" && width > 0 ? width : 120;
	const rows = typeof height === "number" && height > 0 ? height : 38;
	return {
		compact: cols < 96 || rows < 28,
		shortTabs: cols < 104,
		cols,
		rows,
	};
}

export function getStatisticsSubTabs(
	snapshot: StatisticsSnapshot,
	shortTabs = false,
): Array<{ id: StatisticsSubTabId; label: string }> {
	const hasPortfolio = Boolean(snapshot.portfolio && snapshot.portfolio.nodes.length > 0);
	if (shortTabs) {
		return [
			...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
			{ id: "pulse", label: "Pulse" },
			{ id: "bottlenecks", label: "Blockers" },
			{ id: "delivery", label: "Delivery" },
			{ id: "workload", label: "Workload" },
		];
	}
	return [
		...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
		{ id: "pulse", label: "Pulse & Flow" },
		{ id: "bottlenecks", label: "Bottlenecks" },
		{ id: "delivery", label: "Delivery & Rigor" },
		{ id: "workload", label: "Workload & Hotspots" },
	];
}

export function formatActivityCadenceTitle(windowDays: number | null): string {
	return windowDays === null || windowDays >= 365 ? " 16-Week Activity Cadence " : ` ${windowDays}d Activity Cadence `;
}

export function formatLeadTimeSummaryTitle(leadTime: AgeDistribution): string {
	const med = formatDurationHoursOrDays(leadTime.medianHours, leadTime.medianDays);
	const p85 = formatDurationHoursOrDays(leadTime.p85Hours, leadTime.p85Days);
	return ` Completed Lead Time (Med ${med} · P85 ${p85}) `;
}

export function buildCoreLoopRigorBarItems(snapshot: StatisticsSnapshot): CoreLoopBarItem[] {
	const { rigor, summary } = snapshot;
	const plannedPct =
		summary.inProgressCount > 0
			? Math.round(((summary.inProgressCount - rigor.unplannedInProgressTasks.total) / summary.inProgressCount) * 100)
			: 100;
	const audit = rigor.finishedCoreLoopAudit;

	return [
		{
			label: "Active WIP AC",
			value: rigor.activeWipAcceptanceCriteria.percentage,
			suffix: `${rigor.activeWipAcceptanceCriteria.checked}/${rigor.activeWipAcceptanceCriteria.total}`,
			color: "cyan",
		},
		{
			label: "Active WIP DoD",
			value: rigor.activeWipDefinitionOfDone.percentage,
			suffix: `${rigor.activeWipDefinitionOfDone.checked}/${rigor.activeWipDefinitionOfDone.total}`,
			color: "green",
		},
		{
			label: "Planned Active WIP",
			value: plannedPct,
			suffix: `${rigor.unplannedInProgressTasks.total} unplanned`,
			color: rigor.unplannedInProgressTasks.total > 0 ? "yellow" : "green",
		},
		{
			label: "Finished Core Loop",
			value: audit.fullLoopPercentage,
			suffix: `${audit.fullLoopCount}/${audit.totalDone} done`,
			color: "blue",
		},
	];
}

export function formatRecordsSummaryLine(snapshot: StatisticsSnapshot): string {
	const { records, waiting } = snapshot;
	const docsPart = `Docs: ${records.documents.active} active (${records.documents.archived} archived)`;
	const decPart = `Decisions: ${records.decisions.active} active (${records.decisions.archived} archived)`;
	const draftsPart = waiting.draftCount > 0 ? ` · Drafts: ${waiting.draftCount}` : "";
	return `${docsPart} · ${decPart}${draftsPart}`;
}

export function createInMemoryTuiWindowLoader(options: {
	core: Core;
	workspaceRoot?: string;
	activeProjectId?: string;
	initialInput?: LoadedStatisticsInput;
}): (windowDays: number | null) => Promise<StatisticsSnapshot> {
	return createCachedStatisticsWindowLoader(async () => {
		if (options.workspaceRoot && !options.activeProjectId) {
			return readWorkspaceStatisticsInput(options.workspaceRoot);
		}
		return {
			kind: "project",
			input: await readProjectStatisticsInput(options.core, { includeCrossBranch: true }),
		};
	}, options.initialInput);
}

export async function resolveTaskForStatisticsInspection(
	root: string,
	taskId: string,
	projectId?: string,
): Promise<{ core: Core; task: NonNullable<Awaited<ReturnType<Core["loadWorkingCopyTaskById"]>>> } | null> {
	let targetRoot = root;
	if (projectId && projectId !== ".") {
		const projects = await readWorkspaceProjects(root);
		const matched = projects.find((entry) => entry.id === projectId);
		if (matched) targetRoot = matched.path;
	}
	const core = new Core(targetRoot);
	const task = (await core.loadWorkingCopyTaskById(taskId)) ?? (await core.getTask(taskId));
	if (!task) return null;
	return { core, task };
}

export async function inspectStatisticsTaskInTui(root: string, taskId: string, projectId?: string): Promise<boolean> {
	const resolved = await resolveTaskForStatisticsInspection(root, taskId, projectId);
	if (!resolved) return false;
	const { viewTaskEnhanced } = await import("./task-viewer-with-search.ts");
	await viewTaskEnhanced(resolved.task, {
		core: resolved.core,
		startWithDetailFocus: true,
	});
	return true;
}
