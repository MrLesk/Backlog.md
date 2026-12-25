import { box, renderHorizontalSmoothBar, renderSparklineRow, visibleWidth } from "neo-neo-bblessed";
import {
	barchart,
	type DataGridRow,
	datagrid,
	donut,
	heatmap,
	linechart,
	type StackedBarRow,
	stackedbar,
} from "neo-neo-bblessed/charts";
import {
	type DailyActivityPoint,
	formatDurationHoursOrDays,
	type ProjectArchetype,
	type StatisticsSnapshot,
	type WorkspacePortfolioNode,
} from "../core/statistics.ts";
import {
	filterAndSortPortfolioNodes,
	type PortfolioFilterKey,
	type PortfolioSortKey,
	portfolioFilters,
} from "../core/statistics-portfolio.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import { ActionBar, createInlineActionStrip, type InlineActionPill } from "./components/action-bar.ts";
import { formatShellKeyHints } from "./footer-content.ts";
import {
	type AgingChartMode,
	type AttentionTuiRow,
	BOTTLENECK_SLICE_CYCLE,
	type BottleneckSliceKey,
	buildAssigneeGridRows,
	buildBottleneckAttentionRows,
	buildCoreLoopRigorBarItems,
	buildDeliveryGridRows,
	buildHotspotAndCollisionRows,
	buildLiveNowActionCards,
	createInMemoryTuiWindowLoader,
	type DeliveryTuiRow,
	fitUnblockerChartRows,
	formatActivityCadenceTitle,
	formatAgingHistogramTitle,
	formatBlockerAndResponseSummary,
	formatFinishedCoreLoopAuditLine,
	formatLiveNowPillLabels,
	formatPortfolioNodeReason,
	formatRecordsSummaryLine,
	formatWindowPillLabel,
	getBottleneckSliceChoices,
	getStatisticsSubTabs,
	inspectStatisticsTaskInTui,
	OPEN_SCOPE_PANEL_TITLE,
	PORTFOLIO_SORT_CYCLE,
	resolveStatisticsTuiLayout,
	STATISTICS_WINDOWS,
	type StatisticsSubTabId,
	THROUGHPUT_PANEL_TITLE,
} from "./statistics-tui-model.ts";
import { type BacklogTuiTheme, getTuiTheme, ROUNDED_BORDER, tuiFg, tuiPill } from "./theme.ts";
import { type BoxInterface, createScreen, formatTuiTitle, type MouseEventData, type ScreenInterface } from "./tui.ts";
import {
	createScopedKeyBinder,
	type MountedTabController,
	type ShellNavigateRequest,
	type ShellTabContext,
} from "./views/view-types.ts";

export interface StatisticsTuiOptions {
	root?: string;
	canGoBack?: boolean;
	reloadSnapshot?: (windowDays: number | null) => Promise<StatisticsSnapshot>;
	onSelectTask?: (taskId: string, projectId?: string) => void | Promise<void>;
	onNavigate?: (request: ShellNavigateRequest) => void;
	/** Optional headless screen factory for automated TUI tests. */
	screenFactory?: () => ScreenInterface;
}

interface HeaderHitZone {
	startCol: number;
	endCol: number;
	onPress: () => void;
}

function archetypeTag(arch: ProjectArchetype, theme: BacklogTuiTheme): string {
	switch (arch) {
		case "jammed":
			return tuiFg("JAMMED", theme.danger, { bold: true });
		case "starved":
			return tuiFg("STARVED", theme.waiting, { bold: true });
		case "dormant":
			return tuiFg("DORMANT", theme.muted);
		case "complete":
			return tuiFg("DONE", theme.success);
		case "empty":
			return tuiFg("EMPTY", theme.muted);
		default:
			return tuiFg("HEALTHY", theme.accentText);
	}
}

function attentionKindTag(kindTag: string, theme: BacklogTuiTheme): string {
	const colorMap: Record<string, { color: string; bold?: boolean }> = {
		QUESTION: { color: theme.waiting, bold: true },
		DECISION: { color: theme.info, bold: true },
		UNBLOCK: { color: theme.accentText, bold: true },
		"STALE WIP": { color: theme.waiting },
	};
	const spec = colorMap[kindTag] ?? { color: theme.danger, bold: true };
	return tuiFg(kindTag, spec.color, { bold: spec.bold });
}

function statusThemeColor(status: string, statuses: readonly string[], index: number, theme: BacklogTuiTheme): string {
	if (isTerminalStatus(status, statuses)) return theme.success;
	if (isInitialStatus(status, statuses)) return theme.info;
	if (statuses.includes(status)) return theme.accent;
	return theme.chartPalette[index % theme.chartPalette.length] ?? theme.accent;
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

type ChartParent = NonNullable<Parameters<typeof linechart>[0]>["parent"];

interface PanelPosition {
	top: number | string;
	left: number | string;
	width: number | string;
	height: number | string;
}

/**
 * The Pulse tab's Throughput panel, in the wide and the compact layout: tasks created and completed per bucket,
 * under a key with the selected period's totals and its label, the figures and order of the Flow line above it
 * (+created / -completed). The chart's own legend stays off because it shows each line's newest bucket (this week,
 * or today in a short period), which is often 0.
 */
function drawThroughputPanel(
	parent: ChartParent,
	position: PanelPosition,
	trends: StatisticsSnapshot["trends"],
	theme: BacklogTuiTheme,
): void {
	// Each entry feeds both its key swatch and its chart line, so the two always share a colour.
	const chartLines = [
		{
			label: "Created",
			color: theme.waiting,
			periodTotal: trends.createdInWindow,
			data: trends.weeklySeries.map((w) => w.created),
		},
		{
			label: "Completed",
			color: theme.success,
			periodTotal: trends.completedInWindow,
			data: trends.weeklySeries.map((w) => w.completed),
		},
	];
	const panel = box({
		parent,
		...position,
		border: ROUNDED_BORDER,
		label: THROUGHPUT_PANEL_TITLE,
		style: { bg: "default", border: { fg: theme.borderFocus } },
	});
	box({
		parent: panel,
		top: 0,
		left: 0,
		right: 0,
		height: 1,
		tags: true,
		style: { bg: "default" },
		content: [
			...chartLines.map((line) => `${tuiFg("━", line.color)} ${line.label} ${line.periodTotal}`),
			`(${formatWindowPillLabel(trends.windowDays)})`,
		].join("   "),
	});
	linechart({
		parent: panel as unknown as ChartParent,
		top: 1,
		left: 0,
		right: 0,
		bottom: 0,
		style: { bg: "default" },
		showLegend: false,
		labels: trends.weeklySeries.map((w) => w.label),
		series: chartLines.map(({ label, color, data }) => ({ label, color, data })),
	});
}

interface InternalStatsMountOptions {
	screen: ScreenInterface;
	parent: ScreenInterface | BoxInterface;
	initialSnapshot: StatisticsSnapshot;
	embedded: boolean;
	canGoBack?: boolean;
	isOverlayOpen?: () => boolean;
	reloadSnapshot?: (windowDays: number | null) => Promise<StatisticsSnapshot>;
	onSelectTask?: (taskId: string, projectId?: string) => void | Promise<void>;
	onNavigate?: (request: ShellNavigateRequest) => void;
	onFinish?: (outcome: "quit" | "back") => void;
}

function mountStatisticsController(opts: InternalStatsMountOptions): MountedTabController {
	const keys = createScopedKeyBinder(opts.screen, opts.isOverlayOpen);
	let current = opts.initialSnapshot;
	let loadingWindow = false;
	let headerZones: HeaderHitZone[] = [];
	let focusedWidget: { focus(): void } | null = null;

	// Sub-tab interactive filter/sort state
	let portfolioFilter: PortfolioFilterKey = "all";
	let portfolioSort: PortfolioSortKey = "tree";
	let bottleneckSlice: BottleneckSliceKey = "all";
	let agingMode: AgingChartMode = "lead";

	const currentLayout = () => resolveStatisticsTuiLayout(opts.screen.width, opts.screen.height);
	const getAvailableTabs = () => getStatisticsSubTabs(current, currentLayout().shortTabs);

	let activeTab: StatisticsSubTabId = current.portfolio && current.portfolio.nodes.length > 0 ? "portfolio" : "pulse";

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
		height: "100%-2",
		style: { bg: "default" },
	}) as BoxInterface;
	const chartParent = bodyBox as unknown as ChartParent;

	const selectWindow = async (nextDays: number | null) => {
		if (!opts.reloadSnapshot || loadingWindow) return;
		if (nextDays === current.trends.windowDays) return;
		loadingWindow = true;
		renderChrome(`Loading ${formatWindowPillLabel(nextDays)} window...`);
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

	const cycleWindow = async () => {
		if (!opts.reloadSnapshot || loadingWindow) return;
		const curIdx = STATISTICS_WINDOWS.indexOf(current.trends.windowDays);
		const nextDays = STATISTICS_WINDOWS[(curIdx + 1) % STATISTICS_WINDOWS.length] ?? null;
		await selectWindow(nextDays);
	};

	const triggerLiveCardAction = (cardId: "waiting" | "blocked" | "risk" | "ready" | "drafts") => {
		if (cardId === "blocked") {
			activeTab = "bottlenecks";
			bottleneckSlice = "blocked";
			rebuild();
			return;
		}
		if (cardId === "risk") {
			if (current.rigor.collisionPairs.length > 0 || current.rigor.predictedCollisions.length > 0) {
				activeTab = "workload";
			} else {
				activeTab = "bottlenecks";
				bottleneckSlice = current.bottlenecks.stalledWipTasks.total > 0 ? "stale" : "overdue";
			}
			rebuild();
			return;
		}
		if (cardId === "drafts") {
			opts.onNavigate?.({ tab: "drafts" });
			return;
		}
		if (cardId === "waiting") {
			if (current.waiting.openQuestionsCount === 0 && current.waiting.proposedDecisionsCount > 0) {
				const firstDecision = current.waiting.decisions[0];
				opts.onNavigate?.({ tab: "decisions", selectedDecisionId: firstDecision?.id });
				return;
			}
			if (opts.onNavigate) {
				opts.onNavigate({ tab: "tasks", resetFilters: true, needsFeedback: true });
				return;
			}
			activeTab = "bottlenecks";
			bottleneckSlice = "questions";
			rebuild();
			return;
		}
		if (opts.onNavigate) {
			opts.onNavigate({ tab: "tasks", resetFilters: true, ready: true });
		}
	};

	const renderChrome = (notice?: string) => {
		const theme = getTuiTheme();
		const layout = currentLayout();
		const tabs = getStatisticsSubTabs(current, layout.shortTabs);
		if (!tabs.some((t) => t.id === activeTab)) {
			activeTab = tabs[0]?.id ?? "pulse";
		}

		const zones: HeaderHitZone[] = [];
		const scopeBadge =
			current.scope.kind === "workspace" && !layout.shortTabs
				? `${current.scope.name} (${current.scope.projectCount} repos)`
				: current.scope.name;
		const scopePart = opts.embedded ? " " : ` {bold}${scopeBadge}{/bold} `;
		let col = visibleWidth(scopePart);

		// Clickable window pills: [W] 14d 30d 90d All on wide screens, [W]Win on compact
		const windowSegments: string[] = [];
		if (layout.compact) {
			const winLabel = formatWindowPillLabel(current.trends.windowDays);
			const winText = `[W]${winLabel}`;
			const styled = `${tuiFg("[W]", theme.accentText, { bold: true })}${tuiFg(winLabel, theme.waiting, { bold: true })}`;
			if (opts.reloadSnapshot) {
				zones.push({ startCol: col, endCol: col + visibleWidth(winText), onPress: () => void cycleWindow() });
			}
			col += visibleWidth(winText);
			windowSegments.push(styled);
		} else {
			if (opts.reloadSnapshot) {
				const keyBadge = `${tuiFg("[W]", theme.accentText)} `;
				const keyW = visibleWidth(keyBadge);
				zones.push({ startCol: col, endCol: col + keyW, onPress: () => void cycleWindow() });
				col += keyW;
				windowSegments.push(keyBadge);
			}
			STATISTICS_WINDOWS.forEach((winDays, idx) => {
				if (idx > 0) {
					windowSegments.push(" ");
					col += 1;
				}
				const isCurrent = current.trends.windowDays === winDays;
				const raw = ` ${formatWindowPillLabel(winDays)} `;
				const styled = isCurrent ? tuiPill(raw, true, theme) : tuiFg(raw, theme.muted);
				const w = visibleWidth(raw);
				if (opts.reloadSnapshot) {
					zones.push({ startCol: col, endCol: col + w, onPress: () => void selectWindow(winDays) });
				}
				col += w;
				windowSegments.push(styled);
			});
		}

		const gapAfterWin = layout.shortTabs ? 2 : 3;
		col += gapAfterWin;

		const sep = layout.shortTabs ? " " : " · ";
		const sepWidth = visibleWidth(sep);
		const tabParts: string[] = [];
		tabs.forEach((t, idx) => {
			if (idx > 0) {
				tabParts.push(sep);
				col += sepWidth;
			}
			const isActive = t.id === activeTab;
			let rawLabel: string;
			let styled: string;
			if (opts.embedded) {
				rawLabel = isActive ? ` ${t.label} ` : t.label;
				styled = isActive ? tuiPill(rawLabel, true, theme) : tuiFg(rawLabel, theme.muted);
			} else {
				const keyTag = `[${idx + 1}]`;
				rawLabel = isActive ? ` ${keyTag}${t.label} ` : `${keyTag}${t.label}`;
				styled = isActive
					? tuiPill(rawLabel, true, theme)
					: `${tuiFg(keyTag, theme.accentText)}${tuiFg(t.label, theme.muted)}`;
			}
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
		headerBox.setContent(
			`${scopePart}${windowSegments.join("")}${" ".repeat(gapAfterWin)}${tabParts.join("")}${extra}`,
		);

		const tabRange = `1-${tabs.length}`;
		const switchHint = opts.embedded
			? `${tuiFg("[←→]", theme.accentText)}Sub-Tab`
			: `${tuiFg(`[${tabRange}/Tab/←→]`, theme.accentText)}Tab`;
		const winHint = opts.reloadSnapshot
			? ` | ${tuiFg("[W]", theme.accentText)}Window (${formatWindowPillLabel(current.trends.windowDays)})`
			: "";
		const contextHints: string[] = [];
		if (activeTab === "portfolio") {
			contextHints.push(`${tuiFg("[F]", theme.accentText)}Filter`, `${tuiFg("[O]", theme.accentText)}Sort`);
		} else if (activeTab === "bottlenecks") {
			contextHints.push(`${tuiFg("[F]", theme.accentText)}Slice`, `${tuiFg("[A]", theme.accentText)}Age Chart`);
		}
		if (activeTab !== "pulse") {
			if (opts.onSelectTask || opts.onNavigate) {
				contextHints.push(`${tuiFg("[Enter]", theme.accentText)}Open`);
			}
			contextHints.push(`${tuiFg("[↑↓]", theme.accentText)}Scroll`);
		}
		const ctxPart = contextHints.length > 0 ? ` | ${contextHints.join(" | ")}` : "";
		const backHint = !opts.embedded && opts.canGoBack ? ` | ${tuiFg("[Bksp]", theme.accentText)}Back` : "";
		// Only the app shell opens help, so standalone statistics ends with quit alone.
		const exitHints = opts.embedded ? formatShellKeyHints(theme) : `${tuiFg("[q]", theme.accentText)}Quit`;
		actionBar.setContent(` ${switchHint}${winHint}${ctxPart}${backHint} | ${exitHints}`);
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

	const actionBar = new ActionBar({
		parent: opts.parent,
		screen: opts.screen,
		// The body fills the rows between the header row and the footer, which wraps onto more rows when narrow.
		onLayoutChange: (footerHeight) => {
			bodyBox.height = `100%-${1 + footerHeight}`;
		},
		onTriggerToken: (token) => {
			const lower = token.toLowerCase();
			if (lower === "w") {
				void cycleWindow();
				return true;
			}
			if (lower === "f") {
				cycleActiveSubTabFilter();
				return true;
			}
			if (lower === "o" && activeTab === "portfolio") {
				cyclePortfolioSort();
				return true;
			}
			if (lower === "a" && activeTab === "bottlenecks") {
				toggleAgingChartMode();
				return true;
			}
			if (!opts.embedded && /^[1-5]$/.test(token)) {
				selectTabIndex(Number.parseInt(token, 10) - 1);
				return true;
			}
			return false;
		},
	});

	const clearBody = () => {
		focusedWidget = null;
		const children = Array.isArray(bodyBox.children) ? [...(bodyBox.children as Array<{ destroy(): void }>)] : [];
		for (const child of children) {
			child.destroy();
		}
	};

	const bindSingleSelectRow = (
		grid: { on(ev: string, fn: (row: DataGridRow, index: number) => void): void },
		handler: (row: DataGridRow, index: number) => void,
	) => {
		let dispatchedThisTick = false;
		grid.on("selectRow", (row: DataGridRow, index: number) => {
			// blessed delivers one Enter as two key events, "enter" then "return". When "enter" closes a shell
			// popup (such as Switch Project), focus is back on this grid before "return" arrives. Skip rows
			// while an overlay is open, as createScopedKeyBinder does for the tab's other keys.
			if (opts.isOverlayOpen?.()) return;
			if (dispatchedThisTick) return;
			dispatchedThisTick = true;
			queueMicrotask(() => {
				dispatchedThisTick = false;
			});
			handler(row, index);
		});
	};

	const renderPortfolioTab = () => {
		const theme = getTuiTheme();
		const portfolio = current.portfolio;
		if (!portfolio) return;
		const compact = currentLayout().compact;

		const visibleNodes = filterAndSortPortfolioNodes(current, portfolioFilter, portfolioSort);
		const filterChoices = portfolioFilters(current, portfolioFilter);

		if (!compact) {
			stackedbar({
				parent: chartParent,
				top: 0,
				left: 0,
				width: "54%",
				height: 5,
				border: ROUNDED_BORDER,
				label: " Workspace Pipeline ",
				style: { bg: "default", border: { fg: theme.borderFocus } },
				showLegend: true,
				segments: [
					{ label: "Active", value: current.distributions.stages.inProgress, color: theme.accent },
					{ label: "Ready", value: current.distributions.stages.ready, color: theme.info },
					{ label: "Blocked", value: current.distributions.stages.blocked, color: theme.danger },
					{ label: "Done", value: current.distributions.stages.done, color: theme.success },
				],
			});

			const counts = portfolio.archetypeCounts;
			box({
				parent: chartParent,
				top: 0,
				left: "54%",
				width: "46%",
				height: 5,
				border: ROUNDED_BORDER,
				label: " Portfolio Health ",
				style: { bg: "default", border: { fg: theme.borderMuted } },
				tags: true,
				content:
					` ${tuiFg("Healthy:", theme.accentText)} {bold}${counts.healthy}{/bold}   ${tuiFg("Starved:", theme.waiting)} {bold}${counts.starved}{/bold}   ${tuiFg("Jammed:", theme.danger)} {bold}${counts.jammed}{/bold}\n` +
					` ${tuiFg("Dormant:", theme.muted)} {bold}${counts.dormant}{/bold}   ${tuiFg("Complete:", theme.success)} {bold}${counts.complete}{/bold}   ${tuiFg("Waiting:", theme.waiting)} {bold}${current.waiting.total}{/bold}   ${tuiFg("8w Med:", theme.accentText)} {bold}${current.trends.trailingPace.medianPerWeek}/wk{/bold}`,
			});
		}

		const controlStrip = createInlineActionStrip({
			parent: bodyBox,
			top: compact ? 0 : 5,
			left: 1,
			right: 1,
		});
		const filterLabels: Record<PortfolioFilterKey, string> = {
			all: "All",
			healthy: "Healthy",
			jammed: "Jammed",
			starved: "Starved",
			dormant: "Dormant",
			complete: "Complete",
		};
		const filterPills: InlineActionPill[] = filterChoices.map((choice) => ({
			id: `filter:${choice.key}`,
			label: `${filterLabels[choice.key]} ${choice.count}`,
			active: portfolioFilter === choice.key,
			onPress: () => {
				portfolioFilter = choice.key;
				rebuild();
			},
		}));
		const sortLabels: Record<PortfolioSortKey, string> = {
			tree: "Hierarchy",
			open: "Open",
			blocked: "Blocked",
			waiting: "Waiting",
			friction: "Friction",
		};
		const sortPills: InlineActionPill[] = PORTFOLIO_SORT_CYCLE.map((key) => ({
			id: `sort:${key}`,
			label: `Sort:${sortLabels[key]}`,
			active: portfolioSort === key,
			tone: "muted",
			onPress: () => {
				portfolioSort = key;
				rebuild();
			},
		}));
		controlStrip.update([...filterPills, ...sortPills]);

		const rows: DataGridRow[] = visibleNodes.map((node) => {
			const depth = portfolioSort === "tree" && node.treePath ? Math.max(0, node.treePath.split("/").length - 1) : 0;
			const indent = "  ".repeat(depth);
			const prefix = node.isSuperproject ? "▸ " : "";
			const spark = renderSparklineRow(node.weeklyCompletedSeries, 8, {
				color: theme.accent,
				highColor: theme.success,
			});
			return {
				projectId: node.id,
				projectPath: node.path,
				isDomain: node.isSuperproject ? "1" : "0",
				project: `${indent}${prefix}${node.name}`,
				state: node.isSuperproject ? `{bold}${node.repoCount} repos{/bold}` : archetypeTag(node.archetype, theme),
				scope: `${node.openTasks}/${node.totalTasks} (${node.completionPercentage}%)`,
				ready: node.stages.ready,
				wip: node.stages.inProgress,
				blocked: node.stages.blocked > 0 ? tuiFg(String(node.stages.blocked), theme.danger, { bold: true }) : "0",
				wait: node.waitingCount > 0 ? tuiFg(`?${node.waitingCount}`, theme.waiting, { bold: true }) : "-",
				trend: spark,
				lead: `${node.medianLeadTimeDays}d`,
			};
		});

		const gridTop = compact ? 1 : 6;
		const grid = datagrid({
			parent: chartParent,
			top: gridTop,
			left: 0,
			width: "100%",
			height: `100%-${gridTop + 1}`,
			border: ROUNDED_BORDER,
			label: " Projects Health & Velocity ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
			interactive: true,
			keys: true,
			vi: true,
			mouse: true,
			emptyText: "No projects match the selected archetype filter",
			columns: compact
				? [
						{ key: "project", header: "Project", minWidth: 14, flex: 2 },
						{ key: "state", header: "Health", width: 9 },
						{ key: "scope", header: "Open/Tot", width: 13, align: "right" },
						{ key: "ready", header: "Rdy", width: 4, align: "right" },
						{ key: "blocked", header: "Blk", width: 4, align: "right" },
						{ key: "wait", header: "Wait", width: 5, align: "right" },
					]
				: [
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

		const reasonBox = box({
			parent: bodyBox,
			bottom: 0,
			left: 1,
			right: 1,
			height: 1,
			tags: true,
			style: { bg: "default", fg: theme.muted },
			content: tuiFg(formatPortfolioNodeReason(visibleNodes[0]), theme.muted),
		}) as BoxInterface;

		const updateReason = () => {
			const idx = typeof grid.selected === "number" ? grid.selected : 0;
			const picked: WorkspacePortfolioNode | undefined = visibleNodes[idx];
			reasonBox.setContent(tuiFg(formatPortfolioNodeReason(picked), theme.muted));
		};
		grid.on("keypress", () => queueMicrotask(updateReason));
		grid.on("click", () => queueMicrotask(updateReason));

		bindSingleSelectRow(grid, (_row, index) => {
			const node = visibleNodes[index];
			if (!node || !opts.onNavigate) return;
			if (node.isSuperproject && node.path) {
				opts.onNavigate({ tab: "workspace-domain", root: node.path });
				return;
			}
			opts.onNavigate({ tab: "workspace-project", projectId: node.id, targetTab: "tasks" });
		});

		focusedWidget = grid;
		grid.focus();
	};

	const renderPulseTab = () => {
		const theme = getTuiTheme();
		const { summary, trends, timings, distributions } = current;
		const layout = currentLayout();
		const compact = layout.compact;
		const weeklyValues = trends.weeklySeries.map((w) => w.completed);
		const spark = renderSparklineRow(weeklyValues, 12, { color: theme.accent, highColor: theme.success });
		const leadMed = formatDurationHoursOrDays(timings.leadTime.medianHours, timings.leadTime.medianDays);
		const leadP85 = formatDurationHoursOrDays(timings.leadTime.p85Hours, timings.leadTime.p85Days);
		const wipMed = formatDurationHoursOrDays(timings.activeWipAge.medianHours, timings.activeWipAge.medianDays);
		const nowCards = buildLiveNowActionCards(current);
		const nowLabels = formatLiveNowPillLabels(nowCards, layout.cols);

		const nowStrip = createInlineActionStrip({
			parent: bodyBox,
			top: 0,
			left: 1,
			right: 1,
		});
		nowStrip.update(
			nowCards.map((card, idx) => ({
				id: card.id,
				label: nowLabels[idx] ?? `${card.title}: ${card.count}`,
				tone: card.tone,
				onPress: () => triggerLiveCardAction(card.id),
			})),
			tuiFg("Now ", theme.ink, { bold: true }),
		);

		const smoothPct = renderHorizontalSmoothBar(
			summary.totalTasks > 0 ? summary.completedTasks / summary.totalTasks : 0,
			22,
			{ color: theme.success, trackColor: theme.muted },
		);
		const runway =
			trends.estimatedWipWeeks !== null && trends.estimatedWipWeeks > 0
				? ` · ~${trends.estimatedWipWeeks}w active runway`
				: "";

		const fullSummary = [
			` {bold}Total:{/bold} ${summary.totalTasks}   ${tuiFg("Completed:", theme.success)} ${summary.completedTasks} (${summary.completionPercentage}%)   {bold}Remaining:{/bold} ${summary.openTasks}   ${smoothPct}   {bold}Window Flow:{/bold} +${trends.createdInWindow} / -${trends.completedInWindow}`,
			` {bold}Trailing 8w Pace:{/bold} med ${trends.trailingPace.medianPerWeek}/wk (range ${trends.trailingPace.minPerWeek}-${trends.trailingPace.maxPerWeek}/wk)${runway}   {bold}Window Pace:{/bold} ${trends.avgCompletedPerWeek}/wk ${spark}`,
			` {bold}Completed Lead Time:{/bold} med ${leadMed} (P85 ${leadP85})   {bold}Active In-Progress Age:{/bold} med ${wipMed} (${summary.stalledWipCount} stale >14d)`,
		];
		const shortSummary = [
			` {bold}Total:{/bold} ${summary.totalTasks} · ${tuiFg("Done:", theme.success)} ${summary.completedTasks} (${summary.completionPercentage}%) · {bold}Open:{/bold} ${summary.openTasks} · {bold}Flow:{/bold} +${trends.createdInWindow}/-${trends.completedInWindow}`,
			` {bold}Trailing 8w Pace:{/bold} med ${trends.trailingPace.medianPerWeek}/wk (${trends.trailingPace.minPerWeek}-${trends.trailingPace.maxPerWeek}/wk) ${spark}`,
			` {bold}Window Pace:{/bold} ${trends.avgCompletedPerWeek}/wk · {bold}Lead Time:{/bold} ${leadMed} · {bold}Active Age:{/bold} ${wipMed}`,
		];
		const fits = fullSummary.every((line) => visibleWidth(line) <= layout.cols - 2);

		box({
			parent: chartParent,
			top: 1,
			left: 0,
			width: "100%",
			height: 5,
			border: ROUNDED_BORDER,
			label: ` Selected Period (${formatWindowPillLabel(trends.windowDays)}) `,
			style: { bg: "default", border: { fg: compact ? theme.borderFocus : theme.borderMuted } },
			tags: true,
			content: (!compact && fits ? fullSummary : shortSummary).join("\n"),
		});

		const chartTop = 6;
		const chartRows = Number(bodyBox.height) - chartTop;
		if (compact || chartRows < 19) {
			drawThroughputPanel(chartParent, { top: chartTop, left: 0, width: "100%", height: chartRows }, trends, theme);
			return;
		}

		// Seven weekdays and two borders need nine rows. Add a legend and dates when space allows.
		// Each line chart needs five rows. Give Throughput the extra row for its key.
		const activityRows = Math.min(11, Math.max(9, chartRows - 11));
		const lineRows = chartRows - activityRows;
		const throughputRows = Math.ceil(lineRows / 2);
		const statusRows = Math.floor(chartRows * 0.48);
		const leftWidth = Math.floor(layout.cols * 0.58);
		const rightWidth = layout.cols - leftWidth;

		// Panel 1 (single Y-axis): Discrete Created vs Completed throughput
		drawThroughputPanel(
			chartParent,
			{ top: chartTop, left: 0, width: leftWidth, height: throughputRows },
			trends,
			theme,
		);

		// Panel 2 (single Y-axis): Open Scope inventory area curve
		linechart({
			parent: chartParent,
			top: chartTop + throughputRows,
			left: 0,
			width: leftWidth,
			height: lineRows - throughputRows,
			border: ROUNDED_BORDER,
			label: OPEN_SCOPE_PANEL_TITLE,
			style: { bg: "default", border: { fg: theme.borderMuted } },
			showLegend: false,
			labels: trends.weeklySeries.map((w) => w.label),
			series: [
				{
					label: "Open Scope",
					data: trends.weeklySeries.map((w) => w.cumulativeOpen),
					color: theme.accent,
					fillArea: true,
				},
			],
		});

		const hm = buildHeatmapMatrix(trends.dailyActivity);
		heatmap({
			parent: chartParent,
			top: chartTop + lineRows,
			left: 0,
			width: leftWidth,
			height: activityRows,
			border: ROUNDED_BORDER,
			label: formatActivityCadenceTitle(trends.windowDays),
			style: { bg: "default", border: { fg: theme.borderMuted } },
			matrix: hm.matrix,
			rowLabels: hm.rowLabels,
			columnLabels: hm.columnLabels,
			colors: [theme.muted, theme.info, theme.accent, theme.success, theme.waiting],
			cellWidth: 2,
			showLegend: true,
		});

		// One scale for every status: the largest count fills the track, so bar lengths compare across rows.
		barchart({
			parent: chartParent,
			top: chartTop,
			left: leftWidth,
			width: rightWidth,
			height: statusRows,
			border: ROUNDED_BORDER,
			label: " Workflow Status Breakdown ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			data: distributions.statusOrder.map((st, idx) => {
				const count = current.statusCounts[st] ?? 0;
				return {
					label: st,
					value: count,
					suffix: `${count}`,
					color: statusThemeColor(st, current.scope.statuses, idx, theme),
				};
			}),
		});

		const prioRows: StackedBarRow[] = distributions.statusByPriority.map((row) => ({
			label: row.label,
			suffix: `${row.total}`,
			segments: [
				{ label: "Active", value: row.inProgress, color: theme.accent },
				{ label: "Ready", value: row.ready, color: theme.info },
				{ label: "Blocked", value: row.blocked, color: theme.danger },
				{ label: "Done", value: row.done, color: theme.success },
			],
		}));

		// Unlike the status bars, each row fills the width on its own: neo-neo-bblessed's stackedbar has no shared scale.
		stackedbar({
			parent: chartParent,
			top: chartTop + statusRows,
			left: leftWidth,
			width: rightWidth,
			height: chartRows - statusRows,
			border: ROUNDED_BORDER,
			label: " Priority by Stage ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			showLegend: true,
			rows: prioRows,
		});
	};

	const renderBottlenecksTab = () => {
		const theme = getTuiTheme();
		const { bottlenecks, timings } = current;
		const compact = currentLayout().compact;

		if (!compact) {
			const unblockerChart = barchart({
				parent: chartParent,
				top: 0,
				left: 0,
				width: "52%",
				height: "42%",
				border: ROUNDED_BORDER,
				label: ` Highest-Leverage Unblockers (${bottlenecks.unblockers.total}) `,
				style: { bg: "default", border: { fg: theme.danger } },
				emptyText: "No dependency blockers",
			});
			const chartRows = fitUnblockerChartRows(
				bottlenecks.unblockers.items.slice(0, 8),
				unblockerChart.getPlotAreaSize().width,
			);
			unblockerChart.setData(
				chartRows.map(({ unblocker, label, suffix }) => ({
					label,
					suffix,
					value: unblocker.transitiveDependentsCount,
					color: unblocker.state === "blocked" ? theme.danger : theme.accent,
				})),
			);

			const dist = agingMode === "lead" ? timings.leadTime : timings.activeWipAge;
			barchart({
				parent: chartParent,
				top: 0,
				left: "52%",
				width: "48%",
				height: "42%",
				border: ROUNDED_BORDER,
				label: formatAgingHistogramTitle(agingMode, current),
				style: { bg: "default", border: { fg: theme.borderFocus } },
				showPercentage: true,
				totalValue: Math.max(1, dist.count),
				data: dist.buckets.map((b, idx) => ({
					label: b.label,
					value: b.count,
					color: agingMode === "wip" && idx >= 3 ? theme.danger : theme.accent,
				})),
			});
		}

		const sliceStrip = createInlineActionStrip({
			parent: bodyBox,
			top: compact ? 0 : "42%",
			left: 1,
			right: 1,
		});
		const slicePills: InlineActionPill[] = getBottleneckSliceChoices(current).map((choice) => ({
			id: `slice:${choice.key}`,
			label: `${choice.label} (${choice.count})`,
			active: bottleneckSlice === choice.key,
			onPress: () => {
				bottleneckSlice = choice.key;
				rebuild();
			},
		}));
		if (!compact) {
			slicePills.push({
				id: "toggle-aging",
				shortcut: "A",
				label: agingMode === "lead" ? "Chart: Lead Time" : "Chart: Active Age",
				tone: "muted",
				onPress: () => toggleAgingChartMode(),
			});
		}
		sliceStrip.update(slicePills);

		if (!compact) {
			box({
				parent: bodyBox,
				top: "42%+1",
				left: 1,
				right: 1,
				height: 1,
				tags: true,
				style: { bg: "default", fg: theme.muted },
				content: tuiFg(formatBlockerAndResponseSummary(current), theme.muted),
			});
		}

		const attentionItems: AttentionTuiRow[] = buildBottleneckAttentionRows(current, bottleneckSlice, compact);
		const rows: DataGridRow[] = attentionItems.map((item) => ({
			targetKind: item.targetKind,
			id: item.targetId,
			projectId: item.projectId,
			kind: attentionKindTag(item.kindTag, theme),
			project: item.project,
			status: item.status,
			title: item.title,
			signal: item.signal,
			age: item.age,
		}));

		const gridTop = compact ? 1 : "42%+2";
		const gridHeight = compact ? "100%-1" : "58%-2";
		const grid = datagrid({
			parent: chartParent,
			top: gridTop,
			left: 0,
			width: "100%",
			height: gridHeight,
			border: ROUNDED_BORDER,
			label: compact
				? ` Highest-Leverage Unblockers & Attention (${rows.length}) `
				: ` Attention Queue (${rows.length} shown) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
			interactive: true,
			keys: true,
			vi: true,
			mouse: true,
			emptyText: "No items in the selected attention slice",
			columns: compact
				? [
						{ key: "kind", header: "Kind", width: 10 },
						{ key: "id", header: "ID", width: 10 },
						{ key: "title", header: "Item", minWidth: 16, flex: 2 },
						{ key: "signal", header: "Signal", width: 15 },
						{ key: "age", header: "Age", width: 5, align: "right" },
					]
				: [
						{ key: "kind", header: "Kind", width: 10 },
						{ key: "id", header: "ID", width: 11 },
						...(current.scope.kind === "workspace" ? [{ key: "project", header: "Project", width: 14 }] : []),
						{ key: "status", header: "Status", width: 12 },
						{ key: "title", header: "Item", minWidth: 18, flex: 2 },
						{ key: "signal", header: "Blocker / Signal", width: 22 },
						{ key: "age", header: "Age", width: 6, align: "right" },
					],
			rows,
		});

		bindSingleSelectRow(grid, (_row, index) => {
			const item = attentionItems[index];
			if (!item) return;
			if (item.targetKind === "decision") {
				opts.onNavigate?.({ tab: "decisions", selectedDecisionId: item.targetId });
				return;
			}
			if (opts.onSelectTask) {
				void opts.onSelectTask(item.targetId, item.projectId || undefined);
			}
		});

		focusedWidget = grid;
		grid.focus();
	};

	const renderDeliveryTab = () => {
		const theme = getTuiTheme();
		const { distributions, summary } = current;
		const compact = currentLayout().compact;
		const recordsSummary = formatRecordsSummaryLine(current);
		const auditSummary = formatFinishedCoreLoopAuditLine(current);

		const rigorItems = buildCoreLoopRigorBarItems(current).map((item) => ({
			...item,
			color:
				item.color === "green"
					? theme.success
					: item.color === "yellow"
						? theme.waiting
						: item.color === "blue"
							? theme.info
							: theme.accent,
		}));

		barchart({
			parent: chartParent,
			top: 0,
			left: 0,
			width: compact ? "100%" : "52%",
			height: "42%",
			border: ROUNDED_BORDER,
			label: " Core Loop Rigor & Knowledge ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
			maxValue: 100,
			data: rigorItems,
		});

		if (!compact) {
			donut({
				parent: chartParent,
				top: 0,
				left: "52%",
				width: "48%",
				height: "42%",
				border: ROUNDED_BORDER,
				label: " Task Types ",
				style: { bg: "default", border: { fg: theme.borderMuted } },
				centerText: `${summary.totalTasks}`,
				showLegend: true,
				slices: distributions.types.map((row, idx) => ({
					label: row.type,
					value: row.total,
					color:
						row.type.toLowerCase() === "bug"
							? theme.danger
							: (theme.chartPalette[idx % theme.chartPalette.length] ?? theme.accent),
				})),
			});
		}

		const { rows: deliveryItems, emptyMilestoneLabels } = buildDeliveryGridRows(current);
		const gridRows: DataGridRow[] = deliveryItems.map((item: DeliveryTuiRow) => ({
			kind:
				item.kind === "CLOSE PARENT"
					? tuiFg(item.kind, theme.success, { bold: true })
					: item.kind === "MILESTONE"
						? tuiFg(item.kind, theme.accentText, { bold: true })
						: tuiFg(item.kind, theme.info),
			title: item.title,
			progress: item.progress,
			forecast: item.forecast,
			signal: item.signal.includes("OVERDUE")
				? tuiFg(item.signal, theme.danger, { bold: true })
				: item.signal.includes("AT RISK")
					? tuiFg(item.signal, theme.waiting, { bold: true })
					: item.signal,
		}));

		const grid = datagrid({
			parent: chartParent,
			top: "42%",
			left: 0,
			width: "100%",
			height: "58%-5",
			border: ROUNDED_BORDER,
			label: " Milestones, Forecasts & Parents Ready to Close ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
			interactive: true,
			keys: true,
			vi: true,
			mouse: true,
			emptyText:
				emptyMilestoneLabels.length > 0
					? `No assigned tasks yet (${emptyMilestoneLabels.join(", ")})`
					: "No milestones or parent tasks with subtasks",
			columns: compact
				? [
						{ key: "kind", header: "Kind", width: 13 },
						{ key: "title", header: "Milestone / Parent", minWidth: 16, flex: 2 },
						{ key: "progress", header: "Progress", width: 14, align: "right" },
					]
				: [
						{ key: "kind", header: "Kind", width: 14 },
						{ key: "title", header: "Milestone / Parent", minWidth: 20, flex: 2 },
						{ key: "progress", header: "Progress", width: 16, align: "right" },
						{ key: "forecast", header: "Forecast", width: 10, align: "right" },
						{ key: "signal", header: "Risk / Status", minWidth: 18, flex: 1 },
					],
			rows: gridRows,
		});

		bindSingleSelectRow(grid, (_row, index) => {
			const item = deliveryItems[index];
			if (!item) return;
			if (item.targetKind === "milestone") {
				opts.onNavigate?.({ tab: "tasks", resetFilters: true, milestoneFilter: item.targetId });
				return;
			}
			if (opts.onSelectTask) {
				void opts.onSelectTask(item.targetId, item.projectId || undefined);
			}
		});

		const emptySuffix =
			emptyMilestoneLabels.length > 0 ? ` · Empty milestones: ${emptyMilestoneLabels.join(", ")}` : "";
		box({
			parent: chartParent,
			bottom: 1,
			left: 0,
			width: "100%",
			height: 4,
			border: ROUNDED_BORDER,
			label: " Finished Core Loop Audit & Knowledge Records ",
			style: { bg: "default", border: { fg: theme.borderMuted } },
			tags: true,
			content: ` ${auditSummary}\n ${recordsSummary}${emptySuffix}`,
		});

		if (opts.onNavigate) {
			const jumpStrip = createInlineActionStrip({
				parent: bodyBox,
				top: "100%-1",
				left: 1,
				right: 1,
			});
			jumpStrip.update(
				[
					{
						id: "go-milestones",
						label: `Open Milestones (${current.delivery.milestones.length})`,
						tone: "accent",
						onPress: () => opts.onNavigate?.({ tab: "milestones" }),
					},
					{
						id: "go-docs",
						label: `Open Docs (${current.records.documents.active})`,
						tone: "accent",
						onPress: () => opts.onNavigate?.({ tab: "docs" }),
					},
					{
						id: "go-decisions",
						label: `Open Decisions (${current.records.decisions.active})`,
						tone: "accent",
						onPress: () => opts.onNavigate?.({ tab: "decisions" }),
					},
					...(current.waiting.draftCount > 0
						? [
								{
									id: "go-drafts",
									label: `Open Drafts (${current.waiting.draftCount})`,
									tone: "waiting" as const,
									onPress: () => opts.onNavigate?.({ tab: "drafts" }),
								},
							]
						: []),
				],
				tuiFg("Jump ", theme.muted),
			);
		}

		focusedWidget = grid;
		grid.focus();
	};

	const renderWorkloadTab = () => {
		const theme = getTuiTheme();
		const { distributions, rigor, summary } = current;
		const compact = currentLayout().compact;

		const assigneeItems = buildAssigneeGridRows(current);
		const assigneeGridRows: DataGridRow[] = assigneeItems.map((a) => ({
			assignee: a.readyOnly ? tuiFg(a.assignee, theme.waiting, { bold: true }) : a.assignee,
			active: a.active,
			ready: a.ready,
			blocked: a.blocked > 0 ? tuiFg(String(a.blocked), theme.danger, { bold: true }) : "0",
			done: a.done,
			coreLoop: a.coreLoopPct,
		}));

		const assigneeGrid = datagrid({
			parent: chartParent,
			top: 0,
			left: 0,
			width: compact ? "100%" : "56%",
			height: "46%",
			border: ROUNDED_BORDER,
			label: ` Assignee Workload (${summary.unassignedReadyCount} unassigned ready) `,
			style: { bg: "default", border: { fg: theme.borderFocus } },
			interactive: true,
			keys: true,
			vi: true,
			mouse: true,
			emptyText: "No assigned tasks",
			columns: compact
				? [
						{ key: "assignee", header: "Assignee", minWidth: 14, flex: 2 },
						{ key: "active", header: "WIP", width: 5, align: "right" },
						{ key: "ready", header: "Rdy", width: 5, align: "right" },
						{ key: "done", header: "Done", width: 6, align: "right" },
					]
				: [
						{ key: "assignee", header: "Assignee", minWidth: 14, flex: 2 },
						{ key: "active", header: "Active", width: 7, align: "right" },
						{ key: "ready", header: "Ready", width: 6, align: "right" },
						{ key: "blocked", header: "Blk", width: 5, align: "right" },
						{ key: "done", header: "Done", width: 6, align: "right" },
						{ key: "coreLoop", header: "Core Loop", width: 13, align: "right" },
					],
			rows: assigneeGridRows,
		});

		bindSingleSelectRow(assigneeGrid, (_row, index) => {
			const item = assigneeItems[index];
			if (!item || !opts.onNavigate) return;
			if (item.readyOnly) {
				opts.onNavigate({ tab: "tasks", resetFilters: true, ready: true });
				return;
			}
			opts.onNavigate({ tab: "tasks", resetFilters: true, searchQuery: item.assignee });
		});

		if (!compact) {
			barchart({
				parent: chartParent,
				top: 0,
				left: "56%",
				width: "44%",
				height: "46%",
				border: ROUNDED_BORDER,
				label: " Top Labels ",
				style: { bg: "default", border: { fg: theme.borderMuted } },
				emptyText: "No labels",
				data: distributions.labels.slice(0, 9).map((lbl) => ({
					label: lbl.label,
					value: lbl.total,
					suffix: `${lbl.open} open`,
					color: theme.accent,
				})),
			});
		}

		const hotspotItems = buildHotspotAndCollisionRows(current);
		const hotspotRows: DataGridRow[] = hotspotItems.map((item) => ({
			id: item.targetTaskId,
			projectId: item.projectId,
			path: item.path,
			collision:
				item.state.startsWith("ACTIVE PAIR") || item.state.startsWith("COLLISION")
					? tuiFg(item.state, theme.danger, { bold: true })
					: item.state.startsWith("PREDICTED")
						? tuiFg(item.state, theme.waiting, { bold: true })
						: item.state === "active"
							? tuiFg(item.state, theme.accentText)
							: tuiFg(item.state, theme.muted),
			open: item.open,
			total: item.total,
			bugs: item.bugs !== "0" && item.bugs !== "-" ? tuiFg(item.bugs, theme.danger) : item.bugs,
			activeTasks: item.tasks,
		}));

		const activePairs = rigor.collisionPairs.length;
		const totalRisks = activePairs + rigor.predictedCollisions.length;
		const grid = datagrid({
			parent: chartParent,
			top: "46%",
			left: 0,
			width: "100%",
			height: "54%",
			border: ROUNDED_BORDER,
			label: ` Codebase Hotspots & File Collisions (${activePairs} active ${activePairs === 1 ? "pair" : "pairs"} · ${rigor.predictedCollisions.length} predicted) `,
			style: { bg: "default", border: { fg: totalRisks > 0 ? theme.danger : theme.borderFocus } },
			interactive: true,
			keys: true,
			vi: true,
			mouse: true,
			emptyText: "No modifiedFiles recorded on tasks yet",
			columns: compact
				? [
						{ key: "path", header: "File / Area", minWidth: 16, flex: 2 },
						{ key: "collision", header: "State", width: 18 },
						{ key: "activeTasks", header: "Tasks", minWidth: 12, flex: 1 },
					]
				: [
						{ key: "path", header: "Code Area / Exact File", minWidth: 22, flex: 2 },
						{ key: "collision", header: "Concurrency / Overlap", width: 22 },
						{ key: "open", header: "Open", width: 6, align: "right" },
						{ key: "total", header: "Total", width: 6, align: "right" },
						{ key: "bugs", header: "Bugs", width: 6, align: "right" },
						{ key: "activeTasks", header: "Involved Tasks", minWidth: 18, flex: 1 },
					],
			rows: hotspotRows,
		});

		bindSingleSelectRow(grid, (_row, index) => {
			const item = hotspotItems[index];
			if (!item?.targetTaskId || !opts.onSelectTask) return;
			void opts.onSelectTask(item.targetTaskId, item.projectId || undefined);
		});

		focusedWidget = totalRisks > 0 || assigneeItems.length === 0 ? grid : assigneeGrid;
		focusedWidget.focus();
	};

	const tabRenderers: Record<StatisticsSubTabId, () => void> = {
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

	const cycleActiveSubTabFilter = () => {
		if (activeTab === "portfolio") {
			const choices = portfolioFilters(current, portfolioFilter);
			if (choices.length <= 1) return;
			const idx = choices.findIndex((c) => c.key === portfolioFilter);
			const next = choices[(idx + 1) % choices.length];
			if (next) {
				portfolioFilter = next.key;
				rebuild();
			}
		} else if (activeTab === "bottlenecks") {
			const idx = BOTTLENECK_SLICE_CYCLE.indexOf(bottleneckSlice);
			const next = BOTTLENECK_SLICE_CYCLE[(idx + 1) % BOTTLENECK_SLICE_CYCLE.length] ?? "all";
			bottleneckSlice = next;
			rebuild();
		}
	};

	const cyclePortfolioSort = () => {
		const idx = PORTFOLIO_SORT_CYCLE.indexOf(portfolioSort);
		portfolioSort = PORTFOLIO_SORT_CYCLE[(idx + 1) % PORTFOLIO_SORT_CYCLE.length] ?? "tree";
		rebuild();
	};

	const toggleAgingChartMode = () => {
		agingMode = agingMode === "lead" ? "wip" : "lead";
		rebuild();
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

	if (!opts.embedded) {
		keys.bind(["1"], () => selectTabIndex(0));
		keys.bind(["2"], () => selectTabIndex(1));
		keys.bind(["3"], () => selectTabIndex(2));
		keys.bind(["4"], () => selectTabIndex(3));
		keys.bind(["5"], () => selectTabIndex(4));
	}
	keys.bind(opts.embedded ? ["right", "]"] : ["tab", "right", "]"], () => selectTabByOffset(1));
	keys.bind(opts.embedded ? ["left", "["] : ["S-tab", "left", "["], () => selectTabByOffset(-1));
	keys.bind(["w", "W"], () => void cycleWindow());
	keys.bind(["f", "F"], () => cycleActiveSubTabFilter());
	keys.bind(["o", "O"], () => {
		if (activeTab === "portfolio") cyclePortfolioSort();
	});
	keys.bind(["a", "A"], () => {
		if (activeTab === "bottlenecks") toggleAgingChartMode();
	});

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
			actionBar.destroy();
		},
	};
}

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

export async function mountStatisticsTab(
	ctx: ShellTabContext,
	options: { initialSnapshot?: StatisticsSnapshot; initialWindowDays?: number | null } = {},
): Promise<MountedTabController> {
	let progressMessage =
		ctx.workspaceRoot && !ctx.activeProjectId ? "Loading workspace statistics..." : "Loading project statistics...";
	let loadingBox: BoxInterface | null = null;
	let spinnerTimer: ReturnType<typeof setInterval> | null = null;
	let frameIdx = 0;
	let cancelled = false;
	let innerController: MountedTabController | null = null;

	const clearLoadingUi = () => {
		if (spinnerTimer) {
			clearInterval(spinnerTimer);
			spinnerTimer = null;
		}
		loadingBox?.destroy();
		loadingBox = null;
	};

	const loadForDays = createInMemoryTuiWindowLoader({
		core: ctx.core,
		workspaceRoot: ctx.workspaceRoot,
		activeProjectId: ctx.activeProjectId,
		progressCallback: (msg) => {
			progressMessage = msg;
			if (loadingBox && !cancelled) {
				const theme = getTuiTheme();
				const glyph = tuiFg(SPINNER_FRAMES[frameIdx % SPINNER_FRAMES.length] ?? "⠋", theme.accentText, { bold: true });
				loadingBox.setContent(`\n  ${glyph} ${progressMessage}`);
				ctx.screen.render();
			}
		},
	});

	const mountInner = (snapshot: StatisticsSnapshot) => {
		clearLoadingUi();
		if (cancelled) return;
		innerController = mountStatisticsController({
			screen: ctx.screen,
			parent: ctx.viewport,
			initialSnapshot: snapshot,
			embedded: true,
			isOverlayOpen: ctx.isOverlayOpen,
			reloadSnapshot: loadForDays,
			onNavigate: ctx.navigate,
			onSelectTask: (taskId, projectId) => {
				if (ctx.workspaceRoot && !ctx.activeProjectId && projectId) {
					ctx.navigate({ tab: "workspace-project", projectId, targetTab: "tasks" });
					return;
				}
				ctx.navigate({ tab: "tasks", selectedTaskId: taskId });
			},
		});
	};

	if (options.initialSnapshot) {
		mountInner(options.initialSnapshot);
	} else {
		const theme = getTuiTheme();
		loadingBox = box({
			parent: ctx.viewport,
			top: 1,
			left: 2,
			right: 2,
			height: 5,
			border: ROUNDED_BORDER,
			tags: true,
			label: " Statistics ",
			style: { bg: "default", border: { fg: theme.borderFocus } },
			content: `\n  ${tuiFg(SPINNER_FRAMES[0], theme.accentText, { bold: true })} ${progressMessage}`,
		}) as BoxInterface;
		ctx.screen.render();

		spinnerTimer = setInterval(() => {
			if (cancelled || !loadingBox) return;
			frameIdx += 1;
			const curTheme = getTuiTheme();
			const glyph = tuiFg(SPINNER_FRAMES[frameIdx % SPINNER_FRAMES.length] ?? "⠋", curTheme.accentText, { bold: true });
			loadingBox.setContent(`\n  ${glyph} ${progressMessage}`);
			ctx.screen.render();
		}, 90);

		void loadForDays(options.initialWindowDays ?? null)
			.then((snapshot) => {
				if (!cancelled) mountInner(snapshot);
			})
			.catch((err) => {
				if (cancelled || !loadingBox) return;
				if (spinnerTimer) {
					clearInterval(spinnerTimer);
					spinnerTimer = null;
				}
				const curTheme = getTuiTheme();
				loadingBox.setContent(
					`\n  ${tuiFg("Failed to load statistics:", curTheme.danger, { bold: true })} ${err instanceof Error ? err.message : String(err)}`,
				);
				ctx.screen.render();
			});
	}

	return {
		isModalActive: () => Boolean(innerController?.isModalActive()),
		focus: () => innerController?.focus(),
		onResize: () => innerController?.onResize?.(),
		destroy: () => {
			cancelled = true;
			clearLoadingUi();
			innerController?.destroy();
			innerController = null;
		},
	};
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
		let inspectingTask = false;

		const finish = (outcome: "quit" | "back") => {
			if (settled) return;
			settled = true;
			controller?.destroy();
			screen.destroy();
			resolve(outcome);
		};

		const rootDir = options.root;
		const handleSelectTask =
			options.onSelectTask ??
			(rootDir
				? async (taskId: string, projectId?: string) => {
						if (inspectingTask || settled) return;
						inspectingTask = true;
						controller?.destroy();
						screen.destroy();
						try {
							await inspectStatisticsTaskInTui(rootDir, taskId, projectId);
						} finally {
							inspectingTask = false;
							if (!settled) {
								const nextScreen =
									options.screenFactory?.() ??
									createScreen({ title: formatTuiTitle("Statistics", initialSnapshot.scope.name) });
								controller = mountStatisticsController({
									screen: nextScreen,
									parent: nextScreen,
									initialSnapshot,
									embedded: false,
									canGoBack: options.canGoBack,
									reloadSnapshot: options.reloadSnapshot,
									onSelectTask: handleSelectTask,
									onNavigate: options.onNavigate,
									onFinish: finish,
								});
							}
						}
					}
				: undefined);

		controller = mountStatisticsController({
			screen,
			parent: screen,
			initialSnapshot,
			embedded: false,
			canGoBack: options.canGoBack,
			reloadSnapshot: options.reloadSnapshot,
			onSelectTask: handleSelectTask,
			onNavigate: options.onNavigate,
			onFinish: finish,
		});
	});
}
