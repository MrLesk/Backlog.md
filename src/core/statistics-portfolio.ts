import type { PortfolioOwnOpenTasks, StatisticsSnapshot, WorkspacePortfolioNode } from "./statistics.ts";

const HEALTH_FILTERS = ["healthy", "jammed", "starved", "dormant", "complete"] as const;
export type PortfolioFilterKey = "all" | (typeof HEALTH_FILTERS)[number];
export type PortfolioSortKey = "tree" | "open" | "blocked" | "waiting" | "friction";

export function portfolioFilters(snapshot: StatisticsSnapshot, selected: PortfolioFilterKey) {
	const portfolio = snapshot.portfolio;
	if (!portfolio) return [];
	// All lists every row, parent rows included, but counts projects like the Statistics header does.
	const choices: Array<{ key: PortfolioFilterKey; count: number }> = [
		{ key: "all", count: snapshot.scope.projectCount },
	];
	for (const key of HEALTH_FILTERS) {
		const count = portfolio.archetypeCounts[key];
		if (count > 0 || key === selected) choices.push({ key, count });
	}
	return choices;
}

export function filterAndSortPortfolioNodes(
	snapshot: StatisticsSnapshot,
	filter: PortfolioFilterKey,
	sortKey: PortfolioSortKey,
): WorkspacePortfolioNode[] {
	const nodes = snapshot.portfolio?.nodes ?? [];
	// Group rows summarize a subtree. Only individual projects contribute to the health counts.
	const filtered =
		filter === "all"
			? [...nodes]
			: nodes.filter((node) => !node.isSuperproject && !node.error && node.archetype === filter);
	if (sortKey === "tree") return filtered;
	return filtered.sort((a, b) => {
		if (sortKey === "open") return b.openTasks - a.openTasks || a.name.localeCompare(b.name);
		if (sortKey === "blocked") return b.stages.blocked - a.stages.blocked || b.openTasks - a.openTasks;
		if (sortKey === "waiting") return b.waitingCount - a.waitingCount || b.openTasks - a.openTasks;
		return b.frictionScore - a.frictionScore || b.openTasks - a.openTasks;
	});
}

/**
 * The open task chart's tiles for the selected filter. All shows every project's own open tasks, so the tiles add up
 * to the open count; a health filter shows the tiles of the projects the rows list.
 */
export function portfolioOpenTaskTiles(
	snapshot: StatisticsSnapshot,
	filter: PortfolioFilterKey,
): PortfolioOwnOpenTasks[] {
	const entries = snapshot.portfolio?.openTasksByProject ?? [];
	if (filter === "all") return entries;
	const listed = new Set(filterAndSortPortfolioNodes(snapshot, filter, "tree").map((node) => node.id));
	return entries.filter((entry) => listed.has(entry.id));
}
