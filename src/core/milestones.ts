import { rename as moveFile } from "node:fs/promises";
import type { Milestone, Task } from "../types/index.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { formatVacatedIdCleanupMessage, type VacatedIdCleanupReport } from "../utils/task-links.ts";
import { formatUtcDateForDisplay } from "../utils/utc-date-display.ts";
import type { Core } from "./backlog.ts";
import {
	buildTaskMatchKeysForMilestone,
	findActiveMilestoneByAlias,
	findMilestoneAliasConflict,
	hasMilestoneTitleAliasCollision,
	milestoneKey,
	normalizeMilestoneName,
} from "./milestone-lifecycle.ts";

export {
	buildMilestoneBuckets,
	buildMilestoneMatchKeys,
	buildMilestoneRecordMatchKeys,
	buildMilestoneSummary,
	buildTaskMatchKeysForMilestone,
	canonicalMilestoneId,
	collectArchivedMilestoneKeys,
	collectMilestoneIds,
	collectMilestoneLookupKeys,
	findActiveMilestoneByAlias,
	findMilestoneAliasConflict,
	findMilestoneByAlias,
	findMilestoneByIdAlias,
	findMilestoneRestoreConflict,
	getMilestoneLabel,
	hasMilestoneTitleAliasCollision,
	listsNoMilestoneBucket,
	type MilestoneCapabilities,
	type MilestoneRef,
	milestoneKey,
	normalizeMilestoneName,
	resolveMilestoneCapabilities,
	resolveMilestoneId,
	resolveMilestoneLabel,
	resolveMilestoneStorageValue,
	summarizeMilestoneTasks,
	validateMilestoneName,
} from "./milestone-lifecycle.ts";

export type MilestoneErrorCode = "VALIDATION_ERROR" | "NOT_FOUND" | "INTERNAL_ERROR";
export type MilestoneErrorReason = "alias-conflict" | "active-milestone";

export class MilestoneOperationError extends Error {
	constructor(
		message: string,
		public readonly code: MilestoneErrorCode,
		public readonly reason?: MilestoneErrorReason,
	) {
		super(message);
		this.name = "MilestoneOperationError";
	}
}

export type MilestoneAddArgs = {
	name: string;
	description?: string;
	dueDate?: string;
};

export type MilestoneRenameArgs = {
	from: string;
	to: string;
	updateTasks?: boolean;
	dueDate?: string | null;
};

export type MilestoneRemoveArgs = {
	name: string;
	taskHandling?: "clear" | "keep" | "reassign";
	reassignTo?: string;
};

export type MilestoneArchiveArgs = {
	name: string;
};

export type MilestoneRestoreArgs = {
	name: string;
};

export type MilestoneDeleteArgs = {
	name: string;
};

export interface MilestoneAddResult {
	milestone: Milestone;
	message: string;
}

export interface MilestoneRenameResult {
	milestone: Milestone;
	previousTitle: string;
	updatedTaskIds: string[];
	changed: boolean;
	message: string;
}

export interface MilestoneRemoveResult {
	milestone: Milestone;
	taskHandling: "clear" | "keep" | "reassign";
	reassignedTo?: Milestone;
	updatedTaskIds: string[];
	message: string;
}

export interface MilestoneLifecycleResult {
	milestone: Milestone;
	message: string;
}

function formatTaskIdList(taskIds: string[], limit = 20): string {
	if (taskIds.length === 0) return "";
	const shown = taskIds.slice(0, limit);
	const suffix = taskIds.length > limit ? ` (and ${taskIds.length - limit} more)` : "";
	return `${shown.join(", ")}${suffix}`;
}

function formatRollbackSuffix(details: string[]): string {
	return details.length > 0 ? ` (${details.join("; ")})` : "";
}

function resolveRequestedMilestoneDueDate(
	dueDate: string | null | undefined,
	currentDueDate?: string,
): string | undefined {
	if (dueDate === undefined) return currentDueDate;
	if (dueDate === null) return undefined;
	return normalizeDueDate(dueDate, "Due date");
}

export class MilestoneHandlers {
	constructor(private readonly core: Core) {}

	private async listLocalTasks(): Promise<Task[]> {
		return await this.core.filesystem.listTasks();
	}

	private async listFileMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listMilestones();
	}

	private async listArchivedMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listArchivedMilestones();
	}

	/**
	 * Write back what the tasks stored before. This replaces the whole task instead of editing it, because an edit
	 * stores milestone IDs only, and an old task can store a title.
	 */
	private async rollbackTaskMilestones(previousMilestones: Map<string, string | undefined>): Promise<string[]> {
		const failedTaskIds: string[] = [];
		for (const [taskId, milestone] of previousMilestones.entries()) {
			try {
				const task = await this.core.filesystem.loadTask(taskId);
				if (!task) throw new Error(`Task not found: ${taskId}`);
				await this.core.updateTask({ ...task, milestone }, false);
			} catch {
				failedTaskIds.push(taskId);
			}
		}
		return failedTaskIds.sort((a, b) => a.localeCompare(b));
	}

	private async updateMatchingTasks(
		matches: Task[],
		nextMilestone: string | null,
	): Promise<{
		updatedTaskIds: string[];
		updatedTaskFilePaths: Set<string>;
		previousMilestones: Map<string, string | undefined>;
	}> {
		const previousMilestones = new Map<string, string | undefined>();
		const updatedTaskFilePaths = new Set<string>();
		const updatedTaskIds: string[] = [];

		for (const task of matches) {
			previousMilestones.set(task.id, task.milestone);
			const updatedTask = await this.core.editTask(task.id, { milestone: nextMilestone }, false);
			const taskFilePath = updatedTask.filePath ?? task.filePath;
			if (taskFilePath) {
				updatedTaskFilePaths.add(taskFilePath);
			}
			updatedTaskIds.push(task.id);
		}

		updatedTaskIds.sort((a, b) => a.localeCompare(b));
		return { updatedTaskIds, updatedTaskFilePaths, previousMilestones };
	}

	private async rollbackRenamedMilestone(
		sourceMilestone: Milestone,
		previousMilestones: Map<string, string | undefined>,
	): Promise<string> {
		const rollbackTaskFailures = await this.rollbackTaskMilestones(previousMilestones);
		const rollbackRenameResult = await this.core.renameMilestone(
			sourceMilestone.id,
			sourceMilestone.title,
			false,
			sourceMilestone.dueDate ?? null,
		);
		const details: string[] = [];
		if (!rollbackRenameResult.success) {
			details.push("failed to rollback milestone file rename");
		}
		if (rollbackTaskFailures.length > 0) {
			details.push(`failed to rollback task milestones for: ${rollbackTaskFailures.join(", ")}`);
		}
		return formatRollbackSuffix(details);
	}

	private async commitMilestoneMutation(
		commitMessage: string,
		options: {
			sourcePath?: string;
			targetPath?: string;
			taskFilePaths?: Iterable<string>;
		},
	): Promise<void> {
		if (!(await this.core.shouldAutoCommit())) {
			return;
		}

		let repoRoot: string | null = null;
		const commitPaths: string[] = [];
		if (options.sourcePath && options.targetPath) {
			repoRoot = await this.core.git.stageFileMove(options.sourcePath, options.targetPath);
			commitPaths.push(options.sourcePath, options.targetPath);
		}
		for (const filePath of options.taskFilePaths ?? []) {
			await this.core.git.addFile(filePath);
			commitPaths.push(filePath);
		}
		try {
			await this.core.git.commitFiles(commitMessage, commitPaths, repoRoot);
		} catch (error) {
			await this.core.git.resetPaths(commitPaths, repoRoot);
			throw error;
		}
	}

	async addMilestone(args: MilestoneAddArgs): Promise<MilestoneAddResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}
		let dueDate: string | undefined;
		try {
			dueDate = normalizeDueDate(args.dueDate, "Due date");
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}

		const existing = await this.listFileMilestones();
		const duplicate = findMilestoneAliasConflict(name, existing);
		if (duplicate) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${name}" matches existing milestone "${duplicate.title}" (${duplicate.id}).`,
				"VALIDATION_ERROR",
				"alias-conflict",
			);
		}

		await this.core.ensureConfigLoaded();

		const milestone = await this.core.filesystem.createMilestone(name, args.description, dueDate);
		const milestonePath = await this.core.filesystem.getMilestoneFilePath(milestone.id);
		await this.commitMilestoneMutation(`backlog: Add milestone ${milestone.id}`, {
			taskFilePaths: milestonePath ? [milestonePath] : [],
		});

		const dueLine = milestone.dueDate ? `\nDue: ${formatUtcDateForDisplay(milestone.dueDate)}` : "";
		return {
			milestone,
			message: `Created milestone "${milestone.title}" (${milestone.id}).${dueLine}`,
		};
	}

	async renameMilestone(args: MilestoneRenameArgs): Promise<MilestoneRenameResult> {
		const fromName = normalizeMilestoneName(args.from);
		const toName = normalizeMilestoneName(args.to);
		if (!fromName || !toName) {
			throw new MilestoneOperationError("Both 'from' and 'to' milestone names are required.", "VALIDATION_ERROR");
		}

		const [fileMilestones, archivedMilestones] = await Promise.all([
			this.listFileMilestones(),
			this.listArchivedMilestones(),
		]);
		const sourceMilestone = findActiveMilestoneByAlias(fromName, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${fromName}"`, "NOT_FOUND");
		}

		let requestedDueDate: string | undefined;
		try {
			requestedDueDate = resolveRequestedMilestoneDueDate(args.dueDate, sourceMilestone.dueDate);
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}

		const titleChanged = toName !== sourceMilestone.title.trim();
		const dueDateChanged = requestedDueDate !== sourceMilestone.dueDate;
		if (!titleChanged && !dueDateChanged) {
			return {
				milestone: sourceMilestone,
				previousTitle: sourceMilestone.title,
				updatedTaskIds: [],
				changed: false,
				message: `Milestone "${sourceMilestone.title}" (${sourceMilestone.id}) is already named "${sourceMilestone.title}". No changes made.`,
			};
		}

		const aliasConflict = findMilestoneAliasConflict(toName, fileMilestones, sourceMilestone.id);
		if (aliasConflict) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${toName}" matches existing milestone "${aliasConflict.title}" (${aliasConflict.id}).`,
				"VALIDATION_ERROR",
				"alias-conflict",
			);
		}

		const shouldUpdateTasks = titleChanged && (args.updateTasks ?? true);
		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);
		const matchKeys = shouldUpdateTasks
			? buildTaskMatchKeysForMilestone(fromName, sourceMilestone, !hasTitleCollision)
			: new Set<string>();
		const tasks = shouldUpdateTasks ? await this.listLocalTasks() : [];
		const matches = shouldUpdateTasks ? tasks.filter((task) => matchKeys.has(milestoneKey(task.milestone ?? ""))) : [];

		const renameResult = await this.core.renameMilestone(sourceMilestone.id, toName, false, args.dueDate);
		if (!renameResult.success || !renameResult.milestone) {
			throw new MilestoneOperationError(`Failed to rename milestone "${sourceMilestone.title}".`, "INTERNAL_ERROR");
		}

		const renamedMilestone = renameResult.milestone;
		let updatedTaskIds: string[] = [];
		let updatedTaskFilePaths = new Set<string>();
		let previousMilestones = new Map<string, string | undefined>();

		if (shouldUpdateTasks) {
			try {
				const updateResult = await this.updateMatchingTasks(matches, sourceMilestone.id);
				updatedTaskIds = updateResult.updatedTaskIds;
				updatedTaskFilePaths = updateResult.updatedTaskFilePaths;
				previousMilestones = updateResult.previousMilestones;
			} catch {
				const detailSuffix = await this.rollbackRenamedMilestone(sourceMilestone, previousMilestones);
				throw new MilestoneOperationError(
					`Failed to update task milestones after renaming "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}

		try {
			const commitAction = titleChanged ? "Rename" : "Update";
			await this.commitMilestoneMutation(`backlog: ${commitAction} milestone ${sourceMilestone.id}`, {
				sourcePath: renameResult.sourcePath,
				targetPath: renameResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const detailSuffix = await this.rollbackRenamedMilestone(sourceMilestone, previousMilestones);
			throw new MilestoneOperationError(
				`Failed while finalizing milestone rename "${sourceMilestone.title}"${detailSuffix}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [];
		if (titleChanged) {
			summaryLines.push(
				`Renamed milestone "${sourceMilestone.title}" (${sourceMilestone.id}) → "${renamedMilestone.title}" (${renamedMilestone.id}).`,
			);
		}
		if (dueDateChanged) {
			summaryLines.push(
				renamedMilestone.dueDate
					? `Due: ${formatUtcDateForDisplay(renamedMilestone.dueDate)}`
					: "Cleared milestone due date.",
			);
		}
		if (shouldUpdateTasks) {
			summaryLines.push(
				`Updated ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else if (titleChanged) {
			summaryLines.push("Skipped updating tasks (updateTasks=false).");
		}
		if (renameResult.sourcePath && renameResult.targetPath && renameResult.sourcePath !== renameResult.targetPath) {
			summaryLines.push(`Renamed milestone file: ${renameResult.sourcePath} -> ${renameResult.targetPath}`);
		}

		return {
			milestone: renamedMilestone,
			previousTitle: sourceMilestone.title,
			updatedTaskIds,
			changed: true,
			message: summaryLines.join("\n"),
		};
	}

	async removeMilestone(args: MilestoneRemoveArgs): Promise<MilestoneRemoveResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const [fileMilestones, archivedMilestones] = await Promise.all([
			this.listFileMilestones(),
			this.listArchivedMilestones(),
		]);
		const sourceMilestone = findActiveMilestoneByAlias(name, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}

		const taskHandling = args.taskHandling ?? "clear";
		const reassignTo = normalizeMilestoneName(args.reassignTo ?? "");
		const targetMilestone =
			taskHandling === "reassign" ? findActiveMilestoneByAlias(reassignTo, fileMilestones) : undefined;

		if (taskHandling === "reassign") {
			if (!reassignTo) {
				throw new MilestoneOperationError("reassignTo is required when taskHandling is reassign.", "VALIDATION_ERROR");
			}
			if (!targetMilestone) {
				throw new MilestoneOperationError(`Target milestone not found: "${reassignTo}"`, "VALIDATION_ERROR");
			}
			if (milestoneKey(targetMilestone.id) === milestoneKey(sourceMilestone.id)) {
				throw new MilestoneOperationError(
					"reassignTo must be different from the removed milestone.",
					"VALIDATION_ERROR",
				);
			}
		}

		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);
		const removeKeys = buildTaskMatchKeysForMilestone(name, sourceMilestone, !hasTitleCollision);
		const tasks = taskHandling !== "keep" ? await this.listLocalTasks() : [];
		const matches =
			taskHandling !== "keep" ? tasks.filter((task) => removeKeys.has(milestoneKey(task.milestone ?? ""))) : [];

		let updatedTaskIds: string[] = [];
		let updatedTaskFilePaths = new Set<string>();
		let previousMilestones = new Map<string, string | undefined>();
		if (taskHandling !== "keep") {
			try {
				const updateResult = await this.updateMatchingTasks(
					matches,
					taskHandling === "reassign" ? (targetMilestone?.id ?? "") : null,
				);
				updatedTaskIds = updateResult.updatedTaskIds;
				updatedTaskFilePaths = updateResult.updatedTaskFilePaths;
				previousMilestones = updateResult.previousMilestones;
			} catch {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				const detailSuffix =
					rollbackFailures.length > 0 ? ` (failed rollback for: ${rollbackFailures.join(", ")})` : "";
				throw new MilestoneOperationError(
					`Failed while updating tasks for milestone removal "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}

		const archiveResult = await this.core.archiveMilestone(sourceMilestone.id, false);
		if (!archiveResult.success) {
			const rollbackFailures = taskHandling !== "keep" ? await this.rollbackTaskMilestones(previousMilestones) : [];
			const detailSuffix = rollbackFailures.length > 0 ? ` (failed rollback for: ${rollbackFailures.join(", ")})` : "";
			throw new MilestoneOperationError(
				`Failed to archive milestone "${sourceMilestone.title}" before removal.${detailSuffix}`,
				"INTERNAL_ERROR",
			);
		}

		try {
			await this.commitMilestoneMutation(`backlog: Remove milestone ${sourceMilestone.id}`, {
				sourcePath: archiveResult.sourcePath,
				targetPath: archiveResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const rollbackDetails: string[] = [];
			if (archiveResult.sourcePath && archiveResult.targetPath) {
				try {
					await moveFile(archiveResult.targetPath, archiveResult.sourcePath);
				} catch {
					rollbackDetails.push("failed to rollback milestone archive");
				}
			}
			if (taskHandling !== "keep") {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				if (rollbackFailures.length > 0) {
					rollbackDetails.push(`failed rollback for: ${rollbackFailures.join(", ")}`);
				}
			}
			throw new MilestoneOperationError(
				`Failed while finalizing milestone removal "${sourceMilestone.title}"${formatRollbackSuffix(rollbackDetails)}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [`Removed milestone "${sourceMilestone.title}" (${sourceMilestone.id}).`];
		if (taskHandling === "keep") {
			summaryLines.push("Kept task milestone values unchanged (taskHandling=keep).");
		} else if (taskHandling === "reassign" && targetMilestone) {
			const targetSummary = `"${targetMilestone.title}" (${targetMilestone.id})`;
			summaryLines.push(
				`Reassigned ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"} to ${targetSummary}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else {
			summaryLines.push(
				`Cleared milestone for ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		}

		return {
			milestone: sourceMilestone,
			taskHandling,
			reassignedTo: targetMilestone,
			updatedTaskIds,
			message: summaryLines.join("\n"),
		};
	}

	async archiveMilestone(args: MilestoneArchiveArgs): Promise<MilestoneLifecycleResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.archiveMilestone(name);
		if (!result.success || !result.milestone) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}

		return {
			milestone: result.milestone,
			message: `Archived milestone "${result.milestone.title}" (${result.milestone.id}).`,
		};
	}

	async restoreMilestone(args: MilestoneRestoreArgs): Promise<MilestoneLifecycleResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.restoreMilestone(name);
		if (!result.success || !result.milestone) {
			if (result.conflict && result.milestone) {
				throw new MilestoneOperationError(
					`Milestone alias conflict: cannot restore "${result.milestone.title}" (${result.milestone.id}) because active milestone "${result.conflict.title}" (${result.conflict.id}) uses the same ID or title.`,
					"VALIDATION_ERROR",
					"alias-conflict",
				);
			}
			if (result.targetExists && result.milestone) {
				throw new MilestoneOperationError(
					`Cannot restore milestone "${result.milestone.title}" (${result.milestone.id}): active milestone file already exists.`,
					"VALIDATION_ERROR",
				);
			}
			throw new MilestoneOperationError(`Archived milestone not found: "${name}"`, "NOT_FOUND");
		}

		return {
			milestone: result.milestone,
			message: `Restored milestone "${result.milestone.title}" (${result.milestone.id}).`,
		};
	}

	async deleteMilestone(args: MilestoneDeleteArgs): Promise<MilestoneLifecycleResult & VacatedIdCleanupReport> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.deleteArchivedMilestone(name);
		if (!result.success || !result.milestone) {
			if (result.isActive && result.milestone) {
				throw new MilestoneOperationError(
					`Milestone "${result.milestone.title}" (${result.milestone.id}) is active; archive it before deleting.`,
					"VALIDATION_ERROR",
					"active-milestone",
				);
			}
			throw new MilestoneOperationError(`Archived milestone not found: "${name}"`, "NOT_FOUND");
		}

		const { milestone, cleanedRecordIds, notCleaned } = result;
		const deleted = `Deleted archived milestone "${milestone.title}" (${milestone.id}).`;
		const cleanup = formatVacatedIdCleanupMessage(milestone.id, result);
		return { milestone, cleanedRecordIds, notCleaned, message: cleanup ? `${deleted}\n${cleanup}` : deleted };
	}
}
