import type {
	ChecklistProgress,
	CodeHotspotRow,
	FileCollisionPair,
	FinishedCoreLoopAssigneeRow,
	FinishedCoreLoopAudit,
	PredictedCollisionItem,
	ProjectStatisticsInput,
	StatisticsSnapshot,
	StatisticsTask,
	StatisticsTaskRef,
} from "./statistics-model.ts";
import { compareTaskRefsDeterministically } from "./statistics-tasks.ts";

function normalizeExactRepoPath(rawPath: string): string {
	const cleaned = rawPath
		.trim()
		.replaceAll("\\", "/")
		.replace(/^(?:\.\/|\/)+/, "")
		.replace(/\/+/g, "/");
	if (!cleaned || cleaned.includes(" ") || /^[a-z]+:\/\//i.test(cleaned)) return "";
	return cleaned;
}

function normalizeCodeAreaPath(rawPath: string): string {
	const cleaned = normalizeExactRepoPath(rawPath);
	if (!cleaned) return "";
	const parts = cleaned.split("/").filter(Boolean);
	if (parts.length <= 2) return parts.join("/");
	return `${parts[0]}/${parts[1]}`;
}

function recordActiveModifiedFiles(
	activeFilesByPath: Map<string, { taskIds: string[]; bugCount: number }>,
	taskId: string,
	modifiedFiles: readonly string[] | undefined,
	isBug: boolean,
): void {
	for (const rawFile of modifiedFiles ?? []) {
		const exactFile = normalizeExactRepoPath(rawFile);
		if (!exactFile) continue;
		const entry = activeFilesByPath.get(exactFile) ?? { taskIds: [], bugCount: 0 };
		if (!entry.taskIds.includes(taskId)) {
			entry.taskIds.push(taskId);
			if (isBug) entry.bugCount++;
		}
		activeFilesByPath.set(exactFile, entry);
	}
}

function emptyChecklistProgress(): ChecklistProgress {
	return {
		checked: 0,
		total: 0,
		percentage: 0,
		tasksWithItems: 0,
		tasksMissingItems: 0,
	};
}

function accumulateChecklist(progress: ChecklistProgress, items: ReadonlyArray<{ checked: boolean }>): void {
	if (items.length === 0) {
		progress.tasksMissingItems++;
		return;
	}
	progress.tasksWithItems++;
	progress.total += items.length;
	for (const item of items) {
		if (item.checked) progress.checked++;
	}
}

function finalizeChecklist(progress: ChecklistProgress): void {
	progress.percentage = progress.total > 0 ? Math.round((progress.checked / progress.total) * 100) : 0;
}

function sumChecklists(items: readonly ChecklistProgress[]): ChecklistProgress {
	const out = emptyChecklistProgress();
	for (const item of items) {
		out.checked += item.checked;
		out.total += item.total;
		out.tasksWithItems += item.tasksWithItems;
		out.tasksMissingItems += item.tasksMissingItems;
	}
	finalizeChecklist(out);
	return out;
}

function buildCollisionOutputs(
	activeFilesByPath: ReadonlyMap<string, { taskIds: string[]; bugCount: number }>,
	readyTaskRefsWithRefs: ReadonlyArray<{ ref: StatisticsTaskRef; references: readonly string[] }>,
	projectId?: string,
): {
	activeCollisions: CodeHotspotRow[];
	collisionPairs: FileCollisionPair[];
	predictedCollisions: PredictedCollisionItem[];
} {
	const activeCollisions: CodeHotspotRow[] = [];
	const pairMap = new Map<string, { taskA: string; taskB: string; sharedFiles: Set<string> }>();

	for (const [filePath, entry] of activeFilesByPath) {
		if (entry.taskIds.length < 2) continue;
		const sortedIds = [...new Set(entry.taskIds)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		if (sortedIds.length < 2) continue;
		activeCollisions.push({
			path: filePath,
			taskCount: sortedIds.length,
			openTaskCount: sortedIds.length,
			activeInProgressCount: sortedIds.length,
			bugCount: entry.bugCount,
			activeTaskIds: sortedIds,
		});
		for (let i = 0; i < sortedIds.length; i++) {
			for (let j = i + 1; j < sortedIds.length; j++) {
				const taskA = sortedIds[i] as string;
				const taskB = sortedIds[j] as string;
				const key = `${taskA}::${taskB}`;
				let pair = pairMap.get(key);
				if (!pair) {
					pair = { taskA, taskB, sharedFiles: new Set<string>() };
					pairMap.set(key, pair);
				}
				pair.sharedFiles.add(filePath);
			}
		}
	}

	activeCollisions.sort((a, b) => b.activeInProgressCount - a.activeInProgressCount || a.path.localeCompare(b.path));
	const collisionPairs: FileCollisionPair[] = [...pairMap.values()]
		.map((p) => ({
			taskA: p.taskA,
			taskB: p.taskB,
			sharedFiles: [...p.sharedFiles].sort(),
			...(projectId ? { projectId } : {}),
		}))
		.sort((a, b) => b.sharedFiles.length - a.sharedFiles.length || a.taskA.localeCompare(b.taskA));

	const predictedCollisions: PredictedCollisionItem[] = [];
	for (const { ref, references } of readyTaskRefsWithRefs) {
		const overlappingFiles: string[] = [];
		const activeIds = new Set<string>();
		for (const rawRef of references) {
			const normRef = normalizeExactRepoPath(rawRef);
			if (!normRef) continue;
			const activeHit = activeFilesByPath.get(normRef);
			if (!activeHit || activeHit.taskIds.length === 0) continue;
			if (!overlappingFiles.includes(normRef)) overlappingFiles.push(normRef);
			for (const id of activeHit.taskIds) activeIds.add(id);
		}
		if (overlappingFiles.length > 0) {
			predictedCollisions.push({
				readyTask: ref,
				activeTaskIds: [...activeIds].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
				overlappingFiles: overlappingFiles.sort(),
			});
		}
	}
	predictedCollisions.sort((a, b) => b.overlappingFiles.length - a.overlappingFiles.length);

	return { activeCollisions, collisionPairs, predictedCollisions };
}

type FinishedWork = Omit<FinishedCoreLoopAssigneeRow, "fullLoopPercentage">;

function emptyFinishedWork(assignee: string): FinishedWork {
	return { assignee, doneCount: 0, withPlanCount: 0, allCheckedCount: 0, withSummaryCount: 0, fullLoopCount: 0 };
}

function byAssignee(rows: Map<string, FinishedWork>): FinishedCoreLoopAssigneeRow[] {
	return [...rows.values()]
		.map((row) => ({
			...row,
			fullLoopPercentage: row.doneCount ? Math.round((row.fullLoopCount / row.doneCount) * 100) : 0,
		}))
		.sort((a, b) => b.doneCount - a.doneCount || a.assignee.localeCompare(b.assignee));
}

function finishedWork(rows: readonly StatisticsTask[]) {
	let missingSummaryDoneCount = 0;
	let finishedTotalDone = 0;
	let finishedWithAc = 0;
	let finishedWithPlan = 0;
	let finishedAllChecked = 0;
	let finishedWithSummary = 0;
	let finishedFullLoop = 0;

	const finishedByAssignee = new Map<string, FinishedWork>();
	for (const { task, completed, completedInWindow } of rows) {
		if (!completed) continue;
		const hasSummary = Boolean(task.finalSummary?.trim() || task.implementationNotes?.trim());
		if (!hasSummary) {
			missingSummaryDoneCount++;
		}

		if (!completedInWindow) continue;
		const acItems = task.acceptanceCriteriaItems ?? [];
		const dodItems = task.definitionOfDoneItems ?? [];
		const hasAc = acItems.length > 0;
		const hasPlan = Boolean(task.implementationPlan?.trim());
		const allChecked =
			(acItems.length > 0 || dodItems.length > 0) &&
			acItems.every((i) => i.checked) &&
			dodItems.every((i) => i.checked);
		const fullLoop = hasAc && hasPlan && allChecked && hasSummary;
		finishedTotalDone++;
		if (hasAc) finishedWithAc++;
		if (hasPlan) finishedWithPlan++;
		if (allChecked) finishedAllChecked++;
		if (hasSummary) finishedWithSummary++;
		if (fullLoop) finishedFullLoop++;

		for (const person of task.assignee ?? []) {
			const assignee = person.trim();
			if (!assignee) continue;
			const key = assignee.toLowerCase();
			const entry = finishedByAssignee.get(key) ?? emptyFinishedWork(assignee);
			entry.doneCount++;
			if (hasPlan) entry.withPlanCount++;
			if (allChecked) entry.allCheckedCount++;
			if (hasSummary) entry.withSummaryCount++;
			if (fullLoop) entry.fullLoopCount++;
			finishedByAssignee.set(key, entry);
		}
	}
	const finishedCoreLoopAudit: FinishedCoreLoopAudit = {
		totalDone: finishedTotalDone,
		withAcceptanceCriteria: finishedWithAc,
		withPlan: finishedWithPlan,
		allCriteriaChecked: finishedAllChecked,
		withFinalSummary: finishedWithSummary,
		fullLoopCount: finishedFullLoop,
		fullLoopPercentage: finishedTotalDone > 0 ? Math.round((finishedFullLoop / finishedTotalDone) * 100) : 0,
		byAssignee: byAssignee(finishedByAssignee),
	};

	return { finishedCoreLoopAudit, missingSummaryDoneCount };
}

function mergeFinishedCoreLoopAudits(snapshots: readonly StatisticsSnapshot[]): FinishedCoreLoopAudit {
	let totalDone = 0;
	let withAcceptanceCriteria = 0;
	let withPlan = 0;
	let allCriteriaChecked = 0;
	let withFinalSummary = 0;
	let fullLoopCount = 0;

	const assigneeAcc = new Map<string, FinishedWork>();
	for (const snap of snapshots) {
		const audit = snap.rigor.finishedCoreLoopAudit;
		if (!audit) continue;
		totalDone += audit.totalDone;
		withAcceptanceCriteria += audit.withAcceptanceCriteria;
		withPlan += audit.withPlan;
		allCriteriaChecked += audit.allCriteriaChecked;
		withFinalSummary += audit.withFinalSummary;
		fullLoopCount += audit.fullLoopCount;
		for (const row of audit.byAssignee) {
			const key = row.assignee.toLowerCase();

			const existing = assigneeAcc.get(key) ?? emptyFinishedWork(row.assignee);
			existing.doneCount += row.doneCount;
			existing.withPlanCount += row.withPlanCount;
			existing.allCheckedCount += row.allCheckedCount;
			existing.withSummaryCount += row.withSummaryCount;
			existing.fullLoopCount += row.fullLoopCount;
			assigneeAcc.set(key, existing);
		}
	}

	return {
		totalDone,
		withAcceptanceCriteria,
		withPlan,
		allCriteriaChecked,
		withFinalSummary,
		fullLoopCount,
		fullLoopPercentage: totalDone > 0 ? Math.round((fullLoopCount / totalDone) * 100) : 0,
		byAssignee: byAssignee(assigneeAcc),
	};
}

function codeHotspots(rows: readonly StatisticsTask[]) {
	const hotspotMap = new Map<string, CodeHotspotRow>();
	for (const { task, completed, inProgress, stalled, isBug, inWindow } of rows) {
		if (!inWindow && !inProgress) continue;
		// Directory-level historical hotspots (2-segment grouping)
		const seenAreasForTask = new Set<string>();
		for (const modFile of task.modifiedFiles ?? []) {
			const area = normalizeCodeAreaPath(modFile);
			if (!area || seenAreasForTask.has(area)) continue;
			seenAreasForTask.add(area);
			const hRow = hotspotMap.get(area) ?? {
				path: area,
				taskCount: 0,
				openTaskCount: 0,
				activeInProgressCount: 0,
				bugCount: 0,
				activeTaskIds: [],
			};
			if (inWindow) {
				hRow.taskCount++;
				if (!completed) hRow.openTaskCount++;
				if (isBug) hRow.bugCount++;
			}
			if (inProgress && !stalled) {
				hRow.activeInProgressCount++;
				hRow.activeTaskIds.push(task.id);
			}
			hotspotMap.set(area, hRow);
		}
	}
	const hotspots = [...hotspotMap.values()]
		.filter((h) => h.taskCount > 0)
		.sort(
			(a, b) =>
				b.activeInProgressCount - a.activeInProgressCount ||
				b.openTaskCount - a.openTaskCount ||
				b.taskCount - a.taskCount,
		);

	return hotspots.slice(0, 20);
}

export function projectRigor(
	input: ProjectStatisticsInput,
	rows: readonly StatisticsTask[],
	readyToCloseParents: StatisticsTaskRef[],
): StatisticsSnapshot["rigor"] {
	const acProgress = emptyChecklistProgress();
	const dodProgress = emptyChecklistProgress();
	const activeWipAcProgress = emptyChecklistProgress();
	const activeWipDodProgress = emptyChecklistProgress();
	const activeFilesByPath = new Map<string, { taskIds: string[]; bugCount: number }>();
	const readyTaskRefsWithRefs: Array<{ ref: StatisticsTaskRef; references: readonly string[] }> = [];

	let unscopedOpenCount = 0;
	let pruneCandidatesCount = 0;
	const unplannedWipRefs: StatisticsTaskRef[] = [];
	for (const { task, ref, completed, inProgress, stalled, isBug } of rows) {
		if (completed) continue;
		if (!task.description?.trim() && !task.acceptanceCriteriaItems?.length) unscopedOpenCount++;
		accumulateChecklist(acProgress, task.acceptanceCriteriaItems ?? []);
		accumulateChecklist(dodProgress, task.definitionOfDoneItems ?? []);
		if (inProgress) {
			accumulateChecklist(activeWipAcProgress, task.acceptanceCriteriaItems ?? []);
			accumulateChecklist(activeWipDodProgress, task.definitionOfDoneItems ?? []);
			if (!task.implementationPlan?.trim()) unplannedWipRefs.push(ref);
			if (!stalled) recordActiveModifiedFiles(activeFilesByPath, task.id, task.modifiedFiles, isBug);
		} else {
			if (ref.daysSinceUpdate > 90 && !ref.assignees.length && !ref.milestone) pruneCandidatesCount++;
			if (!ref.isBlocked && ref.isReady && task.references?.length) {
				readyTaskRefsWithRefs.push({ ref, references: task.references });
			}
		}
	}
	finalizeChecklist(acProgress);
	finalizeChecklist(dodProgress);
	finalizeChecklist(activeWipAcProgress);
	finalizeChecklist(activeWipDodProgress);

	const { activeCollisions, collisionPairs, predictedCollisions } = buildCollisionOutputs(
		activeFilesByPath,
		readyTaskRefsWithRefs,
		input.projectId,
	);

	const { finishedCoreLoopAudit, missingSummaryDoneCount } = finishedWork(rows);
	const promotedDecisionsCount = (input.decisions ?? []).filter((d) =>
		Boolean(d.sourceQuestion || d.promotionId),
	).length;
	return {
		acceptanceCriteria: acProgress,
		definitionOfDone: dodProgress,
		activeWipAcceptanceCriteria: activeWipAcProgress,
		activeWipDefinitionOfDone: activeWipDodProgress,
		finishedCoreLoopAudit,
		unplannedInProgressTasks: { total: unplannedWipRefs.length, items: unplannedWipRefs },
		unscopedOpenCount,
		missingSummaryDoneCount,
		promotedDecisionsCount,
		readyToCloseParents,
		pruneCandidatesCount,
		collisionPairs,
		predictedCollisions,
		activeCollisions,
		codeHotspots: codeHotspots(rows),
	};
}

export function workspaceRigor(
	snapshots: readonly StatisticsSnapshot[],
	records: readonly StatisticsSnapshot[],
): StatisticsSnapshot["rigor"] {
	const hotspotAcc = new Map<string, CodeHotspotRow>();
	const activeCollisionAcc: CodeHotspotRow[] = [];
	const collisionPairAcc: FileCollisionPair[] = [];
	const predictedCollisionAcc: PredictedCollisionItem[] = [];

	for (const snap of snapshots) {
		const prefix = snap.scope.id === "." ? "" : `${snap.scope.id}:`;
		for (const hRow of snap.rigor.codeHotspots) {
			const scopedPath = `${prefix}${hRow.path}`;
			hotspotAcc.set(scopedPath, { ...hRow, path: scopedPath });
		}
		for (const cRow of snap.rigor.activeCollisions) {
			activeCollisionAcc.push({ ...cRow, path: `${prefix}${cRow.path}` });
		}
		for (const pair of snap.rigor.collisionPairs) {
			collisionPairAcc.push({
				...pair,
				sharedFiles: pair.sharedFiles.map((f) => `${prefix}${f}`),
			});
		}
		for (const pred of snap.rigor.predictedCollisions) {
			predictedCollisionAcc.push({
				...pred,
				overlappingFiles: pred.overlappingFiles.map((f) => `${prefix}${f}`),
			});
		}
	}
	const unplanned = snapshots.flatMap((s) => s.rigor.unplannedInProgressTasks.items);
	const readyToCloseParents = snapshots
		.flatMap((s) => s.rigor.readyToCloseParents)
		.sort(compareTaskRefsDeterministically);
	const hotspots = [...hotspotAcc.values()].sort(
		(a, b) => b.activeInProgressCount - a.activeInProgressCount || b.openTaskCount - a.openTaskCount,
	);
	activeCollisionAcc.sort((a, b) => b.activeInProgressCount - a.activeInProgressCount || a.path.localeCompare(b.path));
	collisionPairAcc.sort((a, b) => b.sharedFiles.length - a.sharedFiles.length || a.taskA.localeCompare(b.taskA));
	predictedCollisionAcc.sort((a, b) => b.overlappingFiles.length - a.overlappingFiles.length);

	return {
		acceptanceCriteria: sumChecklists(snapshots.map((s) => s.rigor.acceptanceCriteria)),
		definitionOfDone: sumChecklists(snapshots.map((s) => s.rigor.definitionOfDone)),
		activeWipAcceptanceCriteria: sumChecklists(snapshots.map((s) => s.rigor.activeWipAcceptanceCriteria)),
		activeWipDefinitionOfDone: sumChecklists(snapshots.map((s) => s.rigor.activeWipDefinitionOfDone)),
		finishedCoreLoopAudit: mergeFinishedCoreLoopAudits(snapshots),
		unplannedInProgressTasks: { total: unplanned.length, items: unplanned },
		unscopedOpenCount: snapshots.reduce((s, snap) => s + snap.rigor.unscopedOpenCount, 0),
		missingSummaryDoneCount: snapshots.reduce((s, snap) => s + snap.rigor.missingSummaryDoneCount, 0),
		promotedDecisionsCount: records.reduce((s, snap) => s + snap.rigor.promotedDecisionsCount, 0),
		readyToCloseParents,
		pruneCandidatesCount: snapshots.reduce((s, snap) => s + snap.rigor.pruneCandidatesCount, 0),
		collisionPairs: collisionPairAcc,
		predictedCollisions: predictedCollisionAcc,
		activeCollisions: activeCollisionAcc,
		codeHotspots: hotspots.filter((h) => h.taskCount > 0).slice(0, 20),
	};
}
