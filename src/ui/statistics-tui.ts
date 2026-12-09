import {
	barchart,
	box,
	type DataGridRow,
	datagrid,
	donut,
	gauge,
	heatmap,
	linechart,
	renderHorizontalSmoothBar,
	renderSparklineRow,
	type ScreenInterface,
	type StackedBarRow,
	stackedbar,
} from "neo-neo-bblessed";
import type { DailyActivityPoint, ProjectArchetype, StatisticsSnapshot } from "../core/statistics.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import { createScreen, formatTuiTitle } from "./tui.ts";

export interface StatisticsTuiOptions {
	root?: string;
	canGoBack?: boolean;
	reloadSnapshot?: (windowDays: number | null) => Promise<StatisticsSnapshot>;
	/** Optional headless screen factory for automated TUI tests. */
	screenFactory?: () => ScreenInterface;
}

type TuiTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";

const WINDOW_CYCLE: ReadonlyArray<number | null> = [14, 30, 90, null];

function archetypeTag(arch: ProjectArchetype): string {
	switch (arch) {
		case "jammed":
			return "{red-fg}JAMMED{/red-fg}";
		case "starved":
			return "{yellow-fg}STARVED{/yellow-fg}";
		case "dormant":
			return "{gray-fg}DORMANT{/gray-fg}";
		case "complete":
			return "{green-fg}DONE{/green-fg}";
		case "empty":
			return "{gray-fg}EMPTY{/gray-fg}";
		default:
			return "{cyan-fg}HEALTHY{/cyan-fg}";
	}
}

function statusBlessedColor(status: string, statuses: readonly string[], index: number): string {
	if (isTerminalStatus(status, statuses)) return "green";
	if (isInitialStatus(status, statuses)) return "blue";
	if (statuses.includes(status)) return "cyan";
	const extra = ["magenta", "yellow", "red", "white"];
	return extra[index % extra.length] ?? "cyan";
}

function buildHeatmapMatrix(days: readonly DailyActivityPoint[]): {
	matrix: number[][];
	rowLabels: string[];
	columnLabels: string[];
} {
	const rowLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
	const firstDay = days[0];
	if (!firstDay) {
		return { matrix: rowLabels.map(() => [0]), rowLabels, columnLabels: [""] };
	}
	const firstDate = new Date(`${firstDay.date}T00:00:00Z`);
	const dow = firstDate.getUTCDay();
	const offset = dow === 0 ? 6 : dow - 1;

	const cols: Array<Array<DailyActivityPoint | null>> = [];
	let cur: Array<DailyActivityPoint | null> = Array.from({ length: offset }, () => null);
	for (const d of days) {
		cur.push(d);
		if (cur.length === 7) {
			cols.push(cur);
			cur = [];
		}
	}
	if (cur.length > 0) {
		while (cur.length < 7) cur.push(null);
		cols.push(cur);
	}

	const recentCols = cols.slice(-16);
	const matrix: number[][] = Array.from({ length: 7 }, (_, r) => recentCols.map((c) => c[r]?.total ?? 0));
	const columnLabels = recentCols.map((c, idx) => {
		const first = c.find((item): item is DailyActivityPoint => item !== null);
		if (!first) return "";
		if (idx === 0 || idx === recentCols.length - 1 || idx % 4 === 0) {
			return first.date.slice(5, 10);
		}
		return "";
	});
	return { matrix, rowLabels, columnLabels };
}

export async function renderStatisticsTui(
	initialSnapshot: StatisticsSnapshot,
	options: StatisticsTuiOptions = {},
): Promise<"quit" | "back"> {
	if (!options.screenFactory && !process.stdout.isTTY) {
		process.stdout.write(formatStatisticsPlainText(initialSnapshot));
		return "quit";
	}

	return await new Promise<"quit" | "back">((resolve) => {
		let current = initialSnapshot;
		let loadingWindow = false;
		const screen =
			options.screenFactory?.() ?? createScreen({ title: formatTuiTitle("Statistics", current.scope.name) });

		const getAvailableTabs = (): Array<{ id: TuiTabId; label: string }> => {
			const hasPortfolio = Boolean(current.portfolio && current.portfolio.nodes.length > 0);
			return [
				...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
				{ id: "pulse", label: "Pulse & Flow" },
				{ id: "bottlenecks", label: "Bottlenecks" },
				{ id: "delivery", label: "Delivery & Rigor" },
				{ id: "workload", label: "Workload & Hotspots" },
			];
		};

		let activeTab: TuiTabId = current.portfolio && current.portfolio.nodes.length > 0 ? "portfolio" : "pulse";

		const headerBox = box({
			parent: screen,
			top: 0,
			left: 0,
			width: "100%",
			height: 1,
			tags: true,
		});

		const bodyBox = box({
			parent: screen,
			top: 1,
			left: 0,
			width: "100%",
			height: "100%-3",
		});

		const footerBox = box({
			parent: screen,
			bottom: 0,
			left: 0,
			width: "100%",
			height: 2,
			tags: true,
		});

		const formatWindowTag = (days: number | null) => (days === null || days >= 365 ? "All" : `${days}d`);

		const renderChrome = (notice?: string) => {
			const tabs = getAvailableTabs();
			if (!tabs.some((t) => t.id === activeTab)) {
				activeTab = tabs[0]?.id ?? "pulse";
			}
			const tabBar = tabs
				.map((t, idx) => {
					const num = idx + 1;
					return t.id === activeTab
						? `{bold}{cyan-fg}[${num}:${t.label}]{/cyan-fg}{/bold}`
						: `{gray-fg}${num}:${t.label}{/gray-fg}`;
				})
				.join(" · ");
			const scopeBadge =
				current.scope.kind === "workspace"
					? `${current.scope.name} (${current.scope.projectCount} repos)`
					: current.scope.name;
			const winBadge = `{yellow-fg}[${formatWindowTag(current.trends.windowDays)}]{/yellow-fg}`;
			const extra = notice ? `  {yellow-fg}${notice}{/yellow-fg}` : "";
			headerBox.setContent(` {bold}${scopeBadge}{/bold}  ${winBadge}   ${tabBar}${extra}`);

			const tabRange = `1-${tabs.length}`;
			const winHint = options.reloadSnapshot
				? ` | {cyan-fg}[W]{/} Window (${formatWindowTag(current.trends.windowDays)})`
				: "";
			const backHint = options.canGoBack ? " | {cyan-fg}[Bksp/Esc]{/} Back" : "";
			footerBox.setContent(
				` {cyan-fg}[${tabRange}/Tab/←→]{/} Switch Tab${winHint} | {cyan-fg}[↑↓]{/} Scroll Table${backHint} | {cyan-fg}[q]{/} Quit`,
			);
		};

		const clearBody = () => {
			const children = Array.isArray(bodyBox.children) ? [...(bodyBox.children as Array<{ destroy(): void }>)] : [];
			for (const child of children) {
				child.destroy();
			}
		};

		const renderPortfolioTab = () => {
			const portfolio = current.portfolio;
			if (!portfolio) return;

			stackedbar({
				parent: bodyBox,
				top: 0,
				left: 0,
				width: "54%",
				height: 6,
				border: { type: "line" },
				label: " Workspace Pipeline ",
				style: { border: { fg: "cyan" } },
				showLegend: true,
				segments: [
					{ label: "Done", value: current.distributions.stages.done, color: "green" },
					{ label: "Active", value: current.distributions.stages.inProgress, color: "cyan" },
					{ label: "Ready", value: current.distributions.stages.ready, color: "blue" },
					{ label: "Blocked", value: current.distributions.stages.blocked, color: "red" },
				],
			});

			const counts = portfolio.archetypeCounts;
			box({
				parent: bodyBox,
				top: 0,
				left: "54%",
				width: "46%",
				height: 6,
				border: { type: "line" },
				label: " Portfolio Health ",
				style: { border: { fg: "gray" } },
				tags: true,
				content:
					` {cyan-fg}Healthy:{/cyan-fg} {bold}${counts.healthy}{/bold}   {yellow-fg}Starved:{/yellow-fg} {bold}${counts.starved}{/bold}   {red-fg}Jammed:{/red-fg} {bold}${counts.jammed}{/bold}\n` +
					` {gray-fg}Dormant:{/gray-fg} {bold}${counts.dormant}{/bold}   {green-fg}Complete:{/green-fg} {bold}${counts.complete}{/bold}\n` +
					` {yellow-fg}Waiting on You:{/yellow-fg} {bold}${current.waiting.total}{/bold}   {cyan-fg}Velocity:{/cyan-fg} {bold}${current.trends.avgCompletedPerWeek}/wk{/bold}`,
			});

			const rows: DataGridRow[] = portfolio.nodes.map((node) => {
				const depth = node.treePath ? Math.max(0, node.treePath.split("/").length - 1) : 0;
				const indent = "  ".repeat(depth);
				const prefix = node.isSuperproject ? "▸ " : "";
				const spark = renderSparklineRow(node.weeklyCompletedSeries, 8, {
					color: "cyan",
					highColor: "green",
				});
				return {
					project: `${indent}${prefix}${node.name}`,
					state: node.isSuperproject ? `{bold}${node.repoCount} repos{/bold}` : archetypeTag(node.archetype),
					scope: `${node.openTasks}/${node.totalTasks} (${node.completionPercentage}%)`,
					ready: node.stages.ready,
					wip: node.stages.inProgress,
					blocked: node.stages.blocked > 0 ? `{red-fg}${node.stages.blocked}{/red-fg}` : "0",
					wait: node.waitingCount > 0 ? `{yellow-fg}?${node.waitingCount}{/yellow-fg}` : "-",
					trend: spark,
					lead: `${node.medianLeadTimeDays}d`,
				};
			});

			const grid = datagrid({
				parent: bodyBox,
				top: 6,
				left: 0,
				width: "100%",
				height: "100%-6",
				border: { type: "line" },
				label: " Projects Health & Velocity ",
				style: { border: { fg: "cyan" } },
				interactive: true,
				keys: true,
				vi: true,
				mouse: true,
				columns: [
					{ key: "project", header: "Project", minWidth: 16, flex: 2 },
					{ key: "state", header: "Archetype", width: 10 },
					{ key: "scope", header: "Open/Tot", width: 14, align: "right" },
					{ key: "ready", header: "Rdy", width: 5, align: "right" },
					{ key: "wip", header: "WIP", width: 5, align: "right" },
					{ key: "blocked", header: "Blk", width: 5, align: "right" },
					{ key: "wait", header: "Wait", width: 6, align: "right" },
					{ key: "trend", header: "8w Pace", width: 9 },
					{ key: "lead", header: "Lead", width: 6, align: "right" },
				],
				rows,
			});
			grid.focus();
		};

		const renderPulseTab = () => {
			const { summary, trends, timings, distributions } = current;

			gauge({
				parent: bodyBox,
				top: 0,
				left: 0,
				width: "30%",
				height: 7,
				border: { type: "line" },
				label: " Completion ",
				style: { border: { fg: "cyan" } },
				variant: "arc",
				percent: summary.completionPercentage,
				valueText: `${summary.completedTasks}/${summary.totalTasks} done`,
			});

			const weeklyValues = trends.weeklySeries.map((w) => w.completed);
			const spark = renderSparklineRow(weeklyValues, 12, { color: "cyan", highColor: "green" });
			const smoothPct = renderHorizontalSmoothBar(
				summary.totalTasks > 0 ? summary.completedTasks / summary.totalTasks : 0,
				24,
				{ color: "green", trackColor: "gray" },
			);

			box({
				parent: bodyBox,
				top: 0,
				left: "30%",
				width: "70%",
				height: 7,
				border: { type: "line" },
				label: " Flow & Readiness Signals ",
				style: { border: { fg: "gray" } },
				tags: true,
				content:
					` {bold}Total:{/bold} ${summary.totalTasks}   {green-fg}Done:{/green-fg} ${summary.completedTasks}   {bold}Open:{/bold} ${summary.openTasks}   ${smoothPct}\n` +
					` {cyan-fg}In Progress:{/cyan-fg} {bold}${summary.inProgressCount}{/bold}   {green-fg}Ready Now:{/green-fg} {bold}${summary.readyCount}{/bold}   {red-fg}Blocked:{/red-fg} {bold}${summary.blockedCount}{/bold}   {yellow-fg}Waiting:{/yellow-fg} {bold}${summary.waitingOnHumanCount}{/bold}\n` +
					` {bold}Pace:{/bold} ${trends.avgCompletedPerWeek}/wk ${spark}   {bold}Window (${formatWindowTag(trends.windowDays)}):{/bold} +${trends.createdInWindow} / -${trends.completedInWindow}\n` +
					` {bold}Lead Time:{/bold} med ${timings.leadTime.medianDays}d (P85 ${timings.leadTime.p85Days}d)   {bold}Active WIP Age:{/bold} med ${timings.activeWipAge.medianDays}d   {bold}Drafts:{/bold} ${summary.draftCount}`,
			});

			linechart({
				parent: bodyBox,
				top: 7,
				left: 0,
				width: "58%",
				height: "52%-4",
				border: { type: "line" },
				label: " Throughput & Open Scope (Braille) ",
				style: { border: { fg: "cyan" } },
				showLegend: true,
				labels: trends.weeklySeries.map((w) => w.label),
				series: [
					{
						label: "Completed",
						data: trends.weeklySeries.map((w) => w.completed),
						color: "green",
					},
					{
						label: "Created",
						data: trends.weeklySeries.map((w) => w.created),
						color: "yellow",
					},
					{
						label: "Open Scope",
						data: trends.weeklySeries.map((w) => w.cumulativeOpen),
						color: "cyan",
					},
				],
			});

			const statusSlices = distributions.statusOrder.map((st, idx) => ({
				label: st,
				value: current.statusCounts[st] ?? 0,
				color: statusBlessedColor(st, current.scope.statuses, idx),
			}));

			donut({
				parent: bodyBox,
				top: 7,
				left: "58%",
				width: "42%",
				height: "52%-4",
				border: { type: "line" },
				label: " Status Distribution ",
				style: { border: { fg: "gray" } },
				centerText: `${summary.totalTasks}`,
				showLegend: true,
				slices: statusSlices,
			});

			const hm = buildHeatmapMatrix(trends.dailyActivity);
			heatmap({
				parent: bodyBox,
				top: "52%+3",
				left: 0,
				width: "58%",
				height: "48%-3",
				border: { type: "line" },
				label: " 16-Week Activity Cadence ",
				style: { border: { fg: "gray" } },
				matrix: hm.matrix,
				rowLabels: hm.rowLabels,
				columnLabels: hm.columnLabels,
				colors: ["gray", "blue", "cyan", "green", "yellow"],
				cellWidth: 2,
				showLegend: true,
			});

			const prioRows: StackedBarRow[] = distributions.statusByPriority.map((row) => ({
				label: row.label,
				suffix: `${row.total}`,
				segments: [
					{ label: "Active", value: row.inProgress, color: "cyan" },
					{ label: "Ready", value: row.ready, color: "blue" },
					{ label: "Blocked", value: row.blocked, color: "red" },
					{ label: "Done", value: row.done, color: "green" },
				],
			}));

			stackedbar({
				parent: bodyBox,
				top: "52%+3",
				left: "58%",
				width: "42%",
				height: "48%-3",
				border: { type: "line" },
				label: " Priority by Stage ",
				style: { border: { fg: "gray" } },
				showLegend: true,
				rows: prioRows,
			});
		};

		const renderBottlenecksTab = () => {
			const { bottlenecks, waiting, timings } = current;

			barchart({
				parent: bodyBox,
				top: 0,
				left: 0,
				width: "52%",
				height: "46%",
				border: { type: "line" },
				label: ` Highest-Leverage Unblockers (${bottlenecks.unblockers.total}) `,
				style: { border: { fg: "red" } },
				emptyText: "No dependency blockers",
				items: bottlenecks.unblockers.items.slice(0, 8).map((u) => ({
					label: `${u.id} ${u.title}`,
					value: u.transitiveDependentsCount,
					color: u.isReady ? "cyan" : "red",
					suffix: u.isReady ? "ready" : "blocked",
				})),
			});

			barchart({
				parent: bodyBox,
				top: 0,
				left: "52%",
				width: "48%",
				height: "46%",
				border: { type: "line" },
				label: ` Completed Lead Time (Med ${timings.leadTime.medianDays}d · P85 ${timings.leadTime.p85Days}d) `,
				style: { border: { fg: "cyan" } },
				showPercentage: true,
				totalValue: Math.max(1, timings.leadTime.count),
				items: timings.leadTime.buckets.map((b) => ({
					label: b.label,
					value: b.count,
					color: "cyan",
				})),
			});

			const rows: DataGridRow[] = [
				...waiting.questions.slice(0, 12).map((q) => ({
					kind: "{yellow-fg}QUESTION{/yellow-fg}",
					id: q.task.id,
					project: q.task.projectName ?? q.task.projectId ?? "-",
					status: q.task.status,
					title: q.questionBody,
					signal: q.downstreamBlockedCount > 0 ? `holds ${q.downstreamBlockedCount}` : "waiting",
					age: `${q.waitingDays}d`,
				})),
				...bottlenecks.blockedTasks.items.slice(0, 15).map((t) => ({
					kind: "{red-fg}BLOCKED{/red-fg}",
					id: t.id,
					project: t.projectName ?? t.projectId ?? "-",
					status: t.status,
					title: t.title,
					signal: t.blockingDependencies.slice(0, 2).join(", ") || "dep",
					age: `${t.ageDays}d`,
				})),
				...bottlenecks.stalledWipTasks.items.slice(0, 10).map((t) => ({
					kind: "{magenta-fg}STALLED{/magenta-fg}",
					id: t.id,
					project: t.projectName ?? t.projectId ?? "-",
					status: t.status,
					title: t.title,
					signal: "WIP >14d",
					age: `${t.daysSinceUpdate}d`,
				})),
				...bottlenecks.overdueTasks.items.slice(0, 10).map((t) => ({
					kind: "{red-fg}OVERDUE{/red-fg}",
					id: t.id,
					project: t.projectName ?? t.projectId ?? "-",
					status: t.status,
					title: t.title,
					signal: t.dueDate ?? "past due",
					age: `${t.ageDays}d`,
				})),
			];

			const grid = datagrid({
				parent: bodyBox,
				top: "46%",
				left: 0,
				width: "100%",
				height: "54%",
				border: { type: "line" },
				label: ` Attention Queue (Questions ${waiting.openQuestionsCount} · Blocked ${bottlenecks.blockedTasks.total} · Stalled ${bottlenecks.stalledWipTasks.total} · Overdue ${bottlenecks.overdueTasks.total}) `,
				style: { border: { fg: "cyan" } },
				interactive: true,
				keys: true,
				vi: true,
				mouse: true,
				emptyText: "No blocked, stalled, overdue, or waiting items",
				columns: [
					{ key: "kind", header: "Kind", width: 10 },
					{ key: "id", header: "ID", width: 10 },
					...(current.scope.kind === "workspace" ? [{ key: "project", header: "Project", width: 14 }] : []),
					{ key: "status", header: "Status", width: 12 },
					{ key: "title", header: "Item", minWidth: 18, flex: 2 },
					{ key: "signal", header: "Blocker/Signal", width: 16 },
					{ key: "age", header: "Age", width: 6, align: "right" },
				],
				rows,
			});
			grid.focus();
		};

		const renderDeliveryTab = () => {
			const { delivery, distributions, rigor, records, summary } = current;

			barchart({
				parent: bodyBox,
				top: 0,
				left: 0,
				width: "52%",
				height: "46%",
				border: { type: "line" },
				label: " Core Loop Rigor & Knowledge ",
				style: { border: { fg: "cyan" } },
				maxValue: 100,
				items: [
					{
						label: "Acceptance Criteria",
						value: rigor.acceptanceCriteria.percentage,
						suffix: `${rigor.acceptanceCriteria.checked}/${rigor.acceptanceCriteria.total}`,
						color: "cyan",
					},
					{
						label: "Definition of Done",
						value: rigor.definitionOfDone.percentage,
						suffix: `${rigor.definitionOfDone.checked}/${rigor.definitionOfDone.total}`,
						color: "green",
					},
					{
						label: "Planned Active WIP",
						value:
							summary.inProgressCount > 0
								? Math.round(
										((summary.inProgressCount - rigor.unplannedInProgressTasks.total) / summary.inProgressCount) * 100,
									)
								: 100,
						suffix: `${rigor.unplannedInProgressTasks.total} unplanned`,
						color: rigor.unplannedInProgressTasks.total > 0 ? "yellow" : "green",
					},
					{
						label: "Documents",
						value: Math.min(100, records.documents.active * 10),
						suffix: `${records.documents.active} active`,
						color: "blue",
					},
					{
						label: "Decisions",
						value: Math.min(100, records.decisions.active * 10),
						suffix: `${records.decisions.active} active`,
						color: "magenta",
					},
				],
			});

			const typeColors = ["cyan", "red", "yellow", "green", "magenta", "blue"];
			donut({
				parent: bodyBox,
				top: 0,
				left: "52%",
				width: "48%",
				height: "46%",
				border: { type: "line" },
				label: " Task Types ",
				style: { border: { fg: "gray" } },
				centerText: `${summary.totalTasks}`,
				showLegend: true,
				slices: distributions.types.map((row, idx) => ({
					label: row.type,
					value: row.total,
					color: row.type.toLowerCase() === "bug" ? "red" : (typeColors[idx % typeColors.length] ?? "cyan"),
				})),
			});

			const deliveryRows: StackedBarRow[] = [
				...delivery.milestones.slice(0, 8).map((m) => ({
					label: `M: ${m.title}`,
					suffix: `${m.done}/${m.total} (${m.progressPercentage}%)`,
					segments: [
						{ label: "Done", value: m.done, color: "green" },
						{ label: "Active", value: m.inProgress, color: "cyan" },
						{ label: "Ready", value: m.ready, color: "blue" },
						{ label: "Blocked", value: m.blocked, color: "red" },
					],
				})),
				...delivery.epics.slice(0, 6).map((e) => ({
					label: `E: ${e.id} ${e.title}`,
					suffix: `${e.completedSubtasks}/${e.totalSubtasks}`,
					segments: [
						{ label: "Done", value: e.completedSubtasks, color: "green" },
						{ label: "Active", value: e.inProgressSubtasks, color: "cyan" },
						{
							label: "Remaining",
							value: Math.max(0, e.totalSubtasks - e.completedSubtasks - e.inProgressSubtasks),
							color: "blue",
						},
					],
				})),
			];

			stackedbar({
				parent: bodyBox,
				top: "46%",
				left: 0,
				width: "100%",
				height: "54%",
				border: { type: "line" },
				label: " Milestones & Parent Tasks Progress ",
				style: { border: { fg: "gray" } },
				showLegend: true,
				emptyText: "No milestones or parent tasks with subtasks",
				rows: deliveryRows,
			});
		};

		const renderWorkloadTab = () => {
			const { distributions, rigor, summary } = current;

			const assigneeRows: StackedBarRow[] = distributions.assignees.slice(0, 10).map((a) => ({
				label: a.assignee,
				suffix: `${a.open} open`,
				segments: [
					{ label: "Active", value: a.inProgress, color: "cyan" },
					{ label: "Ready", value: a.ready, color: "blue" },
					{ label: "Blocked", value: a.blocked, color: "red" },
					{ label: "Done", value: a.done, color: "green" },
				],
			}));

			stackedbar({
				parent: bodyBox,
				top: 0,
				left: 0,
				width: "55%",
				height: "48%",
				border: { type: "line" },
				label: ` Assignee Workload (${summary.unassignedReadyCount} unassigned ready) `,
				style: { border: { fg: "cyan" } },
				showLegend: true,
				emptyText: "No assigned tasks",
				rows: assigneeRows,
			});

			barchart({
				parent: bodyBox,
				top: 0,
				left: "55%",
				width: "45%",
				height: "48%",
				border: { type: "line" },
				label: " Top Labels ",
				style: { border: { fg: "gray" } },
				emptyText: "No labels",
				items: distributions.labels.slice(0, 9).map((lbl) => ({
					label: lbl.label,
					value: lbl.total,
					suffix: `${lbl.open} open`,
					color: "cyan",
				})),
			});

			const hotspotRows: DataGridRow[] = rigor.codeHotspots.slice(0, 20).map((h) => ({
				path: h.path,
				collision:
					h.activeInProgressCount >= 2
						? `{red-fg}COLLISION (${h.activeInProgressCount}){/red-fg}`
						: h.activeInProgressCount === 1
							? "{cyan-fg}active{/cyan-fg}"
							: "-",
				open: h.openTaskCount,
				total: h.taskCount,
				bugs: h.bugCount > 0 ? `{red-fg}${h.bugCount}{/red-fg}` : "0",
				activeTasks: h.activeTaskIds.join(", ") || "-",
			}));

			const grid = datagrid({
				parent: bodyBox,
				top: "48%",
				left: 0,
				width: "100%",
				height: "52%",
				border: { type: "line" },
				label: ` Codebase Hotspots & File Collisions (${rigor.activeCollisions.length} active collisions) `,
				style: { border: { fg: "cyan" } },
				interactive: true,
				keys: true,
				vi: true,
				mouse: true,
				emptyText: "No modifiedFiles recorded on tasks yet",
				columns: [
					{ key: "path", header: "Code Area / File", minWidth: 20, flex: 2 },
					{ key: "collision", header: "Concurrency", width: 16 },
					{ key: "open", header: "Open", width: 6, align: "right" },
					{ key: "total", header: "Total", width: 6, align: "right" },
					{ key: "bugs", header: "Bugs", width: 6, align: "right" },
					{ key: "activeTasks", header: "Active WIP Tasks", minWidth: 16, flex: 1 },
				],
				rows: hotspotRows,
			});
			grid.focus();
		};

		const tabRenderers: Record<TuiTabId, () => void> = {
			portfolio: renderPortfolioTab,
			pulse: renderPulseTab,
			bottlenecks: renderBottlenecksTab,
			delivery: renderDeliveryTab,
			workload: renderWorkloadTab,
		};

		const rebuild = (notice?: string) => {
			renderChrome(notice);
			clearBody();
			tabRenderers[activeTab]();
			screen.render();
		};

		const selectTabByOffset = (delta: number) => {
			const tabs = getAvailableTabs();
			const idx = Math.max(
				0,
				tabs.findIndex((t) => t.id === activeTab),
			);
			const next = tabs[(idx + delta + tabs.length) % tabs.length];
			if (next && next.id !== activeTab) {
				activeTab = next.id;
				rebuild();
			}
		};

		const selectTabIndex = (zeroBased: number) => {
			const tabs = getAvailableTabs();
			const target = tabs[zeroBased];
			if (target && target.id !== activeTab) {
				activeTab = target.id;
				rebuild();
			}
		};

		let settled = false;
		const finish = (outcome: "quit" | "back") => {
			if (settled) return;
			settled = true;
			screen.destroy();
			resolve(outcome);
		};

		screen.key(["1"], () => selectTabIndex(0));
		screen.key(["2"], () => selectTabIndex(1));
		screen.key(["3"], () => selectTabIndex(2));
		screen.key(["4"], () => selectTabIndex(3));
		screen.key(["5"], () => selectTabIndex(4));
		screen.key(["tab", "right", "]"], () => selectTabByOffset(1));
		screen.key(["S-tab", "left", "["], () => selectTabByOffset(-1));

		screen.key(["w", "W"], async () => {
			if (!options.reloadSnapshot || loadingWindow) return;
			loadingWindow = true;
			const curIdx = WINDOW_CYCLE.indexOf(current.trends.windowDays);
			const nextDays = WINDOW_CYCLE[(curIdx + 1) % WINDOW_CYCLE.length] ?? null;
			renderChrome(`Loading ${formatWindowTag(nextDays)} window...`);
			screen.render();
			try {
				current = await options.reloadSnapshot(nextDays);
				rebuild();
			} catch (error) {
				rebuild(error instanceof Error ? error.message : String(error));
			} finally {
				loadingWindow = false;
			}
		});

		if (options.canGoBack) {
			screen.key(["backspace", "escape", "s", "S"], () => finish("back"));
			screen.key(["q", "C-c"], () => finish("quit"));
		} else {
			screen.key(["q", "escape", "C-c"], () => finish("quit"));
		}

		screen.on("resize", () => rebuild());
		rebuild();
	});
}
