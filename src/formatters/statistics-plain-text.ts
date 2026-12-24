import {
	formatDurationHoursOrDays,
	type MilestoneStatisticsRow,
	type StatisticsSection,
	type StatisticsSnapshot,
	type StatisticsTaskRef,
	type UnblockerItem,
} from "../core/statistics.ts";

export interface FormatStatisticsPlainTextOptions {
	sections?: readonly StatisticsSection[] | null;
	maxCount?: number;
	skip?: number;
}

const SPARK_CHARS = ["·", "▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"] as const;

function miniSparkline(values: readonly number[]): string {
	if (values.length === 0) return "";
	const max = Math.max(0, ...values);
	if (max <= 0) return "·".repeat(values.length);
	return values
		.map((val) => {
			if (val <= 0) return "·";
			const idx = Math.min(8, Math.max(1, Math.round((val / max) * 8)));
			return SPARK_CHARS[idx] ?? "█";
		})
		.join("");
}

function formatSignedDelta(delta: number): string {
	if (delta > 0) return `+${delta} (scope expanding)`;
	if (delta < 0) return `${delta} (burning down)`;
	return "0 (balanced)";
}

/** Words for an unblocker's state, shared by the plain report and the terminal. */
export function formatUnblockerState(unblocker: Pick<UnblockerItem, "state" | "status">): string {
	switch (unblocker.state) {
		case "waiting-on-answer":
			return "Waiting on answer";
		case "in-progress":
			return unblocker.status;
		case "ready":
			return "Ready now";
		case "blocked":
			return "Blocked";
	}
}

type PlainListWindowOptions = Pick<FormatStatisticsPlainTextOptions, "maxCount" | "skip">;

/**
 * The entries of a list as the report prints it: `--skip` and `--max-count` when given, otherwise the first
 * `defaultMaxCount` items, then "+N more" when items follow the printed ones. Every list is printed through
 * `appendPlainList` or `joinPlainList`, which use this, so a shortened list always says how much is left.
 */
function plainListEntries<T>(
	items: readonly T[],
	defaultMaxCount: number,
	window: PlainListWindowOptions | undefined,
	formatItem: (item: T) => string,
): string[] {
	const start = window?.skip ?? 0;
	const shown = items.slice(start, start + (window?.maxCount ?? defaultMaxCount));
	const entries = shown.map((item) => formatItem(item));
	const moreCount = items.length - start - shown.length;
	if (moreCount > 0) entries.push(`+${moreCount} more`);
	return entries;
}

/** One line per printed item, then a "+N more" line when items follow. */
function appendPlainList<T>(
	lines: string[],
	items: readonly T[],
	defaultMaxCount: number,
	window: PlainListWindowOptions | undefined,
	indent: string,
	formatItem: (item: T) => string,
): void {
	for (const entry of plainListEntries(items, defaultMaxCount, window, formatItem)) lines.push(`${indent}${entry}`);
}

/** The printed items on one line, ending with a "+N more" entry when items follow. */
function joinPlainList<T>(
	items: readonly T[],
	defaultMaxCount: number,
	window: PlainListWindowOptions | undefined,
	separator: string,
	formatItem: (item: T) => string,
): string {
	return plainListEntries(items, defaultMaxCount, window, formatItem).join(separator);
}

/** The tag of a project in front of its records. It is empty in the statistics of a single project. */
function projectTagger(snapshot: StatisticsSnapshot): (projectId?: string) => string {
	if (snapshot.scope.kind !== "workspace") return () => "";
	const paths = new Map(snapshot.portfolio?.nodes.map((node) => [node.id, node.treePath]));
	return (projectId) => (projectId ? `[${paths.get(projectId) ?? projectId}] ` : "");
}

function appendActionsSections(
	lines: string[],
	snapshot: StatisticsSnapshot,
	options?: FormatStatisticsPlainTextOptions,
): void {
	const { summary, waiting, bottlenecks, rigor } = snapshot;
	const projectTag = projectTagger(snapshot);
	function formatTaskAttribution(ref: Pick<StatisticsTaskRef, "id" | "projectId">): string {
		return projectTag(ref.projectId) + ref.id;
	}

	lines.push("Next (Live Action Queue):");
	lines.push(
		`  Ready to Start: ${summary.readyCount} (${summary.unassignedReadyCount} unassigned) · ${summary.inProgressCount} in progress · run: backlog task list --ready --plain`,
	);
	if (bottlenecks.unblockers.total === 0) {
		lines.push("  No dependency blockers");
	} else {
		lines.push(`  Top Unblockers (${bottlenecks.unblockers.total} total):`);
		appendPlainList(lines, bottlenecks.unblockers.items, 5, options, "    ", (u) => {
			const state = formatUnblockerState(u);
			const readyImpact = u.immediateReadyCount > 0 ? `${u.immediateReadyCount} ready immediately · ` : "";
			const milestoneTag = u.gatedMilestones.length > 0 ? ` · gates ${u.gatedMilestones.join(", ")}` : "";
			return `${formatTaskAttribution(u)} - ${u.title} (${readyImpact}unblocks ${u.transitiveDependentsCount} · ${state}${milestoneTag})`;
		});
	}
	if (rigor.readyToCloseParents.length > 0) {
		const parents = joinPlainList(rigor.readyToCloseParents, 5, options, ", ", formatTaskAttribution);
		lines.push(`  Parents Ready to Close (${rigor.readyToCloseParents.length} with all subtasks done): ${parents}`);
	}

	lines.push("", `Waiting on Human (${waiting.total}):`);
	if (waiting.total === 0) {
		lines.push("  None (no unanswered questions or proposed decisions)");
	} else {
		if (waiting.openQuestionsCount > 0) {
			const cascadeNote =
				waiting.downstreamBlockedByQuestionsCount > 0
					? ` (holding up ${waiting.downstreamBlockedByQuestionsCount} downstream ${waiting.downstreamBlockedByQuestionsCount === 1 ? "task" : "tasks"})`
					: "";
			lines.push(
				`  Open Questions: ${waiting.openQuestionsCount} across ${waiting.tasksWithQuestionsCount} ${waiting.tasksWithQuestionsCount === 1 ? "task" : "tasks"} · oldest ${waiting.oldestQuestionDays}d${cascadeNote}`,
			);
			appendPlainList(lines, waiting.questions, 5, options, "    ", (q) => {
				const extra =
					q.additionalQuestions > 0
						? ` (+${q.additionalQuestions} more ${q.additionalQuestions === 1 ? "question" : "questions"})`
						: "";
				const downstream = q.downstreamBlockedCount > 0 ? ` [blocks ${q.downstreamBlockedCount}]` : "";
				return `? ${formatTaskAttribution(q.task)}: ${q.questionBody}${extra} (${q.waitingDays}d)${downstream}`;
			});
		}
		if (waiting.proposedDecisionsCount > 0) {
			lines.push(`  Proposed Decisions: ${waiting.proposedDecisionsCount}`);
			appendPlainList(lines, waiting.decisions, 3, options, "    ", (dec) => {
				const prefix = projectTag(dec.projectId);
				return `* ${prefix}${dec.id}: ${dec.title} (${dec.waitingDays}d)`;
			});
		}
	}
	if (waiting.humanResponseTime.answeredCount > 0) {
		const medLabel = formatDurationHoursOrDays(
			waiting.humanResponseTime.medianHours,
			Math.round(waiting.humanResponseTime.medianHours / 24),
		);
		const p85Label = formatDurationHoursOrDays(
			waiting.humanResponseTime.p85Hours,
			Math.round(waiting.humanResponseTime.p85Hours / 24),
		);
		lines.push(
			`  Question Response Time: median ${medLabel} · p85 ${p85Label} (${waiting.humanResponseTime.answeredCount} answered)`,
		);
	}

	if (waiting.draftCount > 0) {
		lines.push("", `Drafts to Triage (${waiting.draftCount}):`);
		lines.push(`  Oldest draft: ${waiting.oldestDraftDays}d · promote ready drafts or archive discarded ideas`);
		appendPlainList(lines, waiting.drafts, 5, options, "    ", (draft) => {
			const prefix = projectTag(draft.projectId);
			return `- ${prefix}${draft.id}: ${draft.title} (${draft.ageDays}d)`;
		});
	}

	lines.push("", "Stuck & Risk:");
	const hasStuckOrRisk =
		bottlenecks.blockedTasks.total > 0 ||
		rigor.collisionPairs.length > 0 ||
		rigor.predictedCollisions.length > 0 ||
		bottlenecks.stalledWipTasks.total > 0 ||
		bottlenecks.overdueTasks.total > 0;
	if (!hasStuckOrRisk) {
		lines.push("  None (no blocked tasks, file collisions, stale claims, or overdue tasks)");
		return;
	}

	if (bottlenecks.blockedTasks.total > 0) {
		const parts: string[] = [`${bottlenecks.blockedByWorkCount} on open work`];
		if (bottlenecks.blockedByUnknownCount > 0) parts.push(`${bottlenecks.blockedByUnknownCount} unknown ID`);
		if (bottlenecks.blockedByAbandonedCount > 0)
			parts.push(`${bottlenecks.blockedByAbandonedCount} archived unfinished`);
		lines.push(`  Blocked Tasks (${bottlenecks.blockedTasks.total} total): ${parts.join(" · ")}`);
		appendPlainList(lines, bottlenecks.blockedTasks.items, 5, options, "    ", (b) => {
			const openOnly = b.blockingDependencies.filter((dep) => !b.abandonedDependencies.includes(dep));
			const allDeps = [...openOnly, ...b.abandonedDependencies, ...b.missingDependencies];
			const waitingTag = allDeps.length > 0 ? ` (waiting on ${allDeps.join(", ")})` : "";
			const qualifiers: string[] = [];
			if (b.abandonedDependencies.length > 0) {
				qualifiers.push(`archived unfinished: ${b.abandonedDependencies.join(", ")}`);
			}
			if (b.missingDependencies.length > 0) {
				qualifiers.push(`unknown ID: ${b.missingDependencies.join(", ")}`);
			}
			const qualifierTag = qualifiers.length > 0 ? ` [${qualifiers.join(" · ")}]` : "";
			return `${formatTaskAttribution(b)} - ${b.title}${waitingTag}${qualifierTag}`;
		});
	}
	if (rigor.collisionPairs.length > 0) {
		lines.push(
			`  Active File Collisions (${rigor.collisionPairs.length} ${rigor.collisionPairs.length === 1 ? "pair" : "pairs"}):`,
		);
		appendPlainList(lines, rigor.collisionPairs, 4, options, "    ", (pair) => {
			const prefix = projectTag(pair.projectId);
			return `! ${prefix}${pair.taskA} <-> ${pair.taskB}: ${pair.sharedFiles.join(", ")}`;
		});
	}
	if (rigor.predictedCollisions.length > 0) {
		lines.push(`  Predicted File Overlaps (${rigor.predictedCollisions.length} ready vs active):`);
		appendPlainList(
			lines,
			rigor.predictedCollisions,
			3,
			options,
			"    ",
			(pred) =>
				`~ ${formatTaskAttribution(pred.readyTask)} touches ${pred.overlappingFiles.join(", ")} (active in ${pred.activeTaskIds.join(", ")})`,
		);
	}
	if (bottlenecks.stalledWipTasks.total > 0) {
		lines.push(`  Stale Claims (${bottlenecks.stalledWipTasks.total} in-progress >14d without update):`);
		appendPlainList(
			lines,
			bottlenecks.stalledWipTasks.items,
			5,
			options,
			"    ",
			(s) => `${formatTaskAttribution(s)} - ${s.title} (${s.daysSinceUpdate}d idle)`,
		);
	}
	if (bottlenecks.overdueTasks.total > 0) {
		lines.push(`  Overdue Tasks (${bottlenecks.overdueTasks.total}):`);
		appendPlainList(
			lines,
			bottlenecks.overdueTasks.items,
			5,
			options,
			"    ",
			(o) => `${formatTaskAttribution(o)} - ${o.title} (due ${o.dueDate})`,
		);
	}
}

function appendSummarySection(lines: string[], snapshot: StatisticsSnapshot): void {
	const { summary, records } = snapshot;
	if (lines.length > 3) lines.push("");
	lines.push("Summary & Records:");
	lines.push(
		`  Total Tasks: ${summary.totalTasks} (${summary.openTasks} open · ${summary.completedTasks} completed · ${summary.completionPercentage}%)`,
	);
	const cancelledNote =
		summary.archivedCancelledCount > 0 ? ` (${summary.archivedCancelledCount} unfinished in archive/ excluded)` : "";
	lines.push(
		`  Completed Split: ${summary.boardDoneCount} on board · ${summary.archivedDoneCount} in completed/${cancelledNote}`,
	);
	if (summary.openBugCount > 0 || summary.overdueCount > 0 || summary.dueSoonCount > 0) {
		lines.push(
			`  Signals: ${summary.openBugCount} open bugs · ${summary.overdueCount} overdue (${summary.dueSoonCount} due in 7d)`,
		);
	}
	lines.push(
		`  Records: ${records.documents.active} active docs (${records.documents.archived} archived) · ${records.decisions.active} active decisions (${records.decisions.archived} archived)`,
	);
}

function appendFlowSection(
	lines: string[],
	snapshot: StatisticsSnapshot,
	options?: FormatStatisticsPlainTextOptions,
): void {
	const { summary, trends, timings, distributions, delivery, rigor } = snapshot;
	if (lines.length > 3) lines.push("");

	const windowHeading = trends.windowDays === null ? "all-time" : `${trends.windowDays}d window`;
	lines.push(`Period Flow & Pace (${windowHeading}):`);
	const ratioLabel = trends.flowRatio !== null ? ` · completion/inflow ratio ${trends.flowRatio}x` : "";
	lines.push(
		`  Window Flow: ${trends.createdInWindow} created · ${trends.completedInWindow} completed · net ${formatSignedDelta(trends.netDelta)}${ratioLabel}`,
	);
	const wipRunway =
		trends.estimatedWipWeeks !== null && trends.estimatedWipWeeks > 0
			? ` · ~${trends.estimatedWipWeeks}w WIP in flight`
			: "";
	lines.push(
		`  Trailing 8w Pace: median ${trends.trailingPace.medianPerWeek}/wk (range ${trends.trailingPace.minPerWeek}-${trends.trailingPace.maxPerWeek}/wk · avg ${trends.trailingPace.avgPerWeek}/wk)${wipRunway}`,
	);
	const weeklyCompletions = trends.weeklySeries.map((w) => w.completed);
	const trendSpan =
		trends.bucketGranularity === "day" ? `${trends.weeklySeries.length}d` : `${trends.weeklySeries.length}w`;
	lines.push(
		`  Window Pace: ${trends.avgCompletedPerWeek}/wk avg · ${trendSpan} trend ${miniSparkline(weeklyCompletions)}`,
	);

	const leadMedian = formatDurationHoursOrDays(timings.leadTime.medianHours, timings.leadTime.medianDays);
	const leadP85 = formatDurationHoursOrDays(timings.leadTime.p85Hours, timings.leadTime.p85Days);
	const leadAvg = formatDurationHoursOrDays(timings.leadTime.averageHours, timings.leadTime.averageDays);
	lines.push(
		`  Completed Lead Time: median ${leadMedian} · p85 ${leadP85} · avg ${leadAvg} (${timings.leadTime.count} tasks)`,
	);

	const wipMedian = formatDurationHoursOrDays(timings.activeWipAge.medianHours, timings.activeWipAge.medianDays);
	const wipMax = formatDurationHoursOrDays(timings.activeWipAge.maxHours, timings.activeWipAge.maxDays);
	const backlogMedian = formatDurationHoursOrDays(timings.backlogAge.medianHours, timings.backlogAge.medianDays);
	const pruneNote = rigor.pruneCandidatesCount > 0 ? ` · ${rigor.pruneCandidatesCount} >90d unassigned` : "";
	lines.push(
		`  Active WIP Age: median ${wipMedian} · max ${wipMax} (${summary.stalledWipCount} stale >14d) · Backlog median ${backlogMedian} (${summary.staleBacklogCount} stale >30d${pruneNote})`,
	);

	lines.push("", "Status & Priority Breakdown:");
	for (const status of distributions.statusOrder) {
		const count = distributions.statusCounts[status] ?? 0;
		const pct = summary.totalTasks > 0 ? Math.round((count / summary.totalTasks) * 100) : 0;
		lines.push(`  ${status}: ${count} (${pct}%)`);
	}
	if (distributions.statusByPriority.length > 0) {
		lines.push("  By Priority:");
		for (const p of distributions.statusByPriority) {
			lines.push(
				`    ${p.label}: ${p.total} (${p.ready} ready · ${p.inProgress} active · ${p.blocked} blocked · ${p.done} done)`,
			);
		}
	}
	// The type and assignee breakdowns follow --max-count but not --skip: each starts with its largest rows.
	const breakdownWindow = { maxCount: options?.maxCount };
	if (distributions.types.length > 0) {
		const types = joinPlainList(
			distributions.types,
			6,
			breakdownWindow,
			" · ",
			(t) => `${t.type}: ${t.open} open / ${t.total} total`,
		);
		lines.push(`  By Type: ${types}`);
	}

	if (delivery.milestones.length > 0) {
		const projectTag = projectTagger(snapshot);
		const nameOf = (m: MilestoneStatisticsRow) => `${projectTag(m.projectId)}${m.title} (${m.id})`;
		lines.push("", "Milestones:");
		const populated = delivery.milestones.filter((m) => m.total > 0);
		const empty = delivery.milestones.filter((m) => m.total === 0);
		for (const m of populated) {
			const due = m.dueDate ? ` · due ${m.dueDate}` : "";
			const risk = m.isOverdue ? " [OVERDUE]" : m.atRisk ? " [AT RISK]" : "";
			lines.push(
				`  ${nameOf(m)}: ${m.done}/${m.total} (${m.progressPercentage}%) · ${m.inProgress} active · ${m.blocked} blocked${due}${risk}`,
			);
		}
		if (empty.length > 0) {
			lines.push(`  No Assigned Tasks: ${empty.map(nameOf).join(", ")}`);
		}
	}

	if (distributions.assignees.length > 0) {
		const topAssignees = joinPlainList(
			distributions.assignees,
			6,
			breakdownWindow,
			" · ",
			(a) => `${a.assignee} (${a.inProgress} active, ${a.ready} ready, ${a.done} done)`,
		);
		lines.push("", `Assignees: ${topAssignees}`);
	}

	lines.push("", "Core Loop Quality:");
	lines.push(
		`  Active WIP Checklists: Acceptance Criteria ${rigor.activeWipAcceptanceCriteria.checked}/${rigor.activeWipAcceptanceCriteria.total} (${rigor.activeWipAcceptanceCriteria.percentage}%) · Definition of Done ${rigor.activeWipDefinitionOfDone.checked}/${rigor.activeWipDefinitionOfDone.total} (${rigor.activeWipDefinitionOfDone.percentage}%)`,
	);
	const audit = rigor.finishedCoreLoopAudit;
	lines.push(
		`  Finished Work Audit (${audit.totalDone} done): ${audit.fullLoopCount} completed full Core Loop (${audit.fullLoopPercentage}%) · ${audit.withPlan} planned · ${audit.allCriteriaChecked} all AC checked · ${audit.withFinalSummary} with summary`,
	);
	lines.push(
		`  Hygiene: ${rigor.unplannedInProgressTasks.total} unplanned in-progress · ${rigor.unscopedOpenCount} open without scope/AC · ${rigor.missingSummaryDoneCount} done without summary/notes`,
	);
}

function appendPortfolioSection(
	lines: string[],
	snapshot: StatisticsSnapshot,
	options?: FormatStatisticsPlainTextOptions,
): void {
	const { portfolio } = snapshot;
	if (!portfolio || portfolio.nodes.length === 0) return;
	if (lines.length > 3) lines.push("");
	lines.push("Workspace Portfolio:");
	// The whole tree by default; --max-count and --skip page it like the other lists.
	appendPlainList(lines, portfolio.nodes, portfolio.nodes.length, options, "  ", (node) => {
		const depth = node.treePath ? node.treePath.split("/").length - 1 : 0;
		const nesting = "  ".repeat(depth);
		if (node.error) {
			return `${nesting}${node.name} (${node.id}) [ERROR] - ${node.error}`;
		}
		const kindTag = node.isSuperproject ? `domain · ${node.repoCount} repos` : node.archetype;
		const reasonTag = !node.isSuperproject && node.archetypeReason ? ` (${node.archetypeReason})` : "";
		const spark = miniSparkline(node.weeklyCompletedSeries);
		return `${nesting}${node.name} (${node.id}) [${kindTag}]${reasonTag} - ${node.openTasks} open / ${node.totalTasks} total (${node.completionPercentage}%) · ${node.stages.ready} ready · ${node.stages.inProgress} active · ${node.stages.blocked} blocked · ${node.waitingCount} waiting${spark ? ` · ${spark}` : ""}`;
	});
}

export function formatStatisticsPlainText(
	snapshot: StatisticsSnapshot,
	options?: FormatStatisticsPlainTextOptions,
): string {
	const { scope } = snapshot;
	const selectedSections = options?.sections && options.sections.length > 0 ? new Set(options.sections) : null;
	const includeSection = (section: StatisticsSection): boolean =>
		selectedSections === null || selectedSections.has(section);

	const lines: string[] = [];
	const scopeKindLabel =
		scope.kind === "workspace"
			? `Workspace Statistics (${scope.projectCount} ${scope.projectCount === 1 ? "project" : "projects"})`
			: "Project Statistics";
	const title = `${scope.name} - ${scopeKindLabel}`;
	lines.push(title, "=".repeat(Math.max(40, title.length)), "");

	if (scope.contestedIds.length > 0) {
		lines.push(
			`Warning: Contested task IDs (${scope.contestedIds.join(", ")}) fail closed until resolved with backlog doctor.`,
			"",
		);
	}

	if (includeSection("actions")) {
		appendActionsSections(lines, snapshot, options);
	}
	if (includeSection("summary")) {
		appendSummarySection(lines, snapshot);
	}
	if (includeSection("flow")) {
		appendFlowSection(lines, snapshot, options);
	}
	if (includeSection("portfolio")) {
		appendPortfolioSection(lines, snapshot, options);
	}

	lines.push("");
	return lines.join("\n");
}
