import type { StatisticsSnapshot, StatisticsTaskRef } from "../core/statistics.ts";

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

function formatTaskAttribution(ref: Pick<StatisticsTaskRef, "id" | "projectId" | "treePath">): string {
	if (!ref.projectId || ref.projectId === ".") return ref.id;
	return `[${ref.treePath || ref.projectId}] ${ref.id}`;
}

function formatSignedDelta(delta: number): string {
	if (delta > 0) return `+${delta} (scope expanding)`;
	if (delta < 0) return `${delta} (burning down)`;
	return "0 (balanced)";
}

export function formatStatisticsPlainText(snapshot: StatisticsSnapshot): string {
	const { scope, summary, waiting, trends, timings, bottlenecks, distributions, delivery, rigor, records, portfolio } =
		snapshot;
	const lines: string[] = [];

	const scopeKindLabel =
		scope.kind === "workspace"
			? `Workspace Statistics (${scope.projectCount} ${scope.projectCount === 1 ? "project" : "projects"})`
			: "Project Statistics";
	const title = `${scope.name} - ${scopeKindLabel}`;
	lines.push(title, "=".repeat(Math.max(40, title.length)), "");

	// 1. Executive Summary & Pipeline Flow
	lines.push("Pipeline & Flow:");
	lines.push(
		`  Total Tasks: ${summary.totalTasks} (${summary.openTasks} open · ${summary.completedTasks} completed · ${summary.completionPercentage}%)`,
	);
	lines.push(
		`  Completed Split: ${summary.boardDoneCount} on board (ready for archive cleanup) · ${summary.archivedDoneCount} archived`,
	);
	lines.push(
		`  Actionable Queue: ${summary.readyCount} ready (${summary.unassignedReadyCount} unassigned) · ${summary.inProgressCount} in progress · ${summary.blockedCount} blocked`,
	);
	if (summary.draftCount > 0 || summary.openBugCount > 0 || summary.overdueCount > 0) {
		lines.push(
			`  Signals: ${summary.draftCount} drafts · ${summary.openBugCount} open bugs · ${summary.overdueCount} overdue (${summary.dueSoonCount} due in 7d)`,
		);
	}

	// 2. Velocity & Timings
	const windowHeading = trends.windowDays === null ? "all-time" : `${trends.windowDays}d window`;
	lines.push("", `Velocity & Timings (${windowHeading}):`);
	const ratioLabel = trends.flowRatio !== null ? ` · completion/inflow ratio ${trends.flowRatio}x` : "";
	lines.push(
		`  Window Flow: ${trends.createdInWindow} created · ${trends.completedInWindow} completed · net ${formatSignedDelta(trends.netDelta)}${ratioLabel}`,
	);
	const weeklyCompletions = trends.weeklySeries.map((w) => w.completed);
	const wipRunway = trends.estimatedWipWeeks !== null ? ` · ~${trends.estimatedWipWeeks}w WIP in flight` : "";
	const trendSpan =
		trends.bucketGranularity === "day" ? `${trends.weeklySeries.length}d` : `${trends.weeklySeries.length}w`;
	lines.push(
		`  Weekly Pace: ${trends.avgCompletedPerWeek}/wk avg${wipRunway} · ${trendSpan} trend ${miniSparkline(weeklyCompletions)}`,
	);
	lines.push(
		`  Completed Lead Time: median ${timings.leadTime.medianDays}d · p85 ${timings.leadTime.p85Days}d · avg ${timings.leadTime.averageDays}d (${timings.leadTime.count} tasks)`,
	);
	lines.push(
		`  Active WIP Age: median ${timings.activeWipAge.medianDays}d · max ${timings.activeWipAge.maxDays}d (${summary.stalledWipCount} stalled >14d) · Backlog median ${timings.backlogAge.medianDays}d (${summary.staleBacklogCount} stale >30d)`,
	);

	// 3. Human Steering & Review Bottlenecks
	lines.push("", `Waiting on Human (${waiting.total}):`);
	if (waiting.total === 0) {
		lines.push("  None (no unanswered questions, proposed decisions, or drafts)");
	} else {
		const cascadeNote =
			waiting.downstreamBlockedByQuestionsCount > 0
				? ` (transitively holding up ${waiting.downstreamBlockedByQuestionsCount} downstream ${waiting.downstreamBlockedByQuestionsCount === 1 ? "task" : "tasks"})`
				: "";
		lines.push(
			`  Open Questions: ${waiting.openQuestionsCount} across ${waiting.tasksWithQuestionsCount} ${waiting.tasksWithQuestionsCount === 1 ? "task" : "tasks"}${cascadeNote}`,
		);
		for (const q of waiting.questions.slice(0, 5)) {
			const downstream = q.downstreamBlockedCount > 0 ? ` [blocks ${q.downstreamBlockedCount}]` : "";
			lines.push(`    ? ${formatTaskAttribution(q.task)}: ${q.questionBody} (${q.waitingDays}d)${downstream}`);
		}
		lines.push(`  Proposed Decisions: ${waiting.proposedDecisionsCount} · Drafts: ${waiting.draftCount}`);
		for (const dec of waiting.decisions.slice(0, 3)) {
			const prefix = dec.projectId && dec.projectId !== "." ? `[${dec.projectId}] ` : "";
			lines.push(`    * ${prefix}${dec.id}: ${dec.title} (${dec.waitingDays}d)`);
		}
	}

	// 4. Highest-Leverage Unblockers & Bottlenecks
	lines.push("", "Bottlenecks & Highest-Leverage Unblockers:");
	if (bottlenecks.unblockers.total === 0) {
		lines.push("  No dependency blockers");
	} else {
		lines.push(`  Top Unblockers (${bottlenecks.unblockers.total} total):`);
		for (const u of bottlenecks.unblockers.items.slice(0, 5)) {
			const state = u.needsFeedback ? "Waiting on answer" : u.isReady ? "Ready now" : u.status;
			lines.push(`    ${formatTaskAttribution(u)} - ${u.title} (unblocks ${u.transitiveDependentsCount} · ${state})`);
		}
	}
	if (bottlenecks.blockedTasks.total > 0) {
		lines.push(`  Blocked Tasks (${bottlenecks.blockedTasks.total} total):`);
		for (const b of bottlenecks.blockedTasks.items.slice(0, 5)) {
			const deps = [...b.blockingDependencies, ...b.missingDependencies].join(", ");
			lines.push(`    ${formatTaskAttribution(b)} - ${b.title}${deps ? ` (waiting on ${deps})` : ""}`);
		}
	}
	if (bottlenecks.stalledWipTasks.total > 0) {
		lines.push(`  Stalled In-Progress (${bottlenecks.stalledWipTasks.total} >14d without update):`);
		for (const s of bottlenecks.stalledWipTasks.items.slice(0, 5)) {
			lines.push(`    ${formatTaskAttribution(s)} - ${s.title} (${s.daysSinceUpdate}d idle)`);
		}
	}

	// 5. Status, Priority & Type Distributions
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
	if (distributions.types.length > 0) {
		const typeParts = distributions.types.slice(0, 6).map((t) => `${t.type}: ${t.open} open / ${t.total} total`);
		lines.push(`  By Type: ${typeParts.join(" · ")}`);
	}

	// 6. Delivery, Workload, Core Loop Rigor & Records
	if (delivery.milestones.length > 0) {
		lines.push("", "Milestones:");
		for (const m of delivery.milestones) {
			const due = m.dueDate ? ` · due ${m.dueDate}` : "";
			const risk = m.isOverdue ? " [OVERDUE]" : m.atRisk ? " [AT RISK]" : "";
			lines.push(
				`  ${m.title} (${m.id}): ${m.done}/${m.total} (${m.progressPercentage}%) · ${m.inProgress} active · ${m.blocked} blocked${due}${risk}`,
			);
		}
	}

	if (distributions.assignees.length > 0) {
		const topAssignees = distributions.assignees
			.slice(0, 6)
			.map((a) => `${a.assignee} (${a.inProgress} active, ${a.ready} ready, ${a.done} done)`);
		lines.push("", `Assignees: ${topAssignees.join(" · ")}`);
	}

	lines.push("", "Core Loop & Records:");
	lines.push(
		`  Checklists (open work): Acceptance Criteria ${rigor.acceptanceCriteria.checked}/${rigor.acceptanceCriteria.total} (${rigor.acceptanceCriteria.percentage}%) · Definition of Done ${rigor.definitionOfDone.checked}/${rigor.definitionOfDone.total} (${rigor.definitionOfDone.percentage}%)`,
	);
	lines.push(
		`  Hygiene: ${rigor.unplannedInProgressTasks.total} unplanned in-progress · ${rigor.unscopedOpenCount} open without scope/AC · ${rigor.missingSummaryDoneCount} done without summary/notes`,
	);
	if (rigor.activeCollisions.length > 0) {
		const collisions = rigor.activeCollisions
			.slice(0, 4)
			.map((c) => `${c.path} (${c.activeTaskIds.join(", ")})`)
			.join(" · ");
		lines.push(`  Active File Collisions: ${collisions}`);
	}
	lines.push(
		`  Records: ${records.documents.active} active docs (${records.documents.archived} archived) · ${records.decisions.active} active decisions (${records.decisions.archived} archived)`,
	);

	// 7. Workspace Portfolio Breakdown
	if (portfolio && portfolio.nodes.length > 0) {
		lines.push("", "Workspace Portfolio:");
		for (const node of portfolio.nodes) {
			const depth = node.treePath ? node.treePath.split("/").length - 1 : 0;
			const indent = "  ".repeat(depth + 1);
			if (node.error) {
				lines.push(`${indent}${node.name} (${node.id}) [ERROR] - ${node.error}`);
				continue;
			}
			const kindTag = node.isSuperproject ? `domain · ${node.repoCount} repos` : node.archetype;
			const spark = miniSparkline(node.weeklyCompletedSeries);
			lines.push(
				`${indent}${node.name} (${node.id}) [${kindTag}] - ${node.openTasks} open / ${node.totalTasks} total (${node.completionPercentage}%) · ${node.stages.ready} ready · ${node.stages.inProgress} active · ${node.stages.blocked} blocked · ${node.waitingCount} waiting${spark ? ` · ${spark}` : ""}`,
			);
		}
	}

	lines.push("");
	return lines.join("\n");
}
