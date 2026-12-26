import type { Decision, Task } from "../types/index.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import {
	AGE_BUCKET_LABELS,
	type AgeBucketLabel,
	type AgeDistribution,
	type DailyActivityPoint,
	type HumanResponseTimeStats,
	type StatisticsSnapshot,
	type StatisticsTask,
	type TrailingPaceStats,
	type WeeklyTrendPoint,
} from "./statistics-model.ts";

const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export function toUtcDayKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function startOfUtcDay(date: Date): Date {
	return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfIsoWeekUtc(date: Date): Date {
	const day = startOfUtcDay(date);
	const dow = day.getUTCDay();
	const offset = dow === 0 ? -6 : 1 - dow;
	return new Date(day.getTime() + offset * DAY_MS);
}

export function parseDateSafe(raw: string | undefined): Date | null {
	if (!raw) return null;
	const parsed = parseStoredUtcDate(raw);
	return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
}

export function diffDaysFloor(later: Date, earlier: Date): number {
	return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / DAY_MS));
}

export function diffHoursExact(later: Date, earlier: Date): number {
	return Math.max(0, Number(((later.getTime() - earlier.getTime()) / HOUR_MS).toFixed(2)));
}

function medianFloat(sortedValues: readonly number[]): number {
	if (sortedValues.length === 0) return 0;
	const mid = Math.floor(sortedValues.length / 2);
	if (sortedValues.length % 2 === 1) return sortedValues[mid] ?? 0;
	return ((sortedValues[mid - 1] ?? 0) + (sortedValues[mid] ?? 0)) / 2;
}

/** Calendar weeks in the trailing pace, the current week included. */
const TRAILING_WEEKS = 8;

/** Completions per calendar week, from the week of the project's first task (at most TRAILING_WEEKS back) to the current week. */
function trailingWeeklyCompletions(countedTasks: readonly StatisticsTask[], now: Date): number[] {
	const weekMs = 7 * DAY_MS;
	const currentWeek = TRAILING_WEEKS - 1;
	const firstMonday = startOfIsoWeekUtc(now).getTime() - currentWeek * weekMs;
	// 0 is the oldest trailing week and currentWeek the current one; earlier dates are negative.
	const weekIndexOf = (date: Date) => Math.floor((date.getTime() - firstMonday) / weekMs);
	const weeklyCounts = Array<number>(TRAILING_WEEKS).fill(0);
	// Starts at the current week, so a project whose tasks have no created date counts only this week.
	let projectFirstWeek = currentWeek;

	for (const { createdDate, completionDate } of countedTasks) {
		if (createdDate && createdDate <= now) {
			projectFirstWeek = Math.min(projectFirstWeek, Math.max(0, weekIndexOf(createdDate)));
		}
		if (!completionDate || completionDate > now) continue;
		const week = weekIndexOf(completionDate);
		const count = weeklyCounts[week];
		if (count !== undefined) weeklyCounts[week] = count + 1;
	}

	// Weeks before the project's first task do not count, so a young project is not diluted by empty weeks.
	return weeklyCounts.slice(projectFirstWeek);
}

function summarizePace(weeklyCompletions: readonly number[]): TrailingPaceStats {
	const weeksAnalyzed = weeklyCompletions.length;
	const totalCompleted = weeklyCompletions.reduce((sum, val) => sum + val, 0);
	const sorted = [...weeklyCompletions].sort((a, b) => a - b);

	return {
		weeksAnalyzed,
		totalCompleted,
		avgPerWeek: Number((totalCompleted / weeksAnalyzed).toFixed(1)),
		medianPerWeek: Number(medianFloat(sorted).toFixed(1)),
		minPerWeek: sorted[0] ?? 0,
		maxPerWeek: sorted[sorted.length - 1] ?? 0,
	};
}

export function isDateWithinBounds(date: Date | null, cutoff: Date | null, now: Date): boolean {
	if (!date) return false;
	if (date.getTime() > now.getTime()) return false;
	return cutoff === null || date.getTime() >= cutoff.getTime();
}

function historySpan(rows: readonly StatisticsTask[], now: Date) {
	let first = Number.POSITIVE_INFINITY;
	for (const { createdDate, updatedDate } of rows) {
		if (createdDate && createdDate <= now) first = Math.min(first, createdDate.getTime());
		if (updatedDate && updatedDate <= now) first = Math.min(first, updatedDate.getTime());
	}
	return Number.isFinite(first) ? Math.max(7, diffDaysFloor(now, new Date(first)) + 1) : 28;
}

function dailyActivity(
	rows: readonly StatisticsTask[],
	decisions: readonly Decision[],
	now: Date,
	windowDays: number | null,
) {
	const days = windowDays === null ? 112 : Math.min(365, Math.max(14, windowDays));
	const firstDay = startOfUtcDay(now).getTime() - (days - 1) * DAY_MS;
	const activity: DailyActivityPoint[] = Array.from({ length: days }, (_, index) => ({
		date: toUtcDayKey(new Date(firstDay + index * DAY_MS)),
		created: 0,
		updated: 0,
		completed: 0,
		decisions: 0,
		total: 0,
	}));
	function count(date: Date | null, field: "created" | "updated" | "completed" | "decisions") {
		if (!date || date > now) return;
		const point = activity[Math.floor((date.getTime() - firstDay) / DAY_MS)];
		if (!point) return;
		point[field]++;
		point.total++;
	}
	for (const { task, createdDate, updatedDate, completionDate, completed } of rows) {
		count(createdDate, "created");
		// A completion is one heatmap event even when its timestamp comes from the last update.
		if (completed) count(completionDate, "completed");
		else count(updatedDate, "updated");
		for (const comment of task.comments ?? []) count(parseDateSafe(comment.createdDate), "updated");
		for (const question of task.questions ?? []) {
			count(parseDateSafe(question.createdDate), "updated");
			for (const answer of question.answers) count(parseDateSafe(answer.createdDate), "updated");
		}
	}
	for (const decision of decisions) count(parseDateSafe(decision.updatedDate || decision.date), "decisions");
	return activity;
}

function trendInterval(days: number | null) {
	return days !== null && days <= 21 ? "day" : "week";
}

function trendBuckets(
	rows: readonly StatisticsTask[],
	now: Date,
	windowDays: number | null,
	effectiveDays: number,
	currentOpenCount: number,
) {
	const daily = trendInterval(windowDays) === "day";
	const weeks = Math.max(4, Math.ceil(effectiveDays / 7));
	const weeklyCount = windowDays === null ? Math.min(104, weeks) : weeks;
	const count = daily ? effectiveDays : weeklyCount;
	const step = daily ? DAY_MS : 7 * DAY_MS;
	const latest = daily ? startOfUtcDay(now) : startOfIsoWeekUtc(now);
	const first = latest.getTime() - (count - 1) * step;
	const series: WeeklyTrendPoint[] = Array.from({ length: count }, (_, index) => {
		const weekStart = toUtcDayKey(new Date(first + index * step));
		return {
			weekStart,
			label: weekStart.slice(5),
			created: 0,
			completed: 0,
			netDelta: 0,
			cumulativeOpen: 0,
			bugsCreated: 0,
			bugsCompleted: 0,
		};
	});
	function bucket(date: Date | null) {
		if (!date || date > now) return;
		return series[Math.floor((date.getTime() - first) / step)];
	}
	for (const row of rows) {
		const start = bucket(row.createdDate);
		if (start) {
			start.created++;
			if (row.isBug) start.bugsCreated++;
		}
		const done = bucket(row.completionDate);
		if (done) {
			done.completed++;
			if (row.isBug) done.bugsCompleted++;
		}
	}
	fillOpenHistory(series, currentOpenCount);
	return series;
}

function eventCounts(
	rows: readonly StatisticsTask[],
	field: "createdDate" | "updatedDate" | "completionDate",
	now: Date,
	cutoff: Date | null,
) {
	const sevenDaysAgo = now.getTime() - 7 * DAY_MS;
	const thirtyDaysAgo = now.getTime() - 30 * DAY_MS;
	let inWindow = 0;
	let last7d = 0;
	let last30d = 0;
	for (const row of rows) {
		const date = row[field];
		if (!date || date > now) continue;
		if (!cutoff || date >= cutoff) inWindow++;
		if (date.getTime() >= sevenDaysAgo) last7d++;
		if (date.getTime() >= thirtyDaysAgo) last30d++;
	}
	return { inWindow, last7d, last30d };
}

export function buildTrendSeries(options: {
	countedTasks: readonly StatisticsTask[];
	decisions: readonly Decision[];
	now: Date;
	windowDays: number | null;
	currentOpenCount: number;
}) {
	const { countedTasks, decisions, now, currentOpenCount } = options;
	const windowDays = options.windowDays || null;
	const cutoff = windowDays === null ? null : new Date(now.getTime() - windowDays * DAY_MS);
	const effectiveDays = windowDays ?? historySpan(countedTasks, now);
	const bucketGranularity = trendInterval(windowDays);
	const created = eventCounts(countedTasks, "createdDate", now, cutoff);
	const updated = eventCounts(countedTasks, "updatedDate", now, cutoff);
	const completed = eventCounts(countedTasks, "completionDate", now, cutoff);
	const weeklyCompletions = trailingWeeklyCompletions(countedTasks, now);
	const trends: StatisticsSnapshot["trends"] = {
		windowDays,
		effectiveDays,
		bucketGranularity,
		createdInWindow: created.inWindow,
		completedInWindow: completed.inWindow,
		updatedInWindow: updated.inWindow,
		netDelta: created.inWindow - completed.inWindow,
		flowRatio: created.inWindow > 0 ? Number((completed.inWindow / created.inWindow).toFixed(2)) : null,
		createdLast7d: created.last7d,
		completedLast7d: completed.last7d,
		updatedLast7d: updated.last7d,
		createdLast30d: created.last30d,
		completedLast30d: completed.last30d,
		updatedLast30d: updated.last30d,
		avgCompletedPerWeek: Number((completed.inWindow / Math.max(1 / 7, effectiveDays / 7)).toFixed(1)),
		trailingPace: summarizePace(weeklyCompletions),
		estimatedWipWeeks: null,
		weeklySeries: trendBuckets(countedTasks, now, windowDays, effectiveDays, currentOpenCount),
		dailyActivity: dailyActivity(countedTasks, decisions, now, windowDays),
	};
	return { trends, weeklyCompletions };
}

// Reconstruct the end of each period by walking back from today's open work.
function fillOpenHistory(series: WeeklyTrendPoint[], currentOpenCount: number) {
	let runningOpen = currentOpenCount;
	for (let i = series.length - 1; i >= 0; i--) {
		const point = series[i];
		if (!point) continue;
		point.netDelta = point.created - point.completed;
		point.cumulativeOpen = Math.max(0, runningOpen);
		runningOpen -= point.netDelta;
	}
}

function mergeWeeklySeries(snapshots: readonly StatisticsSnapshot[], liveOpenTotal: number) {
	const byStart = new Map<string, WeeklyTrendPoint>();
	for (const { trends } of snapshots) {
		for (const point of trends.weeklySeries) {
			const current = byStart.get(point.weekStart);
			if (!current) {
				byStart.set(point.weekStart, { ...point });
				continue;
			}
			current.label = point.label;
			current.created += point.created;
			current.completed += point.completed;
			current.bugsCreated += point.bugsCreated;
			current.bugsCompleted += point.bugsCompleted;
		}
	}
	const series = [...byStart.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-104);
	fillOpenHistory(series, liveOpenTotal);
	return series;
}

function mergeDailyActivity(snapshots: readonly StatisticsSnapshot[]) {
	const byDay = new Map<string, DailyActivityPoint>();
	for (const { trends } of snapshots) {
		for (const point of trends.dailyActivity) {
			const current = byDay.get(point.date);
			if (!current) {
				byDay.set(point.date, { ...point });
				continue;
			}
			current.created += point.created;
			current.updated += point.updated;
			current.completed += point.completed;
			current.decisions += point.decisions;
			current.total += point.total;
		}
	}
	return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function workspacePace(projectWeeks: readonly number[][]): TrailingPaceStats {
	const weeks = Math.max(1, ...projectWeeks.map((counts) => counts.length));
	const totals = Array<number>(weeks).fill(0);
	for (const counts of projectWeeks) {
		// Each series ends this week. A younger project contributes only to the most recent weeks.
		const start = weeks - counts.length;
		for (const [index, completed] of counts.entries()) {
			const week = start + index;
			totals[week] = (totals[week] ?? 0) + completed;
		}
	}
	return summarizePace(totals);
}

/** The pace a forecast uses: the trailing weeks, or the reporting window when no task was finished in them. */
export function forecastPace({
	trailingPace,
	avgCompletedPerWeek,
}: Pick<StatisticsSnapshot["trends"], "trailingPace" | "avgCompletedPerWeek">): number {
	return trailingPace.avgPerWeek > 0 ? trailingPace.avgPerWeek : avgCompletedPerWeek;
}

/** The pace of several projects together. `projectWeeks` holds the trailing weekly completions of each project. */
export function combinedPace(
	snapshots: readonly StatisticsSnapshot[],
	projectWeeks: readonly number[][],
	windowDays: number | null,
) {
	const completedInWindow = snapshots.reduce((s, snap) => s + snap.trends.completedInWindow, 0);
	const effectiveDays = windowDays ?? Math.max(7, ...snapshots.map((snap) => snap.trends.effectiveDays));
	return {
		completedInWindow,
		effectiveDays,
		avgCompletedPerWeek: Number((completedInWindow / Math.max(1 / 7, effectiveDays / 7)).toFixed(1)),
		trailingPace: workspacePace(projectWeeks),
	};
}

export function mergeTrends(options: {
	snapshots: readonly StatisticsSnapshot[];
	projectWeeks: readonly number[][];
	windowDays: number | null;
	liveOpenTotal: number;
	liveInProgressTotal: number;
}): StatisticsSnapshot["trends"] {
	const { snapshots, projectWeeks, windowDays, liveOpenTotal, liveInProgressTotal } = options;
	const bucketGranularity: "day" | "week" = snapshots[0]?.trends.bucketGranularity ?? trendInterval(windowDays);
	const createdInWindow = snapshots.reduce((s, snap) => s + snap.trends.createdInWindow, 0);
	const updatedInWindow = snapshots.reduce((s, snap) => s + snap.trends.updatedInWindow, 0);
	const pace = combinedPace(snapshots, projectWeeks, windowDays);
	const { completedInWindow, effectiveDays, avgCompletedPerWeek, trailingPace } = pace;
	const workspaceForecastPace = forecastPace(pace);

	return {
		windowDays,
		effectiveDays,
		bucketGranularity,
		createdInWindow,
		completedInWindow,
		updatedInWindow,
		netDelta: createdInWindow - completedInWindow,
		flowRatio: createdInWindow > 0 ? Number((completedInWindow / createdInWindow).toFixed(2)) : null,
		createdLast7d: snapshots.reduce((s, snap) => s + snap.trends.createdLast7d, 0),
		completedLast7d: snapshots.reduce((s, snap) => s + snap.trends.completedLast7d, 0),
		updatedLast7d: snapshots.reduce((s, snap) => s + snap.trends.updatedLast7d, 0),
		createdLast30d: snapshots.reduce((s, snap) => s + snap.trends.createdLast30d, 0),
		completedLast30d: snapshots.reduce((s, snap) => s + snap.trends.completedLast30d, 0),
		updatedLast30d: snapshots.reduce((s, snap) => s + snap.trends.updatedLast30d, 0),
		avgCompletedPerWeek,
		trailingPace,
		estimatedWipWeeks:
			workspaceForecastPace > 0 ? Number((liveInProgressTotal / workspaceForecastPace).toFixed(1)) : null,
		weeklySeries: mergeWeeklySeries(snapshots, liveOpenTotal),
		dailyActivity: mergeDailyActivity(snapshots),
	};
}

function ageBucketOf(days: number): AgeBucketLabel {
	if (days < 1) return "<1d";
	if (days <= 3) return "1-3d";
	if (days <= 7) return "4-7d";
	if (days <= 14) return "8-14d";
	if (days <= 30) return "15-30d";
	return "30d+";
}

function percentileFloat(sortedValues: readonly number[], p: number): number {
	if (sortedValues.length === 0) return 0;
	const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1));
	return sortedValues[idx] ?? 0;
}

function buildAgeDistributionFromHours(rawHours: readonly number[]): AgeDistribution {
	const bucketCounts = new Map<AgeBucketLabel, number>(AGE_BUCKET_LABELS.map((label) => [label, 0]));
	if (rawHours.length === 0) {
		return {
			count: 0,
			averageDays: 0,
			medianDays: 0,
			p85Days: 0,
			maxDays: 0,
			averageHours: 0,
			medianHours: 0,
			p85Hours: 0,
			maxHours: 0,
			valuesHours: [],
			buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: 0 })),
		};
	}
	const sortedHours = [...rawHours].map((v) => Math.max(0, Number(v.toFixed(2)))).sort((a, b) => a - b);
	const sortedDaysFloor = sortedHours.map((h) => Math.floor(h / 24));
	let sumHours = 0;
	let sumDays = 0;
	for (let i = 0; i < sortedHours.length; i++) {
		const h = sortedHours[i] ?? 0;
		const d = sortedDaysFloor[i] ?? 0;
		sumHours += h;
		sumDays += d;
		const bucket = ageBucketOf(d);
		bucketCounts.set(bucket, (bucketCounts.get(bucket) ?? 0) + 1);
	}
	const medHours = Number(medianFloat(sortedHours).toFixed(1));
	const medDays = Math.round(medianFloat(sortedDaysFloor));
	const p85Hours = Number(percentileFloat(sortedHours, 85).toFixed(1));
	const p85Days = Math.round(percentileFloat(sortedDaysFloor, 85));
	const maxHours = Number((sortedHours[sortedHours.length - 1] ?? 0).toFixed(1));
	const maxDays = sortedDaysFloor[sortedDaysFloor.length - 1] ?? 0;

	return {
		count: sortedHours.length,
		averageDays: Math.round(sumDays / sortedHours.length),
		medianDays: medDays,
		p85Days,
		maxDays,
		averageHours: Number((sumHours / sortedHours.length).toFixed(1)),
		medianHours: medHours,
		p85Hours,
		maxHours,
		valuesHours: sortedHours,
		buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: bucketCounts.get(label) ?? 0 })),
	};
}

export function buildHumanResponseTime(valuesHours: readonly number[]): HumanResponseTimeStats {
	if (valuesHours.length === 0) {
		return { answeredCount: 0, medianHours: 0, p85Hours: 0, valuesHours: [] };
	}
	const sorted = [...valuesHours].map((v) => Math.max(0, Number(v.toFixed(2)))).sort((a, b) => a - b);
	return {
		answeredCount: sorted.length,
		medianHours: Number(medianFloat(sorted).toFixed(1)),
		p85Hours: Number(percentileFloat(sorted, 85).toFixed(1)),
		valuesHours: sorted,
	};
}

export function reportActivity(rows: readonly StatisticsTask[], now: Date, windowCutoff: Date | null) {
	const recentCutoff = windowCutoff ?? new Date(now.getTime() - 7 * DAY_MS);
	const staleCutoff = new Date(now.getTime() - 30 * DAY_MS);
	const created: StatisticsTask[] = [];
	const updated: StatisticsTask[] = [];
	const staleTasks: Task[] = [];
	const blockedTasks: Task[] = [];
	const leadTimeHours: number[] = [];
	const activeWipAgeHours: number[] = [];
	const backlogAgeHours: number[] = [];
	let totalAgeDays = 0;
	let datedTasks = 0;
	for (const row of rows) {
		const { task, ref, createdDate, updatedDate, inWindow, completedInWindow, completed, inProgress } = row;
		if (isDateWithinBounds(createdDate, recentCutoff, now)) created.push(row);
		if (isDateWithinBounds(updatedDate, recentCutoff, now)) updated.push(row);
		if (inWindow && createdDate) {
			totalAgeDays += diffDaysFloor(completed && updatedDate ? updatedDate : now, createdDate);
			datedTasks++;
		}
		if (completedInWindow && createdDate && updatedDate) leadTimeHours.push(diffHoursExact(updatedDate, createdDate));
		if (completed) continue;
		const hours = createdDate ? diffHoursExact(now, createdDate) : 0;
		if (inProgress) activeWipAgeHours.push(hours);
		else backlogAgeHours.push(hours);
		// The original health fields preserve input order, unlike the ranked action lists.
		const lastActivity = updatedDate ?? createdDate;
		if (lastActivity && lastActivity < staleCutoff) staleTasks.push(task);
		if (ref.isBlocked) blockedTasks.push(task);
	}
	created.sort((a, b) => (b.createdDate?.getTime() ?? 0) - (a.createdDate?.getTime() ?? 0));
	updated.sort((a, b) => (b.updatedDate?.getTime() ?? 0) - (a.updatedDate?.getTime() ?? 0));
	return {
		timings: {
			leadTime: buildAgeDistributionFromHours(leadTimeHours),
			activeWipAge: buildAgeDistributionFromHours(activeWipAgeHours),
			backlogAge: buildAgeDistributionFromHours(backlogAgeHours),
		},
		recentRefs: {
			created: created.slice(0, 8).map((row) => row.ref),
			updated: updated.slice(0, 8).map((row) => row.ref),
		},
		recentActivity: {
			created: created.slice(0, 5).map((row) => row.task),
			updated: updated.slice(0, 5).map((row) => row.task),
		},
		projectHealth: {
			averageTaskAge: datedTasks ? Math.round(totalAgeDays / datedTasks) : 0,
			staleTasks: staleTasks.slice(0, 5),
			blockedTasks: blockedTasks.slice(0, 5),
		},
	};
}

export function poolAgeDistributions(
	snapshots: readonly StatisticsSnapshot[],
	key: keyof StatisticsSnapshot["timings"],
): AgeDistribution {
	const firstSnap = snapshots[0];
	if (!firstSnap) return buildAgeDistributionFromHours([]);
	if (snapshots.length === 1) return firstSnap.timings[key];
	const pooledHours: number[] = [];
	for (const snap of snapshots) {
		const dist = snap.timings[key];
		if (dist.valuesHours?.length) {
			pooledHours.push(...dist.valuesHours);
		}
	}
	return buildAgeDistributionFromHours(pooledHours);
}

export function poolHumanResponseTimes(snapshots: readonly StatisticsSnapshot[]): HumanResponseTimeStats {
	const pooledHours: number[] = [];
	for (const snap of snapshots) {
		if (snap.waiting.humanResponseTime?.valuesHours?.length) {
			pooledHours.push(...snap.waiting.humanResponseTime.valuesHours);
		}
	}
	return buildHumanResponseTime(pooledHours);
}
