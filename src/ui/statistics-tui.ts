import { box, renderHorizontalSmoothBar, renderSparklineRow, visibleWidth } from "neo-neo-bblessed";
import {
	barchart,
	type DataGridRow,
	datagrid,
	donut,
	gauge,
	heatmap,
	linechart,
	type StackedBarRow,
	stackedbar,
} from "neo-neo-bblessed/charts";
import type { DailyActivityPoint, ProjectArchetype, StatisticsSnapshot } from "../core/statistics.ts";
import { loadSingleProjectStatistics, loadWorkspaceStatistics } from "../core/statistics-loader.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import { bindClickableFooterBox } from "./components/action-bar.ts";
import { parseFooterHitZones } from "./footer-content.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "./theme.ts";
import { type BoxInterface, createScreen, formatTuiTitle, type MouseEventData, type ScreenInterface } from "./tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./views/view-types.ts";

export interface StatisticsTuiOptions {
	root?: string;
	canGoBack?: boolean;
	reloadSnapshot?: (windowDays: number | null) => Promise<StatisticsSnapshot>;
	/** Optional headless screen factory for automated TUI tests. */
	screenFactory?: () => ScreenInterface;
}

type SubTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";

const WINDOW_CYCLE: ReadonlyArray<number | null> = [14, 30, 90, null];

interface HeaderHitZone {
	startCol: number;
	endCol: number;
	onPress: () => void;
}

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

function formatWindowTag(days: number | null): string {
	return days === null || days >= 365 ? "All" : `${days}d`;
}

interface InternalStatsMountOptions {
	screen: ScreenInterface;
	parent: ScreenInterface | BoxInterface;
	initialSnapshot: StatisticsSnapshot;
	embedded: boolean;
	canGoBack?: boolean;
	reloadSnapshot?: (windowDays: number | null) => Promise<StatisticsSnapshot>;
	onSelectTask?: (taskId: string, projectId?: string) => void;
	onFinish?: (outcome: "quit" | "back") => void;
}

function mountStatisticsController(opts: InternalStatsMountOptions): MountedTabController {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(opts.screen);
	let current = opts.initialSnapshot;
	let loadingWindow = false;
	let headerZones: HeaderHitZone[] = [];
	let footerText = "";
	let focusedWidget: { focus(): void } | null = null;

	const getAvailableTabs = (): Array<{ id: SubTabId; label: string }> => {
		const hasPortfolio = Boolean(current.portfolio && current.portfolio.nodes.length > 0);
		return [
			...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
			{ id: "pulse", label: "Pulse & Flow" },
			{ id: "bottlenecks", label: "Bottlenecks" },
			{ id: "delivery", label: "Delivery & Rigor" },
			{ id: "workload", label: "Workload & Hotspots" },
		];
	};

	let activeTab: SubTabId = current.portfolio && current.portfolio.nodes.length > 0 ? "portfolio" : "pulse";

	const headerBox = box({
		parent: opts.parent,
		top: 0,
		left: 0,
		width: "100%",
		height: 1,
		tags: true,
		mouse: true,
		style: { bg: "default" },
	}) as BoxInterface;

	const bodyBox = box({
		parent: opts.parent,
		top: 1,
		left: 0,
		width: "100%",
		height: opts.embedded ? "100%-2" : "100%-3",
		style: { bg: "default" },
	}) as BoxInterface;
	const chartParent = bodyBox as unknown as NonNullable<Parameters<typeof barchart>[0]>["parent"];

	const footerBox = box({
		parent: opts.parent,
		bottom: 0,
		left: 0,
		width: "100%",
		height: opts.embedded ? 1 : 2,
		tags: true,
		mouse: true,
		style: { bg: "default", fg: theme.muted },
	}) as BoxInterface;

	const cycleWindow = async () => {
		if (!opts.reloadSnapshot || loadingWindow) return;
		loadingWindow = true;
		const curIdx = WINDOW_CYCLE.indexOf(current.trends.windowDays);
		const nextDays = WINDOW_CYCLE[(curIdx + 1) % WINDOW_CYCLE.length] ?? null;
		renderChrome(`Loading ${formatWindowTag(nextDays)} window...`);
		opts.screen.render();
		try {
			current = await opts.reloadSnapshot(nextDays);
			rebuild();
		} catch (error) {
			rebuild(error instanceof Error ? error.message : String(error));
		} finally {
			loadingWindow = false;
		}
	};

	const renderChrome = (notice?: string) => {
		const tabs = getAvailableTabs();
		if (!tabs.some((t) => t.id === activeTab)) {
			activeTab = tabs[0]?.id ?? "pulse";
		}

		const zones: HeaderHitZone[] = [];
		const scopeBadge =
			current.scope.kind === "workspace"
				? `${current.scope.name} (${current.scope.projectCount} repos)`
				: current.scope.name;
		const scopePart = ` {bold}${scopeBadge}{/bold}  `;
		let col = visibleWidth(scopePart);

		const winText = `[${formatWindowTag(current.trends.windowDays)}]`;
		const winBadge = tuiFg(winText, theme.waiting, { bold: true });
		if (opts.reloadSnapshot) {
			zones.push({ startCol: col, endCol: col + visibleWidth(winText), onPress: () => void cycleWindow() });
		}
		col += visibleWidth(winText) + 3;

		const tabParts: string[] = [];
		tabs.forEach((t, idx) => {
			if (idx > 0) {
				tabParts.push(" · ");
				col += 3;
			}
			const num = idx + 1;
			const rawLabel = t.id === activeTab ? `[${num}:${t.label}]` : `${num}:${t.label}`;
			const styled =
				t.id === activeTab ? tuiFg(rawLabel, theme.accentText, { bold: true }) : tuiFg(rawLabel, theme.muted);
			const w = visibleWidth(rawLabel);
			zones.push({
				startCol: col,
				endCol: col + w,
				onPress: () => {
					if (activeTab !== t.id) {
						activeTab = t.id;
						rebuild();
					}
				},
			});
			col += w;
			tabParts.push(styled);
		});

		headerZones = zones;
		const extra = notice ? `  ${tuiFg(notice, theme.waiting)}` : "";
		headerBox.setContent(`${scopePart}${winBadge}   ${tabParts.join("")}${extra}`);

		const tabRange = `1-${tabs.length}`;
		const switchHint = opts.embedded
			? `${tuiFg("[Tab]", theme.accentText)} Next View | ${tuiFg(`[${tabRange}]`, theme.accentText)} Sub-Tab | ${tuiFg("[←→]", theme.accentText)} Prev/Next`
			: `{cyan-fg}[${tabRange}/Tab/←→]{/} Switch Tab`;
		const winHint = opts.reloadSnapshot
			? ` | ${tuiFg("[W]", theme.accentText)} Window (${formatWindowTag(current.trends.windowDays)})`
			: "";
		const backHint = !opts.embedded && opts.canGoBack ? ` | ${tuiFg("[Bksp]", theme.accentText)} Back` : "";
		footerText = ` ${switchHint}${winHint} | ${tuiFg("[↑↓]", theme.accentText)} Scroll Table${backHint} | ${tuiFg("[q]", theme.accentText)} Quit`;
		footerBox.setContent(footerText);
	};

	headerBox.on("click", (mouse: MouseEventData) => {
		const relX = mouse.x - (headerBox.lpos?.xi ?? headerBox.aleft ?? 0);
		for (const z of headerZones) {
			if (relX >= z.startCol && relX < z.endCol) {
				z.onPress();
				return;
			}
		}
	});

	bindClickableFooterBox(
		footerBox,
		opts.screen,
		() => parseFooterHitZones(footerText),
		(token) => {
			if (token === "w" || token === "W") {
				void cycleWindow();
				return true;
			}
			if (/^[1-5]$/.test(token)) {
				selectTabIndex(Number.parseInt(token, 10) - 1);
				return true;
			}
			return false;
		},
	);

	const clearBody = () => {
		focusedWidget = null;
		const children = Array.isArray(bodyBox.children) ? [...(bodyBox.children as Array<{ destroy(): void }>)] : [];
		for (const child of children) {
			child.destroy();
		}
	};

	const renderPortfolioTab = () => {
		const portfolio = current.portfolio;
		if (!portfolio) return;

		stackedbar({
			parent: chartParent,
			top: 0,
			left: 0,
			width: "54%",
			height: 6,
			border: ROUNDED_BORDER,
			label: " Workspace Pipeline ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
			parent: chartParent,
			top: 0,
			left: "54%",
			width: "46%",
			height: 6,
			border: ROUNDED_BORDER,
			label: " Portfolio Health ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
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
				projectId: node.id,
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
			parent: chartParent,
			top: 6,
			left: 0,
			width: "100%",
			height: "100%-6",
			border: ROUNDED_BORDER,
			label: " Projects Health & Velocity ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
		focusedWidget = grid;
		grid.focus();
	};

	const renderPulseTab = () => {
		const { summary, trends, timings, distributions } = current;

		gauge({
			parent: chartParent,
			top: 0,
			left: 0,
			width: "30%",
			height: 7,
			border: ROUNDED_BORDER,
			label: " Completion ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
			parent: chartParent,
			top: 0,
			left: "30%",
			width: "70%",
			height: 7,
			border: ROUNDED_BORDER,
			label: " Flow & Readiness Signals ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			tags: true,
			content:
				` {bold}Total:{/bold} ${summary.totalTasks}   {green-fg}Done:{/green-fg} ${summary.completedTasks}   {bold}Open:{/bold} ${summary.openTasks}   ${smoothPct}\n` +
				` {cyan-fg}In Progress:{/cyan-fg} {bold}${summary.inProgressCount}{/bold}   {green-fg}Ready Now:{/green-fg} {bold}${summary.readyCount}{/bold}   {red-fg}Blocked:{/red-fg} {bold}${summary.blockedCount}{/bold}   {yellow-fg}Waiting:{/yellow-fg} {bold}${summary.waitingOnHumanCount}{/bold}\n` +
				` {bold}Pace:{/bold} ${trends.avgCompletedPerWeek}/wk ${spark}   {bold}Window (${formatWindowTag(trends.windowDays)}):{/bold} +${trends.createdInWindow} / -${trends.completedInWindow}\n` +
				` {bold}Lead Time:{/bold} med ${timings.leadTime.medianDays}d (P85 ${timings.leadTime.p85Days}d)   {bold}Active WIP Age:{/bold} med ${timings.activeWipAge.medianDays}d   {bold}Drafts:{/bold} ${summary.draftCount}`,
		});

		linechart({
			parent: chartParent,
			top: 7,
			left: 0,
			width: "58%",
			height: "52%-4",
			border: ROUNDED_BORDER,
			label: " Throughput & Open Scope (Braille) ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
			parent: chartParent,
			top: 7,
			left: "58%",
			width: "42%",
			height: "52%-4",
			border: ROUNDED_BORDER,
			label: " Status Distribution ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			centerText: `${summary.totalTasks}`,
			showLegend: true,
			slices: statusSlices,
		});

		const hm = buildHeatmapMatrix(trends.dailyActivity);
		heatmap({
			parent: chartParent,
			top: "52%+3",
			left: 0,
			width: "58%",
			height: "48%-3",
			border: ROUNDED_BORDER,
			label: " 16-Week Activity Cadence ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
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
			parent: chartParent,
			top: "52%+3",
			left: "58%",
			width: "42%",
			height: "48%-3",
			border: ROUNDED_BORDER,
			label: " Priority by Stage ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			showLegend: true,
			rows: prioRows,
		});
	};

	const renderBottlenecksTab = () => {
		const { bottlenecks, waiting, timings } = current;

		barchart({
			parent: chartParent,
			top: 0,
			left: 0,
			width: "52%",
			height: "46%",
			border: ROUNDED_BORDER,
			label: ` Highest-Leverage Unblockers (${bottlenecks.unblockers.total}) `,
			style: { bg: "default", border: { fg: theme.danger } },
			emptyText: "No dependency blockers",
			items: bottlenecks.unblockers.items.slice(0, 8).map((u) => ({
				label: `${u.id} ${u.title}`,
				value: u.transitiveDependentsCount,
				color: u.isReady ? "cyan" : "red",
				suffix: u.isReady ? "ready" : "blocked",
			})),
		});

		barchart({
			parent: chartParent,
			top: 0,
			left: "52%",
			width: "48%",
			height: "46%",
			border: ROUNDED_BORDER,
			label: ` Completed Lead Time (Med ${timings.leadTime.medianDays}d · P85 ${timings.leadTime.p85Days}d) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
				projectId: q.task.projectId ?? "",
				project: q.task.projectName ?? q.task.projectId ?? "-",
				status: q.task.status,
				title: q.questionBody,
				signal: q.downstreamBlockedCount > 0 ? `holds ${q.downstreamBlockedCount}` : "waiting",
				age: `${q.waitingDays}d`,
			})),
			...bottlenecks.blockedTasks.items.slice(0, 15).map((t) => ({
				kind: "{red-fg}BLOCKED{/red-fg}",
				id: t.id,
				projectId: t.projectId ?? "",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: t.blockingDependencies.slice(0, 2).join(", ") || "dep",
				age: `${t.ageDays}d`,
			})),
			...bottlenecks.stalledWipTasks.items.slice(0, 10).map((t) => ({
				kind: "{magenta-fg}STALLED{/magenta-fg}",
				id: t.id,
				projectId: t.projectId ?? "",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: "WIP >14d",
				age: `${t.daysSinceUpdate}d`,
			})),
			...bottlenecks.overdueTasks.items.slice(0, 10).map((t) => ({
				kind: "{red-fg}OVERDUE{/red-fg}",
				id: t.id,
				projectId: t.projectId ?? "",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: t.dueDate ?? "past due",
				age: `${t.ageDays}d`,
			})),
		];

		const grid = datagrid({
			parent: chartParent,
			top: "46%",
			left: 0,
			width: "100%",
			height: "54%",
			border: ROUNDED_BORDER,
			label: ` Attention Queue (Questions ${waiting.openQuestionsCount} · Blocked ${bottlenecks.blockedTasks.total} · Stalled ${bottlenecks.stalledWipTasks.total} · Overdue ${bottlenecks.overdueTasks.total}) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
		if (opts.onSelectTask) {
			grid.on("selectRow", (row: DataGridRow) => {
				const taskId = typeof row.id === "string" ? row.id : "";
				const projectId = typeof row.projectId === "string" && row.projectId ? row.projectId : undefined;
				if (taskId) opts.onSelectTask?.(taskId, projectId);
			});
		}
		focusedWidget = grid;
		grid.focus();
	};

	const renderDeliveryTab = () => {
		const { delivery, distributions, rigor, records, summary } = current;

		barchart({
			parent: chartParent,
			top: 0,
			left: 0,
			width: "52%",
			height: "46%",
			border: ROUNDED_BORDER,
			label: " Core Loop Rigor & Knowledge ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
			parent: chartParent,
			top: 0,
			left: "52%",
			width: "48%",
			height: "46%",
			border: ROUNDED_BORDER,
			label: " Task Types ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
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
			parent: chartParent,
			top: "46%",
			left: 0,
			width: "100%",
			height: "54%",
			border: ROUNDED_BORDER,
			label: " Milestones & Parent Tasks Progress ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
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
			parent: chartParent,
			top: 0,
			left: 0,
			width: "55%",
			height: "48%",
			border: ROUNDED_BORDER,
			label: ` Assignee Workload (${summary.unassignedReadyCount} unassigned ready) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
			showLegend: true,
			emptyText: "No assigned tasks",
			rows: assigneeRows,
		});

		barchart({
			parent: chartParent,
			top: 0,
			left: "55%",
			width: "45%",
			height: "48%",
			border: ROUNDED_BORDER,
			label: " Top Labels ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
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
			parent: chartParent,
			top: "48%",
			left: 0,
			width: "100%",
			height: "52%",
			border: ROUNDED_BORDER,
			label: ` Codebase Hotspots & File Collisions (${rigor.activeCollisions.length} active collisions) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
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
		focusedWidget = grid;
		grid.focus();
	};

	const tabRenderers: Record<SubTabId, () => void> = {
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
		opts.screen.render();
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

	keys.bind(["1"], () => selectTabIndex(0));
	keys.bind(["2"], () => selectTabIndex(1));
	keys.bind(["3"], () => selectTabIndex(2));
	keys.bind(["4"], () => selectTabIndex(3));
	keys.bind(["5"], () => selectTabIndex(4));
	keys.bind(opts.embedded ? ["right", "]"] : ["tab", "right", "]"], () => selectTabByOffset(1));
	keys.bind(opts.embedded ? ["left", "["] : ["S-tab", "left", "["], () => selectTabByOffset(-1));
	keys.bind(["w", "W"], () => void cycleWindow());

	if (!opts.embedded && opts.onFinish) {
		if (opts.canGoBack) {
			keys.bind(["backspace", "escape", "s", "S"], () => opts.onFinish?.("back"));
			keys.bind(["q", "C-c"], () => opts.onFinish?.("quit"));
		} else {
			keys.bind(["q", "escape", "C-c"], () => opts.onFinish?.("quit"));
		}
	}

	const handleResize = () => rebuild();
	opts.screen.on("resize", handleResize);
	rebuild();

	return {
		isModalActive: () => false,
		focus: () => focusedWidget?.focus(),
		onResize: () => rebuild(),
		destroy: () => {
			opts.screen.removeListener?.("resize", handleResize);
			keys.unbindAll();
			clearBody();
			headerBox.destroy();
			bodyBox.destroy();
			footerBox.destroy();
		},
	};
}

export async function mountStatisticsTab(
	ctx: ShellTabContext,
	options: { initialSnapshot?: StatisticsSnapshot; initialWindowDays?: number | null } = {},
): Promise<MountedTabController> {
	const loadForDays = (windowDays: number | null) =>
		ctx.workspaceRoot && !ctx.activeProjectId
			? loadWorkspaceStatistics(ctx.workspaceRoot, { windowDays })
			: loadSingleProjectStatistics(ctx.core, { windowDays, includeCrossBranch: true });

	const snapshot = options.initialSnapshot ?? (await loadForDays(options.initialWindowDays ?? null));

	return mountStatisticsController({
		screen: ctx.screen,
		parent: ctx.viewport,
		initialSnapshot: snapshot,
		embedded: true,
		reloadSnapshot: loadForDays,
		onSelectTask: (taskId, projectId) => {
			if (ctx.workspaceRoot && !ctx.activeProjectId && projectId) {
				ctx.navigate({ tab: "workspace-project", projectId, targetTab: "tasks" });
				return;
			}
			ctx.navigate({ tab: "tasks", selectedTaskId: taskId });
		},
	});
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
		const screen =
			options.screenFactory?.() ?? createScreen({ title: formatTuiTitle("Statistics", initialSnapshot.scope.name) });
		let settled = false;
		let controller: MountedTabController | null = null;

		const finish = (outcome: "quit" | "back") => {
			if (settled) return;
			settled = true;
			controller?.destroy();
			screen.destroy();
			resolve(outcome);
		};

		controller = mountStatisticsController({
			screen,
			parent: screen,
			initialSnapshot,
			embedded: false,
			canGoBack: options.canGoBack,
			reloadSnapshot: options.reloadSnapshot,
			onFinish: finish,
		});
	});
}
