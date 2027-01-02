import { lstat, mkdir, mkdtemp, rename as moveFile, readFile, realpath, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { DEFAULT_DIRECTORIES, DEFAULT_INIT_CONFIG, DEFAULT_STATUSES, FALLBACK_STATUS } from "../constants/index.ts";
import {
	type DraftFileReference,
	DraftIdentityError,
	DraftParseError,
	FileSystem,
	isConfigValueError,
	isTaskLockError,
	ProjectFileError,
	type WorkingCopyTaskLists,
	type WorkingCopyTaskScan,
} from "../file-system/operations.ts";
import { workspaceRecordLocation } from "../file-system/workspace.ts";
import { BranchWatch } from "../git/branch-watch.ts";
import { type GitBranchTip, type GitIndexEntry, GitOperations, getBranchHistoryCutoff } from "../git/operations.ts";
import {
	captureRecordTips,
	onlySavesBetween,
	WorktreeChangedError,
	withRepositoryReads,
} from "../git/record-reader.ts";
import { backgroundRefresh, REMOTE_INTERVAL_MS as REMOTE_REF_REFRESH_INTERVAL_MS } from "../git/refresh.ts";
import { FrontmatterReferenceError, patchFrontmatter } from "../markdown/frontmatter.ts";
import { parseTask } from "../markdown/parser.ts";
import { serializeDecision } from "../markdown/serializer.ts";
import {
	assertSectionInputHasNoMarkerLines,
	assertValidChecklistMarks,
	DECISION_SECTION_KEYS,
} from "../markdown/structured-sections.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import {
	isTaskMarkdownCheckboxField,
	type TaskMarkdownCheckboxField,
	toggleMarkdownCheckbox,
} from "../markdown/task-list.ts";
import {
	type AcceptanceCriterion,
	type AssetSaveInput,
	type BacklogConfig,
	type ContentRecord,
	type ContentRecordKind,
	type Decision,
	type DecisionCreateInput,
	type DecisionDetail,
	type DecisionSupersedeResult,
	type DecisionSupersedeTarget,
	type DecisionUpdateInput,
	type Document,
	type DocumentAdoptInput,
	type DocumentCreateInput,
	type DocumentDetail,
	type DocumentSelectorKind,
	type DocumentUpdateInput,
	EntityType,
	isReadOnlyTask,
	type ManagedDocument,
	type Milestone,
	type SavedAsset,
	type SearchOptions,
	type SearchResult,
	type SearchResultType,
	type Task,
	type TaskCommentInput,
	type TaskCreateInput,
	type TaskListFilter,
	type TaskQuestion,
	type TaskRecordState,
	type TaskUpdateInput,
} from "../types/index.ts";
import { normalizeAcceptanceCriterionText, normalizeChecklistText } from "../utils/acceptance-criteria.ts";
import { normalizeAssignee } from "../utils/assignee.ts";
import { decisionIdKey, decisionIdsEqual, decisionNotFoundMessage, findDecisionById } from "../utils/decision-id.ts";
import { decisionMatchesAnswer, formatSourceQuestion, questionOwner } from "../utils/decision-source-question.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import {
	documentIdKey,
	documentKey,
	documentNotFoundMessage,
	findDocumentBySelector,
	isDocumentFileSelector,
	normalizeDocumentId,
} from "../utils/document-id.ts";
import { getDocumentSubPathFromRelativePath } from "../utils/document-path.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import {
	type ContentIdentityReport,
	type DraftIdentityFindings,
	detectContentIdentityIssues,
} from "../utils/duplicate-detection.ts";
import {
	type EditorScreen,
	openInEditor,
	releaseTerminalForEditor,
	startEditorWithoutTerminal,
} from "../utils/editor.ts";
import { isAmbiguousIdError, RecordRefusedError } from "../utils/entity-id.ts";
import { findBacklogRoot } from "../utils/find-backlog-root.ts";
import { normalizeStringList, parseDelimitedStringList } from "../utils/list-values.ts";
import { createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import {
	generateNextId as generateNextPrefixedId,
	generateNextSubtaskId,
	getPrefixForType,
	isDraftId,
	normalizeId,
} from "../utils/prefix-config.ts";
import { formatValidPriorityValues, resolvePriorityValue } from "../utils/priority-config.ts";
import {
	decisionReferenceKey,
	findProjectByLinkName,
	projectReference,
	splitProjectReference,
} from "../utils/record-reference.ts";
import { assertRevision, RecordChangedError } from "../utils/revision.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import {
	getCanonicalStatus as resolveCanonicalStatus,
	getValidStatuses as resolveValidStatuses,
} from "../utils/status.ts";
import {
	confirmWorkspaceCommand,
	executeStatusCallback,
	type StatusCallbackOptions,
} from "../utils/status-callback.ts";
import { buildDefinitionOfDoneItems, stringArraysEqual, validateDependencies } from "../utils/task-builders.ts";
import { commentInputError } from "../utils/task-comment.ts";
import {
	contentRecordEntryTail,
	documentationEntryNamesFile,
	formatDocumentationReferencesMessage,
	formatVacatedIdCleanupMessage,
	type LinkedContentRecord,
	type NotCleanedRecord,
	updateTaskOrDraftLinks,
	type VacatedIdCleanupReport,
	withoutContentRecordLinks,
} from "../utils/task-links.ts";
import {
	AmbiguousTaskIdError,
	canonicalTaskId,
	extractDraftIdFromFilename,
	findDuplicateDraftFilenameGroups,
	getTaskPath,
	LOCAL_TASK_LOOKUP_HINT,
	normalizeTaskId,
	normalizeTaskIdentity,
	taskIdsEqual,
	UnreadableTaskFileError,
} from "../utils/task-path.ts";
import { applyTaskFilters } from "../utils/task-search.ts";
import { sortByOrdinal } from "../utils/task-sorting.ts";
import { attachSubtaskSummaries, findDirectSubtasks } from "../utils/task-subtasks.ts";
import { formatValidTaskTypeValues, resolveTaskTypeValue } from "../utils/task-type-config.ts";
import { upsertTaskUpdatedDate } from "../utils/task-updated-date.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { formatUtcTimestamp, normalizeStoredTimestamp, parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import { moveWithoutReplacing } from "./archived-task-move.ts";
import { writeAssetToDirectory } from "./assets.ts";
import {
	ContentReader,
	type Library,
	type LibraryRead,
	type LibraryScope,
	libraryFolders,
	libraryScope,
} from "./content-reader.ts";
import { type ContentLoadOptions, ContentStore, type TaskCorpusSnapshot } from "./content-store.ts";
import { existingAdoptions, planDocumentAdoption } from "./document-adoption.ts";
import {
	applyDuplicateContentIdRepair,
	applyDuplicateTaskIdRepair,
	type ContentDuplicateRepairPlan,
	type ContentDuplicateRepairResult,
	combineDuplicateRepairPlans,
	type DuplicateRepairPlan,
	type DuplicateRepairResult,
	previewDuplicateContentIdRepair,
	previewDuplicateTaskIdRepair,
} from "./duplicate-task-repair.ts";
import { createLaneMilestoneResolver, laneKeyFromMilestone } from "./milestone-lanes.ts";
import {
	canonicalMilestoneId,
	deletedMilestoneRemover,
	milestoneKey,
	requireMilestoneId,
	UnknownMilestoneError,
} from "./milestone-lifecycle.ts";
import { attachMutationState, type DemotionFailureCause, type MutationStateKey } from "./mutation-state.ts";
import { computeRecordBacklinks } from "./record-backlinks.ts";
import { RecordIds } from "./record-ids.ts";
import {
	assertNoDecisionSupersessionCycle,
	buildDecisionLineage,
	normalizeValidatedDocumentAdoptInput,
	normalizeValidatedDocumentCreateInput,
	normalizeValidatedDocumentUpdateChanges,
	resolveDecisionCapabilities,
	resolveDocumentCapabilities,
	resolveNextDocumentLabels,
} from "./record-lifecycle.ts";
import { normalizeDecisionReferenceList } from "./record-links.ts";
import {
	calculateBlockOrdinals,
	calculateNewOrdinal,
	DEFAULT_ORDINAL_STEP,
	resolveOrdinalConflicts,
} from "./reorder.ts";
import { SearchIndex, SearchService, withSearchReadiness } from "./search-service.ts";
import { needsCompletionOverride, TaskCompletionConflict } from "./task-completion.ts";
import {
	advanceFieldTime,
	changesVisibleField,
	checkAssignment,
	preserveManualChanges,
	recordFieldChanges,
	sameField,
	stampFieldChanges,
	TaskAssignmentConflict,
	taskRevision,
} from "./task-fields.ts";
import { TaskIdentityIndex, type TaskIdentityRecord } from "./task-identity-index.ts";
import {
	BranchTaskLoader,
	type BranchTaskStateEntry,
	canBeCopyOf,
	getTaskLoadingMessage,
	taskFolders,
} from "./task-loader.ts";
import {
	applyUnmarkedTaskSectionRepair,
	previewUnmarkedTaskSectionRepair,
	type UnmarkedSectionRepairPlan,
	type UnmarkedSectionRepairResult,
} from "./unmarked-section-repair.ts";
import { isV1UpgradeComplete } from "./upgrade-v1.ts";
import { recordEnteredBoard, recordMovedToDrafts, statusBefore } from "./workflow-history.ts";

interface CreatedTaskWrite {
	filePath: string;
	createdContent: Buffer;
	previousIndexEntries?: GitIndexEntry[];
	generatedIndexEntries?: GitIndexEntry[];
}

interface CreatedTaskRollbackResult {
	indexRestored: boolean;
	workingPathRestored: boolean;
}

interface TaskScan {
	workingCopy: WorkingCopyTaskLists;
	beforeScan?: ActiveBranchSnapshot;
}

interface TaskCorpusLoadOptions {
	/** Keep the initial branch check paired with the local files it preceded. */
	scan?: TaskScan;
	forMutation?: boolean;
	verifyAssigneeFor?: string;
	verifyDependencies?: boolean;
	/** Read only the files on other branches that can be copies of this task. The result then misses the other tasks. */
	limitBranchesToTask?: string;
	progressCallback?: (msg: string) => void;
	abortSignal?: AbortSignal;
	includeArchived?: boolean;
	/** Set only by the ContentStore corpus loader, whose result becomes the shared cross-branch state. */
	publishSharedState?: boolean;
}

/** What {@link Core.loadTaskForEdit} read about the task of an edit. */
interface TaskForEdit {
	/** The version in this checkout, which the edit changes. */
	original: Task;
	/** The version that the edit is checked against. It is the one the user sees, with one exception: for an assignment,
	 * it also has the holder from a branch that the project settings hide. */
	visible: Task;
	/** Returns the saved task as the user sees it. It knows only the branches that the project settings show. */
	visibleIndex?: TaskIdentityIndex;
	/** Enough to validate the dependencies that the edit names, but it can miss tasks of other branches. */
	snapshot: TaskCorpusSnapshot;
}

interface TaskQueryOptions {
	filters?: TaskListFilter;
	query?: string;
	limit?: number;
	state?: TaskRecordState;
	includeCrossBranch?: boolean;
	refreshCrossBranch?: boolean;
}

interface TaskReadOptions {
	includeCrossBranch?: boolean;
	refreshCrossBranch?: boolean;
}

interface TaskSelectionOptions extends TaskReadOptions {
	verifyAssignee?: boolean;
}

export interface TaskSelection extends TaskScan {
	requestedId: string;
	task: Task;
	workingCopy: WorkingCopyTaskScan;
	verifyCheckout: () => Promise<void>;
}

interface ActiveBranchSnapshot {
	branchTips: readonly GitBranchTip[];
	currentBranch: string;
	fingerprint: string;
	stabilityFingerprint: string;
	settingsKey: string;
}

export type TuiTaskEditFailureReason =
	"not_found" | "read_only" | "editor_failed" | "unsaved" | "identity_conflict" | "unreadable" | "ambiguous";

export interface TuiTaskEditResult {
	changed: boolean;
	task?: Task;
	reason?: TuiTaskEditFailureReason;
	error?: string;
	recoveryPath?: string;
}

/**
 * The record a delete or move takes away. Deletion removes it from every task and
 * draft that names it: a task or draft from their dependencies and references, a milestone from
 * their milestone, a document or decision (`content`) from their documentation, decisions and
 * references, and a decision also from the `superseded_by` of other decisions. The task and draft
 * variants carry the record's file, because the operation locks the record itself. For a move,
 * matching links follow the new ID allocated under the lock.
 */
type VacatedRecord =
	| { kind: "task"; task: Pick<Task, "id" | "filePath"> }
	| { kind: "draft"; draft: DraftFileReference }
	| { kind: "milestone"; milestone: Milestone }
	/** `inRecordProject` is false while a delete cleans the other projects of the workspace. */
	| { kind: "content"; record: LinkedContentRecord; inRecordProject: boolean };

function vacatedRecordId(vacated: VacatedRecord): string {
	switch (vacated.kind) {
		case "task":
			return vacated.task.id;
		case "draft":
			return vacated.draft.canonicalId;
		case "milestone":
			return vacated.milestone.id;
		case "content":
			return vacated.record.id;
	}
}

/**
 * Records that name the vacated ID, by corpus. The new ID for a move is only known after locking. `drafts`
 * holds active and archived drafts. A draft carries the ID its file name gives it, which is the
 * identity its lock and its save use. `decisions` holds the active and archived decisions that named
 * a deleted decision as their replacement, without that link. `notCleaned` names the records that
 * also name the vacated record but stay as they are, because the cleanup cannot tell which record
 * they are.
 */
type VacatedIdCleanup = {
	updateLinks: (record: Task, newId?: string) => Task | null;
	active: Task[];
	archived: Task[];
	drafts: Array<Task & { filePath: string }>;
	decisions: Decision[];
	notCleaned: NotCleanedRecord[];
};

function vacatedIdCleanupTasks(cleanup: VacatedIdCleanup): Task[] {
	return [...cleanup.active, ...cleanup.archived];
}

function vacatedIdCleanupTargets(cleanup: VacatedIdCleanup): Task[] {
	return [...vacatedIdCleanupTasks(cleanup), ...cleanup.drafts];
}

/** How many times a vacating operation re-takes its locks before giving up on a stable set. */
const VACATED_ID_CLEANUP_LOCK_ATTEMPTS = 5;

/**
 * Tag a failure that happened after the record had already been moved, so callers report the state
 * the project is actually in instead of an error that reads as "nothing happened" and invites a
 * retry of a mutation that already ran.
 */
function markRecordAlreadyMoved(
	error: unknown,
	state: MutationStateKey,
	demotionFailureCause?: DemotionFailureCause,
): Error {
	return attachMutationState(error, state, "moved", demotionFailureCause);
}

/**
 * The step a delete was at when it failed after its file was removed. The step names the error:
 * a failed commit is a `ChangeNotCommittedError`, any other step a `DeletionAppliedError`.
 */
type DeletionFailureStep =
	| "finishing the deletion"
	| "committing the change"
	| "releasing deletion locks"
	| "removing references in other workspace projects";

/** Until the file is removed, only the saved links have changed. After removal, also
 * tell the caller the deletion took effect, so it does not offer a second delete. */
function deletionError(
	record: string,
	step: DeletionFailureStep | undefined,
	error: unknown,
	report: VacatedIdCleanupReport,
): unknown {
	const { cleanedRecordIds } = report;
	if (!step && !cleanedRecordIds.length) return error;
	const reason = error instanceof Error ? error.message : String(error);
	const detail = cleanedRecordIds.length
		? `${reason}\nRecords already changed: ${cleanedRecordIds.join(", ")}`
		: reason;
	if (!step) return new Error(detail, { cause: error });
	const applied =
		step === "committing the change"
			? new ChangeNotCommittedError(`${record} was deleted`, detail)
			: new DeletionAppliedError(`${record} was deleted, but ${step} failed: ${detail}`);
	return markRecordAlreadyMoved(applied, "deleteState");
}

/** A record of another workspace project that a cleanup left as it is, named with its project in front. */
function notCleanedInProject(record: NotCleanedRecord, project: string): NotCleanedRecord {
	return record.reason === "several-files-claim-id"
		? { ...record, id: projectReference(project, record.id) }
		: { ...record, fileName: projectReference(project, record.fileName) };
}

/**
 * Outcome of {@link Core.deleteTask}. The cleanup report names the records, tasks and drafts alike,
 * that lost a stored reference to the deleted ID and those that keep it, so every surface can report
 * the change instead of making it silently.
 */
export interface TaskDeletionResult extends VacatedIdCleanupReport {
	success: boolean;
}

/**
 * Outcome of {@link Core.deleteDraft}, with the same cleanup report as task delete. A deleted draft
 * also carries `id`, the ID its file name gave it, which the CLI and the terminal UI print instead of
 * the spelling the draft was asked for by. The server returns only the report, and the browser names
 * the draft it showed.
 */
export type DraftDeletionResult = VacatedIdCleanupReport & ({ success: true; id: string } | { success: false });

/**
 * Outcome of {@link Core.deleteArchivedMilestone}. `isActive` says the milestone was found but not
 * archived. The cleanup report names the tasks and drafts that lost the milestone and those that keep it.
 */
export interface MilestoneDeletionResult extends VacatedIdCleanupReport {
	success: boolean;
	milestone?: Milestone;
	isActive?: boolean;
}

/** What {@link Core.archiveTerminalStatusTasks} archived, skipped and could not archive. */
export interface CleanupResult {
	archivedTaskIds: string[];
	skipped: Array<{ taskId: string; reason: string }>;
	failures: Array<{ taskId: string; reason: string }>;
}

export function formatCleanupTaskCount(count: number): string {
	return `${count} ${count === 1 ? "task" : "tasks"}`;
}

/**
 * The lines both `backlog cleanup` and the browser's cleanup show for a cleanup result. They say the tasks move to
 * Completed, where people find them (the Completed tab, `backlog task list --completed`). "Archived" names the
 * Archived tab, which holds unfinished work taken off the board, so cleanup's words never say archive.
 */
export function formatCleanupResult(
	result: CleanupResult,
	selectedCount: number,
): { skipped: string[]; failed: string[]; summary: string } {
	const movedCount = result.archivedTaskIds.length;
	return {
		skipped: result.skipped.map(({ taskId, reason }) => `Skipped task ${taskId}: ${reason}`),
		failed: result.failures.map(({ taskId, reason }) => `Failed to move task ${taskId} to Completed: ${reason}`),
		summary: `Successfully moved ${movedCount} of ${formatCleanupTaskCount(selectedCount)} to Completed.`,
	};
}

/** The saved task or draft and any records whose links followed it to a new ID. */
export interface TaskEditResult extends VacatedIdCleanupReport {
	task: Task;
}

function formatAvailableIndexHint(items: AcceptanceCriterion[], emptyMessage: string): string {
	if (items.length === 0) {
		return emptyMessage;
	}
	const indexes = items.map((item) => item.index).sort((a, b) => a - b);
	const first = indexes[0] ?? 1;
	const last = indexes[indexes.length - 1] ?? first;
	const range = first === last ? `#${first}` : `#${first}-#${last}`;
	return `Available indexes: ${range}.`;
}

/** An age limit can hide an existing holder or a path back to a record.
 * Verify all retained local work without enabling remote operations. */
function verificationConfig(config: BacklogConfig | null): BacklogConfig | null {
	if (!config) return null;
	return {
		...config,
		activeBranchDays: 0,
		checkActiveBranches: true,
		remoteOperations: config.checkActiveBranches !== false && config.remoteOperations !== false,
	};
}

function editsTaskLinks(input: TaskUpdateInput): boolean {
	return Boolean(
		input.dependencies !== undefined ||
			input.addDependencies?.length ||
			input.removeDependencies?.length ||
			input.references !== undefined ||
			input.addReferences?.length ||
			input.removeReferences?.length,
	);
}

/** True when the edit names a dependency that the task does not have yet, because only a new one can close a cycle.
 * The browser and the terminal editor send the whole list, so an edit that removes one entry still names the others.
 * An ID in another spelling counts as new. */
function addsDependencies(input: TaskUpdateInput, storedDependencies: string[]): boolean {
	const requested = [...(input.dependencies ?? []), ...(input.addDependencies ?? [])];
	return requested.some((id) => !storedDependencies.includes(id));
}

// Incremental operations use the visible list. Only an actual change
// should copy those labels into this checkout or advance its timestamp.
function withLabelEdits(input: TaskUpdateInput, visible: Task): TaskUpdateInput {
	if (!input.addLabels?.length && !input.removeLabels?.length) return input;
	const labels = input.labels === undefined ? [...visible.labels] : (normalizeStringList(input.labels) ?? []);
	const seen = new Set(labels.map((label) => label.toLowerCase()));
	for (const label of normalizeStringList(input.addLabels) ?? []) {
		if (!seen.has(label.toLowerCase())) labels.push(label);
		seen.add(label.toLowerCase());
	}
	const removed = new Set(normalizeStringList(input.removeLabels)?.map((label) => label.toLowerCase()));
	const next = labels.filter((label) => !removed.has(label.toLowerCase()));
	return {
		...input,
		addLabels: undefined,
		removeLabels: undefined,
		labels: input.labels === undefined && stringArraysEqual(next, visible.labels) ? undefined : next,
	};
}

/**
 * The edit rule shared by the list fields: `replace` sets the whole list, then `add` appends the
 * entries that are not listed yet (listed entries keep their place), then `remove` drops exact matches.
 * The replace, add and remove values are trimmed, and blank or repeated values among them are dropped;
 * the current entries are kept as stored.
 */
function editStringList(current: string[], edit: { replace?: string[]; add?: string[]; remove?: string[] }): string[] {
	const next = edit.replace === undefined ? [...current] : (normalizeStringList(edit.replace) ?? []);
	for (const entry of normalizeStringList(edit.add) ?? []) {
		if (!next.includes(entry)) next.push(entry);
	}
	const removals = new Set(normalizeStringList(edit.remove));
	return next.filter((entry) => !removals.has(entry));
}

/**
 * Dependencies are validated against this project's working copy on both the create and the edit
 * path. Each project keeps its own task IDs, so a task in another workspace project is never found.
 */
function formatMissingDependenciesError(invalid: string[]): Error {
	return new Error(
		`Dependencies not found in this project: ${invalid.join(", ")}. A task can only depend on tasks in its own project. ${LOCAL_TASK_LOOKUP_HINT}`,
	);
}

/**
 * A board move rewrites the task file, so a task that belongs to another branch can only be moved
 * from that branch. Returns the reason to report, or null when the task is local and writable.
 */
function crossBranchMoveReason(task: Task, verb: "reordered" | "moved"): string | null {
	if (!task.branch) return null;
	return `Task ${task.id} exists in branch "${task.branch}" and cannot be ${verb} from the current branch. Switch to that branch to modify it.`;
}

/**
 * Normalize the milestone a board move targets. A named lane stores its trimmed name, while the
 * board's no-milestone lane arrives as null or a blank string and clears the field.
 */
function normalizeTargetMilestone(targetMilestone: string | null | undefined): string | undefined {
	if (typeof targetMilestone !== "string") return undefined;
	const trimmed = targetMilestone.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

/** Takes the milestone of a moved task and returns the one it has after the move. */
type MilestoneAfterDrop = (milestone: string | undefined) => string | undefined;

/**
 * Structured-section input that contains its own sentinel marker as a whole
 * line is rejected before any write: wrapping it would nest markers and hide
 * the stored content from every reader (GitHub issue #932).
 */
function assertSectionInputsSafe(input: {
	description?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	finalSummary?: string;
	appendImplementationPlan?: string[];
	appendImplementationNotes?: string[];
	appendFinalSummary?: string[];
}): void {
	assertSectionInputHasNoMarkerLines(input.description, "description");
	assertSectionInputHasNoMarkerLines(input.implementationPlan, "implementationPlan");
	assertSectionInputHasNoMarkerLines(input.implementationNotes, "implementationNotes");
	assertSectionInputHasNoMarkerLines(input.finalSummary, "finalSummary");
	for (const value of input.appendImplementationPlan ?? []) {
		assertSectionInputHasNoMarkerLines(value, "implementationPlan");
	}
	for (const value of input.appendImplementationNotes ?? []) {
		assertSectionInputHasNoMarkerLines(value, "implementationNotes");
	}
	for (const value of input.appendFinalSummary ?? []) {
		assertSectionInputHasNoMarkerLines(value, "finalSummary");
	}
}

/**
 * Core refused an operation because of the state the record is in: a task, a document or a
 * decision. The message is the answer for the caller, so every interface reports it as it is.
 */
export { RecordRefusedError };

export class DocumentNotFoundError extends Error {}

export class DecisionNotFoundError extends Error {}

/** Shared field and marker validation for decision creation and partial updates. */
function assertDecisionInput(input: DecisionCreateInput | DecisionUpdateInput, operation: "create" | "update"): void {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new RecordRefusedError(`Decision ${operation} must be a JSON object.`);
	}
	const allowed = new Set<string>([
		"title",
		"status",
		...DECISION_SECTION_KEYS,
		...(operation === "update" ? ["supersededBy", "expectedRevision"] : []),
	]);
	for (const [key, value] of Object.entries(input)) {
		if (!allowed.has(key) || (value !== undefined && typeof value !== "string")) {
			throw new RecordRefusedError(`Invalid decision field: ${key}. Expected text for ${[...allowed].join(", ")}.`);
		}
	}
	if ((operation === "create" && input.title === undefined) || (input.title !== undefined && !input.title.trim()))
		throw new RecordRefusedError("Decision title cannot be empty.");
	for (const key of DECISION_SECTION_KEYS) {
		try {
			assertSectionInputHasNoMarkerLines(input[key], key);
		} catch (error) {
			throw new RecordRefusedError((error as Error).message);
		}
	}
}

function refuseBrokenFrontmatterReference(error: unknown): never {
	if (error instanceof FrontmatterReferenceError) {
		throw new RecordRefusedError(error.message, { cause: error });
	}
	throw error;
}

/**
 * A change targeted a task that exists only in the archive, where tasks are read-only. Restoring
 * the task is the way to change it, so the message names the command.
 */
export class TaskArchivedError extends RecordRefusedError {
	constructor(taskId: string) {
		super(
			`Task ${taskId} is archived. Archived tasks are read-only. Restore it to the board first: backlog task restore ${taskId}`,
		);
		this.name = "TaskArchivedError";
	}
}

/** A lifecycle operation targeted a task that exists only on another branch; it is read-only here. */
export class TaskOnOtherBranchError extends RecordRefusedError {
	constructor(taskId: string, branch: string | undefined) {
		const where = branch ? `on branch "${branch}"` : "on another branch";
		super(`Task ${taskId} exists only ${where} and is read-only here. Switch to that branch to change it.`);
		this.name = "TaskOnOtherBranchError";
	}
}

/** Archive or restore found a file with the task file's name already in the destination. Nothing was changed. */
export class TaskFileExistsError extends RecordRefusedError {
	constructor(taskId: string, operation: "archive" | "completed" | "restore", fileName: string) {
		super(
			operation === "archive"
				? `Task ${taskId} cannot be archived: the archive already has a file named ${fileName}.`
				: operation === "completed"
					? `Task ${taskId} cannot be archived: backlog/completed already has a file named ${fileName}.`
					: `Task ${taskId} cannot be restored: the board already has a file named ${fileName}.`,
		);
		this.name = "TaskFileExistsError";
	}
}

/** Deleting finished project history requires an explicit --force, including during an upgrade. */
export class CompletedTaskDeleteProtectedError extends RecordRefusedError {
	constructor(taskId: string, location = "backlog/completed/") {
		super(
			`Task ${taskId} is a completed record in ${location}. Pass --force to permanently delete completed project history.`,
		);
		this.name = "CompletedTaskDeleteProtectedError";
	}
}

/** Delete or restore targeted a task that is on the board; both act on archived tasks only. */
export class TaskNotArchivedError extends RecordRefusedError {
	constructor(taskId: string, operation: "delete" | "restore") {
		super(
			operation === "delete"
				? `Task ${taskId} is not archived. A task must be archived before it can be deleted.`
				: `Task ${taskId} is not archived. It is already on the board.`,
		);
		this.name = "TaskNotArchivedError";
	}
}

/**
 * The words of each content record kind. Every message, commit subject and report of archive,
 * restore and delete is built from these, so documents and decisions say the same things in their
 * own nouns. A new kind is one more entry here.
 * - `singular`, `plural`, `sentenceStart`: the noun, as in "Archived document doc-1", "Archived
 *   documents are read-only" and "Document doc-1 was archived".
 * - `cliCommand`: the command group that changes the kind, named in the read-only message.
 * - `folderName`: the folder a record of the kind is in when it is not archived.
 * - `notFound`: the answer when no record of the kind claims an ID.
 */
export const CONTENT_RECORD_WORDS = {
	document: {
		singular: "document",
		plural: "documents",
		sentenceStart: "Document",
		cliCommand: "backlog doc",
		folderName: "docs folder",
		notFound: documentNotFoundMessage,
	},
	decision: {
		singular: "decision",
		plural: "decisions",
		sentenceStart: "Decision",
		cliCommand: "backlog decision",
		folderName: "decisions folder",
		notFound: decisionNotFoundMessage,
	},
} as const satisfies Record<ContentRecordKind, unknown>;

/** The words of each operation: the start of its commit subject, what was done, and how it is reported. */
const CONTENT_RECORD_OPERATION_WORDS = {
	archive: { commitVerb: "Archive", done: "archived", reported: "Archived" },
	restore: { commitVerb: "Restore", done: "restored", reported: "Restored" },
	delete: { commitVerb: "Delete", done: "deleted", reported: "Deleted" },
} as const;

type ContentRecordOperation = keyof typeof CONTENT_RECORD_OPERATION_WORDS;

/**
 * A change targeted a document or decision that is in the archive, where it is read-only: an
 * update, or archiving it a second time. Restoring it is the way to change it, so the message names
 * the command.
 */
export class ContentRecordArchivedError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string) {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			`${words.sentenceStart} ${id} is archived. Archived ${words.plural} are read-only. Restore it first: ${words.cliCommand} restore ${id}`,
		);
		this.name = "ContentRecordArchivedError";
	}
}

/** Restore or delete targeted a document or decision that is not archived; both act on archived ones only. */
export class ContentRecordNotArchivedError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string, operation: "restore" | "delete") {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			operation === "delete"
				? `${words.sentenceStart} ${id} is not archived. A ${words.singular} must be archived before it can be deleted.`
				: `${words.sentenceStart} ${id} is not archived, so there is nothing to restore.`,
		);
		this.name = "ContentRecordNotArchivedError";
	}
}

/**
 * Archive or restore found a file already at the path the record's file would move to. Neither file
 * was moved or changed. `takenPath` is written from the project root.
 */
export class ContentRecordFileExistsError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string, operation: "archive" | "restore", takenPath: string) {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			operation === "archive"
				? `${words.sentenceStart} ${id} cannot be archived: the archive already has a file at ${takenPath}.`
				: `${words.sentenceStart} ${id} cannot be restored: the ${words.folderName} already has a file at ${takenPath}.`,
		);
		this.name = "ContentRecordFileExistsError";
	}
}

/** The line every view of an archived document shows above the document, on every interface. */
export const ARCHIVED_DOCUMENT_NOTICE = "This document is archived and read-only.";

/**
 * Outcome of archiving or restoring a document or decision. `listedAsDocumentationBy` holds the IDs
 * of the tasks and drafts whose `documentation` list names the path the file left. Core changes none
 * of them, because the record keeps its ID, so every interface reports them and a person can update
 * them.
 */
export interface ContentRecordChangeResult {
	id: string;
	listedAsDocumentationBy: string[];
}

/**
 * Outcome of deleting a document or decision. The cleanup report names the records, in this project
 * and in the other workspace projects, that lost their link to it and those that keep one.
 */
export interface ContentRecordDeletionResult extends VacatedIdCleanupReport {
	id: string;
}

/**
 * What every interface reports after archive or restore of a document or decision, one line each:
 * the confirmation, then the tasks and drafts that still name the path the file left, when there are
 * any.
 */
export function describeContentRecordChange(
	kind: ContentRecordKind,
	operation: "archive" | "restore",
	result: ContentRecordChangeResult,
): string[] {
	const confirmation = `${CONTENT_RECORD_OPERATION_WORDS[operation].reported} ${CONTENT_RECORD_WORDS[kind].singular} ${result.id}`;
	const references = formatDocumentationReferencesMessage(result.listedAsDocumentationBy);
	return references ? [confirmation, references] : [confirmation];
}

/**
 * What every interface reports after deleting a document or decision, one line each: the
 * confirmation, then the records that lost their link to it and those that keep one, when there are
 * any.
 */
export function describeContentRecordDeletion(kind: ContentRecordKind, result: ContentRecordDeletionResult): string[] {
	const confirmation = `${CONTENT_RECORD_OPERATION_WORDS.delete.reported} ${CONTENT_RECORD_WORDS[kind].singular} ${result.id}`;
	const cleanup = formatVacatedIdCleanupMessage(result.id, result);
	return cleanup ? [confirmation, ...cleanup.split("\n")] : [confirmation];
}

/**
 * What the shared archive, restore and delete need from one content record kind, besides its words
 * (`CONTENT_RECORD_WORDS`) and its storage (`FileSystem.contentRecordStorage`): how an ID is
 * resolved, and how a running server's lists and search follow a record that left or reached its
 * folder. `Core.contentRecords` builds one per kind.
 */
interface ContentRecordOperations<R extends ContentRecord> {
	/** The record an ID names, in its folder or in the archive (`archived` set). Null when none claims it. */
	find(id: string): Promise<R | null>;
	/** The record's file left its folder for the archive. */
	leftFolder(record: R): void;
	/** The record's file reached its folder from the archive. */
	reachedFolder(record: R): void;
}

/** A copy of a record without the `archived` flag, as a record that is listed from its folder is. */
function withoutArchivedFlag<R extends ContentRecord>(record: R): R {
	const copy = { ...record };
	delete copy.archived;
	return copy;
}

/**
 * A change is on disk and only its commit failed. The message says both, so nobody runs the change
 * again: "Task TASK-1 was archived, but committing the change failed: <reason>". The archive,
 * restore and delete operations of tasks, documents and decisions throw this one error for that
 * case, and every interface reports the message as it is.
 *
 * `change` is the part before the comma, for example `Task TASK-1 was archived`. Where the browser
 * calls the operation, core tags the error with `markRecordAlreadyMoved` as well, so that the page
 * refreshes instead of offering the change again.
 */
export class ChangeNotCommittedError extends Error {
	constructor(change: string, cause: unknown) {
		const reason = cause instanceof Error ? cause.message : String(cause);
		super(`${change}, but committing the change failed: ${reason}`);
		this.name = "ChangeNotCommittedError";
	}
}

/** The subject of the commit an operation makes, for example `backlog: Archive decision decision-2`. */
function contentRecordCommitSubject(kind: ContentRecordKind, operation: ContentRecordOperation, id: string): string {
	return `backlog: ${CONTENT_RECORD_OPERATION_WORDS[operation].commitVerb} ${CONTENT_RECORD_WORDS[kind].singular} ${id}`;
}

/** The error for an operation whose change is on disk while its commit failed: "Decision decision-2 was archived, but ...". */
function contentRecordNotCommittedError(
	kind: ContentRecordKind,
	operation: ContentRecordOperation,
	id: string,
	cause: unknown,
): ChangeNotCommittedError {
	const change = `${CONTENT_RECORD_WORDS[kind].sentenceStart} ${id} was ${CONTENT_RECORD_OPERATION_WORDS[operation].done}`;
	return new ChangeNotCommittedError(change, cause);
}

/**
 * Delete targeted a task that tasks or drafts still name as their parent. A subtask's ID is built
 * on the ID the delete would release, and promoting such a draft gives it an ID built on it too.
 */
export class TaskHasSubtasksError extends RecordRefusedError {
	constructor(taskId: string, subtaskIds: string[]) {
		super(`Task ${taskId} cannot be deleted while its subtasks exist: ${subtaskIds.join(", ")}.`);
		this.name = "TaskHasSubtasksError";
	}
}

/** Delete removed the file, but a later step failed. Every interface must report the applied deletion. */
export class DeletionAppliedError extends Error {}

/** A readable project of a workspace. The workspace's own records are a project too, with the ID `.`. */
export interface RecordProject {
	/** Unique among the readable projects. Messages, reports and page addresses use it. */
	id: string;
	/**
	 * The name of the project in links to its documents and decisions, such as `web` in `web::doc-1`. This is the ID,
	 * except while the name belongs to another project (see {@link findProjectByLinkName}). Then it is undefined, and
	 * other projects cannot link to these records.
	 */
	linkName: string | undefined;
	path: string;
	open: () => Core;
}

/** What {@link Core.recordWorkspace} reads. */
export interface RecordWorkspace {
	/** The project of the Core that reads the workspace. */
	current: RecordProject;
	/** Every readable project, to search all of them for links. To follow a link, use `byLinkName`. */
	projects: RecordProject[];
	/** The project that the name in a link means. Undefined for a link without a name, and while it cannot be read. */
	byLinkName: (name: string | undefined) => RecordProject | undefined;
}

export type EditorFile =
	| { kind: "project"; path: string }
	| { kind: "decision"; id: string }
	| { kind: "document"; id: string; selectorKind?: DocumentSelectorKind };

export class Core {
	public fs: FileSystem;
	public git: GitOperations;
	private contentStore?: ContentStore;
	private stopLiveUpdates?: () => void;
	private searchService?: SearchService;
	private enableWatchers: boolean;
	private branchTaskLoader: BranchTaskLoader;
	private recordIds: RecordIds;
	private contentReader: ContentReader;
	private readonly readingLibrary = new Map<LibraryScope, Promise<LibraryRead>>();
	private projectGeneration = 0;
	private activeBranchFingerprint: string | null = null;
	private activeBranchSnapshotPromise: {
		generation: number;
		settingsKey: string;
		promise: Promise<ActiveBranchSnapshot>;
	} | null = null;
	private activeBranchRefreshPromise: Promise<void> | null = null;
	private remoteRefRefreshPromise: Promise<void> | null = null;
	private lastRemoteRefRefreshAt = 0;

	private readonly workspaceRoot?: string;
	private readonly mountedProject?: (id: string) => Core | undefined;

	constructor(
		projectRoot: string,
		options?: {
			enableWatchers?: boolean;
			workspaceRecordsDirectory?: string;
			/** The workspace that says which project a name in a link means, such as `web` in `web::doc-1`. */
			workspaceRoot?: string;
			mountedProject?: (id: string) => Core | undefined;
		},
	) {
		this.workspaceRoot = options?.workspaceRoot ?? process.env.BACKLOG_SUPERPROJECT_ROOT;
		this.mountedProject = options?.mountedProject;
		const recordsDirectory = options?.workspaceRecordsDirectory;
		this.fs = new FileSystem(
			projectRoot,
			recordsDirectory
				? {
						directory: recordsDirectory,
						config: {
							projectName: "Workspace",
							statuses: [...DEFAULT_STATUSES],
							labels: [],
							dateFormat: "yyyy-mm-dd",
							filesystemOnly: true,
							remoteOperations: false,
							autoCommit: false,
							bypassGitHooks: false,
							checkActiveBranches: false,
							activeBranchDays: DEFAULT_INIT_CONFIG.activeBranchDays,
							autoOpenBrowser: false,
							defaultPort: 6420,
						},
					}
				: undefined,
		);
		this.git = new GitOperations(projectRoot, null, () => this.fs.loadConfig());
		this.branchTaskLoader = new BranchTaskLoader(this.git);
		this.recordIds = new RecordIds(this.fs, this.git);
		this.contentReader = new ContentReader(this.fs, this.git);
		// Disable watchers by default for CLI commands (non-interactive)
		// Interactive modes (TUI, browser) should explicitly pass enableWatchers: true
		this.enableWatchers = options?.enableWatchers ?? false;
		// Note: Config is loaded lazily when needed since constructor can't be async
	}

	private async buildTaskIdentityIndex(
		localTasks: Array<Task & { lastModified?: Date }>,
		archivedTasks: Task[],
		branchRecords: BranchTaskStateEntry[],
		repositoryRoot?: string | null,
		filesystem = this.fs,
		git = this.git,
	): Promise<TaskIdentityIndex> {
		const records: TaskIdentityRecord[] = [];
		for (const task of localTasks) {
			records.push({
				id: task.id,
				type: "task",
				branch: "local",
				path: task.filePath ?? join(filesystem.tasksDir, task.id),
				lastModified:
					task.lastModified ??
					(task.updatedDate ? (parseStoredUtcDate(task.updatedDate) ?? new Date(Number.NaN)) : new Date(0)),
				task: { ...task, source: "local" },
				workingCopy: true,
			});
		}
		for (const task of archivedTasks) {
			records.push({
				id: task.id,
				type: "archived",
				branch: "local",
				path: task.filePath ?? join(filesystem.archiveTasksDir, task.id),
				lastModified:
					task.lastModified ??
					(task.updatedDate ? (parseStoredUtcDate(task.updatedDate) ?? new Date(Number.NaN)) : new Date(0)),
				task: { ...task, source: "archived" },
				workingCopy: true,
			});
		}
		for (const record of branchRecords) records.push(record);

		return new TaskIdentityIndex(records, {
			repositoryRoot: repositoryRoot === undefined ? await git.getRepositoryRoot() : repositoryRoot,
			projectRoot: filesystem.rootDir,
			backlogDirectory: filesystem.backlogDirName,
		});
	}

	async withCreateLock<T>(fn: () => Promise<T>): Promise<T> {
		return await this.fs.withCreateLock(fn);
	}

	async previewDuplicateTaskIdRepair(options: { includeBranches?: boolean } = {}): Promise<DuplicateRepairPlan> {
		const storeAlreadyReady = this.contentStore?.isInitialized() ?? false;
		const store = await this.getContentStore({ scope: "tasks" });
		if (storeAlreadyReady) {
			if (options.includeBranches) await this.refreshTasksForTaskRead();
			else await store.refreshLocalTaskCorpus();
		}
		return await previewDuplicateTaskIdRepair(this, options, store.getTaskCorpusSnapshot());
	}

	async repairDuplicateTaskIds(expectedFingerprint: string): Promise<DuplicateRepairResult> {
		const result = await applyDuplicateTaskIdRepair(this, expectedFingerprint);
		if (this.contentStore) {
			await this.contentStore.refreshTasks();
		}
		return result;
	}

	async previewDuplicateContentIdRepair(): Promise<ContentDuplicateRepairPlan> {
		return await previewDuplicateContentIdRepair(this);
	}

	async repairDuplicateContentIds(expectedFingerprint: string): Promise<ContentDuplicateRepairResult> {
		const result = await applyDuplicateContentIdRepair(this, expectedFingerprint);
		if (this.contentStore) {
			await this.contentStore.refreshContentRecords();
		}
		return result;
	}

	async previewUnmarkedTaskSectionRepair(): Promise<UnmarkedSectionRepairPlan> {
		return await previewUnmarkedTaskSectionRepair(this.fs);
	}

	async repairUnmarkedTaskSections(plan: UnmarkedSectionRepairPlan): Promise<UnmarkedSectionRepairResult> {
		const result = await applyUnmarkedTaskSectionRepair(this.fs, plan);
		if (this.contentStore) {
			await this.contentStore.refreshTasks();
		}
		return result;
	}

	async previewProjectDuplicateIdRepair(): Promise<DuplicateRepairPlan> {
		const [taskPlan, contentPlan] = await Promise.all([
			this.previewDuplicateTaskIdRepair(),
			this.previewDuplicateContentIdRepair(),
		]);
		return combineDuplicateRepairPlans(taskPlan, contentPlan);
	}

	async repairProjectDuplicateIds(expectedFingerprint: string): Promise<DuplicateRepairResult> {
		if (!expectedFingerprint.includes(":")) {
			const contentPlan = await this.previewDuplicateContentIdRepair();
			if (contentPlan.groups.length > 0) {
				throw new Error(
					"Duplicate document or decision files changed after the preview. Reload the repair preview before repairing.",
				);
			}
			const taskResult = await this.repairDuplicateTaskIds(expectedFingerprint);
			return { ...taskResult, remainingContentGroups: [] };
		}

		const [taskFp = "", contentFp = ""] = expectedFingerprint.split(":", 2);
		const [taskPlan, contentPlan] = await Promise.all([
			this.previewDuplicateTaskIdRepair(),
			this.previewDuplicateContentIdRepair(),
		]);
		if (taskPlan.fingerprint !== taskFp || contentPlan.fingerprint !== contentFp) {
			throw new Error("Duplicate record files changed after the preview. Reload the repair preview before repairing.");
		}
		const combined = combineDuplicateRepairPlans(taskPlan, contentPlan);
		if (!combined.repairable) {
			throw new Error(combined.blockedReasons.join("\n") || "No duplicate record IDs are available to repair.");
		}

		const taskResult =
			taskPlan.groups.length > 0
				? await this.repairDuplicateTaskIds(taskFp)
				: { repairedFiles: 0, changes: [], references: [], remainingGroups: [] };
		const contentResult =
			contentPlan.groups.length > 0
				? await this.repairDuplicateContentIds(contentFp)
				: { repairedFiles: 0, changes: [], references: [], remainingGroups: [] };

		return {
			repairedFiles: taskResult.repairedFiles + contentResult.repairedFiles,
			changes: [...taskResult.changes, ...contentResult.changes],
			references: combined.references,
			remainingGroups: taskResult.remainingGroups,
			remainingContentGroups: contentResult.remainingGroups,
		};
	}

	/** Reports draft files whose numeric identities collide, whose frontmatter drifted from their filename, or that are unreadable. */
	async diagnoseDraftIdentity(): Promise<DraftIdentityFindings> {
		return this.fs.diagnoseDraftIdentity();
	}

	/**
	 * Reports document and decision files whose IDs collide or are missing, so lookups can fail
	 * closed. Archived documents and decisions are checked together with the ones in their folder,
	 * because an archived record keeps its ID: one file in each folder with the same ID is a
	 * duplicate.
	 */
	async diagnoseContentIdentity(): Promise<ContentIdentityReport> {
		const unreadableDocuments: string[] = [];
		const unreadableArchivedDocuments: string[] = [];
		const unreadableDecisions: string[] = [];
		const unreadableArchivedDecisions: string[] = [];
		const [documents, archivedDocuments, decisions, archivedDecisions] = await Promise.all([
			this.fs.listDocuments(unreadableDocuments),
			this.fs.listArchivedDocuments(unreadableArchivedDocuments),
			this.fs.listDecisions(unreadableDecisions),
			this.fs.listArchivedDecisions(unreadableArchivedDecisions),
		]);
		// An empty collected path denotes the content directory itself, which the filesystem reports
		// when it could not be scanned at all.
		const locate = (directory: string, path: string) =>
			path ? `${this.fs.backlogDirName}/${directory}/${path}` : `${this.fs.backlogDirName}/${directory}`;
		const describe = (directory: string, item: { path?: string; title: string }) =>
			item.path ? locate(directory, item.path) : item.title;
		return {
			documents: detectContentIdentityIssues(
				[
					...documents
						.filter((document) => document.kind !== "file")
						.map((document) => ({ id: document.id, path: describe(DEFAULT_DIRECTORIES.DOCS, document) })),
					...archivedDocuments.map((document) => ({
						id: document.id,
						path: describe(DEFAULT_DIRECTORIES.ARCHIVE_DOCS, document),
					})),
				],
				documentIdKey,
				[
					...unreadableDocuments.map((path) => locate(DEFAULT_DIRECTORIES.DOCS, path)),
					...unreadableArchivedDocuments.map((path) => locate(DEFAULT_DIRECTORIES.ARCHIVE_DOCS, path)),
				],
			),
			decisions: detectContentIdentityIssues(
				[
					...decisions.map((decision) => ({
						id: decision.id,
						path: describe(DEFAULT_DIRECTORIES.DECISIONS, decision),
					})),
					...archivedDecisions.map((decision) => ({
						id: decision.id,
						path: describe(DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS, decision),
					})),
				],
				decisionIdKey,
				[
					...unreadableDecisions.map((path) => locate(DEFAULT_DIRECTORIES.DECISIONS, path)),
					...unreadableArchivedDecisions.map((path) => locate(DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS, path)),
				],
			),
		};
	}

	private resolveCreateOrdinal(
		input: number | undefined,
		isDraft: boolean,
		positions: ReadonlyMap<string, number | undefined>,
	): number | undefined {
		if (typeof input === "number" || isDraft) return input;
		if (!positions.size) return DEFAULT_ORDINAL_STEP;
		let last: number | undefined;
		for (const ordinal of positions.values()) {
			if (ordinal !== undefined && Number.isFinite(ordinal) && (last === undefined || ordinal > last)) last = ordinal;
		}
		return last === undefined ? undefined : last + DEFAULT_ORDINAL_STEP;
	}

	/** Upgrade the current project from a one-shot command to a live, writable session. */
	async openLiveSession(progress?: (message: string) => void): Promise<ContentStore> {
		if (!this.enableWatchers) {
			this.disposeSearchService();
			this.disposeContentStore();
			this.enableWatchers = true;
		}
		return this.getContentStore({ progress });
	}

	async getContentStore(options: ContentLoadOptions = {}): Promise<ContentStore> {
		while (true) {
			const generation = this.projectGeneration;
			const filesystem = this.fs;
			const backlogRoot = filesystem.backlogDir;
			let store = this.contentStore;
			if (!store) {
				// Use loadTasks as the task loader to include cross-branch tasks
				store = new ContentStore(
					filesystem,
					(callback, options) => this.loadContentStoreCorpus(callback, options),
					this.enableWatchers,
				);
				this.contentStore = store;
			}

			try {
				await store.ensureInitialized(options);
			} catch (error) {
				if (
					generation !== this.projectGeneration ||
					filesystem !== this.fs ||
					backlogRoot !== filesystem.backlogDir ||
					store !== this.contentStore
				) {
					continue;
				}
				throw error;
			}
			if (
				generation === this.projectGeneration &&
				filesystem === this.fs &&
				backlogRoot === filesystem.backlogDir &&
				store === this.contentStore
			) {
				if (this.enableWatchers) this.stopLiveUpdates ??= this.startLiveUpdates(store);
				return store;
			}
		}
	}

	async getSearchService(): Promise<SearchService> {
		while (true) {
			const generation = this.projectGeneration;
			const filesystem = this.fs;
			const backlogRoot = filesystem.backlogDir;
			const store = await this.getContentStore();
			if (
				generation !== this.projectGeneration ||
				filesystem !== this.fs ||
				backlogRoot !== filesystem.backlogDir ||
				store !== this.contentStore
			) {
				continue;
			}
			let searchService = this.searchService;
			if (!searchService) {
				searchService = new SearchService(store);
				this.searchService = searchService;
			}
			try {
				await searchService.ensureInitialized();
			} catch (error) {
				if (
					generation !== this.projectGeneration ||
					filesystem !== this.fs ||
					backlogRoot !== filesystem.backlogDir ||
					store !== this.contentStore ||
					searchService !== this.searchService
				) {
					continue;
				}
				throw error;
			}
			if (
				generation === this.projectGeneration &&
				filesystem === this.fs &&
				backlogRoot === filesystem.backlogDir &&
				store === this.contentStore &&
				searchService === this.searchService
			) {
				return searchService;
			}
		}
	}

	private getActiveBranchSettings(config: BacklogConfig | null, filesystem = this.fs) {
		const activeBranchDays = config?.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays;
		const checkActiveBranches = config?.checkActiveBranches !== false;
		const filesystemOnly = config?.filesystemOnly === true;
		return {
			checkActiveBranches,
			activeBranchDays,
			branchHistoryCutoff:
				checkActiveBranches && !filesystemOnly ? (getBranchHistoryCutoff(activeBranchDays)?.getTime() ?? null) : null,
			remoteOperations: config?.remoteOperations !== false,
			filesystemOnly,
			taskPrefix: config?.prefixes?.task ?? "task",
			statuses: config?.statuses ?? DEFAULT_STATUSES,
			backlogDir: filesystem.backlogDirName,
		};
	}

	private async computeActiveBranchSnapshot(
		config: BacklogConfig | null,
		filesystem = this.fs,
		git = this.git,
		includeLibrary = this.enableWatchers,
		observer?: BranchWatch,
	): Promise<ActiveBranchSnapshot> {
		const settings = {
			...this.getActiveBranchSettings(config, filesystem),
		};
		const settingsKey = JSON.stringify(settings);

		git.setConfig(config);
		if (!settings.checkActiveBranches || settings.filesystemOnly) {
			return {
				branchTips: [],
				currentBranch: "",
				fingerprint: settingsKey,
				stabilityFingerprint: settingsKey,
				settingsKey,
			};
		}

		const paths = taskFolders(settings.backlogDir);
		if (includeLibrary) paths.push(...libraryFolders(settings.backlogDir).map(({ path }) => path));
		const captured = observer
			? await observer.observe(git, filesystem, settings.activeBranchDays, paths)
			: await captureRecordTips(git, filesystem, settings.activeBranchDays, paths);
		const branchTips = Object.freeze(
			captured
				.map((tip) => Object.freeze({ ...tip }))
				.sort(
					(left, right) =>
						left.name.localeCompare(right.name) ||
						left.commit.localeCompare(right.commit) ||
						Number(left.current) - Number(right.current),
				),
		);
		const markedCurrentBranch = branchTips.find((tip) => tip.current)?.name;
		const currentBranch = markedCurrentBranch ?? (branchTips.length ? (await git.getCurrentBranch()).trim() : "");
		const fingerprintTips = branchTips.map((tip) =>
			tip.current && branchTips.length === 1 ? { name: tip.name, current: true } : tip,
		);
		return {
			branchTips,
			currentBranch,
			fingerprint: JSON.stringify({ ...settings, currentBranch, branchTips: fingerprintTips }),
			stabilityFingerprint: JSON.stringify({ ...settings, currentBranch, branchTips }),
			settingsKey,
		};
	}

	private async getActiveBranchSnapshot(
		config?: BacklogConfig | null,
		generation = this.projectGeneration,
		filesystem = this.fs,
		git = this.git,
	): Promise<ActiveBranchSnapshot> {
		const loadedConfig = config === undefined ? await filesystem.loadConfig() : config;
		const settingsKey = JSON.stringify(this.getActiveBranchSettings(loadedConfig, filesystem));
		if (
			this.activeBranchSnapshotPromise?.generation !== generation ||
			this.activeBranchSnapshotPromise.settingsKey !== settingsKey
		) {
			const snapshotPromise = this.computeActiveBranchSnapshot(loadedConfig, filesystem, git);
			const pending = { generation, settingsKey, promise: snapshotPromise };
			this.activeBranchSnapshotPromise = pending;
			const clearSnapshotPromise = () => {
				if (this.activeBranchSnapshotPromise === pending) this.activeBranchSnapshotPromise = null;
			};
			void snapshotPromise.then(clearSnapshotPromise, clearSnapshotPromise);
		}
		return await this.activeBranchSnapshotPromise.promise;
	}

	private async refreshRemoteRefsForTaskRead(
		config: BacklogConfig | null,
		git = this.git,
		options?: { force?: boolean },
	): Promise<void> {
		if (git !== this.git) return;
		if (
			config?.checkActiveBranches === false ||
			config?.remoteOperations === false ||
			config?.filesystemOnly === true
		) {
			return;
		}
		// Reads may reuse a recent fetch, but task ID allocation may not: an ID that
		// looks free only because remote refs are up to a minute old is an ID another
		// clone has already published.
		const force = options?.force === true;
		if (!force && Date.now() - this.lastRemoteRefRefreshAt < REMOTE_REF_REFRESH_INTERVAL_MS) {
			return;
		}

		// A forced request must observe refs from a fetch that started after the request
		// arrived. Joining a refresh that was already in flight is not enough: it captured
		// remote state before this request, so a push landing while it runs stays invisible
		// and allocation can hand out an ID another clone already published. Waiting that
		// refresh out first leaves the slot empty, so the fetch joined below always starts
		// afterwards. A non-forced request keeps the plain join-or-start behavior.
		if (force && this.remoteRefRefreshPromise) {
			await this.remoteRefRefreshPromise;
			// The project may have been re-pointed while we waited: reinitializeProjectRoot
			// clears this slot and installs a new GitOperations. Starting a fetch for the old
			// project now would publish it into the new project's slot, where a new-project
			// read could join it and skip the refresh it actually needs.
			if (git !== this.git) return;
		}

		if (!this.remoteRefRefreshPromise) {
			const refreshPromise = (async () => {
				git.setConfig(config);
				try {
					await git.fetch("origin", { force });
				} catch (error) {
					if (force) {
						// Print the underlying reason too: a network failure and another Git process
						// holding a ref lock need different fixes. Git's output ends with a newline.
						const reason = (error instanceof Error ? error.message : String(error)).trim();
						throw new Error(
							`Cannot check origin for new IDs or assignments. Check your connection or disable remote operations to use only local data.\n${reason}`,
							{ cause: error },
						);
					}
					console.error("Failed to refresh remote refs: showing the last fetched branches.");
				} finally {
					if (this.git === git) this.lastRemoteRefRefreshAt = Date.now();
				}
			})();
			this.remoteRefRefreshPromise = refreshPromise;
			const clearRefreshPromise = () => {
				if (this.remoteRefRefreshPromise === refreshPromise) this.remoteRefRefreshPromise = null;
			};
			void refreshPromise.then(clearRefreshPromise, clearRefreshPromise);
		}

		if (force || (!this.enableWatchers && !backgroundRefresh.getStore())) await this.remoteRefRefreshPromise;
	}

	/** Read-only workspace observers need only the version, never a writable session. */
	async getWorkspaceVersion(observer: BranchWatch): Promise<string> {
		const config = await this.fs.loadConfig({ useCache: false });
		await this.refreshRemoteRefsForTaskRead(config);
		return (await this.computeActiveBranchSnapshot(config, this.fs, this.git, true, observer)).stabilityFingerprint;
	}

	/** A watch monitors the same configured roots and Git generation as a list, without loading task bodies. */
	async getTaskWatchInputs(observer: BranchWatch) {
		const fs = this.fs;
		const config = await fs.loadConfig();
		await this.refreshRemoteRefsForTaskRead(config);
		const snapshot = await this.computeActiveBranchSnapshot(config, fs, this.git, false, observer);
		const siblings = snapshot.branchTips.flatMap(({ worktree }) =>
			worktree ? taskFolders(fs.backlogDirName).map((folder) => join(worktree, folder)) : [],
		);
		const inputs = [fs.tasksDir, ...(await fs.getArchivedTaskDirs()), fs.milestonesDir, fs.archiveMilestonesDir];
		return {
			directories: [...inputs, ...siblings, dirname(fs.configFilePath)],
			inputs: [...inputs, fs.configFilePath],
			fingerprint: snapshot.stabilityFingerprint,
		};
	}

	/** Refresh the existing cross-branch store only when relevant config or refs changed. */
	async refreshTasksForTaskRead(): Promise<boolean> {
		// A refresh that is already running may have read a task before another program saved it. So this call checks once
		// more after it. Every refresh that starts later is new enough, also when more records are saved during it.
		const earlierRefresh = this.activeBranchRefreshPromise;
		while (true) {
			const generation = this.projectGeneration;
			const filesystem = this.fs;
			const git = this.git;
			const backlogRoot = filesystem.backlogDir;
			const projectChanged = () =>
				generation !== this.projectGeneration ||
				filesystem !== this.fs ||
				git !== this.git ||
				backlogRoot !== filesystem.backlogDir;
			const config = await filesystem.loadConfig();
			if (projectChanged()) continue;
			await this.refreshRemoteRefsForTaskRead(config, git);
			if (projectChanged()) continue;
			const snapshot = await this.getActiveBranchSnapshot(config, generation, filesystem, git);
			if (projectChanged()) continue;
			if (snapshot.fingerprint === this.activeBranchFingerprint) {
				const store = this.contentStore;
				if (store?.isInitialized()) await store.refreshLocalTaskCorpus();
				if (projectChanged()) continue;
				return false;
			}

			if (!this.activeBranchRefreshPromise) {
				const refreshExistingStore = this.contentStore !== undefined;
				const refreshPromise = (async () => {
					const store = await this.getContentStore({ scope: "tasks" });
					if (refreshExistingStore) await store.refreshTasks();
				})();
				this.activeBranchRefreshPromise = refreshPromise;
				const clearRefreshPromise = () => {
					if (this.activeBranchRefreshPromise === refreshPromise) {
						this.activeBranchRefreshPromise = null;
					}
				};
				void refreshPromise.then(clearRefreshPromise, clearRefreshPromise);
			}

			const refreshPromise = this.activeBranchRefreshPromise;
			await refreshPromise;
			if (projectChanged() || refreshPromise === earlierRefresh) continue;
			return true;
		}
	}

	private async requireCanonicalStatus(status: string): Promise<string> {
		const canonical = await resolveCanonicalStatus(status, this);
		if (canonical) {
			return canonical;
		}
		const validStatuses = await resolveValidStatuses(this);
		throw new Error(`Invalid status: ${status}. Valid statuses are: ${validStatuses.join(", ")}`);
	}

	/**
	 * The milestone ID to store when a task or draft is created or edited, or undefined for a blank value, which
	 * clears it. The CLI, the terminal UI and the browser all get this check from core, so none of them needs its own.
	 * A board move does not use it. It takes the milestone of the target lane, see {@link resolveMilestoneAfterDrop}.
	 */
	private async normalizeMilestone(value: string | null | undefined): Promise<string | undefined> {
		if (!value?.trim()) return undefined;
		try {
			return requireMilestoneId(value, await this.fs.listMilestones(), await this.fs.listArchivedMilestones());
		} catch (error) {
			if (error instanceof UnknownMilestoneError) await this.refuseWorkspaceMilestone(value);
			throw error;
		}
	}

	/**
	 * Refuses a milestone that only the workspace has, naming the command that adds it to this project. Does nothing
	 * when the project was opened on its own, because a project does not know its workspace.
	 */
	private async refuseWorkspaceMilestone(value: string): Promise<void> {
		const workspace = await this.recordWorkspace();
		if (!workspace || workspace.current.id === ".") return;
		const milestones = (await workspace.byLinkName(".")?.open().fs.listMilestones()) ?? [];
		const shared = milestones.find((milestone) => milestoneKey(milestone.title) === milestoneKey(value));
		if (!shared) return;
		throw new UnknownMilestoneError(
			`Milestone "${shared.title}" was not found in this project, but its workspace has it. Run 'backlog milestone link "${shared.title}" ${workspace.current.id}' in the workspace to add this project to it.`,
		);
	}

	private async normalizePriority(value: string | undefined): Promise<string | undefined> {
		if (value === undefined || value.trim() === "") {
			return undefined;
		}
		const config = await this.fs.loadConfig();
		const normalized = resolvePriorityValue(value, config);
		if (!normalized) {
			throw new Error(`Invalid priority: ${value}. Valid values are: ${formatValidPriorityValues(config)}`);
		}
		return normalized;
	}

	private async normalizeTaskType(value: string | undefined): Promise<string | undefined> {
		if (value === undefined || value === "") {
			return undefined;
		}
		const config = await this.fs.loadConfig();
		const canonical = resolveTaskTypeValue(value, config);
		if (!canonical) {
			throw new Error(`Invalid type: ${value}. Valid types are: ${formatValidTaskTypeValues(config)}`);
		}
		return canonical;
	}

	/**
	 * Every draft that can be read, active and archived; archived drafts carry `source: "archived"`.
	 * The vacated-ID cleanup and the subtask guard of task delete both read drafts here, so they
	 * see the same drafts. A damaged file is skipped and does not hide the others.
	 */
	private async listActiveAndArchivedDrafts(): Promise<Task[]> {
		const [activeDrafts, archivedDrafts] = await Promise.all([
			this.fs.listHealthyDrafts(),
			this.fs.listArchivedDrafts(),
		]);
		return [...activeDrafts, ...archivedDrafts];
	}

	/**
	 * How one task or draft updates links to the vacated record: the changed record, or null
	 * when it names the vacated record nowhere. A record loses a deleted milestone only when its value
	 * names that milestone now and names no milestone once the deleted file is gone (see
	 * {@link deletedMilestoneRemover}), so a value that a second file with the same ID still answers to
	 * is kept. The values are resolved against the milestone files as they are now, so each scan reads
	 * them again.
	 */
	private async readVacatedLinkUpdater(vacated: VacatedRecord): Promise<VacatedIdCleanup["updateLinks"]> {
		if (vacated.kind === "milestone") {
			const [activeMilestones, archivedMilestones] = await Promise.all([
				this.fs.listMilestones(),
				this.fs.listArchivedMilestones(),
			]);
			return deletedMilestoneRemover(vacated.milestone, activeMilestones, archivedMilestones);
		}
		if (vacated.kind === "content") {
			return (record) => withoutContentRecordLinks(record, vacated.inRecordProject, vacated.record);
		}
		const id = vacatedRecordId(vacated);
		// Skip only the selected file. A different draft can claim the same ID in its frontmatter.
		const ownPath = vacated.kind === "draft" ? vacated.draft.filePath : vacated.task.filePath;
		return (record, newId) => (record.filePath === ownPath ? null : updateTaskOrDraftLinks(record, id, newId));
	}

	/**
	 * The decisions, active and archived, that name a deleted decision as their replacement, without
	 * that link; their status stays as it is. `superseded_by` holds a decision ID as a `decisions`
	 * entry does, so the same rule decides whether it names the record. A decision whose ID several
	 * files claim keeps the link and is named in `notCleaned`.
	 */
	private async collectSupersededDecisions(
		vacated: VacatedRecord,
		notCleaned: Map<string, NotCleanedRecord>,
	): Promise<Decision[]> {
		if (vacated.kind !== "content" || vacated.record.kind !== "decision") return [];
		const [active, archived] = await Promise.all([this.fs.listDecisions(), this.fs.listArchivedDecisions()]);
		const all = [...active, ...archived];
		const names = (id: string | undefined) =>
			id !== undefined &&
			contentRecordEntryTail(id, "decisions", vacated.inRecordProject, vacated.record) !== undefined;
		const cleaned: Decision[] = [];
		// The deleted decision itself is the operation's own record.
		for (const decision of all.filter((candidate) => names(candidate.supersededBy) && !names(candidate.id))) {
			const claimingFiles = all.filter((other) => decisionIdsEqual(other.id, decision.id)).length;
			if (claimingFiles === 1) cleaned.push({ ...decision, supersededBy: undefined });
			else
				notCleaned.set(`decision ${decisionIdKey(decision.id)}`, {
					reason: "several-files-claim-id",
					id: decision.id,
					claimingFiles,
				});
		}
		return cleaned;
	}

	/**
	 * Collect the records that name a task, draft, milestone, document or decision which a delete or
	 * move is about to vacate.
	 *
	 * Both free the numeric slot for the allocator, so a reference left behind stops meaning
	 * what it said: once the ID is handed to the next created record, the stale reference silently
	 * resolves to an unrelated task or milestone instead of failing closed. The scan covers the active
	 * working copy and the archived corpus, because an archived record is still read by the dependency
	 * graph and the milestone views, and the active and archived drafts, because a draft keeps its links
	 * when it is restored or promoted.
	 *
	 * A record is changed only when the cleanup can tell which record it is:
	 * - Its own ID names exactly one file of its kind in the folders this scan reads: one task among
	 *   the board, completed and archived tasks, or one draft among the active and archived drafts.
	 *   Changing one of several files that claim an ID would mean guessing which record is meant; task
	 *   edit refuses such a task too. Draft edit reads only the active drafts, so it changes an active
	 *   draft even when an archived draft claims the same ID. The cleanup counts both folders, which is
	 *   stricter: if it cleaned only one of the two, a restore could bring back a draft whose link was
	 *   left behind.
	 * - A draft's stored ID names its own file, as draft edit requires. A task is found by its stored
	 *   ID alone and written where it is, as task edit does, so its file name does not matter.
	 * A record left as it is keeps its link and is named in `notCleaned` with the reason; the move or
	 * deletion still goes ahead.
	 */
	private async collectVacatedIdCleanup(
		vacated: VacatedRecord,
		workingCopy?: WorkingCopyTaskLists,
	): Promise<VacatedIdCleanup> {
		const [{ activeTasks, archivedTasks }, drafts, updateLinks] = await Promise.all([
			workingCopy ?? this.fs.readWorkingCopyTaskLists(),
			this.listActiveAndArchivedDrafts(),
			this.readVacatedLinkUpdater(vacated),
		]);
		// Select by the old ID, keeping the original entries and their order until the new ID is known.
		const linked = (record: Task) => updateLinks(record) !== null;
		// One entry per contested ID, however many of the files that claim it name the vacated record,
		// and one per draft file whose stored ID does not name it.
		const notCleaned = new Map<string, NotCleanedRecord>();

		const allTasks = [...activeTasks, ...archivedTasks];
		const cleanTasks = (tasks: Task[]): Task[] => {
			const cleaned: Task[] = [];
			for (const task of tasks.filter(linked)) {
				const claimingFiles = allTasks.filter((other) => taskIdsEqual(other.id, task.id)).length;
				if (claimingFiles === 1) {
					cleaned.push(task);
					continue;
				}
				notCleaned.set(`task ${canonicalTaskId(task.id)}`, {
					reason: "several-files-claim-id",
					id: task.id,
					claimingFiles,
				});
			}
			return cleaned;
		};
		const active = cleanTasks(activeTasks);
		const archived = cleanTasks(archivedTasks);

		const cleanedDrafts: VacatedIdCleanup["drafts"] = [];
		for (const draft of drafts.filter(linked)) {
			if (!draft.filePath) continue;
			const claimingFiles = await this.fs.listDraftFilesClaiming(draft.id);
			const reference = claimingFiles.includes(draft.filePath)
				? await this.fs.draftReferenceFromPath(draft.filePath).catch(() => null)
				: null;
			if (!reference) {
				const fileName = basename(draft.filePath);
				notCleaned.set(`file ${draft.filePath}`, { reason: "id-does-not-match-file-name", fileName });
			} else if (claimingFiles.length > 1) {
				notCleaned.set(`draft ${canonicalTaskId(draft.id)}`, {
					reason: "several-files-claim-id",
					id: draft.id,
					claimingFiles: claimingFiles.length,
				});
			} else {
				cleanedDrafts.push({ ...draft, id: reference.canonicalId, filePath: draft.filePath });
			}
		}
		const decisions = await this.collectSupersededDecisions(vacated, notCleaned);

		return { updateLinks, active, archived, drafts: cleanedDrafts, decisions, notCleaned: [...notCleaned.values()] };
	}

	/** Acquire the allocation and graph lock before individual records. Recheck
	 * the dependent set under their locks and release everything before widening.
	 * A vacated task or draft is locked with the records; a milestone has no record lock, and the
	 * allocation lock keeps a create from taking its ID before the delete is committed. A document or
	 * decision is locked by its delete inside `run`, because another workspace project runs this
	 * cleanup for the same record without holding it. */
	private async withVacatedIdCleanup<T>(
		vacated: VacatedRecord,
		run: (cleanup: VacatedIdCleanup, project: string, scan: TaskScan) => Promise<T>,
		selection?: TaskSelection,
	): Promise<T> {
		const ownTasks = vacated.kind === "task" ? [vacated.task] : [];
		const ownDrafts = vacated.kind === "draft" ? [vacated.draft] : [];
		let candidates = await this.collectVacatedIdCleanup(vacated, selection?.workingCopy);
		for (let attempt = 0; attempt < VACATED_ID_CLEANUP_LOCK_ATTEMPTS; attempt++) {
			const lockedTasks = vacatedIdCleanupTasks(candidates);
			const lockedDrafts = candidates.drafts;
			const lockedDecisionIds = candidates.decisions.map((decision) => decision.id);
			const coversTask = (task: Task) => lockedTasks.some((candidate) => taskIdsEqual(candidate.id, task.id));
			const coversDraft = (draft: Task) => lockedDrafts.some((candidate) => candidate.filePath === draft.filePath);
			const coversDecision = (decision: Decision) => lockedDecisionIds.some((id) => decisionIdsEqual(id, decision.id));
			let startedCleanup = false;
			const recheck = async (project: string): Promise<{ value: T } | { nextCandidates: VacatedIdCleanup }> => {
				const scan = selection
					? await this.recheckSelection(selection, lockedTasks)
					: { workingCopy: await this.fs.readWorkingCopyTaskLists() };
				const cleanup = await this.collectVacatedIdCleanup(vacated, scan.workingCopy);
				if (
					!vacatedIdCleanupTasks(cleanup).every(coversTask) ||
					!cleanup.drafts.every(coversDraft) ||
					!cleanup.decisions.every(coversDecision)
				) {
					return { nextCandidates: cleanup };
				}
				startedCleanup = true;
				return { value: await run(cleanup, project, scan) };
			};
			const drafts = [
				...ownDrafts,
				...lockedDrafts.map((draft) => ({ filePath: draft.filePath, canonicalId: draft.id })),
			];
			const outcome = await this.withCreateLock(() =>
				this.fs.withSharedTaskLocks(
					ownTasks.map((task) => task.id),
					(project) =>
						this.fs.withTaskLocks([...ownTasks, ...lockedTasks], () =>
							this.fs.withDraftLocks(drafts, () =>
								this.fs.withDecisionLocks(lockedDecisionIds, () => recheck(project)),
							),
						),
				),
			).catch(async (error: unknown) => {
				// A task or draft that moved between the scan and its lock, for example by an archive, is
				// scanned again at its new path. Any other lock failure ends the operation.
				if (startedCleanup || !isTaskLockError(error)) throw error;
				const cause = error.cause as NodeJS.ErrnoException | undefined;
				const lockedPaths = [...lockedTasks, ...lockedDrafts].map((record) => record.filePath);
				if (cause?.code !== "ENOENT" || !lockedPaths.includes(cause.path)) throw error;
				const nextCandidates = await this.collectVacatedIdCleanup(vacated);
				if (vacatedIdCleanupTargets(nextCandidates).some((record) => record.filePath === cause.path)) throw error;
				return { nextCandidates };
			});
			if ("value" in outcome) return outcome.value;
			candidates = outcome.nextCandidates;
		}

		throw new Error(
			`Could not take a stable set of locks to clean references to ${vacatedRecordId(vacated)}. Retry once the tasks and drafts referencing it stop changing.`,
		);
	}

	/**
	 * Write the changed records. Callers hold the locks for every one of them, taken with the
	 * operation's own lock so the mutation is one span.
	 *
	 * Every task is written to the path it was selected from, never through {@link updateTask}:
	 * that path re-resolves the record by ID, which throws on a contested identity and would fail
	 * the cleanup after the target had already been vacated. The scan already chose the exact files,
	 * and an archived record must not go through {@link updateTask} anyway - it would not be found
	 * in the active corpus and the write would look like a brand-new task whose status just changed.
	 *
	 * A draft goes through the save every draft update uses, which keeps the file in its folder, so an
	 * archived draft stays archived, and names the file after the draft's ID and title. A draft whose
	 * file was named otherwise is therefore saved under the new name.
	 *
	 * Add each ID to the caller's report immediately after saving it. A later write, removal or
	 * commit can fail, and a retry will no longer find those links. Return the paths to commit.
	 */
	private async writeVacatedIdCleanup(
		cleanup: VacatedIdCleanup,
		report: VacatedIdCleanupReport,
		project?: string,
	): Promise<string[]> {
		const filePaths: string[] = [];
		const saved = (id: string, path: string) => {
			report.cleanedRecordIds.push(project ? projectReference(project, id) : id);
			filePaths.push(path);
		};
		for (const entry of cleanup.notCleaned) {
			report.notCleaned.push(project ? notCleanedInProject(entry, project) : entry);
		}
		const updatedDate = formatUtcTimestamp();
		const update = (record: Task) => {
			const current = taskWithDetails(record);
			return { ...(cleanup.updateLinks(current, report.newId) ?? current), updatedDate };
		};
		const writeAll = async () => {
			for (const task of cleanup.active) {
				const updated = update(task);
				advanceFieldTime(updated, "content");
				const savedPath = await this.fs.saveTask(updated);
				saved(task.id, savedPath);
				this.contentStore?.upsertTask({ ...updated, filePath: savedPath });
			}
			for (const task of cleanup.archived) {
				const updated = update(task);
				advanceFieldTime(updated, "content");
				const savedPath = await this.fs.saveTask(updated);
				saved(task.id, savedPath);
				// The record stays archived, with the reference gone. Refresh exactly this file in any
				// in-process ContentStore: a record elsewhere claiming the same ID is a conflict this
				// cleanup has no business dissolving.
				this.contentStore?.refreshArchivedTask({ ...updated, filePath: savedPath });
			}
			for (const draft of cleanup.drafts) {
				const savedPath = await this.fs.saveDraft(update(draft));
				saved(draft.id, savedPath);
				if (draft.filePath !== savedPath) filePaths.push(draft.filePath);
			}
		};
		// One notification for the whole cleanup, as the bulk writer does for a batch of edits.
		if (this.contentStore) await this.contentStore.batchTaskUpdates(writeAll);
		else await writeAll();
		// Edits refuse an archived decision, but it must not keep a link to a deleted one either, so a
		// decision is written in place in either folder, in the form the decision save writes.
		for (const decision of cleanup.decisions) {
			const path = this.fs.contentRecordFilePath("decision", decision);
			const original = await readFile(path, "utf8");
			const updated = serializeDecision({ ...decision, updatedDate }, original);
			await this.fs.writeRecordIfUnchanged(path, original, updated, `Decision ${decision.id}`);
			saved(decision.id, path);
		}
		return filePaths;
	}

	/**
	 * Stage a path an operation wrote or removed. A removed file has a removal to stage only when
	 * Git tracks it; asking first, rather than ignoring a failed `git add`, keeps a real staging
	 * failure from passing as "nothing to commit".
	 */
	private async stageChangedPath(path: string): Promise<void> {
		const removed = !(await Bun.file(path).exists());
		if (removed && (await this.git.getIndexEntries(path)).length === 0) return;
		await this.git.addFile(path);
	}

	/** One generation for list rows, archive membership, readiness and ambiguity. */
	async readTaskSnapshot(options: TaskReadOptions = {}): Promise<TaskCorpusSnapshot> {
		while (true) {
			const fs = this.fs;
			const root = fs.backlogDir;
			if (options.includeCrossBranch === false) {
				const [{ activeTasks, archivedTasks }, config] = await Promise.all([
					fs.readWorkingCopyTaskLists(),
					fs.loadConfig(),
				]);
				if (fs !== this.fs || root !== fs.backlogDir) continue;
				return { tasks: activeTasks, activeTasks, archivedTasks, config };
			}
			const ready = this.contentStore?.isInitialized();
			const store = await this.getContentStore({ scope: "tasks" });
			if (ready && options.refreshCrossBranch !== false) await this.refreshTasksForTaskRead();
			if (fs === this.fs && root === fs.backlogDir && store === this.contentStore) return store.getTaskCorpusSnapshot();
		}
	}

	taskRecordState(task: Task): TaskRecordState {
		if (task.source !== "archived") return "active";
		// Resolved branch records carry a project-relative path. Local files use the checked-out backlog root.
		const path = task.fieldSources?.content?.path;
		const completed = path
			? path.startsWith(`${this.fs.backlogDirName}/${DEFAULT_DIRECTORIES.COMPLETED}/`)
			: this.fs.isTaskInCompletedDir(task);
		return completed ? "completed" : "archived";
	}

	async queryTasks(options: TaskQueryOptions = {}): Promise<Task[]> {
		while (true) {
			const { filters, query, limit, state = "active" } = options;
			const snapshot = await this.readTaskSnapshot(options);
			const fs = this.fs;
			const root = fs.backlogDir;
			let rows = snapshot.tasks;
			if (state !== "active") {
				const archived =
					snapshot.identityIndex?.getTasks(true).filter((task) => task.source === "archived") ??
					snapshot.archivedTasks.map((task) => ({ ...task, source: "archived" as const }));
				rows = archived.filter((task) => this.taskRecordState(task) === state);
			}
			const resolveMilestoneLabel = filters?.milestone
				? createMilestoneFilterValueResolver(await fs.listMilestones(), await fs.listArchivedMilestones())
				: undefined;
			if (fs !== this.fs || root !== fs.backlogDir) continue;
			const filtered =
				filters || query?.trim() ? applyTaskFilters(rows, { ...filters, query, resolveMilestoneLabel }) : rows;
			return typeof limit === "number" && limit >= 0 ? filtered.slice(0, limit) : filtered;
		}
	}

	async getTask(taskId: string, options: TaskReadOptions = {}): Promise<Task | null> {
		if (options.includeCrossBranch === false) return this.loadWorkingCopyTask(taskId, false);
		while (true) {
			const generation = this.projectGeneration;
			const filesystem = this.fs;
			const backlogRoot = filesystem.backlogDir;
			const projectChanged = () =>
				generation !== this.projectGeneration || filesystem !== this.fs || backlogRoot !== filesystem.backlogDir;
			const storeAlreadyReady = this.contentStore?.isInitialized() ?? false;
			const store = await this.getContentStore({ scope: "tasks" });
			if (projectChanged() || store !== this.contentStore) continue;
			if (storeAlreadyReady && options.refreshCrossBranch !== false) {
				await this.refreshTasksForTaskRead();
			}
			if (projectChanged() || store !== this.contentStore) continue;
			const identityResolution = store.resolveTaskForRead(taskId);
			if (identityResolution.status === "ambiguous") {
				throw new AmbiguousTaskIdError(taskId, identityResolution.candidates);
			}
			if (identityResolution.status === "found") return identityResolution.task;
			// Diagnose a file skipped during loading without bypassing the identity index's result.
			try {
				await filesystem.readNamedTask(taskId);
			} catch (error) {
				if (projectChanged()) continue;
				throw error;
			}
			if (projectChanged()) continue;
			return null;
		}
	}

	async getTaskWithSubtasks(taskId: string, localTasks?: Task[], options: TaskReadOptions = {}): Promise<Task | null> {
		while (true) {
			const generation = this.projectGeneration;
			const filesystem = this.fs;
			const backlogRoot = filesystem.backlogDir;
			const task =
				options.includeCrossBranch === false
					? await this.loadWorkingCopyTask(taskId, false, localTasks)
					: await this.getTask(taskId, options);
			if (generation !== this.projectGeneration || filesystem !== this.fs || backlogRoot !== filesystem.backlogDir)
				continue;
			if (!task) return null;

			const tasks = localTasks ?? (await this.queryTasks({ ...options, refreshCrossBranch: false }));
			if (generation !== this.projectGeneration || filesystem !== this.fs || backlogRoot !== filesystem.backlogDir)
				continue;
			return attachSubtaskSummaries(task, tasks);
		}
	}

	async loadTaskById(taskId: string, options: TaskReadOptions = {}): Promise<Task | null> {
		return this.getTask(taskId, options);
	}

	/** Search uses the same rows as a list, without loading tasks for a document-only query. */
	async searchRecords(
		options: SearchOptions & { includeReadiness?: boolean } = {},
		read: TaskReadOptions = {},
	): Promise<SearchResult[]> {
		const allowedTypes = new Set<SearchResultType>(
			options.types && options.types.length > 0 ? options.types : ["task", "document", "decision"],
		);
		if (this.enableWatchers && allowedTypes.size === 1 && allowedTypes.has("task")) {
			await this.readTaskSnapshot(read);
			return (await this.getSearchService()).search(options);
		}
		return withRepositoryReads(async () => {
			const scope = libraryScope(allowedTypes.has("document"), allowedTypes.has("decision"));
			const [snapshot, library] = await Promise.all([
				allowedTypes.has("task") ? this.readTaskSnapshot(read) : undefined,
				scope === "none" ? undefined : this.readLibrary(scope),
			]);
			const documents = library?.documents.filter((doc) => !doc.archived) ?? [];
			const decisions = library?.decisions.filter((decision) => !decision.archived) ?? [];
			const results = new SearchIndex({ tasks: snapshot?.tasks ?? [], documents, decisions }).search(options);
			return options.includeReadiness && snapshot ? withSearchReadiness(results, snapshot) : results;
		});
	}

	async loadWorkingCopyTaskIndex(activeTasks?: Task[]): Promise<TaskIdentityIndex> {
		let suppliedActiveTasks = activeTasks;
		while (true) {
			const filesystem = this.fs;
			const backlogRoot = filesystem.backlogDir;
			const [{ activeTasks: localTasks, archivedTasks }] = await Promise.all([
				filesystem.readWorkingCopyTaskLists({
					readActive: suppliedActiveTasks ? async () => suppliedActiveTasks ?? [] : undefined,
				}),
				filesystem.loadConfig(),
			]);
			if (this.fs !== filesystem || backlogRoot !== filesystem.backlogDir) {
				suppliedActiveTasks = undefined;
				continue;
			}
			const index = await this.buildTaskIdentityIndex(localTasks, archivedTasks, [], null, filesystem);
			if (this.fs === filesystem && backlogRoot === filesystem.backlogDir) return index;
			suppliedActiveTasks = undefined;
		}
	}

	async loadWorkingCopyTasks(includeArchived = false): Promise<Task[]> {
		return (await this.loadWorkingCopyTaskIndex()).getTasks(includeArchived);
	}

	private async loadWorkingCopyTask(taskId: string, forMutation: boolean, activeTasks?: Task[]): Promise<Task | null> {
		const index = await this.loadWorkingCopyTaskIndex(activeTasks);
		const resolution = forMutation ? index.resolveForMutation(taskId) : index.resolveForRead(taskId);
		if (resolution.status === "ambiguous") throw new AmbiguousTaskIdError(taskId, resolution.candidates);
		if (resolution.status === "archived") throw new TaskArchivedError(resolution.taskId);
		if (resolution.status === "found") return { ...resolution.task };
		await this.fs.readNamedTask(taskId);
		return null;
	}

	/** Select the lock by stored ID. A local task only needs branch resolution once, under lock.
	 * Other records remain visible to the CLI for validation before a write is refused. */
	async prepareTaskEdit(taskId: string, options: TaskSelectionOptions = {}): Promise<TaskSelection | null> {
		const verifyCheckout = await this.fs.checkoutGuard();
		let beforeScan: ActiveBranchSnapshot | undefined;
		if (options.includeCrossBranch !== false || options.verifyAssignee) {
			const config = await this.fs.loadConfig();
			await this.refreshRemoteRefsForTaskRead(config, this.git, { force: options.verifyAssignee });
			if (options.includeCrossBranch !== false) beforeScan = await this.getActiveBranchSnapshot(config);
		}
		const workingCopy = await this.fs.readWorkingCopyTaskLists({ trackChanges: true });
		const index = await this.buildTaskIdentityIndex(workingCopy.activeTasks, workingCopy.archivedTasks, [], null);
		let result = index.resolveSummary(taskId);
		if (beforeScan && (result.status !== "found" || isReadOnlyTask(result.task))) {
			const snapshot = await this.loadTasksWithStableBranchSnapshot({
				forMutation: true,
				scan: { workingCopy, beforeScan },
			});
			result = snapshot.identityIndex?.resolveSummary(taskId) ?? result;
		}
		if (result.status === "ambiguous") throw new AmbiguousTaskIdError(taskId, result.candidates);
		if (result.status !== "found") {
			await this.fs.readNamedTask(taskId);
			return null;
		}
		return { requestedId: taskId, task: result.task, workingCopy, beforeScan, verifyCheckout };
	}

	private async selectActiveTask(
		target: string | TaskSelection,
		options: TaskSelectionOptions,
	): Promise<TaskSelection | null> {
		// The CLI can prepare the target before it has validated the assignment flags.
		if (typeof target !== "string" && options.verifyAssignee) {
			await this.refreshRemoteRefsForTaskRead(await this.fs.loadConfig(), this.git, { force: true });
		}
		const selection = typeof target === "string" ? await this.prepareTaskEdit(target, options) : target;
		if (!selection || !isReadOnlyTask(selection.task)) return selection;
		// Another branch can supply newer content for a file that is archived in this checkout.
		const archived = selection.workingCopy.archivedTasks.find((row) => taskIdsEqual(row.id, selection.requestedId));
		if (archived) throw new TaskArchivedError(archived.id);
		throw new TaskOnOtherBranchError(selection.task.id, selection.task.branch);
	}

	private async recheckSelection(selection: TaskSelection, linked: Task[] = []): Promise<TaskScan> {
		await selection.verifyCheckout();
		const workingCopy = await this.fs.recheckLockedTasks(selection.workingCopy, [selection.task, ...linked]);
		return { workingCopy, beforeScan: selection.beforeScan };
	}

	/** Lifecycle writes select a file in this checkout. Other branches can
	 * make its identity ambiguous, but cannot supply the file being moved. */
	private async lifecycleTarget(
		taskId: string,
		operation: "active" | "delete" | "restore",
		options: TaskReadOptions,
		phase: "preflight" | "locked",
		scan?: TaskScan,
	): Promise<Task | null> {
		const local = options.includeCrossBranch === false;
		if (phase === "preflight" && !local) await this.refreshRemoteRefsForTaskRead(await this.fs.loadConfig());
		const snapshot: WorkingCopyTaskLists & { identityIndex?: TaskIdentityIndex } = local
			? (scan?.workingCopy ?? (await this.readTaskSnapshot(options)))
			: await this.loadTasksWithStableBranchSnapshot({ forMutation: true, scan });
		const index =
			snapshot.identityIndex ??
			(await this.buildTaskIdentityIndex(snapshot.activeTasks, snapshot.archivedTasks, [], null));
		const target = index.resolveForMutation(taskId);
		if (target.status === "ambiguous") throw new AmbiguousTaskIdError(taskId, target.candidates);
		if (target.status === "archived") {
			if (operation === "active") throw new TaskArchivedError(target.taskId);
			const task = snapshot.archivedTasks.find((row) => taskIdsEqual(row.id, target.taskId));
			if (!task) throw new RecordChangedError(`Task ${taskId}`);
			return { ...task, source: "archived" };
		}
		if (target.status === "found") {
			if (operation !== "active") throw new TaskNotArchivedError(target.task.id, operation);
			return target.task;
		}
		const read = index.resolveSummary(taskId);
		if (read.status === "found") throw new TaskOnOtherBranchError(read.task.id, read.task.branch);
		await this.fs.readNamedTask(taskId);
		return null;
	}

	async getTaskContent(taskId: string): Promise<string | null> {
		const task = await this.fs.loadTask(taskId);
		const filePath = task?.filePath ?? null;
		if (!filePath) return null;
		return await Bun.file(filePath).text();
	}

	/** One project view, with local files kept separate for subsequent mutations. */
	private async readLibraryRecords(scope: LibraryScope): Promise<Library> {
		// A read that is already running may have read a file before another program saved it. Every read that starts later
		// is new enough for this call.
		const earlierRead = this.readingLibrary.get(scope);
		while (true) {
			const fs = this.fs;
			const root = fs.backlogDir;
			const reader = this.contentReader;
			let pending = this.readingLibrary.get(scope);
			if (!pending) {
				pending = fs.loadConfig().then(async (config) => {
					await this.refreshRemoteRefsForTaskRead(config, this.git);
					return reader.read(config, { scope });
				});
				this.readingLibrary.set(scope, pending);
			}
			try {
				const records = await pending;
				if (fs !== this.fs || root !== fs.backlogDir) continue;
				if (pending === earlierRead && !(await records.isUpToDate())) continue;
				return records;
			} finally {
				if (this.readingLibrary.get(scope) === pending) this.readingLibrary.delete(scope);
			}
		}
	}

	/** Filter after selecting a version so an older copy cannot replace a hidden document. */
	async readLibrary(scope: LibraryScope = "all"): Promise<Library> {
		const library = await this.readLibraryRecords(scope);
		return { ...library, documents: library.documents.filter((doc) => !doc.excludedFromBacklog) };
	}

	async readRelatedRecords(
		source?: NonNullable<Task["fieldSources"]>["content"],
		{ documents = true, decisions = true } = {},
	) {
		const records = await this.contentReader.related(source, libraryScope(documents, decisions));
		return { ...records, documents: records.documents.filter((doc) => !doc.excludedFromBacklog) };
	}

	async listDecisions(): Promise<Decision[]> {
		return (await this.readLibrary("decision")).decisions.filter((item) => !item.archived);
	}

	async listArchivedDecisions(): Promise<Decision[]> {
		return (await this.readLibrary("decision")).decisions.filter((item) => item.archived);
	}

	async listDocuments(): Promise<Document[]> {
		return (await this.readLibrary("document")).documents.filter((item) => !item.archived);
	}

	async listArchivedDocuments(): Promise<Document[]> {
		return (await this.readLibrary("document")).documents.filter((item) => item.archived);
	}

	async getDocument(
		documentId: string,
		kind?: DocumentSelectorKind,
		access: "read" | "edit" | "exclusion" = "read",
	): Promise<Document | null> {
		const library =
			access === "read"
				? await this.readLibraryRecords("document")
				: await this.contentReader.read(await this.fs.loadConfig(), { requireComplete: true });
		const item = findDocumentBySelector(
			library.documents,
			documentId,
			(doc) =>
				doc.recordSource
					? `${doc.recordSource.branch}:${doc.recordSource.path}`
					: this.fs.contentRecordProjectPath("document", doc),
			kind,
		);
		if (item?.excludedFromBacklog && access !== "exclusion") return null;
		if (access !== "read" && item?.recordSource)
			throw new RecordRefusedError(`Document ${documentId} is read-only here. Edit it on ${item.recordSource.branch}.`);
		return item;
	}

	async getDecision(decisionId: string, access: "read" | "edit" = "read"): Promise<Decision | null> {
		const library =
			access === "edit"
				? await this.contentReader.read(await this.fs.loadConfig(), { requireComplete: true })
				: await this.readLibrary("decision");
		return this.selectDecision(library, decisionId, access);
	}

	private selectDecision(library: Library, decisionId: string, access: "read" | "edit"): Decision | null {
		const found = findDecisionById(library.decisions, decisionId, (item) =>
			item.recordSource
				? `${item.recordSource.branch}:${item.recordSource.path}`
				: this.fs.contentRecordProjectPath("decision", item),
		);
		if (access === "edit" && found?.recordSource)
			throw new RecordRefusedError(
				`Decision ${decisionId} is read-only here. Edit it on ${found.recordSource.branch}.`,
			);
		return found;
	}

	/** Resolve only files a write in this checkout can target, including the archive. */
	async getStoredDocument(documentId: string, kind?: DocumentSelectorKind): Promise<Document | null> {
		return findDocumentBySelector(
			await this.fs.listStoredDocuments(),
			documentId,
			(document) => this.fs.contentRecordProjectPath("document", document),
			kind,
		);
	}

	async getStoredDecision(decisionId: string): Promise<Decision | null> {
		const [decisions, archivedDecisions] = await Promise.all([
			this.fs.listDecisions(),
			this.fs.listArchivedDecisions(),
		]);
		return findDecisionById([...decisions, ...archivedDecisions], decisionId, (decision) =>
			this.fs.contentRecordProjectPath("decision", decision),
		);
	}

	/**
	 * The workspace of this project. Undefined when the workspace does not list the project any more, or when the project
	 * was opened on its own. A project that was opened on its own but has projects is the root `.` of its own workspace.
	 * Only configured projects are in the workspace, so a name in Markdown never becomes a filesystem path.
	 */
	async recordWorkspace(): Promise<RecordWorkspace | undefined> {
		if (!this.workspaceRoot && !(await this.fs.loadConfig())?.projects?.length) return;
		const { root, projects: configured } = await workspaceRecordLocation(this.workspaceRoot ?? this.fs.rootDir);
		const readable = configured.filter((entry) => !entry.error);
		const here = await realpath(this.fs.rootDir);
		const currentId = here === (await realpath(root)) ? "." : readable.find((entry) => entry.path === here)?.id;
		const openCore = (id: string, path: string): Core => {
			if (id === currentId) return this;
			// Reuse a browser checkout only while it still owns this ID.
			const mounted = this.mountedProject?.(id);
			return mounted?.fs.rootDir === path ? mounted : new Core(path, { workspaceRoot: root });
		};
		const projects: RecordProject[] = [
			{ id: ".", linkName: ".", path: root, open: () => openCore(".", root) },
			...readable.map((entry) => ({
				id: entry.id,
				linkName: findProjectByLinkName(configured, entry.id) === entry ? entry.id : undefined,
				path: entry.path,
				open: () => openCore(entry.id, entry.path),
			})),
		];
		const current = projects.find((project) => project.id === currentId);
		if (!current) return;
		return {
			current,
			projects,
			byLinkName: (name) => (name === undefined ? undefined : projects.find((project) => project.linkName === name)),
		};
	}

	/** Reopening an answer must use its recorded project, even after its old local ID has been reused. */
	async getAnswerDecision(reference: string): Promise<Decision | null> {
		const { project, id } = splitProjectReference(reference);
		if (!project) return this.getStoredDecision(id);
		const scope = await this.recordWorkspace();
		const decision = await scope?.byLinkName(project)?.open().getStoredDecision(id);
		if (!scope || !decision || scope.byLinkName(questionOwner(decision)) !== scope.current) return null;
		return { ...decision, id: projectReference(project, decision.id) };
	}

	/** Detail reads expose source links only while the numbered question still names this decision. */
	async getDecisionForView(decisionId: string): Promise<Decision | null> {
		const decision = await this.getDecision(decisionId);
		const source = decision?.sourceQuestion;
		if (!decision || !source) return decision;
		const sourceProject = questionOwner(decision);
		const scope = sourceProject ? await this.recordWorkspace() : undefined;
		const origin = sourceProject ? scope?.byLinkName(sourceProject)?.open() : this;
		const linkName = scope?.current.linkName;
		// The question of another project can only name this decision with the link name of this project.
		if (!origin || (origin !== this && !linkName)) return { ...decision, sourceQuestion: undefined };
		const reference = projectReference(origin === this ? undefined : linkName, decision.id);
		// Earlier promotions kept the old decision ID on the answer. Its promotion ID still has to match.
		const legacyId =
			!source.projectId && decision.sourceProject && decision.promotionId ? decision.sourceDecisionId : undefined;
		try {
			const tasks =
				decision.recordSource && origin === this
					? (await this.readRelatedRecords(decision.recordSource)).tasks.filter((row) =>
							taskIdsEqual(row.id, source.taskId),
						)
					: undefined;
			const task = tasks
				? tasks.length === 1
					? tasks[0]
					: undefined
				: await origin.loadTaskById(source.taskId, { includeCrossBranch: false });
			const question = task?.questions?.find((q) => q.index === source.index);
			if (
				question?.decisionId &&
				question.promotionId === decision.promotionId &&
				(decisionReferenceKey(question.decisionId) === decisionReferenceKey(reference) ||
					(legacyId && decisionReferenceKey(question.decisionId) === decisionReferenceKey(legacyId)))
			)
				return decision;
		} catch (error) {
			if (!isAmbiguousIdError(error) && !(error instanceof UnreadableTaskFileError)) throw error;
		}
		return { ...decision, sourceQuestion: undefined };
	}

	async getDecisionDetail(decisionId: string, options: { readOnly?: boolean } = {}): Promise<DecisionDetail | null> {
		const decision = await this.getDecisionForView(decisionId);
		if (!decision) return null;
		const [statuses, related] = await Promise.all([
			this.getDecisionStatuses(),
			this.readRelatedRecords(decision.recordSource),
		]);
		const referencedBy = await computeRecordBacklinks(this, decision, related);
		return {
			decision,
			capabilities: resolveDecisionCapabilities(decision, statuses, options.readOnly),
			lineage: buildDecisionLineage(decision, related.decisions),
			referencedBy,
		};
	}

	async getDocumentDetail(
		selector: string,
		kind?: DocumentSelectorKind,
		options: { readOnly?: boolean } = {},
	): Promise<DocumentDetail | null> {
		const document = await this.getDocument(selector, kind);
		if (!document) return null;
		const referencedBy = await computeRecordBacklinks(this, document);
		return {
			document,
			capabilities: resolveDocumentCapabilities(document, options.readOnly),
			referencedBy,
		};
	}

	/**
	 * What `backlog doc view` prints and the interactive viewer shows for a document: its file as it
	 * is stored and, for an archived document, {@link ARCHIVED_DOCUMENT_NOTICE} on a line above it.
	 * Null when no document claims the ID or its file cannot be read.
	 */
	async getDocumentViewText(selector: string | Document): Promise<string | null> {
		const document = typeof selector === "string" ? await this.getDocument(selector) : selector;
		if (!document) return null;

		let content: string;
		try {
			content = await this.contentReader.sourceText(document);
		} catch {
			return null;
		}
		return document.archived ? `${ARCHIVED_DOCUMENT_NOTICE}\n\n${content}` : content;
	}

	/**
	 * Re-point this Core instance to a different project root.
	 * Disposes caches and re-creates FileSystem / GitOperations.
	 */
	reinitializeProjectRoot(projectRoot: string): void {
		this.projectGeneration += 1;
		this.disposeSearchService();
		this.disposeContentStore();
		this.fs = new FileSystem(projectRoot);
		this.git = new GitOperations(projectRoot, null, () => this.fs.loadConfig());
		this.branchTaskLoader = new BranchTaskLoader(this.git);
		this.recordIds = new RecordIds(this.fs, this.git);
		this.contentReader = new ContentReader(this.fs, this.git);
		this.readingLibrary.clear();
	}

	disposeSearchService(): void {
		if (this.searchService) {
			this.searchService.dispose();
			this.searchService = undefined;
		}
	}

	disposeContentStore(): void {
		this.stopLiveUpdates?.();
		this.stopLiveUpdates = undefined;
		if (this.contentStore) {
			this.contentStore.dispose();
			this.contentStore = undefined;
		}
		this.activeBranchFingerprint = null;
		this.activeBranchSnapshotPromise = null;
		this.activeBranchRefreshPromise = null;
		this.remoteRefRefreshPromise = null;
		this.lastRemoteRefRefreshAt = 0;
	}

	// Backward compatibility aliases
	get filesystem() {
		return this.fs;
	}

	get gitOps() {
		return this.git;
	}

	async ensureConfigLoaded(): Promise<void> {
		try {
			const config = await this.fs.loadConfig();
			this.git.setConfig(config);
		} catch (error) {
			// A config value Backlog refuses to read is the user's to fix and must reach the command;
			// only the recoverable git-configuration failures this guard exists for are suppressed.
			if (isConfigValueError(error)) {
				throw error;
			}
			// Config loading failed, git operations will work with null config
			if (process.env.DEBUG) {
				console.warn("Failed to load config for git operations:", error);
			}
		}
	}

	async shouldAutoCommit(overrideValue?: boolean): Promise<boolean> {
		const config = await this.fs.loadConfig();
		this.git.setConfig(config);
		if (config?.filesystemOnly) {
			return false;
		}
		// If override is explicitly provided, use it
		if (overrideValue !== undefined) {
			return overrideValue;
		}
		// Otherwise, check config (default to false for safety)
		return config?.autoCommit ?? false;
	}

	async getGitOps() {
		await this.ensureConfigLoaded();
		return this.git;
	}

	// ID generation
	/**
	 * Generates the next ID for a given entity type.
	 *
	 * @param type - The entity type (Task, Draft, Document, Decision, Milestone). Defaults to Task.
	 * @param parent - Optional parent ID for subtask generation (only applicable for tasks).
	 * @returns The next available ID (e.g., "task-42", "draft-5", "doc-3", "m-0")
	 *
	 * Folder scanning by type:
	 * - Task: /tasks and the archived task directories, cross-branch (if enabled), remote (if enabled)
	 * - Draft: /drafts only
	 * - Document: /docs and the archived documents
	 * - Decision: /decisions and the archived decisions
	 * - Milestone: /milestones and the archived milestones
	 */
	async generateNextId(type: EntityType = EntityType.Task, parent?: string): Promise<string> {
		return (await this.allocateRecord(type, parent)).id;
	}

	private async allocateRecord(type: EntityType, parent?: string) {
		const config = await this.fs.loadConfig();
		const prefix = getPrefixForType(type, config ?? undefined);

		// Collect existing IDs based on entity type
		const { ids: allIds, positions } = await this.recordIds.collect(type, config);

		if (parent) {
			// Subtask generation (only applicable for tasks)
			const normalizedParent = allIds.find((id) => taskIdsEqual(parent, id)) ?? normalizeTaskId(parent);
			return { id: generateNextSubtaskId(allIds, normalizedParent, prefix, config?.zeroPaddedIds), positions };
		}

		if (type === EntityType.Milestone) {
			// The first milestone is m-0, and milestone numbers are never padded.
			return { id: generateNextPrefixedId(allIds, prefix, undefined, 0).toLowerCase(), positions };
		}

		const nextId = generateNextPrefixedId(allIds, prefix, config?.zeroPaddedIds);
		const id = type === EntityType.Document || type === EntityType.Decision ? nextId.toLowerCase() : nextId;
		return { id, positions };
	}

	async getOccupiedIds(type: EntityType): Promise<string[]> {
		return (await this.recordIds.collect(type, await this.fs.loadConfig())).ids;
	}

	/** Perform network work and read immutable reservations before entering a write lock. */
	async prepareAllocation(type: EntityType): Promise<void> {
		if (type === EntityType.Draft) return;
		const config = await this.fs.loadConfig();
		await this.refreshRemoteRefsForTaskRead(config, this.git, { force: true });
		await this.recordIds.collect(type, config, true);
	}

	private async writePreparedTask(task: Task, isDraft: boolean, author?: string): Promise<string> {
		if (isDraft) {
			task.status = "Draft";
			normalizeAssignee(task);
			return await this.fs.saveDraft(task);
		}

		normalizeAssignee(task);
		recordEnteredBoard(task, author);
		return await this.fs.saveTask(task);
	}

	private async finalizeCreatedTask(
		task: Task,
		filepath: string,
		isDraft: boolean,
		autoCommit: boolean,
		write?: CreatedTaskWrite,
	): Promise<Task | null> {
		const savedTask = isDraft ? await this.fs.loadDraft(task.id) : await this.fs.loadTask(task.id);

		if (!isDraft && this.contentStore && savedTask) {
			this.contentStore.upsertTask(savedTask);
		}

		if (autoCommit) {
			if (isDraft) {
				await this.git.addFile(filepath);
				if (write) write.generatedIndexEntries = await this.git.getIndexEntries(filepath);
				await this.git.commitTaskChange(task.id, `Create draft ${task.id}`, filepath);
			} else {
				await this.git.addAndCommitTaskFile(task.id, filepath, "create", (entries) => {
					if (write) write.generatedIndexEntries = entries;
				});
			}
		}

		return savedTask;
	}

	private async readFileIfPresent(filePath: string): Promise<Buffer | null> {
		try {
			return await readFile(filePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	}

	private async rollbackCreatedTask(write: CreatedTaskWrite): Promise<CreatedTaskRollbackResult> {
		let indexRestored = true;
		if (write.generatedIndexEntries) {
			indexRestored = await this.git.restoreFileIndex(
				write.filePath,
				write.generatedIndexEntries,
				write.previousIndexEntries ?? [],
			);
		}

		// A create adds one new file and touches no other, so undoing it means removing that file.
		// A file that no longer holds what the create wrote is left for the user.
		const currentContent = await this.readFileIfPresent(write.filePath);
		const stillOwnsCreatedPath = currentContent?.equals(write.createdContent) ?? false;
		let workingPathRestored = false;
		if (currentContent === null) {
			workingPathRestored = true;
		} else if (stillOwnsCreatedPath && indexRestored) {
			await unlink(write.filePath);
			workingPathRestored = true;
		}

		if (this.contentStore) {
			await this.contentStore.refreshTasks();
		}

		return { indexRestored, workingPathRestored };
	}

	async createTaskFromInput(input: TaskCreateInput, autoCommit?: boolean): Promise<{ task: Task; filePath?: string }> {
		if (!input.title || input.title.trim().length === 0) {
			throw new Error("Title is required to create a task.");
		}
		assertSectionInputsSafe(input);

		// Determine if this is a draft BEFORE generating the ID
		const requestedStatus = input.status?.trim();
		const isDraft = requestedStatus?.toLowerCase() === "draft";
		const requestedParentTaskId = input.parentTaskId?.trim();

		// Generate ID with appropriate entity type - drafts get DRAFT-X, tasks get TASK-X
		const entityType = isDraft ? EntityType.Draft : EntityType.Task;

		const normalizedLabels = normalizeStringList(input.labels) ?? [];
		const normalizedAssignees = normalizeStringList(input.assignee) ?? [];
		const normalizedDependencies = parseDelimitedStringList(input.dependencies) ?? [];
		const normalizedReferences = normalizeStringList(input.references) ?? [];
		const normalizedDocumentation = normalizeStringList(input.documentation) ?? [];
		const normalizedDecisions = normalizeDecisionReferenceList(normalizeStringList(input.decisions));
		const normalizedModifiedFiles = normalizeStringList(input.modifiedFiles) ?? [];
		const dueDate = normalizeDueDate(input.dueDate, "Due date");

		let status = "";
		if (requestedStatus) {
			if (isDraft) {
				status = "Draft";
			} else {
				status = await this.requireCanonicalStatus(requestedStatus);
			}
		}

		const priority = await this.normalizePriority(input.priority);
		const type = await this.normalizeTaskType(input.type);
		const milestone = await this.normalizeMilestone(input.milestone);
		const createdDate = formatUtcTimestamp();
		if (
			input.ordinal !== undefined &&
			(typeof input.ordinal !== "number" || !Number.isFinite(input.ordinal) || input.ordinal < 0)
		) {
			throw new Error("Ordinal must be a non-negative number.");
		}

		const acceptanceCriteriaItems = Array.isArray(input.acceptanceCriteria)
			? input.acceptanceCriteria
					.map((criterion, index) => ({
						index: index + 1,
						text: normalizeAcceptanceCriterionText(String(criterion.text ?? "")),
						checked: Boolean(criterion.checked),
					}))
					.filter((criterion) => criterion.text.length > 0)
			: [];
		const config = await this.fs.loadConfig();
		const definitionOfDoneItems = buildDefinitionOfDoneItems({
			defaults: config?.definitionOfDone,
			add: input.definitionOfDoneAdd,
			disableDefaults: input.disableDefinitionOfDoneDefaults,
		});
		const resolvedStatus = isDraft ? "Draft" : status || config?.defaultStatus || FALLBACK_STATUS;
		// An absent assignee means "no opinion" and takes the configured default; an explicit
		// assignee replaces it entirely, and an explicit empty list means "unassigned".
		const resolvedAssignees =
			input.assignee === undefined ? (normalizeStringList(config?.defaultAssignee) ?? []) : normalizedAssignees;
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);

		await this.prepareAllocation(entityType);
		const { task, write } = await this.withCreateLock(async () => {
			const parentTaskId = requestedParentTaskId
				? await this.resolveParentTaskIdForCreate(requestedParentTaskId)
				: undefined;
			const { id, positions } = await this.allocateRecord(entityType, isDraft ? undefined : parentTaskId);
			// Validated inside the create lock, against the allocated identity: a record can hold a
			// dangling dependency on exactly this not-yet-existing ID, so materializing it with a
			// dependency pointing back would store a cycle that no later edit could have created.
			const { valid: validDependencies, invalid: invalidDependencies } = await validateDependencies(
				normalizedDependencies,
				this,
				{
					id,
					title: input.title.trim(),
					status: resolvedStatus,
					assignee: [],
					createdDate,
					labels: [],
					dependencies: [],
				},
			);
			if (invalidDependencies.length > 0) {
				throw formatMissingDependenciesError(invalidDependencies);
			}
			const ordinal = this.resolveCreateOrdinal(input.ordinal, isDraft, positions);
			const task: Task = {
				id,
				title: input.title.trim(),
				status: resolvedStatus,
				assignee: resolvedAssignees,
				labels: normalizedLabels,
				dependencies: validDependencies,
				references: normalizedReferences,
				documentation: normalizedDocumentation,
				...(normalizedDecisions.length > 0 && { decisions: normalizedDecisions }),
				modifiedFiles: normalizedModifiedFiles,
				rawContent: input.rawContent ?? "",
				createdDate,
				...(dueDate && { dueDate }),
				...(parentTaskId && { parentTaskId }),
				...(priority && { priority }),
				...(type && { type }),
				...(typeof ordinal === "number" && { ordinal }),
				...(milestone && { milestone }),
				...(typeof input.description === "string" && { description: input.description }),
				...(typeof input.implementationPlan === "string" && { implementationPlan: input.implementationPlan }),
				...(typeof input.implementationNotes === "string" && { implementationNotes: input.implementationNotes }),
				...(typeof input.finalSummary === "string" && { finalSummary: input.finalSummary }),
				...(acceptanceCriteriaItems.length > 0 && { acceptanceCriteriaItems }),
				...(definitionOfDoneItems && definitionOfDoneItems.length > 0 && { definitionOfDoneItems }),
			};

			if (!isDraft) this.checkTaskCompletion(task, config?.statuses ?? DEFAULT_STATUSES, input.force);
			const targetPath = await this.fs.getTaskWritePath(task, isDraft);
			const previousIndexEntries = autoCommitEnabled ? await this.git.getIndexEntries(targetPath) : undefined;
			const filePath = await this.writePreparedTask(task, isDraft, input.author);
			const createdContent = await readFile(filePath);
			const write: CreatedTaskWrite = {
				filePath,
				createdContent,
				previousIndexEntries,
			};
			return {
				task,
				write,
			};
		});

		try {
			const savedTask = await this.finalizeCreatedTask(task, write.filePath, isDraft, autoCommitEnabled, write);
			return { task: savedTask ?? task, filePath: write.filePath };
		} catch (error) {
			let rollback: CreatedTaskRollbackResult;
			try {
				rollback = await this.rollbackCreatedTask(write);
			} catch (rollbackError) {
				const message = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
				throw new Error(`Task creation failed and cleanup also failed: ${message}`, { cause: error });
			}
			if (!rollback.workingPathRestored || !rollback.indexRestored) {
				if (!rollback.indexRestored) {
					throw new Error(
						`Task creation failed, and Backlog no longer owned the staged entry for ${write.filePath}. The task file and staged Git state were preserved, ${task.id} remains in use, and manual Git review is required before retrying.`,
						{ cause: error },
					);
				}
				throw new Error(
					`Task creation failed, and cleanup could not safely remove the changed file at ${write.filePath}. Your changes were preserved. Review or remove the preserved file before retrying because ${task.id} remains in use.`,
					{ cause: error },
				);
			}
			throw error;
		}
	}

	/**
	 * Resolve `--parent` against the working copy, the same corpus the parent filter and task reads
	 * use, so one ID cannot be an acceptable parent for a child that no task command can then show.
	 */
	private async resolveParentTaskIdForCreate(parentTaskId: string): Promise<string> {
		const parentTask = await this.loadTaskById(parentTaskId, { includeCrossBranch: false });
		if (!parentTask) {
			const config = await this.fs.loadConfig();
			const canonicalParent = canonicalTaskId(parentTaskId, config?.prefixes?.task ?? "task");
			throw new Error(
				`Parent task ${canonicalParent} not found. ${LOCAL_TASK_LOOKUP_HINT} Use an existing task ID with --parent; use --milestone to assign a task to a milestone.`,
			);
		}
		return parentTask.id;
	}

	async createTask(task: Task, autoCommit?: boolean): Promise<string> {
		if (!task.status) {
			const config = await this.fs.loadConfig();
			task.status = config?.defaultStatus || FALLBACK_STATUS;
		}

		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const filepath = await this.writePreparedTask(task, false);
		await this.finalizeCreatedTask(task, filepath, false, autoCommitEnabled);

		return filepath;
	}

	/** A complete replacement must still describe the file its caller read. */
	async updateTask(task: Task, autoCommit?: boolean): Promise<string> {
		return this.fs.withTaskLock(task, async () => {
			const original = await this.loadWorkingCopyTask(task.id, true);
			if (!original || original.filePath !== task.filePath) throw new RecordChangedError(`Task ${task.id}`);
			assertRevision(`Task ${task.id}`, original.fileRevision, task.fileRevision);
			if (!sameField(task, original, "assignee"))
				throw new RecordRefusedError("Use task edit to change an assignment.");
			return (await this.saveLockedTask(task, autoCommit, { original })).filePath;
		});
	}

	private checkTaskCompletion(
		task: Task,
		statuses: readonly string[],
		force?: boolean,
		edit?: { original: Task; visible: Task },
	): void {
		if (force === true) return;
		// A status-only edit keeps the displayed checklist, even when it comes from another
		// checkout. An editor that changes the text publishes its own resulting checklist.
		const checklist =
			edit?.visible.fieldSources?.content && sameField(task, edit.original, "content") ? edit.visible : task;
		if (needsCompletionOverride(checklist, task.status, statuses, edit?.visible.status)) {
			throw new TaskCompletionConflict(checklist, task.status);
		}
	}

	private checkContentEdit(next: Task, original: Task, visible?: Task): void {
		const source = visible?.fieldSources?.content;
		if (source && !sameField(next, original, "content")) {
			throw new RecordRefusedError(
				`Task ${original.id} has different text here. Edit the displayed version on branch "${source.branch}".`,
			);
		}
	}

	/** Read just the files being written, once per board batch. A sibling
	 * edit may be discovered only after this save, when the old mtime is gone. */
	private async taskWriteBases(tasks: Task[]): Promise<Map<Task, Task>> {
		const bases = new Map<Task, Task>();
		if (!(await this.fs.getGitCheckout())) return bases;
		const paths = new Map<string, Task>();
		for (const task of tasks) {
			if (!task.filePath || !task.lastModified) continue;
			const path = relative(this.fs.rootDir, task.filePath).split(sep).join("/");
			paths.set(`HEAD:./${path}`, task);
		}
		const stored = await this.git.readBlobs([...paths.keys()]);
		for (const [path, content] of stored) {
			const task = paths.get(path);
			if (!task) continue;
			const committed = normalizeTaskIdentity(parseTask(content));
			bases.set(task, preserveManualChanges(task, committed));
		}
		return bases;
	}

	/** `saved` is the task as a read of its new file gives it. After the save, use it in place of `task`. */
	private async saveLockedTask(
		task: Task,
		autoCommit: boolean | undefined,
		edit: { original: Task; visible?: Task; input?: TaskUpdateInput },
		bases?: Map<Task, Task>,
	): Promise<{ filePath: string; saved: Task }> {
		normalizeAssignee(task);
		const originals = bases ?? (await this.taskWriteBases([edit.original]));
		const originalTask = originals.get(edit.original) ?? edit.original;
		this.checkContentEdit(task, originalTask, edit.visible);
		const oldStatus = statusBefore(originalTask, edit.visible, edit.input);
		const newStatus = task.status ?? "";
		let callback: StatusCallbackOptions | undefined;
		if (oldStatus !== newStatus) {
			const command = task.onStatusChange ?? (await this.fs.loadConfig())?.onStatusChange;
			if (command) {
				callback = { command, taskId: task.id, oldStatus, newStatus, taskTitle: task.title, cwd: this.fs.rootDir };
				const move = edit.input?.workspaceMove;
				if (move) confirmWorkspaceCommand(callback, move.confirmedHook);
			}
		}

		if (recordFieldChanges(originalTask, task, edit?.visible, edit?.input)) {
			task.updatedDate = formatUtcTimestamp();
		} else if (originalTask?.updatedDate) {
			task.updatedDate = originalTask.updatedDate;
		} else {
			delete task.updatedDate;
		}

		const previousPath = task.filePath;
		const filePath = await this.fs.saveTask(task);
		// `task` still has the old `rawContent`, and the file can store a value in another form, such as trimmed text.
		const saved = taskWithDetails(await this.fs.readActiveTaskFile(filePath));
		if (await this.shouldAutoCommit(autoCommit)) {
			if (previousPath && previousPath !== filePath) {
				try {
					const paths = await this.stageTaskEdit(filePath, previousPath);
					await this.git.commitFiles(`Update task ${task.id}`, paths);
				} catch (error) {
					throw new ChangeNotCommittedError(`Task ${task.id} was renamed`, error);
				}
			} else {
				try {
					await this.git.addAndCommitTaskFile(task.id, filePath, "update");
				} catch (error) {
					throw new ChangeNotCommittedError(`Task ${task.id} was saved`, error);
				}
			}
		}

		if (callback) await this.executeStatusChangeCallback(callback);

		return { filePath, saved };
	}

	/** Called inside the graph lock after the caller has refreshed remote refs. */
	async readDependencySnapshot(scan?: TaskScan): Promise<TaskCorpusSnapshot> {
		return this.loadTasksWithStableBranchSnapshot({ forMutation: true, verifyDependencies: true, scan });
	}

	/**
	 * Applies the fields of an edit to `task`. It does not check `expectedRevision`: the caller must do that first, under
	 * the lock, with `loadTaskForEdit` for a task or `assertRevision` for a draft.
	 */
	private async applyTaskUpdateInput(
		task: Task,
		requested: TaskUpdateInput,
		statusResolver: (status: string) => Promise<string>,
		{ snapshot, visible = task }: { snapshot?: TaskCorpusSnapshot; visible?: Task } = {},
	): Promise<{ input: TaskUpdateInput; mutated: boolean }> {
		const input = withLabelEdits(requested, visible);
		assertSectionInputsSafe(input);
		if (
			input.acceptanceCriteria !== undefined ||
			input.removeAcceptanceCriteria?.length ||
			input.checkAcceptanceCriteria?.length ||
			input.uncheckAcceptanceCriteria?.length
		) {
			assertValidChecklistMarks(task.rawContent ?? "", "AC");
		}
		if (
			input.removeDefinitionOfDone?.length ||
			input.checkDefinitionOfDone?.length ||
			input.uncheckDefinitionOfDone?.length
		) {
			assertValidChecklistMarks(task.rawContent ?? "", "DOD");
		}
		let mutated = false;

		const applyStringField = (
			value: string | undefined,
			current: string | undefined,
			assign: (next: string) => void,
		) => {
			if (typeof value === "string") {
				const next = value;
				if ((current ?? "") !== next) {
					assign(next);
					mutated = true;
				}
			}
		};

		if (input.title !== undefined) {
			const trimmed = input.title.trim();
			if (trimmed.length === 0) {
				throw new Error("Title cannot be empty.");
			}
			if (task.title !== trimmed) {
				task.title = trimmed;
				mutated = true;
			}
		}

		applyStringField(input.description, task.description, (next) => {
			task.description = next;
		});

		if (input.dueDate !== undefined) {
			const dueDate = input.dueDate === null ? undefined : normalizeDueDate(input.dueDate, "Due date");
			if (task.dueDate !== dueDate) {
				if (dueDate) task.dueDate = dueDate;
				else delete task.dueDate;
				mutated = true;
			}
		}

		if (input.status !== undefined) {
			const canonicalStatus = await statusResolver(input.status);
			if ((task.status ?? "") !== canonicalStatus) {
				task.status = canonicalStatus;
				mutated = true;
			}
		}

		if (input.priority !== undefined) {
			const normalizedPriority = await this.normalizePriority(String(input.priority));
			if (task.priority !== normalizedPriority) {
				task.priority = normalizedPriority;
				mutated = true;
			}
		}

		if (input.type !== undefined) {
			const normalizedType = await this.normalizeTaskType(String(input.type));
			if (task.type !== normalizedType) {
				task.type = normalizedType;
				mutated = true;
			}
		}

		if (input.milestone !== undefined) {
			const milestone = await this.normalizeMilestone(input.milestone);
			if (task.milestone !== milestone) {
				if (milestone) task.milestone = milestone;
				else delete task.milestone;
				mutated = true;
			}
		}

		if (input.ordinal !== undefined) {
			if (typeof input.ordinal !== "number" || !Number.isFinite(input.ordinal) || input.ordinal < 0) {
				throw new Error("Ordinal must be a non-negative number.");
			}
			if (task.ordinal !== input.ordinal) {
				task.ordinal = input.ordinal;
				mutated = true;
			}
		}

		if (input.assignee !== undefined) {
			const sanitizedAssignee = normalizeStringList(input.assignee) ?? [];
			if (!stringArraysEqual(sanitizedAssignee, task.assignee ?? [])) {
				task.assignee = sanitizedAssignee;
				mutated = true;
			}
		}

		if (input.labels !== undefined) {
			const next = normalizeStringList(input.labels) ?? [];
			if (!stringArraysEqual(task.labels ?? [], next)) {
				task.labels = next;
				mutated = true;
			}
		}

		const resolveDependencies = async (): Promise<void> => {
			let currentDependencies = [...(task.dependencies ?? [])];

			if (input.dependencies !== undefined) {
				const normalized = parseDelimitedStringList(input.dependencies) ?? [];
				const { valid, invalid } = await validateDependencies(normalized, this, task, snapshot);
				if (invalid.length > 0) {
					throw formatMissingDependenciesError(invalid);
				}
				if (!stringArraysEqual(valid, currentDependencies)) {
					currentDependencies = valid;
					mutated = true;
				}
			}

			if (input.addDependencies && input.addDependencies.length > 0) {
				const additions = parseDelimitedStringList(input.addDependencies) ?? [];
				const { valid, invalid } = await validateDependencies(additions, this, task, snapshot);
				if (invalid.length > 0) {
					throw formatMissingDependenciesError(invalid);
				}
				// Stored dependencies may use another spelling of the same ID (task-2 and TASK-2).
				for (const dep of valid) {
					if (!currentDependencies.some((existing) => taskIdsEqual(existing, dep))) {
						currentDependencies.push(dep);
						mutated = true;
					}
				}
			}

			if (input.removeDependencies && input.removeDependencies.length > 0) {
				const removals = parseDelimitedStringList(input.removeDependencies) ?? [];
				const filtered = currentDependencies.filter((dep) => !removals.some((removal) => taskIdsEqual(removal, dep)));
				if (!stringArraysEqual(filtered, currentDependencies)) {
					currentDependencies = filtered;
					mutated = true;
				}
			}

			task.dependencies = currentDependencies;
		};

		await resolveDependencies();

		const applyListEdit = (
			field: "references" | "documentation" | "decisions" | "modifiedFiles",
			current: string[],
			edit: { replace?: string[]; add?: string[]; remove?: string[] },
		): void => {
			const next = editStringList(current, edit);
			if (!stringArraysEqual(next, current)) {
				task[field] = next;
				mutated = true;
			}
		};

		applyListEdit("references", task.references ?? [], {
			replace: input.references,
			add: input.addReferences,
			remove: input.removeReferences,
		});
		applyListEdit("documentation", task.documentation ?? [], {
			replace: input.documentation,
			add: input.addDocumentation,
			remove: input.removeDocumentation,
		});
		// Decision IDs are compared in their canonical spelling, so "#1" and "decision-1" are the same entry.
		applyListEdit("decisions", normalizeDecisionReferenceList(task.decisions), {
			replace: input.decisions === undefined ? undefined : normalizeDecisionReferenceList(input.decisions),
			add: normalizeDecisionReferenceList(input.addDecisions),
			remove: normalizeDecisionReferenceList(input.removeDecisions),
		});
		applyListEdit("modifiedFiles", task.modifiedFiles ?? [], {
			replace: input.modifiedFiles,
			add: input.addModifiedFiles,
			remove: input.removeModifiedFiles,
		});

		const sanitizeAppendInput = (values: string[] | undefined): string[] => {
			if (!values) return [];
			return values.map((value) => String(value).trim()).filter((value) => value.length > 0);
		};

		const appendBlock = (
			existing: string | undefined,
			additions: string[] | undefined,
		): { value?: string; changed: boolean } => {
			const sanitizedAdditions = (additions ?? [])
				.map((value) => String(value).trim())
				.filter((value) => value.length > 0);
			if (sanitizedAdditions.length === 0) {
				return { value: existing, changed: false };
			}
			const current = (existing ?? "").trim();
			const additionBlock = sanitizedAdditions.join("\n\n");
			if (current.length === 0) {
				return { value: additionBlock, changed: true };
			}
			return { value: `${current}\n\n${additionBlock}`, changed: true };
		};

		const sanitizeCommentInput = (value: TaskCommentInput | string): TaskCommentInput => {
			const comment = typeof value === "string" ? { body: value } : value;
			const body = String(comment.body ?? "")
				.replace(/\r\n/g, "\n")
				.trim();
			const author = comment.author?.replace(/\s+/g, " ").trim();
			const createdDate = comment.createdDate?.trim();
			const error = commentInputError({ body, author, createdDate });
			if (error) throw new Error(error);
			return { body, author, createdDate: createdDate || undefined };
		};

		if (input.clearImplementationPlan) {
			if (task.implementationPlan !== undefined) {
				task.implementationPlan = "";
				mutated = true;
			}
		}

		applyStringField(input.implementationPlan, task.implementationPlan, (next) => {
			task.implementationPlan = next;
		});

		const planAppends = sanitizeAppendInput(input.appendImplementationPlan);
		if (planAppends.length > 0) {
			const { value, changed } = appendBlock(task.implementationPlan, planAppends);
			if (changed) {
				task.implementationPlan = value;
				mutated = true;
			}
		}

		if (input.clearImplementationNotes) {
			if (task.implementationNotes !== undefined) {
				task.implementationNotes = "";
				mutated = true;
			}
		}

		applyStringField(input.implementationNotes, task.implementationNotes, (next) => {
			task.implementationNotes = next;
		});

		const notesAppends = sanitizeAppendInput(input.appendImplementationNotes);
		if (notesAppends.length > 0) {
			const { value, changed } = appendBlock(task.implementationNotes, notesAppends);
			if (changed) {
				task.implementationNotes = value;
				mutated = true;
			}
		}

		if (input.askQuestion !== undefined || input.answerQuestion !== undefined) {
			if (input.askQuestion !== undefined && input.answerQuestion !== undefined) {
				throw new Error("Ask or answer one question at a time.");
			}
			const entry = input.askQuestion ?? input.answerQuestion;
			const body = typeof entry?.body === "string" ? entry.body.replace(/\r\n?/g, "\n").trim() : "";
			if (!body) throw new Error("A task question or answer cannot be empty.");
			if (entry?.author !== undefined && typeof entry.author !== "string") throw new Error("The author must be text.");
			const author = entry?.author?.replace(/\s+/g, " ").trim();
			const message = { body, createdDate: formatUtcTimestamp(), ...(author && { author }) };
			const questions = task.questions ?? [];
			if (input.answerQuestion) {
				const { index } = input.answerQuestion;
				const question = questions.find((q) => q.index === index);
				if (!question) throw new Error(`Question Q${index} not found on ${task.id}.`);
				task.questions = questions.map((q) => (q === question ? { ...q, answers: [...q.answers, message] } : q));
			} else {
				const index = questions.reduce((highest, q) => Math.max(highest, q.index), 0) + 1;
				if (!Number.isSafeInteger(index)) throw new Error("No question number is available on this task.");
				task.questions = [...questions, { index, ...message, answers: [] }];
			}
			mutated = true;
		}

		if (input.appendComments && input.appendComments.length > 0) {
			const currentComments = Array.isArray(task.comments) ? task.comments.map((comment) => ({ ...comment })) : [];
			let nextIndex = currentComments.length > 0 ? Math.max(...currentComments.map((comment) => comment.index)) + 1 : 1;
			const createdDate = formatUtcTimestamp();
			for (const value of input.appendComments) {
				const sanitized = sanitizeCommentInput(value);
				currentComments.push({
					index: nextIndex++,
					body: sanitized.body,
					createdDate: sanitized.createdDate ?? createdDate,
					...(sanitized.author && { author: sanitized.author }),
				});
				mutated = true;
			}
			if (mutated) {
				task.comments = currentComments;
			}
		}

		if (input.clearFinalSummary) {
			if (task.finalSummary !== undefined) {
				task.finalSummary = "";
				mutated = true;
			}
		}

		applyStringField(input.finalSummary, task.finalSummary, (next) => {
			task.finalSummary = next;
		});

		const finalSummaryAppends = sanitizeAppendInput(input.appendFinalSummary);
		if (finalSummaryAppends.length > 0) {
			const { value, changed } = appendBlock(task.finalSummary, finalSummaryAppends);
			if (changed) {
				task.finalSummary = value;
				mutated = true;
			}
		}

		let acceptanceCriteria = Array.isArray(task.acceptanceCriteriaItems)
			? task.acceptanceCriteriaItems.map((criterion) => ({ ...criterion }))
			: [];

		const rebuildIndices = () => {
			acceptanceCriteria = acceptanceCriteria.map((criterion, index) => ({
				...criterion,
				index: index + 1,
			}));
		};

		if (input.acceptanceCriteria !== undefined) {
			const unmatchedCriteria = [...acceptanceCriteria];
			const sanitized = input.acceptanceCriteria
				.map((criterion) => ({
					text: normalizeAcceptanceCriterionText(String(criterion.text ?? "")),
					checked: criterion.checked,
				}))
				.filter((criterion) => criterion.text.length > 0)
				.map((criterion, index) => {
					const matchIndex = unmatchedCriteria.findIndex((previous) => previous.text.trim() === criterion.text);
					const previous = matchIndex < 0 ? undefined : unmatchedCriteria.splice(matchIndex, 1)[0];
					return {
						index: index + 1,
						text: criterion.text,
						checked: typeof criterion.checked === "boolean" ? criterion.checked : (previous?.checked ?? false),
					};
				});
			acceptanceCriteria = sanitized;
			mutated = true;
		}

		if (input.addAcceptanceCriteria && input.addAcceptanceCriteria.length > 0) {
			const additions = input.addAcceptanceCriteria
				.map((criterion) =>
					normalizeAcceptanceCriterionText(typeof criterion === "string" ? criterion : String(criterion.text ?? "")),
				)
				.filter((text) => text.length > 0);
			let index =
				acceptanceCriteria.length > 0 ? Math.max(...acceptanceCriteria.map((criterion) => criterion.index)) + 1 : 1;
			for (const text of additions) {
				acceptanceCriteria.push({ index: index++, text, checked: false });
				mutated = true;
			}
		}

		if (input.removeAcceptanceCriteria && input.removeAcceptanceCriteria.length > 0) {
			const removalSet = new Set(input.removeAcceptanceCriteria);
			const beforeLength = acceptanceCriteria.length;
			acceptanceCriteria = acceptanceCriteria.filter((criterion) => !removalSet.has(criterion.index));
			if (acceptanceCriteria.length === beforeLength) {
				throw new Error(
					`Acceptance criterion ${Array.from(removalSet)
						.map((index) => `#${index}`)
						.join(", ")} not found. ${formatAvailableIndexHint(
						acceptanceCriteria,
						"No acceptance criteria are defined.",
					)}`,
				);
			}
			mutated = true;
			rebuildIndices();
		}

		const toggleCriteria = (indices: number[] | undefined, checked: boolean) => {
			if (!indices || indices.length === 0) return;
			const missing: number[] = [];
			for (const index of indices) {
				const criterion = acceptanceCriteria.find((item) => item.index === index);
				if (!criterion) {
					missing.push(index);
					continue;
				}
				if (criterion.checked !== checked) {
					criterion.checked = checked;
					mutated = true;
				}
			}
			if (missing.length > 0) {
				const label = missing.map((index) => `#${index}`).join(", ");
				throw new Error(
					`Acceptance criterion ${label} not found. ${formatAvailableIndexHint(
						acceptanceCriteria,
						"No acceptance criteria are defined.",
					)}`,
				);
			}
		};

		toggleCriteria(input.checkAcceptanceCriteria, true);
		toggleCriteria(input.uncheckAcceptanceCriteria, false);

		task.acceptanceCriteriaItems = acceptanceCriteria;

		let definitionOfDone = Array.isArray(task.definitionOfDoneItems)
			? task.definitionOfDoneItems.map((criterion) => ({ ...criterion }))
			: [];

		const rebuildDefinitionIndices = () => {
			definitionOfDone = definitionOfDone.map((criterion, index) => ({
				...criterion,
				index: index + 1,
			}));
		};

		if (input.addDefinitionOfDone && input.addDefinitionOfDone.length > 0) {
			const additions = input.addDefinitionOfDone
				.map((criterion) =>
					normalizeChecklistText(
						typeof criterion === "string" ? criterion : String(criterion.text ?? ""),
						"Definition of Done items",
					),
				)
				.filter((text) => text.length > 0);
			let index =
				definitionOfDone.length > 0 ? Math.max(...definitionOfDone.map((criterion) => criterion.index)) + 1 : 1;
			for (const text of additions) {
				definitionOfDone.push({ index: index++, text, checked: false });
				mutated = true;
			}
		}

		const toggleDefinitionItems = (indices: number[] | undefined, checked: boolean) => {
			if (!indices || indices.length === 0) return;
			const missing: number[] = [];
			for (const index of indices) {
				const criterion = definitionOfDone.find((item) => item.index === index);
				if (!criterion) {
					missing.push(index);
					continue;
				}
				if (criterion.checked !== checked) {
					criterion.checked = checked;
					mutated = true;
				}
			}
			if (missing.length > 0) {
				const label = missing.map((index) => `#${index}`).join(", ");
				throw new Error(
					`Definition of Done item ${label} not found. ${formatAvailableIndexHint(
						definitionOfDone,
						"No Definition of Done items are defined.",
					)}`,
				);
			}
		};

		toggleDefinitionItems(input.checkDefinitionOfDone, true);
		toggleDefinitionItems(input.uncheckDefinitionOfDone, false);

		if (input.removeDefinitionOfDone && input.removeDefinitionOfDone.length > 0) {
			const removalSet = new Set(input.removeDefinitionOfDone);
			const beforeLength = definitionOfDone.length;
			definitionOfDone = definitionOfDone.filter((criterion) => !removalSet.has(criterion.index));
			if (definitionOfDone.length === beforeLength) {
				throw new Error(
					`Definition of Done item ${Array.from(removalSet)
						.map((index) => `#${index}`)
						.join(", ")} not found. ${formatAvailableIndexHint(
						definitionOfDone,
						"No Definition of Done items are defined.",
					)}`,
				);
			}
			mutated = true;
			rebuildDefinitionIndices();
		}

		task.definitionOfDoneItems = definitionOfDone;

		return { input, mutated };
	}

	private publishSavedTask(task: Task, index?: TaskIdentityIndex): Task {
		this.contentStore?.upsertTask(task);
		return index?.withBranchCopies(task) ?? task;
	}

	private editTarget(
		index: TaskIdentityIndex | undefined,
		task: Task,
		requestedId = task.id,
	): { original: Task; visible: Task } {
		if (!index) throw new Error("Cannot determine the editable task.");
		const resolution = index.resolveForMutation(requestedId);
		if (resolution.status === "ambiguous") throw new AmbiguousTaskIdError(requestedId, resolution.candidates);
		if (resolution.status === "archived") throw new TaskArchivedError(resolution.taskId);
		if (
			resolution.status !== "found" ||
			resolution.task.filePath !== task.filePath ||
			!taskIdsEqual(task.id, resolution.task.id)
		)
			throw new RecordChangedError(`Task ${task.id}`);
		const read = index.resolveSummary(task.id);
		// With no competing fields the local task already has exactly these details.
		const visible = read.status === "found" && read.task.fieldSources ? taskWithDetails(read.task) : resolution.task;
		return { original: resolution.task, visible };
	}

	/**
	 * Read the task of an edit again, under its lock. `scan` holds the files of this checkout, read under the same lock.
	 * Refuses the edit when the caller's `expectedRevision` is not the one of the task that the user sees now.
	 *
	 * The project settings can hide branches: branch checks can be off, or have an age limit. Hidden branches then answer
	 * just two questions: who holds a task that the edit assigns, and does a new dependency close a cycle.
	 */
	private async loadTaskForEdit(
		task: Task,
		input: TaskUpdateInput,
		scan: TaskScan,
		requestedId?: string,
	): Promise<TaskForEdit> {
		// `snapshot.config` has other branch settings when it verifies something. Read the project's own settings.
		const { checkActiveBranches, activeBranchDays } = this.getActiveBranchSettings(await this.fs.loadConfig());
		const branchChecksOff = !checkActiveBranches;
		const hidesBranches = branchChecksOff || activeBranchDays > 0;
		const assigns = input.assignee !== undefined;
		// `task` was selected before the lock, so its dependencies can be older than the ones in the locked file.
		const locked = scan.workingCopy.activeTasks.find((row) => row.filePath === task.filePath);
		const verifyDependencies = addsDependencies(input, locked?.dependencies ?? []);
		const needsOnlyCopies = assigns && !verifyDependencies;
		const snapshot = await this.loadTasksWithStableBranchSnapshot({
			scan,
			forMutation: true,
			verifyAssigneeFor: assigns ? task.id : undefined,
			verifyDependencies,
			limitBranchesToTask: branchChecksOff && needsOnlyCopies ? task.id : undefined,
		});
		const { identityIndex: visibleIndex } =
			hidesBranches && (assigns || verifyDependencies)
				? await this.loadTasksWithStableBranchSnapshot({ scan, forMutation: true })
				: snapshot;
		const shown = this.editTarget(visibleIndex, task, requestedId);
		assertRevision(`Task ${task.id}`, taskRevision(shown.visible), input.expectedRevision);
		// When no branch is hidden, the shown task already has the holder.
		if (!assigns || !hidesBranches) return { ...shown, visibleIndex, snapshot };
		const resolution = snapshot.identityIndex?.resolveHolder(shown.visible);
		if (resolution?.status === "ambiguous") throw new AmbiguousTaskIdError(task.id, resolution.candidates);
		if (resolution?.status !== "found") throw new RecordChangedError(`Task ${task.id}`);
		return { original: shown.original, visible: resolution.task, visibleIndex, snapshot };
	}

	async updateTaskFromInput(
		taskId: string,
		input: TaskUpdateInput,
		autoCommit?: boolean,
		options: TaskReadOptions = {},
	): Promise<Task> {
		return (await this.editActiveTask(taskId, input, autoCommit, options)).task;
	}

	private async editActiveTask(
		target: string | TaskSelection,
		input: TaskUpdateInput,
		autoCommit: boolean | undefined,
		options: TaskReadOptions,
	): Promise<TaskEditResult> {
		const selection = await this.selectActiveTask(target, { ...options, verifyAssignee: input.assignee !== undefined });
		if (!selection) throw new Error(`Task not found: ${target}`);
		const config = await this.fs.loadConfig();
		const { task, requestedId: taskId, verifyCheckout } = selection;
		if (input.status?.trim().toLowerCase() === "draft") {
			return this.demoteTaskWithUpdates(selection, input, autoCommit);
		}
		const changesLinks = editsTaskLinks(input);
		const shared =
			input.assignee !== undefined ||
			input.takeOver !== undefined ||
			input.status !== undefined ||
			input.labels !== undefined ||
			input.addLabels?.length ||
			input.removeLabels?.length;
		const edit = (project: string) =>
			this.fs.withTaskLock(task, async () => {
				const scan = await this.recheckSelection(selection);
				const { original, visible, visibleIndex, snapshot } = await this.loadTaskForEdit(task, input, scan, taskId);
				checkAssignment(project, visible, input);
				const current = structuredClone(original);
				const { mutated, input: effective } = await this.applyTaskUpdateInput(
					current,
					input,
					(status) => this.requireCanonicalStatus(status),
					{ visible, snapshot },
				);
				if (effective.status !== undefined) {
					this.checkTaskCompletion(current, config?.statuses ?? DEFAULT_STATUSES, effective.force, {
						original,
						visible,
					});
				}
				if (!mutated && !input.takeOver && !changesVisibleField(current, visible, effective)) return visible;
				await verifyCheckout();
				const { saved } = await this.saveLockedTask(current, autoCommit, { original, visible, input: effective });
				return this.publishSavedTask(saved, visibleIndex);
			});
		const run = () => (shared ? this.fs.withSharedTaskLocks([task.id], edit) : edit(this.fs.backlogDir));
		return {
			task: await (changesLinks ? this.fs.withDependencyLock(run) : run()),
			cleanedRecordIds: [],
			notCleaned: [],
		};
	}

	async updateDraft(task: Task, autoCommit?: boolean): Promise<string> {
		// Drafts always keep status Draft
		task.status = "Draft";
		normalizeAssignee(task);
		task.updatedDate = formatUtcTimestamp();

		const previousPath = task.filePath;
		const filepath = await this.fs.saveDraft(task);

		if (await this.shouldAutoCommit(autoCommit)) {
			if (previousPath && previousPath !== filepath) {
				// A title rename moved the file: stage the deletion of the old path together with
				// the addition of the new one, mirroring how task moves stage their renames.
				const repoRoot = await this.git.stageFileMove(previousPath, filepath);
				await this.git.commitFiles(`Update draft ${task.id}`, [previousPath, filepath], repoRoot ?? undefined);
			} else {
				await this.git.addFile(filepath);
				await this.git.commitTaskChange(task.id, `Update draft ${task.id}`, filepath);
			}
		}

		return filepath;
	}

	async updateDraftFromInput(
		reference: DraftFileReference,
		input: TaskUpdateInput,
		autoCommit?: boolean,
	): Promise<Task> {
		// Same discipline as task edits: acquire the namespaced per-file lock before the
		// read-modify-write and re-read inside it, so a concurrent editor fails fast instead of
		// losing its update. The reference's own file is the only thing touched; no id is ever
		// re-resolved to a different path.
		const edit = () =>
			this.fs.withDraftLock(reference, async () => {
				const current = await this.fs.draftReferenceFromPath(reference.filePath);
				assertRevision(`Draft ${reference.canonicalId}`, taskRevision(current.task), input.expectedRevision);
				// Bind the mutated record to the selected file's own identity: a padded filename whose
				// frontmatter carries an unpadded id must keep converging onto that one file instead of
				// minting a second spelling of the same numeric id.
				current.task.id = reference.canonicalId;

				// Without a snapshot, the check of the dependencies reads all branches itself. So every edit that names
				// dependencies needs one, also when it only removes an entry.
				const original = structuredClone(current.task);
				const namesDependencies = input.dependencies?.length || input.addDependencies?.length;
				const snapshot = namesDependencies
					? await this.loadTasksWithStableBranchSnapshot({
							forMutation: true,
							verifyDependencies: addsDependencies(input, current.task.dependencies),
						})
					: undefined;
				const { mutated } = await this.applyTaskUpdateInput(
					current.task,
					input,
					async (status) => {
						if (status.trim().toLowerCase() !== "draft") {
							throw new Error("Drafts must use status Draft.");
						}
						return "Draft";
					},
					{ snapshot },
				);

				if (!mutated) {
					return current.task;
				}

				stampFieldChanges(original, current.task, undefined, input);
				const savedPath = await this.updateDraft(current.task, autoCommit);
				const refreshed = await this.fs.draftReferenceFromPath(savedPath);
				return refreshed.task;
			});
		return editsTaskLinks(input) ? this.fs.withDependencyLock(edit) : edit();
	}

	/** A damaged draft stays unresolved. Never pick one of several files with the same ID. */
	async readDraftDependency(id: string): Promise<Task | "ambiguous" | null> {
		try {
			const draft = await this.fs.resolveDraftReference(id);
			return draft ? { ...draft.task, id: draft.canonicalId, status: "Draft" } : null;
		} catch (error) {
			if (isAmbiguousIdError(error)) return "ambiguous";
			if (error instanceof DraftParseError || error instanceof DraftIdentityError) return null;
			throw error;
		}
	}

	async toggleTaskMarkdownCheckbox(
		target: string | TaskSelection,
		input: {
			field: TaskMarkdownCheckboxField;
			index: number;
			checked: boolean;
			expectedRevision?: string;
		},
		autoCommit?: boolean,
	): Promise<Task> {
		if (!isTaskMarkdownCheckboxField(input.field)) {
			throw new RecordRefusedError("Invalid task Markdown field.");
		}
		if (!Number.isInteger(input.index) || input.index < 0) {
			throw new RecordRefusedError("Checkbox index must be a non-negative integer.");
		}
		if (typeof input.checked !== "boolean") {
			throw new RecordRefusedError("Checkbox checked state must be a boolean.");
		}

		if (typeof target === "string" && isDraftId(target)) {
			const reference = await this.fs.resolveDraftReference(target);
			if (!reference) throw new Error(`Draft not found: ${target}`);
			return this.fs.withDraftLock(reference, async () => {
				const current = await this.fs.draftReferenceFromPath(reference.filePath);
				assertRevision(`Draft ${reference.canonicalId}`, taskRevision(current.task), input.expectedRevision);
				const next = toggleMarkdownCheckbox(current.task[input.field] ?? "", input.index, input.checked);
				if (!next.changed) return current.task;
				const original = structuredClone(current.task);
				current.task.id = reference.canonicalId;
				const { mutated } = await this.applyTaskUpdateInput(
					current.task,
					{ [input.field]: next.source },
					async () => "Draft",
				);
				if (!mutated) return current.task;
				stampFieldChanges(original, current.task);
				const savedPath = await this.updateDraft(current.task, autoCommit);
				return (await this.fs.draftReferenceFromPath(savedPath)).task;
			});
		}

		const selection = await this.selectActiveTask(target, { verifyAssignee: false });
		if (!selection) throw new Error(`Task not found: ${target}`);
		return this.fs.withTaskLock(selection.task, async () => {
			const scan = await this.recheckSelection(selection);
			const { original, visible, visibleIndex, snapshot } = await this.loadTaskForEdit(
				selection.task,
				{ expectedRevision: input.expectedRevision },
				scan,
				selection.requestedId,
			);
			const next = toggleMarkdownCheckbox(visible[input.field] ?? "", input.index, input.checked);
			if (!next.changed) return visible;
			const current = structuredClone(original);
			const fieldInput: TaskUpdateInput = {
				[input.field]: next.source,
				expectedRevision: input.expectedRevision,
			};
			const { mutated, input: effective } = await this.applyTaskUpdateInput(
				current,
				fieldInput,
				(status) => this.requireCanonicalStatus(status),
				{ visible, snapshot },
			);
			if (!mutated) return visible;
			await selection.verifyCheckout();
			const { saved } = await this.saveLockedTask(current, autoCommit, { original, visible, input: effective });
			return this.publishSavedTask(saved, visibleIndex);
		});
	}

	async editTaskOrDraft(
		target: string | TaskSelection,
		input: TaskUpdateInput,
		autoCommit?: boolean,
		options: TaskReadOptions = {},
	): Promise<TaskEditResult> {
		const resolvedDraft =
			typeof target === "string" && isDraftId(target) ? await this.fs.resolveDraftReference(target) : null;
		if (resolvedDraft) {
			const requestedStatus = input.status?.trim();
			const wantsDraft = requestedStatus?.toLowerCase() === "draft";
			if (requestedStatus && !wantsDraft) {
				const promoted = await this.promoteDraftFile(resolvedDraft, autoCommit, { edits: input, force: input.force });
				if (!promoted) throw new RecordChangedError(`Draft ${resolvedDraft.canonicalId}`);
				return promoted;
			}
			return {
				task: await this.updateDraftFromInput(resolvedDraft, input, autoCommit),
				cleanedRecordIds: [],
				notCleaned: [],
			};
		}

		return this.editActiveTask(target, input, autoCommit, options);
	}

	private async promoteDraftFile(
		reference: DraftFileReference,
		autoCommit: boolean | undefined,
		{ edits, force, author }: { edits?: TaskUpdateInput; force?: boolean; author?: string },
	): Promise<TaskEditResult | null> {
		const requested = edits?.status ? await this.requireCanonicalStatus(edits.status.trim()) : undefined;
		await this.prepareAllocation(EntityType.Task);
		return this.withVacatedIdCleanup({ kind: "draft", draft: reference }, async (cleanup) => {
			// A whole-file promotion uses the filename. A field edit also needs matching frontmatter.
			const draft = edits
				? (await this.fs.draftReferenceFromPath(reference.filePath)).task
				: await this.fs.loadDraftFromFile(reference.filePath);
			if (!draft) return null;
			draft.id = reference.canonicalId;
			if (edits) {
				assertRevision(`Draft ${draft.id}`, taskRevision(draft), edits.expectedRevision);
				await this.applyTaskUpdateInput(draft, { ...edits, status: undefined }, async () => "Draft");
			}
			const config = await this.fs.loadConfig();
			const status =
				requested ??
				(!draft.status || draft.status.trim().toLowerCase() === "draft"
					? config?.defaultStatus || FALLBACK_STATUS
					: draft.status);
			const task: Task = {
				...(updateTaskOrDraftLinks(draft, draft.id) ?? draft),
				id: await this.generateNextId(EntityType.Task, draft.parentTaskId),
				status,
				filePath: undefined,
				...(edits ? { updatedDate: formatUtcTimestamp() } : {}),
			};
			this.checkTaskCompletion(task, config?.statuses ?? DEFAULT_STATUSES, force);
			// Validate against the allocated identity, including dangling references that now resolve.
			await validateDependencies(task.dependencies ?? [], this, task);
			normalizeAssignee(task);
			recordEnteredBoard(task, edits?.author ?? author);
			return this.moveTaskOrDraft(draft, task, "task", cleanup, autoCommit);
		});
	}

	private async demoteTaskWithUpdates(
		selection: TaskSelection,
		input: TaskUpdateInput | undefined,
		autoCommit?: boolean,
		author = input?.author,
	): Promise<TaskEditResult> {
		const { task, requestedId: taskId } = selection;
		// The move reports its own failures. Only a later lock release needs tagging here.
		let moveFinished = false;
		try {
			return await this.withVacatedIdCleanup(
				{ kind: "task", task },
				async (cleanup, project, scan) => {
					const { original, visible, snapshot } = await this.loadTaskForEdit(task, input ?? {}, scan, taskId);
					const current = structuredClone(original);
					if (input) {
						checkAssignment(project, visible, input);
						await this.applyTaskUpdateInput(
							current,
							{ ...input, status: undefined },
							(status) => this.requireCanonicalStatus(status),
							{ visible, snapshot },
						);
						this.checkContentEdit(current, original, visible);
					}

					// A direct demotion retains the status for a future promotion. A status
					// edit explicitly asks for Draft. Both release the old task identity.
					const draft: Task = {
						...(updateTaskOrDraftLinks(current, current.id) ?? current),
						id: await this.generateNextId(EntityType.Draft),
						filePath: undefined,
						...(input ? { status: "Draft", updatedDate: formatUtcTimestamp() } : {}),
					};
					if (draft.dependencies.length) {
						const graph = await this.readDependencySnapshot({ workingCopy: snapshot });
						await validateDependencies(draft.dependencies, this, draft, graph);
					}
					normalizeAssignee(draft);
					recordMovedToDrafts(original, draft, visible, author);
					const result = await this.moveTaskOrDraft(original, draft, "draft", cleanup, autoCommit);
					moveFinished = true;
					return result;
				},
				selection,
			);
		} catch (error) {
			// A lock release can fail after the move. Never suggest repeating it.
			if (moveFinished) throw markRecordAlreadyMoved(error, "demotionState");
			throw error;
		}
	}

	/** Under the allocator and record locks, publish the move and all of its changed links in one commit. */
	private async moveTaskOrDraft(
		source: Task,
		target: Task,
		destination: "task" | "draft",
		cleanup: VacatedIdCleanup,
		autoCommit?: boolean,
	): Promise<TaskEditResult> {
		const promoting = destination === "task";
		const report: VacatedIdCleanupReport = { newId: target.id, cleanedRecordIds: [], notCleaned: [] };
		const savedPath = await this.fs.moveTaskBetweenStates(source, target, destination);
		let step: DemotionFailureCause = "cleanup";
		try {
			const stored = promoting ? await this.fs.loadTask(target.id) : await this.fs.loadDraft(target.id);
			const saved = stored ?? { ...target, filePath: savedPath };
			if (promoting) this.contentStore?.upsertTask(saved);
			else this.contentStore?.transitionTask(source.id);
			const filePaths = await this.writeVacatedIdCleanup(cleanup, report);
			step = "commit";
			if (await this.shouldAutoCommit(autoCommit)) {
				const action = promoting ? "Promote draft" : "Demote task";
				await this.commitWrittenFile(
					`backlog: ${action} ${source.id}`,
					source.filePath ? [source.filePath] : [],
					savedPath,
					filePaths,
				);
			}
			return { task: saved, ...report };
		} catch (error) {
			if (!promoting) throw markRecordAlreadyMoved(error, "demotionState", step);
			const change = `Draft ${source.id} was promoted to ${target.id}`;
			if (step === "commit") throw new ChangeNotCommittedError(change, error);
			throw new Error(
				`${change}, but updating its references failed: ${error instanceof Error ? error.message : error}`,
				{ cause: error },
			);
		}
	}

	/** A callback failure never rolls back the saved status. */
	private async executeStatusChangeCallback(callback: StatusCallbackOptions): Promise<void> {
		try {
			const result = await executeStatusCallback(callback);

			if (!result.success) {
				console.error(`Status change callback failed for ${callback.taskId}: ${result.error ?? "Unknown error"}`);
				if (result.output) {
					console.error(`Callback output: ${result.output}`);
				}
			} else if (process.env.DEBUG && result.output) {
				console.log(`Status change callback output for ${callback.taskId}: ${result.output}`);
			}
		} catch (error) {
			console.error(`Failed to execute status change callback for ${callback.taskId}:`, error);
		}
	}

	async editTask(
		taskId: string,
		input: TaskUpdateInput,
		autoCommit?: boolean,
		options: TaskReadOptions = {},
	): Promise<Task> {
		return await this.updateTaskFromInput(taskId, input, autoCommit, options);
	}

	/** Stage the paths a task edit changed, including the content written through a renamed link. */
	private async stageTaskEdit(filePath: string, previousPath?: string): Promise<string[]> {
		if (!previousPath || previousPath === filePath) {
			await this.git.addFile(filePath);
			return [filePath];
		}
		await this.git.stageFileMove(previousPath, filePath);
		const paths = [previousPath, filePath];
		if ((await lstat(filePath)).isSymbolicLink()) {
			const target = await realpath(filePath);
			if (await this.git.isRepository(dirname(target))) {
				await this.git.addFile(target);
				paths.push(target);
			}
		}
		return paths;
	}

	private async saveBoardChanges(
		tasks: Task[],
		movedIds: Set<string>,
		milestoneAfterDrop: MilestoneAfterDrop,
		force: boolean | undefined,
		commitMessage: string,
		autoCommit?: boolean,
	): Promise<void> {
		await this.fs.withSharedTaskLocks([...movedIds], () =>
			this.fs.withTaskLocks(tasks, async () => {
				const { identityIndex } = await this.loadTasksWithStableBranchSnapshot({ forMutation: true });
				const statuses = await resolveValidStatuses(this);
				// Recheck all targets before writing any. A board move owns position,
				// status and the requested lane. It cannot replace other fields.
				const edits = tasks.map((row) => {
					const { original, visible } = this.editTarget(identityIndex, row);
					const fresh = { ...original, ordinal: row.ordinal };
					const input: TaskUpdateInput = {};
					if (movedIds.has(row.id)) {
						input.status = fresh.status = row.status;
						this.checkTaskCompletion(fresh, statuses, force, { original, visible });
						fresh.milestone = milestoneAfterDrop(original.milestone);
					}
					return { row, fresh, original, visible, input };
				});
				const commit = await this.shouldAutoCommit(autoCommit);
				const bases = await this.taskWriteBases(edits.map((edit) => edit.original));
				const paths: string[] = [];
				const write = async () => {
					for (const edit of edits) {
						const { filePath, saved } = await this.saveLockedTask(edit.fresh, false, edit, bases);
						Object.assign(edit.row, this.publishSavedTask(saved, identityIndex));
						if (commit) paths.push(...(await this.stageTaskEdit(filePath, edit.original.filePath)));
					}
				};
				if (this.contentStore) await this.contentStore.batchTaskUpdates(write);
				else await write();
				if (paths.length) await this.git.commitFiles(commitMessage, paths);
			}),
		);
	}

	/**
	 * Resolve the task ids of a board move against a freshly refreshed content store.
	 *
	 * Ids are trimmed and de-duplicated by normalized identity while keeping the caller's spelling so
	 * messages echo what was asked for. An identity that matches more than one file fails closed with
	 * the ambiguity error instead of picking a winner. An id the store does not know comes back as
	 * `task: null` with no error, because a gap means different things to different callers.
	 *
	 * The failure semantics stay with the callers on purpose: {@link reorderTask} raises the first
	 * problem and writes all or nothing, while {@link moveTasksToStatus} reports problems per task and
	 * moves the tasks that did resolve.
	 */
	private async resolveTasksForBoardMove(taskIds: readonly string[]): Promise<{
		store: ContentStore;
		resolutions: Array<{ taskId: string; task: Task | null; ambiguity: AmbiguousTaskIdError | null }>;
	}> {
		const requestedIds: string[] = [];
		const seen = new Set<string>();
		for (const rawId of taskIds) {
			const trimmed = String(rawId || "").trim();
			if (!trimmed) continue;
			// Canonical identity collapses cosmetic spellings such as leading zeros, so TASK-1 and
			// TASK-01 cannot both survive and write the same task twice.
			const key = canonicalTaskId(trimmed);
			if (seen.has(key)) continue;
			seen.add(key);
			requestedIds.push(trimmed);
		}

		const store = await this.getContentStore({ scope: "tasks" });
		await store.refreshTasks();

		const resolutions = requestedIds.map((taskId) => {
			const resolution = store.resolveTaskForMutation(normalizeTaskId(taskId));
			if (resolution.status === "ambiguous") {
				return { taskId, task: null, ambiguity: new AmbiguousTaskIdError(taskId, resolution.candidates) };
			}
			if (resolution.status !== "found") return { taskId, task: null, ambiguity: null };
			const read = store.resolveTaskForRead(taskId);
			// Use the displayed row even when the move turns out to be a no-op.
			// The write path reads the actual local file again under the lock.
			const task = read.status === "found" ? read.task : resolution.task;
			return { taskId, task, ambiguity: null };
		});

		return { store, resolutions };
	}

	/**
	 * The milestone rule of every board move. The target milestone names the lane of the drop, so only a task from
	 * another lane gets it. A task of an archived milestone stands in the lane without a milestone, and a move inside
	 * that lane must not clear its milestone. Without a target milestone, every task keeps its own.
	 */
	private async resolveMilestoneAfterDrop(targetMilestone: string | null | undefined): Promise<MilestoneAfterDrop> {
		if (targetMilestone === undefined) return (milestone) => milestone;
		const active = await this.fs.listMilestones();
		const archived = await this.fs.listArchivedMilestones();
		const laneMilestone = createLaneMilestoneResolver(active, archived);
		const laneKeyOf = (milestone: string | undefined) => laneKeyFromMilestone(laneMilestone(milestone));
		// Older lanes can carry a free-text name. A drop by ID must still point to exactly one file.
		const name = normalizeTargetMilestone(targetMilestone);
		const target = name && canonicalMilestoneId(name) ? requireMilestoneId(name, active, archived) : name;
		return (milestone) => (laneKeyOf(milestone) === laneKeyOf(target) ? milestone : target);
	}

	async reorderTask(params: {
		taskId: string;
		targetStatus: string;
		force?: boolean;
		orderedTaskIds: string[];
		targetMilestone?: string | null;
		commitMessage?: string;
		autoCommit?: boolean;
		defaultStep?: number;
	}): Promise<{ updatedTask: Task; changedTasks: Task[] }> {
		const taskId = normalizeTaskId(String(params.taskId || "").trim());
		const targetStatus = String(params.targetStatus || "").trim();
		const orderedTaskIds = params.orderedTaskIds.map((id) => normalizeTaskId(String(id || "").trim())).filter(Boolean);
		const defaultStep = params.defaultStep ?? DEFAULT_ORDINAL_STEP;

		if (!taskId) throw new Error("taskId is required");
		if (!targetStatus) throw new Error("targetStatus is required");
		if (orderedTaskIds.length === 0) throw new Error("orderedTaskIds must include at least one task");
		if (!orderedTaskIds.includes(taskId)) {
			throw new Error("orderedTaskIds must include the task being moved");
		}

		// A repeated id means the caller sent a corrupt ordering, so reject it rather than let the
		// shared resolver quietly drop it and reorder the column into an order nobody asked for.
		const seen = new Set<string>();
		for (const id of orderedTaskIds) {
			if (seen.has(id)) {
				throw new Error(`Duplicate task id ${id} in orderedTaskIds`);
			}
			seen.add(id);
		}

		const { resolutions } = await this.resolveTasksForBoardMove(orderedTaskIds);
		for (const resolution of resolutions) {
			if (resolution.ambiguity) throw resolution.ambiguity;
		}

		// Tasks that couldn't be loaded (may have been moved/deleted) drop out of the ordering
		const validTasks = resolutions.map((resolution) => resolution.task).filter((t): t is Task => t !== null);

		// Verify the moved task itself exists
		const movedTask = validTasks.find((t) => t.id === taskId);
		if (!movedTask) {
			throw new Error(`Task ${taskId} not found while reordering`);
		}

		// Reject reordering tasks from other branches - they can only be modified in their source branch
		const crossBranchReason = crossBranchMoveReason(movedTask, "reordered");
		if (crossBranchReason) {
			throw new Error(crossBranchReason);
		}

		const milestoneAfterDrop = await this.resolveMilestoneAfterDrop(params.targetMilestone);

		// Calculate target index within the valid tasks list
		const validOrderedIds = orderedTaskIds.filter((id) => validTasks.some((t) => t.id === id));
		const targetIndex = validOrderedIds.indexOf(taskId);

		if (targetIndex === -1) {
			throw new Error("Implementation error: Task found in validTasks but index missing");
		}

		const previousTask = targetIndex > 0 ? validTasks[targetIndex - 1] : null;
		const nextTask = targetIndex < validTasks.length - 1 ? validTasks[targetIndex + 1] : null;

		const { ordinal: newOrdinal, requiresRebalance } = calculateNewOrdinal({
			previous: previousTask,
			next: nextTask,
			defaultStep,
		});

		const updatedMoved: Task = {
			...movedTask,
			status: targetStatus,
			milestone: milestoneAfterDrop(movedTask.milestone),
			ordinal: newOrdinal,
		};

		const tasksInOrder: Task[] = validTasks.map((task, index) => (index === targetIndex ? updatedMoved : task));
		const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, {
			defaultStep,
			startOrdinal: defaultStep,
			forceSequential: requiresRebalance,
		});

		const updatesMap = new Map<string, Task>();
		for (const update of resolutionUpdates) {
			updatesMap.set(update.id, update);
		}
		if (!updatesMap.has(updatedMoved.id)) {
			updatesMap.set(updatedMoved.id, updatedMoved);
		}

		const originalMap = new Map(validTasks.map((task) => [task.id, task]));
		const changedTasks = Array.from(updatesMap.values()).filter((task) => {
			const original = originalMap.get(task.id);
			if (!original) return true;
			return (
				(original.ordinal ?? null) !== (task.ordinal ?? null) ||
				(original.status ?? "") !== (task.status ?? "") ||
				(original.milestone ?? "") !== (task.milestone ?? "")
			);
		});

		if (changedTasks.length > 0) {
			await this.saveBoardChanges(
				changedTasks,
				new Set([movedTask.id]),
				milestoneAfterDrop,
				params.force,
				params.commitMessage ?? `Reorder tasks in ${targetStatus}`,
				params.autoCommit,
			);
		}

		const updatedTask = updatesMap.get(taskId) ?? updatedMoved;
		return { updatedTask, changedTasks };
	}

	/**
	 * Move a set of tasks into a status column, reporting problems per task instead of aborting the
	 * batch. Without `orderedTaskIds` the moved tasks append to the end of the column. With it, the
	 * caller names the column's final order and the moved tasks land exactly there, seeded with
	 * block ordinals the way {@link reorderTask} places a single task.
	 */
	async moveTasksToStatus(params: {
		taskIds: string[];
		targetStatus: string;
		force?: boolean;
		orderedTaskIds?: string[];
		targetMilestone?: string | null;
		commitMessage?: string;
		autoCommit?: boolean;
		defaultStep?: number;
	}): Promise<{ movedTasks: Task[]; changedTasks: Task[]; failures: Array<{ taskId: string; reason: string }> }> {
		const targetStatus = String(params.targetStatus || "").trim();
		if (!targetStatus) throw new Error("targetStatus is required");
		const defaultStep = params.defaultStep ?? DEFAULT_ORDINAL_STEP;

		const { store, resolutions } = await this.resolveTasksForBoardMove(params.taskIds);
		if (resolutions.length === 0) throw new Error("taskIds must include at least one task");

		const failures: Array<{ taskId: string; reason: string }> = [];
		const tasksToMove: Task[] = [];
		const statuses = await resolveValidStatuses(this);
		for (const { taskId, task, ambiguity } of resolutions) {
			if (ambiguity) {
				failures.push({ taskId, reason: ambiguity.message });
				continue;
			}
			if (!task) {
				failures.push({ taskId, reason: `Task ${taskId} not found.` });
				continue;
			}
			const crossBranchReason = crossBranchMoveReason(task, "moved");
			if (crossBranchReason) {
				failures.push({ taskId, reason: crossBranchReason });
				continue;
			}
			if (params.force !== true && needsCompletionOverride(task, targetStatus, statuses, task.status)) {
				failures.push({ taskId, reason: new TaskCompletionConflict(task, targetStatus).message });
				continue;
			}
			tasksToMove.push(task);
		}

		if (tasksToMove.length === 0) {
			return { movedTasks: [], changedTasks: [], failures };
		}

		const milestoneAfterDrop = await this.resolveMilestoneAfterDrop(params.targetMilestone);

		const movedIds = new Set(tasksToMove.map((task) => task.id));
		const applyMove = (task: Task): Task => ({
			...task,
			status: targetStatus,
			milestone: milestoneAfterDrop(task.milestone),
		});

		let movedTasks: Task[];
		let changedTasks: Task[];

		if (params.orderedTaskIds) {
			// The caller names the target column's final order, so the moved tasks land exactly where
			// the board previewed them instead of appending to the end.
			const seenOrdered = new Set<string>();
			for (const id of params.orderedTaskIds) {
				const key = canonicalTaskId(id);
				if (seenOrdered.has(key)) throw new Error(`Duplicate task ID in orderedTaskIds: ${id}`);
				seenOrdered.add(key);
			}
			for (const task of tasksToMove) {
				if (!seenOrdered.has(canonicalTaskId(task.id))) {
					throw new Error("orderedTaskIds must include every task being moved");
				}
			}

			const movedByKey = new Map(tasksToMove.map((task) => [canonicalTaskId(task.id), task]));
			// A task that failed to resolve is not moving, so it keeps its place and stays out of the
			// target column's ordering.
			const failedKeys = new Set(failures.map((failure) => canonicalTaskId(failure.taskId)));
			const rows: Array<{ task: Task; moved: boolean }> = [];
			for (const id of params.orderedTaskIds) {
				const key = canonicalTaskId(id);
				if (failedKeys.has(key)) continue;
				const movedTask = movedByKey.get(key);
				if (movedTask) {
					rows.push({ task: movedTask, moved: true });
					continue;
				}
				const resolution = store.resolveTaskForMutation(key);
				if (resolution.status === "ambiguous") throw new AmbiguousTaskIdError(id, resolution.candidates);
				// Tasks that couldn't be loaded (may have been moved/deleted) drop out of the ordering
				if (resolution.status === "found") rows.push({ task: resolution.task, moved: false });
			}

			// Seed each run of moved tasks with block ordinals between its unmoved neighbors, exactly
			// as a single-task reorder seeds its midpoint, then let conflict resolution settle the rest.
			let requiresRebalance = false;
			const tasksInOrder: Task[] = [];
			for (let index = 0; index < rows.length; ) {
				const row = rows[index];
				if (!row) break;
				if (!row.moved) {
					tasksInOrder.push(row.task);
					index += 1;
					continue;
				}
				let runEnd = index;
				while (runEnd < rows.length && rows[runEnd]?.moved) runEnd += 1;
				const block = calculateBlockOrdinals({
					previous: index > 0 ? (rows[index - 1]?.task ?? null) : null,
					next: rows[runEnd]?.task ?? null,
					count: runEnd - index,
					defaultStep,
				});
				requiresRebalance = requiresRebalance || block.requiresRebalance;
				for (let offset = index; offset < runEnd; offset += 1) {
					const movedRow = rows[offset];
					if (!movedRow) continue;
					tasksInOrder.push({ ...applyMove(movedRow.task), ordinal: block.ordinals[offset - index] });
				}
				index = runEnd;
			}

			const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, {
				defaultStep,
				startOrdinal: defaultStep,
				forceSequential: requiresRebalance,
			});
			const updatesMap = new Map(tasksInOrder.map((task) => [task.id, task]));
			for (const update of resolutionUpdates) {
				updatesMap.set(update.id, update);
			}

			const originalMap = new Map([
				...rows.map(({ task }) => [task.id, task] as const),
				...tasksToMove.map((task) => [task.id, task] as const),
			]);
			movedTasks = tasksToMove.map((task) => updatesMap.get(task.id) ?? applyMove(task));
			changedTasks = Array.from(updatesMap.values()).filter((task) => {
				const original = originalMap.get(task.id);
				if (!original) return true;
				return (
					(original.status ?? "") !== (task.status ?? "") ||
					(original.ordinal ?? null) !== (task.ordinal ?? null) ||
					(original.milestone ?? "") !== (task.milestone ?? "")
				);
			});
		} else {
			// A single status edit keeps its ordinal. Cards dragged together into another lane
			// arrive as a block even when they stay in the same status.
			const inTargetLane = (task: Task): boolean => milestoneAfterDrop(task.milestone) === task.milestone;
			const stayingIds = new Set(
				tasksToMove
					.filter((task) => task.status === targetStatus && (tasksToMove.length === 1 || inTargetLane(task)))
					.map((task) => task.id),
			);
			const arriving = tasksToMove.filter((task) => !stayingIds.has(task.id));

			if (arriving.length === 0) {
				movedTasks = tasksToMove.map((task) => applyMove(task));
				changedTasks = movedTasks.filter((task, index) => {
					const original = tasksToMove[index];
					if (!original) return true;
					return original.status !== task.status || (original.milestone ?? "") !== (task.milestone ?? "");
				});
			} else {
				// Ordinal-less column tasks render after ordinal-bearing ones, so they get materialized
				// ordinals rather than letting the appended tasks slot in above them, and a non-finite
				// ordinal from a corrupt file counts as missing instead of poisoning the column.
				// A named lane scopes the ordering to that lane: a drop into Milestone A must not
				// renumber cards that only share the status in other lanes. Staying tasks remain in
				// scope regardless, because a named lane still has to be applied to them.
				const sanitizeOrdinal = (task: Task): Task =>
					task.ordinal === undefined || Number.isFinite(task.ordinal) ? task : { ...task, ordinal: undefined };
				const columnTasks = sortByOrdinal(
					store
						.getTasks({ status: targetStatus })
						.filter((task) => (stayingIds.has(task.id) ? true : !movedIds.has(task.id) && inTargetLane(task)))
						.map(sanitizeOrdinal),
				);
				const tasksInOrder: Task[] = [
					...columnTasks.map((task) => (stayingIds.has(task.id) ? applyMove(task) : task)),
					...arriving.map((task) => ({ ...applyMove(task), ordinal: undefined })),
				];
				const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, { defaultStep, startOrdinal: defaultStep });
				const updatesMap = new Map(tasksInOrder.map((task) => [task.id, task]));
				for (const update of resolutionUpdates) {
					updatesMap.set(update.id, update);
				}

				const originalMap = new Map([
					...store.getTasks({ status: targetStatus }).map((task) => [task.id, task] as const),
					...tasksToMove.map((task) => [task.id, task] as const),
				]);
				movedTasks = tasksToMove.map((task) => updatesMap.get(task.id) ?? applyMove(task));
				changedTasks = Array.from(updatesMap.values()).filter((task) => {
					const original = originalMap.get(task.id);
					if (!original) return true;
					return (
						(original.status ?? "") !== (task.status ?? "") ||
						(original.ordinal ?? null) !== (task.ordinal ?? null) ||
						(original.milestone ?? "") !== (task.milestone ?? "")
					);
				});
			}
		}

		// A cross-branch card can constrain the ordering, but writing it here would create a local
		// copy of a task the board treats as read-only. It keeps its file untouched on its own branch.
		changedTasks = changedTasks.filter((task) => !task.branch);

		if (changedTasks.length > 0) {
			await this.saveBoardChanges(
				changedTasks,
				movedIds,
				milestoneAfterDrop,
				params.force,
				params.commitMessage ?? `Move ${changedTasks.length} tasks to ${targetStatus}`,
				params.autoCommit,
			);
		}

		return { movedTasks, changedTasks, failures };
	}

	/**
	 * Move a record's file between its own folder and the archive, creating the destination folder
	 * when it is missing. A file already at the destination stops the move: nothing is replaced, and
	 * `destinationTaken` builds the refusal the caller reports.
	 */
	private async moveRecordFile(
		fromPath: string,
		toPath: string,
		destinationTaken: () => RecordRefusedError,
	): Promise<void> {
		await mkdir(dirname(toPath), { recursive: true });
		try {
			await this.fs.withRecordMove(() => moveWithoutReplacing(fromPath, toPath));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
			throw destinationTaken();
		}
	}

	/** Move a resolved task off the board while its task lock and the create lock are held. */
	private async archiveTaskFile(
		task: Task,
		fromPath: string,
		statuses: readonly string[],
		autoCommit?: boolean,
	): Promise<"completed" | "archived"> {
		const isCompleted = isTerminalStatus(task.status, statuses);
		const targetDir = isCompleted ? await this.fs.getCompletedTasksDir() : await this.fs.getArchiveTasksDir();
		const toPath = join(targetDir, basename(fromPath));
		await this.moveRecordFile(
			fromPath,
			toPath,
			() => new TaskFileExistsError(task.id, isCompleted ? "completed" : "archive", basename(fromPath)),
		);
		this.contentStore?.transitionTask(task.id, { ...task, filePath: toPath, source: "archived" });

		// A failed commit must report that the file has already moved.
		try {
			if (await this.shouldAutoCommit(autoCommit)) {
				const repoRoot = await this.git.stageFileMove(fromPath, toPath);
				await this.git.commitFiles(`backlog: Archive task ${task.id}`, [fromPath, toPath], repoRoot);
			}
		} catch (error) {
			throw markRecordAlreadyMoved(new ChangeNotCommittedError(`Task ${task.id} was archived`, error), "archiveState");
		}
		return isCompleted ? "completed" : "archived";
	}

	/**
	 * Move a task off the board: terminal-status tasks go to `backlog/completed/`, unfinished tasks
	 * go to `backlog/archive/tasks/`. The record keeps its ID, its status and every link other tasks
	 * hold to it, and no other record is rewritten.
	 *
	 * Returns false when no record claims the ID. Every refusal is a `RecordRefusedError`: the task is
	 * archived already, it exists only on another branch, or the destination has a file of its name.
	 */
	async archiveTask(taskId: string, autoCommit?: boolean, options: TaskReadOptions = {}): Promise<boolean> {
		return Boolean(await this.archiveTaskWithDestination(taskId, autoCommit, options));
	}

	async archiveTaskWithDestination(
		taskId: string,
		autoCommit?: boolean,
		options: TaskReadOptions = {},
	): Promise<{ id: string; destination: "completed" | "archived" } | null> {
		const selection = await this.selectActiveTask(taskId, options);
		if (!selection) return null;
		const { task } = selection;
		const config = await this.fs.loadConfig();
		const statuses = config?.statuses ?? [...DEFAULT_STATUSES];

		return await this.withCreateLock(() =>
			this.fs.withTaskLock(task, async () => {
				// Membership moves share the allocator boundary with vacated-ID scans, so a child
				// cannot disappear between their active and archived enumerations.
				// A concurrent archive or demotion may have moved the record before this lock was acquired.
				const scan = await this.recheckSelection(selection);
				const current = await this.lifecycleTarget(taskId, "active", options, "locked", scan);
				if (!current?.filePath) return null;
				if (!taskIdsEqual(task.id, current.id) || current.filePath !== task.filePath)
					throw new RecordChangedError(`Task ${task.id}`);
				const destination = await this.archiveTaskFile(current, current.filePath, statuses, autoCommit);
				return { id: current.id, destination };
			}),
		);
	}

	private async checkTaskDeletion(task: Task, force = false): Promise<void> {
		if (force) return;
		if (this.fs.isTaskInCompletedDir(task)) throw new CompletedTaskDeleteProtectedError(task.id);

		// A workspace can access a child before anyone starts Backlog in that project.
		// Protect its finished archive without upgrading a checkout during a workspace read.
		const config = await this.fs.loadConfig();
		if (!isV1UpgradeComplete(config) && isTerminalStatus(task.status, config?.statuses ?? DEFAULT_STATUSES)) {
			throw new CompletedTaskDeleteProtectedError(task.id, "the 1.x archive");
		}
	}

	/**
	 * Permanently remove an archived task. The ID stops being reserved, so the dependencies and
	 * references other tasks and drafts hold to it are removed in the same locked span and reported.
	 * Completed tasks in `backlog/completed/` require `options.force: true`.
	 *
	 * Returns `success: false` when no record claims the ID. Every refusal is a `RecordRefusedError`:
	 * the task is on the board, it is a completed record without `force`, it exists only on another
	 * branch, or a task on the board, a task in the archive or a draft, active or archived, names it
	 * as its parent.
	 */
	async deleteTask(
		taskId: string,
		autoCommit?: boolean,
		options: TaskReadOptions & { force?: boolean } = {},
	): Promise<TaskDeletionResult> {
		const task = await this.lifecycleTarget(taskId, "delete", options, "preflight");
		if (!task) return { success: false, cleanedRecordIds: [], notCleaned: [] };
		await this.checkTaskDeletion(task, options.force);
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const report: VacatedIdCleanupReport = { cleanedRecordIds: [], notCleaned: [] };
		let failureStep: DeletionFailureStep | undefined;

		try {
			return await this.withVacatedIdCleanup({ kind: "task", task }, async (cleanup) => {
				// The cleanup owner holds the allocator through staging and commit, so a create
				// cannot reuse the ID and matching board path before the deletion is committed.
				// Another process may have deleted the record before these locks were held.
				const current = await this.lifecycleTarget(task.id, "delete", options, "locked");
				if (!current?.filePath) return { success: false, cleanedRecordIds: [], notCleaned: [] };
				await this.checkTaskDeletion(current, options.force);
				// A subtask that was demoted is a draft, maybe archived since, that still names this task as
				// its parent. Drafts are read as the link cleanup reads them: one damaged draft must not hide the rest.
				const [{ activeTasks, archivedTasks }, drafts] = await Promise.all([
					this.fs.readWorkingCopyTaskLists(),
					this.listActiveAndArchivedDrafts(),
				]);
				const subtasks = findDirectSubtasks(current, [...activeTasks, ...archivedTasks, ...drafts]);
				if (subtasks.length > 0) {
					throw new TaskHasSubtasksError(
						current.id,
						subtasks.map((subtask) => subtask.id),
					);
				}

				const filePaths = await this.writeVacatedIdCleanup(cleanup, report);
				// unlink removes a symlinked task file as a link; the file it points to is left alone.
				await unlink(current.filePath);
				// Record the mutation before the content store, commit, or any lock release can fail.
				failureStep = "finishing the deletion";
				this.contentStore?.transitionTask(current.id);

				if (autoCommitEnabled) {
					failureStep = "committing the change";
					// A task file keeps its name through the archive, so this is where the task was on the board.
					// If the archive was never committed, Git still tracks the task there, so its removal is committed too.
					const boardPath = join(this.fs.tasksDir, basename(current.filePath));
					const changedPaths = [current.filePath, boardPath, ...filePaths];
					for (const path of changedPaths) await this.stageChangedPath(path);
					await this.git.commitFiles(`backlog: Delete task ${current.id}`, changedPaths);
				}
				failureStep = "releasing deletion locks";
				return { success: true, ...report };
			});
		} catch (error) {
			throw deletionError(`Task ${task.id}`, failureStep, error, report);
		}
	}

	/**
	 * Move an archived task back to the board. The file returns to the tasks folder under the same
	 * name and is not rewritten, so the task keeps its ID and the status it had.
	 *
	 * Returns false when no record claims the ID. Every refusal is a `RecordRefusedError`: the task is
	 * already on the board, it exists only on another branch, or the board has a file of its name.
	 */
	async restoreTask(taskId: string, autoCommit?: boolean, options: TaskReadOptions = {}): Promise<boolean> {
		const task = await this.lifecycleTarget(taskId, "restore", options, "preflight");
		if (!task) return false;

		return await this.withCreateLock(() =>
			this.fs.withTaskLock(task, async () => {
				// Like archive, restore cannot cross a vacated-ID scan between its corpus enumerations.
				// Another process may have restored or deleted the record before these locks were held.
				const current = await this.lifecycleTarget(task.id, "restore", options, "locked");
				const fromPath = current?.filePath;
				if (!current || !fromPath) return false;
				const toPath = join(this.fs.tasksDir, basename(fromPath));
				await this.moveRecordFile(
					fromPath,
					toPath,
					() => new TaskFileExistsError(current.id, "restore", basename(toPath)),
				);
				this.contentStore?.transitionTask(current.id, { ...current, filePath: toPath, source: "local" });

				try {
					if (await this.shouldAutoCommit(autoCommit)) {
						const repoRoot = await this.git.stageFileMove(fromPath, toPath);
						await this.git.commitFiles(`backlog: Restore task ${current.id}`, [fromPath, toPath], repoRoot);
					}
				} catch (error) {
					throw markRecordAlreadyMoved(
						new ChangeNotCommittedError(`Task ${current.id} was restored`, error),
						"restoreState",
					);
				}
				return true;
			}),
		);
	}

	/**
	 * Save a new milestone under the next free ID. The CLI, the terminal UI and the browser call
	 * `MilestoneHandlers.addMilestone`, which also checks the name and commits the file.
	 */
	async createMilestone(
		title: string,
		description?: string,
		dueDate?: string,
		projectMilestones?: string[],
	): Promise<Milestone> {
		await this.prepareAllocation(EntityType.Milestone);
		return await this.withCreateLock(async () => {
			const id = await this.generateNextId(EntityType.Milestone);
			return await this.fs.createMilestoneFile(id, title, description, dueDate, projectMilestones);
		});
	}

	async archiveMilestone(
		identifier: string,
		autoCommit?: boolean,
	): Promise<{ success: boolean; sourcePath?: string; targetPath?: string; milestone?: Milestone }> {
		// Read the config before the move, so a config Backlog refuses to read aborts the command
		// while the milestone is still active rather than after it has been archived.
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const result = await this.fs.archiveMilestone(identifier);

		if (result.success && result.sourcePath && result.targetPath && autoCommitEnabled) {
			const repoRoot = await this.git.stageFileMove(result.sourcePath, result.targetPath);
			const label = result.milestone?.id ? ` ${result.milestone.id}` : "";
			const commitPaths = [result.sourcePath, result.targetPath];
			try {
				await this.git.commitFiles(`backlog: Archive milestone${label}`, commitPaths, repoRoot);
			} catch (error) {
				await this.git.resetPaths(commitPaths, repoRoot);
				try {
					await moveFile(result.targetPath, result.sourcePath);
				} catch {
					// Ignore rollback failure and propagate original commit error.
				}
				throw error;
			}
		}

		return {
			success: result.success,
			sourcePath: result.sourcePath,
			targetPath: result.targetPath,
			milestone: result.milestone,
		};
	}

	async restoreMilestone(
		identifier: string,
		autoCommit?: boolean,
	): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		conflict?: Milestone;
		targetExists?: boolean;
	}> {
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		// The move holds the allocator lock, so a milestone delete, which removes the milestone from tasks
		// and drafts before it deletes the file, never runs while the milestone comes back.
		const result = await this.withCreateLock(() => this.fs.restoreMilestone(identifier));

		if (result.success && result.sourcePath && result.targetPath && autoCommitEnabled) {
			const repoRoot = await this.git.stageFileMove(result.sourcePath, result.targetPath);
			const label = result.milestone?.id ? ` ${result.milestone.id}` : "";
			const commitPaths = [result.sourcePath, result.targetPath];
			try {
				await this.git.commitFiles(`backlog: Restore milestone${label}`, commitPaths, repoRoot);
			} catch (error) {
				await this.git.resetPaths(commitPaths, repoRoot);
				try {
					await moveFile(result.targetPath, result.sourcePath);
				} catch {
					// Ignore rollback failure and propagate original commit error.
				}
				throw error;
			}
		}

		return result;
	}

	/**
	 * Delete an archived milestone and remove it from every task and draft that names it, by ID or
	 * title, and names no other milestone once its file is gone (a second file can hold the same ID
	 * after a merge), so a milestone created later with the same ID does not take over their work. The cleanup
	 * is the one task delete uses: it holds the allocator lock until the change is committed, and a
	 * record it cannot identify keeps its milestone and is named in `notCleaned`.
	 */
	async deleteArchivedMilestone(identifier: string, autoCommit?: boolean): Promise<MilestoneDeletionResult> {
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const found = await this.fs.findArchivedMilestone(identifier);
		if (!found) {
			const active = await this.fs.loadMilestone(identifier);
			return {
				success: false,
				milestone: active ?? undefined,
				isActive: active !== null,
				cleanedRecordIds: [],
				notCleaned: [],
			};
		}
		const report: VacatedIdCleanupReport = { cleanedRecordIds: [], notCleaned: [] };
		let failureStep: DeletionFailureStep | undefined;

		try {
			return await this.withVacatedIdCleanup({ kind: "milestone", milestone: found.milestone }, async (cleanup) => {
				// A merge can leave two archived files with the same ID. Recheck the file the caller selected.
				const current = await this.fs.readMilestoneFile(found.filePath);
				if (!current || current.id !== found.milestone.id || current.title !== found.milestone.title) {
					return { success: false, cleanedRecordIds: [], notCleaned: [] };
				}

				const filePaths = await this.writeVacatedIdCleanup(cleanup, report);
				await unlink(found.filePath);
				// Record the mutation before the commit or any lock release can fail.
				failureStep = "finishing the deletion";

				if (autoCommitEnabled) {
					failureStep = "committing the change";
					// A milestone file keeps its name through the archive. If the archive was never committed,
					// Git still tracks the file in the milestones folder, so its removal is committed too.
					const activePath = join(this.fs.milestonesDir, basename(found.filePath));
					const changedPaths = [found.filePath, activePath, ...filePaths];
					for (const path of changedPaths) await this.stageChangedPath(path);
					await this.git.commitFiles(`backlog: Delete milestone ${current.id}`, changedPaths);
				}
				failureStep = "releasing deletion locks";
				return { success: true, milestone: current, ...report };
			});
		} catch (error) {
			throw deletionError(`Milestone ${found.milestone.id}`, failureStep, error, report);
		}
	}

	async renameMilestone(
		identifier: string,
		title: string,
		autoCommit?: boolean,
		dueDate?: string | null,
	): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		previousTitle?: string;
		previousDueDate?: string;
	}> {
		const result = await this.fs.renameMilestone(identifier, title, dueDate);
		if (!result.success) {
			return result;
		}

		if (result.sourcePath && result.targetPath && (await this.shouldAutoCommit(autoCommit))) {
			const repoRoot = await this.git.stageFileMove(result.sourcePath, result.targetPath);
			const label = result.milestone?.id ? ` ${result.milestone.id}` : "";
			const commitPaths = [result.sourcePath, result.targetPath];
			try {
				await this.git.commitFiles(`backlog: Rename milestone${label}`, commitPaths, repoRoot);
			} catch (error) {
				await this.git.resetPaths(commitPaths, repoRoot);
				const rollbackTitle = result.previousTitle ?? title;
				try {
					await this.fs.renameMilestone(
						result.milestone?.id ?? identifier,
						rollbackTitle,
						result.previousDueDate ?? null,
					);
				} catch {
					// Ignore rollback failure and propagate original commit error.
				}
				throw error;
			}
		}

		return result;
	}

	/**
	 * The board tasks cleanup would archive: tasks in the final status whose last change is older
	 * than the given number of days. An age of 0 selects every finished task.
	 */
	async getTerminalStatusTasksByAge(olderThanDays: number): Promise<Task[]> {
		const tasks = await this.fs.listTasks();
		const config = await this.fs.loadConfig();
		const statuses = config?.statuses ?? [...DEFAULT_STATUSES];
		const cutoffDate = new Date();
		cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

		return tasks.filter((task) => {
			if (!isTerminalStatus(task.status, statuses)) return false;
			if (olderThanDays === 0) return true;

			// Check updatedDate first, then createdDate as fallback
			const taskDate = task.updatedDate || task.createdDate;
			if (!taskDate) return false;

			const date = parseStoredUtcDate(taskDate);
			return date !== null && date < cutoffDate;
		});
	}

	/**
	 * Cleanup, as `backlog cleanup` and the browser's cleanup both run it: archive the tasks the
	 * caller selected with {@link getTerminalStatusTasksByAge}. Only those IDs are archived, so a
	 * task that became eligible after the selection was shown stays on the board. Archiving a task in
	 * the final status moves it to `backlog/completed/`, so people are told the tasks move to Completed.
	 *
	 * Each task is checked under its lock. One that has left the board or the final status since it was
	 * selected is skipped with the reason. One that cannot be archived is a failure with the reason.
	 * Neither stops the others. {@link formatCleanupResult} words the result for both callers.
	 */
	async archiveTerminalStatusTasks(taskIds: string[]): Promise<CleanupResult> {
		const config = await this.fs.loadConfig();
		const statuses = config?.statuses ?? [...DEFAULT_STATUSES];
		const archivedTaskIds: string[] = [];
		const skipped: Array<{ taskId: string; reason: string }> = [];
		const failures: Array<{ taskId: string; reason: string }> = [];
		const leftTheBoard = "it is no longer on the board";
		if (taskIds.length === 0) return { archivedTaskIds, skipped, failures };
		await this.refreshRemoteRefsForTaskRead(config);
		const loadIndex = async () => {
			for (let attempt = 0; ; attempt++) {
				try {
					const snapshot = await this.loadTasksWithStableBranchSnapshot({ forMutation: true });
					if (!snapshot.identityIndex) throw new Error("Task corpus identity index was not initialized");
					return snapshot.identityIndex;
				} catch (error) {
					// A task can move between enumeration and metadata reads. Retry that snapshot,
					// but stop after three attempts so a continuously changing board cannot stall cleanup.
					if ((error as NodeJS.ErrnoException).code !== "ENOENT" || attempt >= 2) throw error;
				}
			}
		};
		const initialIndex = await loadIndex();
		const tasks = taskIds.flatMap((taskId) => {
			const resolution = initialIndex.resolveForMutation(taskId);
			return resolution.status === "found" ? [resolution.task] : [];
		});
		const lockedIds = new Set(tasks.map((task) => canonicalTaskId(task.id)));
		const movedIds = new Set<string>();
		const archiveSelected = async (taskId: string, index: TaskIdentityIndex) => {
			const resolution = index.resolveForMutation(taskId);
			if (resolution.status === "ambiguous") throw new AmbiguousTaskIdError(taskId, resolution.candidates);
			if (resolution.status !== "found") {
				// Explicit lookups still report damaged files that corpus lists omit.
				if (resolution.status === "not-found") await this.fs.loadTask(taskId);
				skipped.push({ taskId, reason: leftTheBoard });
				return;
			}
			const task = resolution.task;
			const identity = canonicalTaskId(task.id);
			if (movedIds.has(identity)) {
				skipped.push({ taskId, reason: leftTheBoard });
			} else if (!lockedIds.has(identity)) {
				throw new Error(`Task ${taskId} changed while cleanup was starting. Preview it again before cleaning up.`);
			} else if (!isTerminalStatus(task.status, statuses)) {
				skipped.push({ taskId, reason: `its status is now ${task.status}` });
			} else {
				if (!task.filePath) throw new Error(`Task ${taskId} has no file path.`);
				try {
					await this.archiveTaskFile(task, task.filePath, statuses);
					archivedTaskIds.push(taskId);
				} finally {
					// Includes a move whose later Git commit failed; do not retry it through an ID alias.
					if (!(await Bun.file(task.filePath).exists())) movedIds.add(identity);
				}
			}
		};
		const runSelected = async (operation: (taskId: string) => Promise<void>) => {
			for (const taskId of taskIds) {
				try {
					await operation(taskId);
				} catch (error) {
					failures.push({ taskId, reason: error instanceof Error ? error.message : String(error) });
				}
			}
		};

		// Recheck the whole batch once under the allocation and task locks.
		let batchStarted = false;
		try {
			await this.withCreateLock(() =>
				this.fs.withTaskLocks(tasks, async () => {
					batchStarted = true;
					const currentIndex = await loadIndex();
					await runSelected((taskId) => archiveSelected(taskId, currentIndex));
				}),
			);
		} catch (error) {
			if (batchStarted) throw error;
			// A busy or moved task must not stop unrelated tasks. No writes happened before the
			// batch acquired every lock, so it is safe to retry each task with the same checks.
			await runSelected(async (taskId) => {
				const currentIndex = await loadIndex();
				const resolution = currentIndex.resolveForMutation(taskId);
				if (resolution.status !== "found") return await archiveSelected(taskId, currentIndex);
				let taskStarted = false;
				try {
					await this.withCreateLock(() =>
						this.fs.withTaskLock(resolution.task, async () => {
							taskStarted = true;
							await archiveSelected(taskId, await loadIndex());
						}),
					);
				} catch (error) {
					if (taskStarted) throw error;
					// It can leave the board between the refreshed lookup and lock acquisition too.
					const latestIndex = await loadIndex();
					if (latestIndex.resolveForMutation(taskId).status === "found") throw error;
					await archiveSelected(taskId, latestIndex);
				}
			});
		}
		return { archivedTaskIds, skipped, failures };
	}

	async archiveDraft(draftId: string, autoCommit?: boolean): Promise<boolean> {
		// Read the config before the move: a config Backlog refuses to read must abort the command
		// while the draft is still where the user left it, not after it has been half-archived.
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);

		// Like task archive, the move holds the allocator lock, so a vacated-ID scan, which reads the
		// active and the archived drafts, never runs while a draft is between the two folders.
		return await this.withCreateLock(async () => {
			const moved = await this.fs.archiveDraft(draftId);

			if (moved && autoCommitEnabled) {
				try {
					await this.commitWrittenFile(
						`backlog: Archive draft ${normalizeId(draftId, "draft")}`,
						[moved.sourcePath],
						moved.targetPath,
					);
				} catch (error) {
					throw markRecordAlreadyMoved(
						new ChangeNotCommittedError(`Draft ${normalizeId(draftId, "draft")} was archived`, error),
						"archiveState",
					);
				}
			}

			return moved !== null;
		});
	}

	async restoreDraft(draftId: string, autoCommit?: boolean): Promise<boolean> {
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const normalizedId = normalizeId(draftId, "draft");

		return await this.withCreateLock(async () => {
			const [archivedPath, activePath] = await Promise.all([
				this.fs.resolveArchivedDraftFilePath(draftId),
				this.fs.resolveDraftFilePath(draftId),
			]);
			if (!archivedPath) {
				if (activePath) {
					throw new RecordRefusedError(`Draft ${normalizedId} is already active.`);
				}
				return false;
			}
			if (activePath) {
				throw new RecordRefusedError(`Cannot restore ${normalizedId} because an active draft already uses that ID.`);
			}

			const moved = await this.fs.restoreDraft(draftId);
			if (!moved) return false;

			if (autoCommitEnabled) {
				try {
					await this.commitWrittenFile(`backlog: Restore draft ${normalizedId}`, [moved.sourcePath], moved.targetPath);
				} catch (error) {
					throw markRecordAlreadyMoved(
						new ChangeNotCommittedError(`Draft ${normalizedId} was restored`, error),
						"restoreState",
					);
				}
			}

			return true;
		});
	}

	/**
	 * Delete an archived draft and remove the dependencies and references other tasks and drafts hold
	 * to it, so a draft created later with the same ID is nobody's dependency. The cleanup is the one
	 * task delete uses: it holds the allocator lock until the change is committed, and a record it
	 * cannot identify keeps its link and is named in `notCleaned`.
	 */
	async deleteDraft(draftId: string, autoCommit?: boolean): Promise<DraftDeletionResult> {
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const notFound: DraftDeletionResult = { success: false, cleanedRecordIds: [], notCleaned: [] };
		const archivedPath = await this.fs.resolveArchivedDraftFilePath(draftId);
		if (!archivedPath) {
			if (await this.fs.resolveDraftFilePath(draftId)) {
				throw new RecordRefusedError(`Draft ${normalizeId(draftId, "draft")} is active; archive it before deleting.`);
			}
			return notFound;
		}
		// The file name gives the draft its ID, as for every whole-file draft operation.
		const canonicalId = extractDraftIdFromFilename(basename(archivedPath));
		if (!canonicalId) return notFound;
		const report: VacatedIdCleanupReport = { cleanedRecordIds: [], notCleaned: [] };
		let failureStep: DeletionFailureStep | undefined;

		try {
			const draft = { filePath: archivedPath, canonicalId };
			return await this.withVacatedIdCleanup({ kind: "draft", draft }, async (cleanup) => {
				// Another process may have deleted or restored the draft before these locks were held.
				if ((await this.fs.resolveArchivedDraftFilePath(canonicalId)) !== archivedPath) return notFound;

				const filePaths = await this.writeVacatedIdCleanup(cleanup, report);
				await unlink(archivedPath);
				// Record the mutation before the commit or any lock release can fail.
				failureStep = "finishing the deletion";

				if (autoCommitEnabled) {
					failureStep = "committing the change";
					// A draft file keeps its name through the archive. If the archive was never committed,
					// Git still tracks the file in the drafts folder, so its removal is committed too.
					const activePath = join(await this.fs.getDraftsDir(), basename(archivedPath));
					const changedPaths = [archivedPath, activePath, ...filePaths];
					for (const path of changedPaths) await this.stageChangedPath(path);
					await this.git.commitFiles(`backlog: Delete draft ${canonicalId}`, changedPaths);
				}
				failureStep = "releasing deletion locks";
				return { success: true, id: canonicalId, ...report };
			});
		} catch (error) {
			throw deletionError(`Draft ${canonicalId}`, failureStep, error, report);
		}
	}

	/** Moves a draft onto the board under the next task ID. Returns the task and changed links, or null when no draft matches. */
	async promoteDraft(
		draftId: string,
		autoCommit?: boolean,
		options: { force?: boolean; author?: string } = {},
	): Promise<TaskEditResult | null> {
		// Whole-file operation: filename binding decides which file is promoted, so resolution
		// goes through the file resolver and frontmatter equivalence is not required.
		const sourcePath = await this.fs.resolveDraftFilePath(draftId);
		if (!sourcePath) return null;
		const canonicalId = extractDraftIdFromFilename(basename(sourcePath));
		if (!canonicalId) return null;

		return this.promoteDraftFile({ filePath: sourcePath, canonicalId }, autoCommit, options);
	}

	/** Moves a task back to drafts under the next draft ID. Returns null when no task matches. */
	async demoteTask(
		taskId: string,
		autoCommit?: boolean,
		options: TaskReadOptions & { author?: string } = {},
	): Promise<(TaskEditResult & { previousId: string }) | null> {
		const selection = await this.selectActiveTask(taskId, options);
		if (!selection) return null;
		const { task } = selection;
		const moved = await this.demoteTaskWithUpdates(selection, undefined, autoCommit, options.author);
		return { ...moved, previousId: task.id };
	}

	/**
	 * Add acceptance criteria to a task
	 */
	async addAcceptanceCriteria(taskId: string, criteria: string[], autoCommit?: boolean): Promise<void> {
		const task = await this.fs.loadTask(taskId);
		if (!task) {
			throw new Error(`Task not found: ${taskId}`);
		}

		// Get existing criteria or initialize empty array
		const current = Array.isArray(task.acceptanceCriteriaItems) ? [...task.acceptanceCriteriaItems] : [];

		// Calculate next index (1-based)
		let nextIndex = current.length > 0 ? Math.max(...current.map((c) => c.index)) + 1 : 1;

		// Append new criteria
		const newCriteria = criteria.map((text) => ({ index: nextIndex++, text, checked: false }));
		task.acceptanceCriteriaItems = [...current, ...newCriteria];

		// Save the task
		await this.updateTask(task, autoCommit);
	}

	/**
	 * Remove acceptance criteria by indices (supports batch operations)
	 * @returns Array of removed indices
	 */
	async removeAcceptanceCriteria(taskId: string, indices: number[], autoCommit?: boolean): Promise<number[]> {
		const task = await this.fs.loadTask(taskId);
		if (!task) {
			throw new Error(`Task not found: ${taskId}`);
		}
		assertValidChecklistMarks(task.rawContent ?? "", "AC");

		let list = Array.isArray(task.acceptanceCriteriaItems) ? [...task.acceptanceCriteriaItems] : [];
		const removed: number[] = [];

		// Sort indices in descending order to avoid index shifting issues
		const sortedIndices = [...indices].sort((a, b) => b - a);

		for (const idx of sortedIndices) {
			const before = list.length;
			list = list.filter((c) => c.index !== idx);
			if (list.length < before) {
				removed.push(idx);
			}
		}

		if (removed.length === 0) {
			throw new Error("No criteria were removed. Check that the specified indices exist.");
		}

		// Re-index remaining items (1-based)
		list = list.map((c, i) => ({ ...c, index: i + 1 }));
		task.acceptanceCriteriaItems = list;

		// Save the task
		await this.updateTask(task, autoCommit);

		return removed.sort((a, b) => a - b); // Return in ascending order
	}

	/**
	 * Check or uncheck acceptance criteria by indices (supports batch operations)
	 * Silently ignores invalid indices and only updates valid ones.
	 * @returns Array of updated indices
	 */
	async checkAcceptanceCriteria(
		taskId: string,
		indices: number[],
		checked: boolean,
		autoCommit?: boolean,
	): Promise<number[]> {
		const task = await this.fs.loadTask(taskId);
		if (!task) {
			throw new Error(`Task not found: ${taskId}`);
		}
		assertValidChecklistMarks(task.rawContent ?? "", "AC");

		let list = Array.isArray(task.acceptanceCriteriaItems) ? [...task.acceptanceCriteriaItems] : [];
		const updated: number[] = [];

		// Filter to only valid indices and update them
		for (const idx of indices) {
			if (list.some((c) => c.index === idx)) {
				list = list.map((c) => {
					if (c.index === idx) {
						updated.push(idx);
						return { ...c, checked };
					}
					return c;
				});
			}
		}

		if (updated.length === 0) {
			throw new Error("No criteria were updated.");
		}

		task.acceptanceCriteriaItems = list;

		// Save the task
		await this.updateTask(task, autoCommit);

		return updated.sort((a, b) => a - b);
	}

	/**
	 * List all acceptance criteria for a task
	 */
	async listAcceptanceCriteria(taskId: string): Promise<AcceptanceCriterion[]> {
		const task = await this.fs.loadTask(taskId);
		if (!task) {
			throw new Error(`Task not found: ${taskId}`);
		}

		return task.acceptanceCriteriaItems || [];
	}

	/**
	 * Stage and commit a single written file, scoped to exactly the paths this write touched
	 * (the new file, plus any previous paths it replaced, plus the other paths the same operation
	 * changed). Never sweeps in unrelated dirty state.
	 */
	private async commitWrittenFile(
		message: string,
		previousPaths: string[],
		newPath: string,
		alsoChangedPaths: string[] = [],
	): Promise<void> {
		for (const changedPath of alsoChangedPaths) {
			await this.stageChangedPath(changedPath);
		}
		if (previousPaths.length > 0) {
			let repoRoot: string | null = null;
			for (const previousPath of previousPaths) {
				repoRoot = await this.git.stageFileMove(previousPath, newPath);
			}
			await this.git.commitFiles(message, [...previousPaths, newPath, ...alsoChangedPaths], repoRoot);
		} else {
			await this.git.addFile(newPath);
			await this.git.commitFiles(message, [newPath, ...alsoChangedPaths]);
		}
	}

	private async checkDecisionCommitPath(decision: Decision): Promise<void> {
		const root = await this.git.getRepositoryRoot();
		let target = decision.path ? this.fs.contentRecordFilePath("decision", decision) : this.fs.decisionsDir;
		try {
			target = await realpath(target);
		} catch (error) {
			if (decision.path || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			target = join(await realpath(this.fs.backlogDir), "decisions");
		}
		const pathFromRoot = root ? relative(await realpath(root), target) : "..";
		if (isAbsolute(pathFromRoot) || pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`)) {
			throw new RecordRefusedError(
				`Cannot auto-commit decision ${decision.id}: its content is outside the Git repository. Disable auto-commit before editing this file: backlog config set autoCommit false`,
			);
		}
	}

	async createDecision(decision: Decision, autoCommit?: boolean): Promise<void> {
		const created: Decision = { ...decision, path: undefined };
		await this.saveDecision(created, autoCommit);
		decision.path = created.path;
	}

	private async saveDecision(decision: Decision, autoCommit?: boolean): Promise<void> {
		const commit = await this.shouldAutoCommit(autoCommit);
		if (commit) await this.checkDecisionCommitPath(decision);
		const wasUpdate = Boolean(decision.path);
		const { filepath, movedFrom } = await this.fs.saveDecision(decision).catch(refuseBrokenFrontmatterReference);
		decision.path = basename(filepath);
		if (commit) {
			await this.commitWrittenFile(
				`backlog: ${wasUpdate ? "Update" : "Add"} decision ${decision.id}`,
				movedFrom ? [movedFrom] : [],
				filepath,
			);
		}
	}

	async getDecisionStatuses(): Promise<string[]> {
		return getDecisionStatusValues(await this.fs.loadConfig());
	}

	private async resolveDecisionWriteStatus(status: string | undefined): Promise<string> {
		const statuses = await this.getDecisionStatuses();
		const canonical = await resolveCanonicalStatus(status ?? "proposed", this, statuses);
		if (canonical) return canonical;
		// A new decision without an explicit status starts at the first project status when proposed is absent.
		if (status === undefined && statuses[0]) return statuses[0];
		throw new RecordRefusedError(`Invalid status: ${status}. Valid statuses are: ${statuses.join(", ")}`);
	}

	/** Apply a partial decision update to the record found under the lock. */
	async updateDecisionFromInput(
		decisionId: string,
		input: DecisionUpdateInput,
		autoCommit?: boolean,
	): Promise<Decision> {
		assertDecisionInput(input, "update");
		const { expectedRevision, ...changes } = input;
		const update = async () => {
			const config = await this.fs.loadConfig();
			const library = await this.contentReader.read(input.supersededBy ? verificationConfig(config) : config, {
				requireComplete: true,
			});
			const existing = this.selectDecision(library, decisionId, "edit");
			if (!existing) throw new DecisionNotFoundError(decisionNotFoundMessage(decisionId));
			if (existing.archived) throw new ContentRecordArchivedError("decision", existing.id);
			assertRevision(`Decision ${existing.id}`, existing.revision, expectedRevision);
			const fields = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
			const updated: Decision = {
				...existing,
				...fields,
				status: input.status === undefined ? existing.status : await this.resolveDecisionWriteStatus(input.status),
			};
			if (input.supersededBy !== undefined) {
				updated.supersededBy = undefined;
				if (input.supersededBy !== "") {
					const replacement = await this.getStoredDecision(input.supersededBy);
					if (!replacement) throw new RecordRefusedError(`Replacement decision ${input.supersededBy} not found.`);
					if (decisionIdKey(replacement.id) === decisionIdKey(existing.id))
						throw new RecordRefusedError("A decision cannot supersede itself.");
					const allDecisions = [...(await this.fs.listDecisions()), ...(await this.fs.listArchivedDecisions())];
					assertNoDecisionSupersessionCycle(existing.id, replacement.id, allDecisions);
					assertNoDecisionSupersessionCycle(existing.id, replacement.id, library.decisions);
					updated.supersededBy = decisionIdKey(replacement.id) ?? replacement.id;
				}
			}
			// Compare the actual planned source so first-write marker migration also gets a timestamp.
			const original = await readFile(this.fs.contentRecordFilePath("decision", existing), "utf8");
			try {
				if (serializeDecision(updated, original) !== original) {
					updated.date = normalizeStoredTimestamp(existing.date);
					updated.updatedDate = formatUtcTimestamp();
				}
			} catch (error) {
				refuseBrokenFrontmatterReference(error);
			}
			await this.saveDecision(updated, autoCommit);
			return (await this.getStoredDecision(updated.id)) ?? updated;
		};
		// Keep the replacement in scope until the edit is saved. Promotion takes these locks in the same order.
		const updateRecord = () => this.fs.withContentRecordLock("decision", decisionId, update);
		return await (input.supersededBy === undefined ? updateRecord() : this.withCreateLock(updateRecord));
	}

	/** Called under the project allocation lock. */
	private async newDecision(input: DecisionCreateInput): Promise<Decision> {
		assertDecisionInput(input, "create");
		return {
			id: await this.generateNextId(EntityType.Decision),
			title: input.title,
			date: formatUtcTimestamp(),
			status: await this.resolveDecisionWriteStatus(input.status),
			context: input.context ?? "",
			decision: input.decision ?? "",
			consequences: input.consequences ?? "",
			alternatives: input.alternatives,
			rawContent: "",
		};
	}

	async createDecisionFromInput(input: DecisionCreateInput, autoCommit?: boolean): Promise<Decision> {
		await this.prepareAllocation(EntityType.Decision);
		return await this.withCreateLock(async () => {
			const decision = await this.newDecision(input);
			await this.createDecision(decision, autoCommit);
			this.contentStore?.addDecision(decision);
			return decision;
		});
	}

	async acceptDecision(decisionId: string, autoCommit?: boolean): Promise<Decision> {
		const statuses = await this.getDecisionStatuses();
		const existing = await this.getDecision(decisionId, "edit");
		if (!existing) throw new DecisionNotFoundError(decisionNotFoundMessage(decisionId));
		if (existing.archived) throw new ContentRecordArchivedError("decision", existing.id);
		const capabilities = resolveDecisionCapabilities(existing, statuses);
		if (!capabilities.acceptedStatus) {
			throw new RecordRefusedError(
				`Decision status "accepted" is not configured. Configured statuses: ${statuses.join(", ")}.`,
			);
		}
		if (existing.status.trim().toLowerCase() === "superseded" || existing.supersededBy) {
			throw new RecordRefusedError(
				`Decision ${existing.id} is superseded${existing.supersededBy ? ` by ${existing.supersededBy}` : ""} and cannot be accepted.`,
			);
		}
		return await this.updateDecisionFromInput(existing.id, { status: capabilities.acceptedStatus }, autoCommit);
	}

	async rejectDecision(decisionId: string, autoCommit?: boolean): Promise<Decision> {
		const statuses = await this.getDecisionStatuses();
		const existing = await this.getDecision(decisionId, "edit");
		if (!existing) throw new DecisionNotFoundError(decisionNotFoundMessage(decisionId));
		if (existing.archived) throw new ContentRecordArchivedError("decision", existing.id);
		const capabilities = resolveDecisionCapabilities(existing, statuses);
		if (!capabilities.rejectedStatus) {
			throw new RecordRefusedError(
				`Decision status "rejected" is not configured. Configured statuses: ${statuses.join(", ")}.`,
			);
		}
		if (existing.status.trim().toLowerCase() === "superseded" || existing.supersededBy) {
			throw new RecordRefusedError(
				`Decision ${existing.id} is superseded${existing.supersededBy ? ` by ${existing.supersededBy}` : ""} and cannot be rejected.`,
			);
		}
		return await this.updateDecisionFromInput(existing.id, { status: capabilities.rejectedStatus }, autoCommit);
	}

	async supersedeDecision(
		decisionId: string,
		target: DecisionSupersedeTarget,
		autoCommit?: boolean,
	): Promise<DecisionSupersedeResult> {
		const statuses = await this.getDecisionStatuses();
		const supersededStatus = statuses.find((item) => item.trim().toLowerCase() === "superseded");
		if (!supersededStatus) {
			throw new RecordRefusedError(
				`Decision status "superseded" is not configured. Configured statuses: ${statuses.join(", ")}.`,
			);
		}

		if ("existingId" in target) {
			const trimmedTarget = typeof target.existingId === "string" ? target.existingId.trim() : "";
			if (!trimmedTarget) {
				throw new RecordRefusedError("Replacement decision ID is required.");
			}
			const precheck = await this.getStoredDecision(decisionId);
			if (!precheck) throw new DecisionNotFoundError(decisionNotFoundMessage(decisionId));
			if (precheck.archived) throw new ContentRecordArchivedError("decision", precheck.id);
			if (precheck.status.trim().toLowerCase() === "rejected") {
				throw new RecordRefusedError(`Rejected decision ${precheck.id} cannot be superseded.`);
			}
			const replacement = await this.getStoredDecision(trimmedTarget);
			if (!replacement) throw new RecordRefusedError(`Replacement decision ${trimmedTarget} not found.`);
			if (replacement.archived) {
				throw new RecordRefusedError(`Archived decision ${replacement.id} cannot supersede ${precheck.id}.`);
			}
			if (replacement.status.trim().toLowerCase() === "rejected") {
				throw new RecordRefusedError(`Rejected decision ${replacement.id} cannot supersede ${precheck.id}.`);
			}
			const superseded = await this.updateDecisionFromInput(
				precheck.id,
				{ status: supersededStatus, supersededBy: replacement.id },
				autoCommit,
			);
			return { superseded, successor: replacement, createdSuccessor: false };
		}

		const acceptedDefault = statuses.find((item) => item.trim().toLowerCase() === "accepted");
		const createPayload: DecisionCreateInput = {
			...target,
			status: target.status ?? acceptedDefault,
		};
		assertDecisionInput(createPayload, "create");
		await this.prepareAllocation(EntityType.Decision);

		return await this.withCreateLock(() =>
			this.fs.withContentRecordLock("decision", decisionId, async () => {
				const existing = await this.getDecision(decisionId, "edit");
				if (!existing) throw new DecisionNotFoundError(decisionNotFoundMessage(decisionId));
				if (existing.archived) throw new ContentRecordArchivedError("decision", existing.id);
				if (existing.status.trim().toLowerCase() === "rejected") {
					throw new RecordRefusedError(`Rejected decision ${existing.id} cannot be superseded.`);
				}
				if (existing.status.trim().toLowerCase() === "superseded" || existing.supersededBy) {
					throw new RecordRefusedError(
						`Decision ${existing.id} is already superseded${existing.supersededBy ? ` by ${existing.supersededBy}` : ""}.`,
					);
				}

				const commit = await this.shouldAutoCommit(autoCommit);
				const successor = await this.newDecision(createPayload);
				if (commit) {
					await this.checkDecisionCommitPath(existing);
					await this.checkDecisionCommitPath(successor);
				}
				const { filepath: successorPath } = await this.fs
					.saveDecision(successor)
					.catch(refuseBrokenFrontmatterReference);
				const updatedOld: Decision = {
					...existing,
					status: supersededStatus,
					supersededBy: decisionIdKey(successor.id) ?? successor.id,
					date: normalizeStoredTimestamp(existing.date),
					updatedDate: formatUtcTimestamp(),
				};
				const { filepath: oldPath, movedFrom } = await this.fs
					.saveDecision(updatedOld)
					.catch(refuseBrokenFrontmatterReference);

				this.contentStore?.addDecision(successor);
				this.contentStore?.addDecision(updatedOld);

				if (commit) {
					await this.commitWrittenFile(
						`backlog: Supersede ${existing.id} with ${successor.id}`,
						movedFrom ? [movedFrom] : [],
						successorPath,
						[oldPath],
					);
				}

				return {
					superseded: (await this.getStoredDecision(updatedOld.id)) ?? updatedOld,
					successor: (await this.getStoredDecision(successor.id)) ?? successor,
					createdSuccessor: true,
				};
			}),
		);
	}

	/** The task records the allocated ID before writing a decision. A retry can finish an
	 * interrupted write without treating an unrelated decision for an old task ID as its own. */
	async promoteTaskAnswer(
		taskId: string,
		index: number,
		edits: { title?: string; decision?: string; answer?: number } = {},
		autoCommit?: boolean,
		options: TaskReadOptions = {},
	): Promise<Decision> {
		if (!Number.isSafeInteger(index) || index < 1)
			throw new RecordRefusedError("Question number must be a positive integer.");
		const loadSource = async (phase: "preflight" | "locked") => {
			const task = await this.lifecycleTarget(taskId, "active", options, phase);
			if (!task) throw new RecordRefusedError(`Task not found: ${taskId}`);
			return task;
		};
		await this.prepareAllocation(EntityType.Decision);
		const sourceTask = await loadSource("preflight");
		return await this.withCreateLock(() =>
			this.fs.withTaskLock(sourceTask, async () => {
				const task = await loadSource("locked");
				const question = task.questions?.find((entry) => entry.index === index);
				if (!question?.answers.length)
					throw new RecordRefusedError(`Task ${task.id} has no answered question Q${index}.`);
				if (question.answers.length > 1 && edits.answer === undefined) {
					throw new RecordRefusedError(`Q${index} has several answers. Choose one with --answer <number>.`);
				}
				const decisionAnswer = edits.answer === undefined ? 1 : edits.answer;
				const answer = question.answers[decisionAnswer - 1];
				if (!Number.isSafeInteger(decisionAnswer) || !answer) {
					throw new RecordRefusedError(`Q${index} has no answer A${decisionAnswer}.`);
				}
				if (question.decisionAnswer && question.decisionAnswer !== decisionAnswer) {
					throw new RecordRefusedError(`Q${index} already links a decision to A${question.decisionAnswer}.`);
				}
				const source = { taskId: task.id, index };
				const ref = formatSourceQuestion(source);
				if (question.decisionId) {
					const linked = await this.getAnswerDecision(question.decisionId);
					if (!linked || !decisionMatchesAnswer(linked, task.id, question)) {
						throw new RecordRefusedError(
							`The project decision linked from ${ref} (${question.decisionId}) is no longer available for this answer.`,
						);
					}
					return linked;
				}
				const saveQuestion = async (updated: TaskQuestion) => {
					const next = { ...task, questions: task.questions?.map((q) => (q.index === index ? updated : q)) };
					const { filePath, saved } = await this.saveLockedTask(next, false, { original: task });
					Object.assign(task, saved);
					return filePath;
				};
				const pending = question.pendingDecisionId ? await this.getStoredDecision(question.pendingDecisionId) : null;
				const commit = await this.shouldAutoCommit(autoCommit);
				let decision: Decision;
				let decisionPath: string;
				if (pending && decisionMatchesAnswer(pending, task.id, question)) {
					decision = pending;
					decisionPath = this.fs.contentRecordFilePath("decision", pending);
				} else {
					const text = edits.decision ?? answer.body;
					if (typeof text !== "string" || !text.trim()) throw new RecordRefusedError("Decision text cannot be empty.");
					decision = await this.newDecision({
						title: edits.title ?? question.body.split(/\r?\n/, 1)[0] ?? question.body,
						decision: text,
					});
					if (commit) await this.checkDecisionCommitPath(decision);
					decision.promotionId = question.promotionId ?? crypto.randomUUID();
					if (question.pendingDecisionId !== decision.id || !question.promotionId)
						await saveQuestion({
							...question,
							decisionAnswer,
							pendingDecisionId: decision.id,
							promotionId: decision.promotionId,
						});
					decision.sourceQuestion = source;
					decisionPath = (await this.fs.saveDecision(decision)).filepath;
				}
				const taskPath = await saveQuestion({
					...question,
					decisionAnswer,
					pendingDecisionId: undefined,
					decisionId: decision.id,
					promotionId: decision.promotionId,
				});
				if (commit) {
					try {
						await this.commitWrittenFile(`backlog: Promote ${ref} to ${decision.id}`, [], decisionPath, [taskPath]);
					} catch (error) {
						throw new ChangeNotCommittedError(`Answer ${ref} was promoted to ${decision.id}`, error);
					}
				}
				return (await this.getStoredDecision(decision.id)) ?? decision;
			}),
		);
	}

	async createDocument(doc: Document, autoCommit?: boolean, subPath = ""): Promise<void> {
		if (doc.kind === "file") throw new Error("A Markdown file must be edited at its existing path.");
		const created: ManagedDocument = { ...doc, path: undefined };
		await this.saveDocument(created, autoCommit, subPath);
		doc.path = created.path;
	}

	private async saveDocument(doc: Document, autoCommit: boolean | undefined, subPath: string) {
		const { relativePath, movedFrom } = await this.fs
			.saveDocument(doc, subPath)
			.catch(refuseBrokenFrontmatterReference);
		doc.path = relativePath;

		if (await this.shouldAutoCommit(autoCommit)) {
			const docsDir = this.fs.docsDir;
			const absolutePath = join(docsDir, ...relativePath.split("/"));
			await this.commitWrittenFile(`backlog: Add document ${doc.id}`, movedFrom ? [movedFrom] : [], absolutePath);
		}
	}

	async updateDocument(existingDoc: Document, content: string, autoCommit?: boolean): Promise<void> {
		if (existingDoc.kind === "file") {
			await this.updateDocumentFromInput({ id: existingDoc.path, selectorKind: "file", content }, autoCommit);
			return;
		}
		await this.updateDocumentFromInput(
			{
				id: existingDoc.id,
				title: existingDoc.title,
				labels: existingDoc.labels,
				content,
			},
			autoCommit,
		);
	}

	async createDocumentWithId(title: string, content: string, autoCommit?: boolean): Promise<Document> {
		return await this.createDocumentFromInput({ title, content }, autoCommit);
	}

	async createDocumentFromInput(input: DocumentCreateInput, autoCommit?: boolean): Promise<Document> {
		const { title, content, subPath, labels } = normalizeValidatedDocumentCreateInput(input);
		await this.prepareAllocation(EntityType.Document);
		const document = await this.withCreateLock(async () => {
			const id = normalizeDocumentId(await this.generateNextId(EntityType.Document));
			const document: Document = {
				id,
				title,
				createdDate: formatUtcTimestamp(),
				rawContent: content,
				...(labels && labels.length > 0 && { labels }),
			};

			await this.createDocument(document, autoCommit, subPath);
			this.contentStore?.addDocument(document);
			return document;
		});

		return (await this.getStoredDocument(document.id)) ?? document;
	}

	previewDocumentAdoption() {
		return planDocumentAdoption(this.fs);
	}

	/** One confirmed selection, one allocation scan. A changed file or a
	 * switched project invalidates the preview before any file is written. */
	async adoptPendingDocuments(revision: string, automatic = false): Promise<ManagedDocument[]> {
		const fs = this.fs;
		await this.prepareAllocation(EntityType.Document);
		return fs.withCreateLock(async () => {
			const config = await fs.loadConfig({ useCache: false });
			if (!config || fs !== this.fs || (automatic && (!config.autoAssignDocumentIds || !this.stopLiveUpdates)))
				return [];
			const plan = await planDocumentAdoption(fs);
			if (plan.revision !== revision) {
				if (automatic) return [];
				throw new RecordRefusedError("The document selection changed. Review it again with backlog doc adopt --all.");
			}
			const prior = await existingAdoptions(
				fs,
				this.git,
				plan.files.map(({ document }) => document.path),
			);
			const { ids: occupied } = await this.recordIds.collect(EntityType.Document, config);
			const local = new Set((await fs.listStoredDocuments()).map((doc) => documentIdKey(doc.id)));
			const results: ManagedDocument[] = [];
			for (const { document, revision: expected } of plan.files) {
				const id =
					prior.get(document.path) ??
					generateNextPrefixedId(
						occupied,
						getPrefixForType(EntityType.Document, config),
						config.zeroPaddedIds,
					).toLowerCase();
				if (local.has(documentIdKey(id)))
					throw new RecordRefusedError(`${id} already belongs to a different document here.`);
				const adopted = await fs.withContentRecordLock(
					"document",
					document.path,
					() => fs.adoptDocumentFile(document, id, {}, expected),
					document.path,
				);
				occupied.push(id);
				local.add(documentIdKey(id));
				results.push(adopted);
			}
			if (!automatic && !config.autoAssignDocumentIds) await fs.saveConfig({ ...config, autoAssignDocumentIds: true });
			if (results.length && this.contentStore) await this.contentStore.refreshContentRecords();
			return results;
		});
	}

	private startLiveUpdates(store: ContentStore): () => void {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let pending = false;
		let rescan = false;
		const schedule = () => {
			if (timer) clearTimeout(timer);
			if (store !== this.contentStore || !store.getDocuments().some((doc) => doc.kind === "file")) return;
			if (pending) {
				rescan = true;
				return;
			}
			timer = setTimeout(() => {
				void checkDocuments().catch((error) =>
					console.error("Could not assign document IDs.", error instanceof Error ? error.message : error),
				);
			}, 350);
			timer.unref();
		};
		const checkDocuments = async () => {
			if (store !== this.contentStore) return;
			pending = true;
			rescan = false;
			try {
				if (!(await this.fs.loadConfig())?.autoAssignDocumentIds) return;
				const plan = await this.previewDocumentAdoption();
				if (!plan.files.length) return;
				// Changes during the stability delay or a fetch need another pass.
				await Bun.sleep(200);
				if (store !== this.contentStore || rescan) return;
				const adopted = await this.adoptPendingDocuments(plan.revision, true);
				if (!adopted.length) rescan = true;
			} finally {
				pending = false;
				if (rescan) schedule();
			}
		};
		const unsubscribe = store.subscribe((event) => {
			if (event.type === "documents" || event.type === "config") schedule();
		});
		schedule();
		const observer = new BranchWatch();
		const checkBranches = async () => {
			const config = await this.fs.loadConfig();
			if (store !== this.contentStore || config?.filesystemOnly || config?.checkActiveBranches === false) return;
			await this.refreshRemoteRefsForTaskRead(config);
			const snapshot = await this.computeActiveBranchSnapshot(config, this.fs, this.git, true, observer);
			if (store === this.contentStore && snapshot.fingerprint !== this.activeBranchFingerprint)
				await store.refreshBranchSources();
		};
		// On macOS all file watchers of a process share one event stream, and starting a watcher restarts it.
		// An edit made around that moment may never be reported. A new session starts its last watchers in
		// the first branch check, so read every record once more after that check.
		let caughtUp = false;
		const catchUpAfterStart = async () => {
			if (caughtUp) return;
			caughtUp = true;
			await store.refreshTasks();
			await store.refreshContentRecords();
		};
		let checking = false;
		const branches = setInterval(() => {
			if (checking) return;
			checking = true;
			void checkBranches()
				.then(catchUpAfterStart)
				.catch((error) => {
					if (store === this.contentStore)
						console.error("Could not check branch changes.", error instanceof Error ? error.message : error);
				})
				.finally(() => {
					checking = false;
				});
		}, 1000);
		branches.unref();
		return () => {
			unsubscribe();
			observer.close();
			clearInterval(branches);
			if (timer) clearTimeout(timer);
		};
	}

	async adoptDocument(
		identifier: string,
		input: DocumentAdoptInput = {},
		autoCommit?: boolean,
	): Promise<ManagedDocument> {
		const trimmed = identifier.trim();
		if (!trimmed) {
			throw new RecordRefusedError("Provide a Markdown file path relative to the docs folder.");
		}
		const selector = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
		const options = normalizeValidatedDocumentAdoptInput(input);
		await this.prepareAllocation(EntityType.Document);

		return await this.withCreateLock(() =>
			this.fs.withContentRecordLock(
				"document",
				selector,
				async () => {
					const existing = await this.getStoredDocument(selector, trimmed.startsWith("./") ? "file" : undefined);
					if (!existing || existing.excludedFromBacklog)
						throw new DocumentNotFoundError(documentNotFoundMessage(selector));
					if (existing.archived) throw new ContentRecordArchivedError("document", existing.id);
					if (existing.kind !== "file") {
						if (existing.path === selector) return existing;
						throw new RecordRefusedError(`Document ${existing.id} is already managed.`);
					}
					const commit = await this.shouldAutoCommit(autoCommit);
					const adoptedElsewhere = await existingAdoptions(this.fs, this.git, [existing.path]);
					const id =
						adoptedElsewhere.get(existing.path) ?? normalizeDocumentId(await this.generateNextId(EntityType.Document));
					if (adoptedElsewhere.size && (await this.getStoredDocument(id, "managed")))
						throw new RecordRefusedError(`${id} already belongs to a different document here.`);
					const adopted = await this.fs
						.adoptDocumentFile(existing, id, options)
						.catch(refuseBrokenFrontmatterReference);
					this.contentStore?.removeDocument(existing.path);
					this.contentStore?.addDocument(adopted);
					if (commit) {
						await this.commitWrittenFile(
							`backlog: Adopt document ${existing.path} as ${adopted.id}`,
							[],
							this.fs.contentRecordFilePath("document", adopted),
						);
					}
					return adopted;
				},
				selector,
			),
		);
	}

	async saveAsset(input: AssetSaveInput, autoCommit?: boolean): Promise<SavedAsset> {
		const assetsDir = join(this.fs.backlogDir, "assets");
		const commit = await this.shouldAutoCommit(autoCommit);
		const saved = await writeAssetToDirectory(assetsDir, input);
		if (commit && !saved.deduplicated) {
			await this.commitWrittenFile(`backlog: Add asset ${saved.filename}`, [], saved.absolutePath);
		}
		return saved;
	}

	/**
	 * Change a document in the docs folder. An archived document is read-only: the update is refused
	 * with `ContentRecordArchivedError` and no file is written. The CLI, MCP and the web save all update
	 * through this method, so they refuse with that one message.
	 */
	updateDocumentFromInput(input: DocumentUpdateInput, autoCommit?: boolean): Promise<Document> {
		return this.editDocument(input.id, () => input, autoCommit, input.selectorKind);
	}

	async toggleDocumentMarkdownCheckbox(
		identifier: string,
		input: {
			index: number;
			checked: boolean;
			expectedRevision?: string;
			selectorKind?: DocumentSelectorKind;
		},
		autoCommit?: boolean,
	): Promise<Document> {
		if (!Number.isInteger(input.index) || input.index < 0) {
			throw new RecordRefusedError("Checkbox index must be a non-negative integer.");
		}
		if (typeof input.checked !== "boolean") {
			throw new RecordRefusedError("Checkbox checked state must be a boolean.");
		}
		return this.withEditableDocument(identifier, input.selectorKind, "edit", async (document) => {
			assertRevision(`Document ${documentKey(document)}`, document.revision, input.expectedRevision);
			const next = toggleMarkdownCheckbox(document.rawContent, input.index, input.checked);
			if (!next.changed) return document;
			return this.applyDocumentChanges(
				document,
				{ content: next.source, expectedRevision: input.expectedRevision },
				autoCommit,
			);
		});
	}

	/** Apply changes to the current file under its lock, including changes that depend on its stored kind or content. */
	async editDocument(
		identifier: string,
		changesFor: (document: Document) => Omit<DocumentUpdateInput, "id" | "selectorKind">,
		autoCommit?: boolean,
		selectorKind?: DocumentSelectorKind,
	): Promise<Document> {
		return this.withEditableDocument(identifier, selectorKind, "edit", (document) =>
			this.applyDocumentChanges(document, changesFor(document), autoCommit),
		);
	}

	async setDocumentExcluded(identifier: string, excluded: boolean): Promise<Document> {
		return this.withEditableDocument(identifier, undefined, "exclusion", async (document) => {
			if (Boolean(document.excludedFromBacklog) === excluded) return document;
			const commit = await this.shouldAutoCommit();
			const updated = await this.fs.setDocumentExcluded(document, excluded).catch(refuseBrokenFrontmatterReference);
			if (excluded && document.path) this.contentStore?.removeDocument(document.path);
			else this.contentStore?.addDocument(updated);
			if (commit) {
				await this.commitWrittenFile(
					`backlog: ${excluded ? "Exclude" : "Include"} document ${document.path}`,
					[],
					this.fs.contentRecordFilePath("document", document),
				);
			}
			return updated;
		});
	}

	private async withEditableDocument(
		identifier: string,
		selectorKind: DocumentSelectorKind | undefined,
		operation: "edit" | "exclusion",
		change: (document: Document) => Promise<Document>,
	): Promise<Document> {
		let selector = identifier;
		let kind = selectorKind;
		if (!kind && selector.startsWith("./")) {
			selector = selector.slice(2);
			kind = "file";
		}
		// Once a file has been adopted, edits by path and by ID must take the same lock.
		const candidate =
			kind === "file" || (!kind && isDocumentFileSelector(selector))
				? await this.getStoredDocument(selector, kind)
				: undefined;
		const pathLock = candidate?.kind === "file" ? candidate.path : undefined;
		const lockId = candidate?.id || selector;
		return await this.fs.withContentRecordLock(
			"document",
			lockId,
			async () => {
				const existingDoc = await this.getDocument(selector, kind, operation);
				if (
					existingDoc &&
					(candidate === null ||
						(candidate && (candidate.id !== existingDoc.id || candidate.kind !== existingDoc.kind)))
				) {
					throw new RecordRefusedError("The document identity changed. Review it before editing.");
				}
				if (!existingDoc) {
					throw new DocumentNotFoundError(documentNotFoundMessage(selector));
				}
				if (existingDoc.archived) {
					throw new ContentRecordArchivedError("document", existingDoc.id);
				}

				return change(existingDoc);
			},
			pathLock,
		);
	}

	private async applyDocumentChanges(
		existingDoc: Document,
		rawInput: Omit<DocumentUpdateInput, "id" | "selectorKind">,
		autoCommit?: boolean,
	): Promise<Document> {
		assertRevision(`Document ${documentKey(existingDoc)}`, existingDoc.revision, rawInput.expectedRevision);
		const input = normalizeValidatedDocumentUpdateChanges(rawInput);

		if (existingDoc.kind === "file") {
			if (
				input.labels !== undefined ||
				input.addLabels !== undefined ||
				input.removeLabels !== undefined ||
				input.path !== undefined
			) {
				throw new RecordRefusedError("Only the title and body of a Markdown file can be edited.");
			}
			if (input.title === undefined && input.content === undefined) return existingDoc;
			const commit = await this.shouldAutoCommit(autoCommit);
			const updated = await this.fs
				.updateDocumentFile(existingDoc, { title: input.title, content: input.content })
				.catch(refuseBrokenFrontmatterReference);
			this.contentStore?.addDocument(updated);
			if (commit) {
				await this.commitWrittenFile(
					`backlog: Update document ${existingDoc.path}`,
					[],
					this.fs.contentRecordFilePath("document", existingDoc),
				);
			}
			return updated;
		}
		const labels = resolveNextDocumentLabels(existingDoc.labels, input);
		const subPath = input.path === undefined ? getDocumentSubPathFromRelativePath(existingDoc.path) : input.path;
		const updatedDoc: Document = {
			...existingDoc,
			id: normalizeDocumentId(existingDoc.id),
			title: input.title ?? existingDoc.title,
			rawContent: input.content ?? existingDoc.rawContent,
			updatedDate: formatUtcTimestamp(),
			labels,
		};

		await this.saveDocument(updatedDoc, autoCommit, subPath);
		this.contentStore?.addDocument(updatedDoc);
		return (await this.getStoredDocument(existingDoc.id, "managed")) ?? updatedDoc;
	}

	/**
	 * Move a document or decision out of its folder into the archive of its kind, under the same
	 * path. From then on it cannot be changed, and lists and search leave it out. See
	 * {@link moveContentRecord} for what the move keeps and when it is refused.
	 */
	async archiveContentRecord(
		kind: ContentRecordKind,
		id: string,
		autoCommit?: boolean,
	): Promise<ContentRecordChangeResult | null> {
		return await this.moveContentRecord(kind, id, "archive", autoCommit);
	}

	/**
	 * Move an archived document or decision back to its folder, under the path it has in the archive.
	 * It is then a record like any other. See {@link moveContentRecord}.
	 */
	async restoreContentRecord(
		kind: ContentRecordKind,
		id: string,
		autoCommit?: boolean,
	): Promise<ContentRecordChangeResult | null> {
		return await this.moveContentRecord(kind, id, "restore", autoCommit);
	}

	/**
	 * The one move behind archive and restore, for every content record kind. `archive` moves the
	 * record's file from its folder to the archive of its kind, `restore` moves it back; the path
	 * under the folder stays the same. The file is moved as it is and not rewritten, so the record
	 * keeps its ID, and a file that is a symbolic link stays a link to the same file. No task or
	 * draft is changed: the result names the ones whose `documentation` list names the path the file
	 * left.
	 *
	 * Returns null when no record of the kind claims the ID. An ID that several files claim throws
	 * `AmbiguousIdError`. Every refusal is a `RecordRefusedError` with nothing moved: the record is
	 * already where the move would take it, or a file is already at the destination path.
	 *
	 * The record is resolved under the same lock used by updates.
	 */
	private async moveContentRecord(
		kind: ContentRecordKind,
		id: string,
		direction: "archive" | "restore",
		autoCommit?: boolean,
	): Promise<ContentRecordChangeResult | null> {
		const move = async () => {
			const record = await this.loadContentRecordForChange(kind, id, direction);
			if (!record) return null;
			// Everything that only reads comes before the move: a config or a task file that cannot be
			// read then stops the command while the record is still where it was.
			const commitMove = await this.shouldAutoCommit(autoCommit);
			const listedAsDocumentationBy = await this.listRecordsDocumenting([
				this.fs.contentRecordProjectPath(kind, record),
			]);

			const movedRecord = direction === "archive" ? { ...record, archived: true } : withoutArchivedFlag(record);
			const fromPath = this.fs.contentRecordFilePath(kind, record);
			const toPath = this.fs.contentRecordFilePath(kind, movedRecord);
			await this.moveRecordFile(
				fromPath,
				toPath,
				() =>
					new ContentRecordFileExistsError(
						kind,
						record.id,
						direction,
						this.fs.contentRecordProjectPath(kind, movedRecord),
					),
			);
			// Lists and search read the content store, which holds the records of each folder. Without
			// this, a long-running server would show the old state until its file watcher noticed.
			const records = this.contentRecords(kind);
			if (direction === "archive") records.leftFolder(record);
			else records.reachedFolder(movedRecord);

			if (commitMove) {
				// The file is moved from here on. A commit that fails says so, so that nobody runs the
				// move a second time.
				try {
					const repoRoot = await this.git.stageFileMove(fromPath, toPath);
					await this.git.commitFiles(
						contentRecordCommitSubject(kind, direction, record.id),
						[fromPath, toPath],
						repoRoot,
					);
				} catch (error) {
					const failure = contentRecordNotCommittedError(kind, direction, record.id, error);
					// The browser archives documents and decisions, as it archives tasks. The tag tells it the
					// record moved, so the page treats it as archived instead of offering the archive again.
					throw direction === "archive" ? markRecordAlreadyMoved(failure, "archiveState") : failure;
				}
			}
			return { id: record.id, listedAsDocumentationBy };
		};
		// A promotion checks both decision folders. Keep a concurrent restore from moving a link between the two reads.
		const moveRecord = () => this.fs.withContentRecordLock(kind, id, move);
		return await (kind === "decision" ? this.withCreateLock(moveRecord) : moveRecord());
	}

	/**
	 * Permanently remove an archived document or decision, and remove it from every record that names
	 * it, so a record created later with the same ID does not take over their links. Its file is
	 * removed, and a file that is a symbolic link is removed as a link; the file it points to stays.
	 * The ID is then free again, unless another file of this checkout or a committed file on a branch
	 * still claims it.
	 *
	 * The cleanup is the one task delete uses. In this project it removes the record from the
	 * `documentation`, `decisions` and `references` of tasks and drafts, active and archived, by its ID
	 * or by the path of its file in the archive or before it was archived, and a deleted decision
	 * from the `superseded_by` of other decisions, whose status stays. It holds the allocator lock
	 * until the change is committed, in one commit with the removal. Afterwards every other project of
	 * the workspace is cleaned of entries that name the record with its project (`api::decision-2`).
	 * Text in record bodies and the `Decision:` line of an answered question stay as they are.
	 *
	 * Returns null when no record of the kind claims the ID. An ID that several files claim throws
	 * `AmbiguousIdError`. A record that is not archived is refused with
	 * `ContentRecordNotArchivedError` and nothing is removed.
	 */
	async deleteContentRecord(
		kind: ContentRecordKind,
		id: string,
		autoCommit?: boolean,
	): Promise<ContentRecordDeletionResult | null> {
		const found = await this.loadContentRecordForChange(kind, id, "delete");
		if (!found) return null;
		const autoCommitEnabled = await this.shouldAutoCommit(autoCommit);
		const activePath = this.fs.contentRecordFilePath(kind, withoutArchivedFlag(found));
		const linked: LinkedContentRecord = {
			kind,
			linkName: (await this.recordWorkspace())?.current.linkName,
			id: found.id,
			projectPaths: [
				this.fs.contentRecordProjectPath(kind, found),
				this.fs.contentRecordProjectPath(kind, withoutArchivedFlag(found)),
			],
			documentPath: kind === "document" ? found.path : undefined,
		};
		const record = `${CONTENT_RECORD_WORDS[kind].sentenceStart} ${found.id}`;
		const report: VacatedIdCleanupReport = { cleanedRecordIds: [], notCleaned: [] };
		let failureStep: DeletionFailureStep | undefined;

		try {
			const vacated: VacatedRecord = { kind: "content", record: linked, inRecordProject: true };
			const deleted = await this.withVacatedIdCleanup(vacated, (cleanup) =>
				// Resolved again under the same lock used by updates; another process may have changed it.
				this.fs.withContentRecordLock(kind, found.id, async () => {
					const current = await this.loadContentRecordForChange(kind, found.id, "delete");
					if (!current) return null;
					const filePaths = await this.writeVacatedIdCleanup(cleanup, report);
					const removedPath = await this.fs.removeArchivedContentRecordFile(kind, current);
					// Record the mutation before the commit or any lock release can fail.
					failureStep = "finishing the deletion";
					if (autoCommitEnabled) {
						failureStep = "committing the change";
						// An archive made without a commit can leave the active-path deletion pending.
						const changedPaths = [removedPath, activePath, ...filePaths];
						for (const path of changedPaths) await this.stageChangedPath(path);
						await this.git.commitFiles(contentRecordCommitSubject(kind, "delete", current.id), changedPaths);
					}
					failureStep = "releasing deletion locks";
					return true;
				}),
			);
			if (!deleted) return null;
			failureStep = "removing references in other workspace projects";
			await this.removeContentRecordLinksInOtherProjects(linked, report);
			return { id: found.id, ...report };
		} catch (error) {
			throw deletionError(record, failureStep, error, report);
		}
	}

	/**
	 * Remove a document or decision deleted in this project from the tasks and drafts of every other
	 * project of the workspace, where entries name it with its project (`api::decision-2`). Each
	 * project is cleaned with the same step under its own locks and, when it commits automatically,
	 * in its own commit, as a workspace move commits the links it changes there. The report names each
	 * record with its project, such as `store::TASK-3`.
	 */
	private async removeContentRecordLinksInOtherProjects(
		linked: LinkedContentRecord,
		report: VacatedIdCleanupReport,
	): Promise<void> {
		// Without a name in links, no other project can name the record.
		if (!linked.linkName) return;
		const scope = await this.recordWorkspace();
		for (const project of scope?.projects ?? []) {
			if (project === scope?.current) continue;
			const core = project.open();
			const autoCommitEnabled = await core.shouldAutoCommit();
			const vacated: VacatedRecord = { kind: "content", record: linked, inRecordProject: false };
			await core.withVacatedIdCleanup(vacated, async (cleanup) => {
				const filePaths = await core.writeVacatedIdCleanup(cleanup, report, project.id);
				if (autoCommitEnabled && filePaths.length > 0) {
					for (const path of filePaths) await core.stageChangedPath(path);
					await core.git.commitFiles(
						`backlog: Remove references to ${projectReference(linked.linkName, linked.id)}`,
						filePaths,
					);
				}
			});
		}
	}

	/**
	 * The document or decision an ID names, for archive, restore or delete. Null when no record of
	 * the kind claims the ID. A record in the wrong place for `operation` is refused here, so the
	 * three operations answer with the same words for every kind: archive needs a record that is not
	 * archived, restore and delete need an archived one.
	 */
	private async loadContentRecordForChange(
		kind: ContentRecordKind,
		id: string,
		operation: ContentRecordOperation,
	): Promise<ContentRecord | null> {
		const record = await this.contentRecords(kind).find(id);
		if (!record || ("kind" in record && record.kind === "file")) return null;
		if (operation === "archive" && record.archived) throw new ContentRecordArchivedError(kind, record.id);
		if (operation !== "archive" && !record.archived) {
			throw new ContentRecordNotArchivedError(kind, record.id, operation);
		}
		return record;
	}

	/**
	 * How the shared archive, restore and delete resolve an ID of one kind and keep a running
	 * server's lists and search in step. This is the one place in core that knows the kinds apart; a
	 * new kind is one more case here, one in `CONTENT_RECORD_WORDS` and one in
	 * `FileSystem.contentRecordStorage`.
	 *
	 * The functions are typed for their own kind and returned as operations on any content record.
	 * That is sound here because every record the shared operations hand back is one this `find`
	 * returned, or a copy of it.
	 */
	private contentRecords(kind: ContentRecordKind): ContentRecordOperations<ContentRecord> {
		switch (kind) {
			case "document": {
				const documents: ContentRecordOperations<Document> = {
					find: (id) => this.getDocument(id, undefined, "edit"),
					leftFolder: (document) => {
						if (document.path) this.contentStore?.removeDocument(document.path);
					},
					reachedFolder: (document) => this.contentStore?.addDocument(document),
				};
				return documents;
			}
			case "decision": {
				const decisions: ContentRecordOperations<Decision> = {
					find: (id) => this.getDecision(id, "edit"),
					leftFolder: (decision) => this.contentStore?.removeDecision(decision.id),
					reachedFolder: (decision) => this.contentStore?.addDecision(decision),
				};
				return decisions;
			}
		}
	}

	/**
	 * The IDs of the records of this checkout whose `documentation` list names one of `projectPaths`:
	 * tasks on the board, then archived tasks, then drafts. Nothing is changed. `documentation` holds
	 * free text, so only an entry that is one of these paths counts; see `documentationEntryNamesFile`
	 * for the exact rule.
	 */
	private async listRecordsDocumenting(projectPaths: readonly string[]): Promise<string[]> {
		// Drafts are read file by file: one damaged draft must not hide the drafts that name the file.
		const [tasks, archivedTasks, drafts] = await Promise.all([
			this.fs.listTasks(),
			this.fs.listArchivedTasks(),
			this.fs.listHealthyDrafts(),
		]);
		const namesFile = (entry: string) => projectPaths.some((path) => documentationEntryNamesFile(entry, path));
		const ids = [...tasks, ...archivedTasks, ...drafts]
			.filter((record) => record.documentation?.some(namesFile))
			.map((record) => record.id);
		return [...new Set(ids)];
	}

	/**
	 * Edit a private copy without holding a lock. Check the original revision
	 * under the task lock before publishing the edit.
	 */
	async editTaskInTui(
		taskId: string,
		screen: EditorScreen | undefined,
		selectedTask?: Task,
		confirm?: (prompt: string) => Promise<boolean>,
	): Promise<TuiTaskEditResult> {
		const contextualTask = selectedTask && taskIdsEqual(selectedTask.id, taskId) ? selectedTask : undefined;

		if (contextualTask && isReadOnlyTask(contextualTask)) {
			return { changed: false, task: contextualTask, reason: "read_only" };
		}

		let resolvedTask: Task | null | undefined = contextualTask ?? (await this.getTask(taskId));
		if (!resolvedTask) {
			try {
				resolvedTask = await this.fs.loadDraft(taskId);
			} catch (error) {
				if (isAmbiguousIdError(error)) {
					return { changed: false, reason: "ambiguous" };
				}
				throw error;
			}
		}
		if (!resolvedTask) {
			return { changed: false, reason: "not_found" };
		}
		if (isReadOnlyTask(resolvedTask)) {
			return { changed: false, task: resolvedTask, reason: "read_only" };
		}

		const draftsDir = await this.fs.getDraftsDir();
		const selectedFilePath = resolvedTask.filePath;

		let taskFilePath: string | null = null;
		let draftFilePath: string | null = null;
		let editableTask: Task;

		if (selectedFilePath !== undefined && dirname(selectedFilePath) === draftsDir) {
			// The row's home directory decides its store before any task lookup: a project whose
			// task prefix is "draft" can hold task ids identical to draft ids, so resolving by id
			// first would silently target the task file instead of the selected draft row. The
			// validated reference binds the editor session to this exact file — but a numeric
			// identity shared with another file stays ambiguous and must fail closed here too.
			let validated: Awaited<ReturnType<FileSystem["draftReferenceFromPath"]>>;
			try {
				validated = await this.fs.draftReferenceFromPath(selectedFilePath);
			} catch (error) {
				return {
					changed: false,
					task: resolvedTask,
					reason: error instanceof DraftParseError ? "unreadable" : "identity_conflict",
				};
			}
			const selectedDuplicates = findDuplicateDraftFilenameGroups(await this.fs.listDraftFilenames()).find((group) =>
				group.includes(basename(selectedFilePath)),
			);
			if (selectedDuplicates) {
				return { changed: false, task: resolvedTask, reason: "ambiguous" };
			}
			editableTask = validated.task;
			draftFilePath = validated.filePath;
		} else {
			try {
				editableTask = (await this.fs.loadTask(resolvedTask.id)) ?? resolvedTask;
			} catch (error) {
				if (!(error instanceof UnreadableTaskFileError)) throw error;
				return { changed: false, task: resolvedTask, reason: "unreadable" };
			}

			taskFilePath = await getTaskPath(editableTask.id, this.fs);
			if (!taskFilePath) {
				const rowFilePath = editableTask.filePath;
				if (rowFilePath !== undefined && dirname(rowFilePath) === draftsDir) {
					let validatedRow: Awaited<ReturnType<FileSystem["draftReferenceFromPath"]>>;
					try {
						validatedRow = await this.fs.draftReferenceFromPath(rowFilePath);
					} catch (error) {
						return {
							changed: false,
							task: editableTask,
							reason: error instanceof DraftParseError ? "unreadable" : "identity_conflict",
						};
					}
					const rowDuplicates = findDuplicateDraftFilenameGroups(await this.fs.listDraftFilenames()).find((group) =>
						group.includes(basename(rowFilePath)),
					);
					if (rowDuplicates) {
						return { changed: false, task: editableTask, reason: "ambiguous" };
					}
					draftFilePath = validatedRow.filePath;
				} else {
					const resolvedReference = await this.fs.resolveDraftReference(editableTask.id);
					if (!resolvedReference) {
						return { changed: false, task: editableTask, reason: "not_found" };
					}
					editableTask = resolvedReference.task;
					draftFilePath = resolvedReference.filePath;
				}
			}
		}

		const filePath = taskFilePath ?? draftFilePath;
		if (!filePath) {
			return { changed: false, task: editableTask, reason: "not_found" };
		}
		const verifyCheckout = await this.fs.checkoutGuard();
		const before = await Bun.file(filePath).text();
		const directory = await mkdtemp(join(tmpdir(), "backlog-edit-"));
		const copy = join(directory, basename(filePath));
		let keepCopy = false;
		let terminal: ReturnType<typeof releaseTerminalForEditor> | undefined;
		try {
			await Bun.write(copy, before);
			// A redrawn task list invites the next key. Restore it only after
			// the edit is saved or a confirmation needs input.
			terminal = screen && releaseTerminalForEditor(screen);
			const opened = await this.openEditor(copy);
			terminal?.bufferInput();
			const after = await Bun.file(copy).text();
			if (before === after) return { changed: false, task: resolvedTask, reason: opened ? undefined : "editor_failed" };
			keepCopy = true;
			if (!opened) throw new Error("Editor failed.");
			let saved: Task;
			if (!taskFilePath) {
				// Validate the private copy by the same filename rules as the original.
				const draft = await this.fs.draftReferenceFromPath(copy);
				// Only a check: the file keeps the milestone as typed.
				const previous = parseTask(before);
				if (draft.task.milestone !== previous.milestone) await this.normalizeMilestone(draft.task.milestone);
				stampFieldChanges(previous, draft.task);
				const stamped = patchFrontmatter(
					upsertTaskUpdatedDate(after, formatUtcTimestamp()),
					{ field_updated_at: draft.task.fieldUpdatedAt },
					{ keepEntryPositions: true },
				);
				saved = await this.fs.withDraftLock({ filePath, canonicalId: draft.canonicalId }, async () => {
					await verifyCheckout();
					await this.fs.writeRecordIfUnchanged(filePath, before, stamped, `Draft ${draft.canonicalId}`);
					return { ...draft.task, ...parseTask(stamped), filePath };
				});
			} else {
				const previous = normalizeTaskIdentity(parseTask(before));
				const next = normalizeTaskIdentity(parseTask(after));
				if (!taskIdsEqual(next.id, editableTask.id) || !taskIdsEqual(previous.id, next.id) || !next.title) {
					throw new Error("Keep the original task ID and a non-empty title.");
				}
				const input: TaskUpdateInput = {};
				if (!sameField(previous, next, "assignee")) input.assignee = next.assignee;
				if (!sameField(previous, next, "status")) input.status = await this.requireCanonicalStatus(next.status);
				if (!sameField(previous, next, "labels")) input.labels = next.labels;
				// Only a check: the file keeps the milestone as typed.
				if (next.milestone !== previous.milestone) await this.normalizeMilestone(next.milestone);
				const dependenciesChanged = JSON.stringify(previous.dependencies) !== JSON.stringify(next.dependencies);
				if (dependenciesChanged) input.dependencies = next.dependencies;
				const save = async () => {
					const config = await this.fs.loadConfig();
					await this.refreshRemoteRefsForTaskRead(config, this.git, { force: !!input.assignee });
					const apply = () =>
						this.fs.withSharedTaskLocks([next.id], (project) =>
							this.fs.withTaskLock(editableTask, async () => {
								const scan = { workingCopy: await this.fs.readWorkingCopyTaskLists() };
								const { original, visible, visibleIndex, snapshot } = await this.loadTaskForEdit(
									editableTask,
									input,
									scan,
								);
								assertRevision(`Task ${next.id}`, original.fileRevision, previous.fileRevision);
								checkAssignment(project, visible, input);
								if (input.status !== undefined) {
									this.checkTaskCompletion(
										{ ...next, status: input.status },
										config?.statuses ?? DEFAULT_STATUSES,
										input.force,
										{ original, visible },
									);
								}
								if (dependenciesChanged) await validateDependencies(next.dependencies ?? [], this, next, snapshot);
								const bases = await this.taskWriteBases([original]);
								recordFieldChanges(bases.get(original) ?? original, next, visible, input);
								// Keep both entries where an ordinary save writes them, so the next save does not move them.
								const stamped = patchFrontmatter(
									upsertTaskUpdatedDate(after, formatUtcTimestamp()),
									{ field_updated_at: next.fieldUpdatedAt, workflow_history: next.workflowHistory },
									{ keepEntryPositions: true },
								);
								const updated = { ...normalizeTaskIdentity(parseTask(stamped)), filePath };
								await verifyCheckout();
								await this.fs.writeRecordIfUnchanged(filePath, before, stamped, `Task ${next.id}`);
								return this.publishSavedTask(updated, visibleIndex);
							}),
						);
					return dependenciesChanged ? this.fs.withDependencyLock(apply) : apply();
				};
				while (true) {
					try {
						saved = await save();
						break;
					} catch (error) {
						if (!confirm || !(error instanceof TaskAssignmentConflict || error instanceof TaskCompletionConflict)) {
							throw error;
						}
						// No locks are held while the user confirms each change.
						terminal?.restore();
						if (!(await confirm(error.prompt))) throw new Error("Task edit cancelled.");
						if (error instanceof TaskAssignmentConflict) input.takeOver = error.revision;
						else input.force = true;
					}
				}
			}
			keepCopy = false;
			return { changed: true, task: saved };
		} catch (error) {
			return {
				changed: false,
				task: editableTask,
				reason: "unsaved",
				error: error instanceof Error ? error.message : String(error),
				recoveryPath: keepCopy ? copy : undefined,
			};
		} finally {
			try {
				if (!keepCopy) await rm(directory, { recursive: true, force: true });
			} finally {
				terminal?.restore();
			}
		}
	}

	/** Retry only a missing task path. Both attempts use the same project file checks, before any editor starts. */
	private async readFollowingRename<T>(path: string, read: (file: string) => Promise<T>): Promise<T> {
		const git = this.git;
		try {
			return await read(path);
		} catch (error) {
			if (!(error instanceof ProjectFileError) || error.reason !== "missing" || isAbsolute(path)) throw error;
			const [current] = await git.renamedFiles([path]).catch(() => []);
			if (!current) throw error;
			return read(current);
		}
	}

	readProjectFile(path: string): Promise<{ path: string; content: string }> {
		const fs = this.fs;
		return this.readFollowingRename(path, async (file) => ({
			path: file,
			content: await fs.readProjectFileText(file),
		}));
	}

	/** Opens a file belonging to this project in an editor without a terminal. */
	async openFileInEditor(target: EditorFile): Promise<void> {
		const fs = this.fs;
		let filePath: string;
		let projectPath: string;
		if (target.kind === "project") {
			const file = await this.readFollowingRename(target.path, async (path) => ({
				path,
				filePath: (await fs.resolveProjectFile(path)).filePath,
			}));
			filePath = file.filePath;
			projectPath = file.path;
		} else {
			// Managed records may live in a configured or linked Backlog directory.
			const record =
				target.kind === "document"
					? await this.getDocument(target.id, target.selectorKind, "edit")
					: await this.getDecision(target.id, "edit");
			if (!record) throw new ProjectFileError("missing", CONTENT_RECORD_WORDS[target.kind].notFound(target.id));
			filePath = fs.contentRecordFilePath(target.kind, record);
			projectPath = fs.contentRecordProjectPath(target.kind, record);
		}
		const start = await startEditorWithoutTerminal(filePath, await fs.loadConfig(), fs.rootDir);
		if (!start.started) throw new ProjectFileError("unsupported", start.reason, projectPath);
	}

	async openEditor(filePath: string, screen?: EditorScreen): Promise<boolean> {
		const config = await this.fs.loadConfig();
		const terminal = screen && releaseTerminalForEditor(screen);
		try {
			return await openInEditor(filePath, config);
		} finally {
			terminal?.restore();
		}
	}

	/**
	 * Load and process all tasks with the same logic as CLI overview
	 * This method extracts the common task loading logic for reuse
	 */
	async loadAllTasksForStatistics(progressCallback?: (msg: string) => void): Promise<{
		tasks: Task[];
		drafts: Task[];
		statuses: string[];
		priorities: string[];
		ambiguousIds: ReadonlySet<string>;
	}> {
		const snapshot = await this.loadTaskCorpusSnapshot(progressCallback);
		const config = snapshot.config;
		const statuses = (config?.statuses || DEFAULT_STATUSES) as string[];
		const priorities = config?.priorities ?? [];
		if (!snapshot.identityIndex) throw new Error("Task corpus identity index was not initialized");
		const tasks = snapshot.identityIndex.getTasks(true);
		const ambiguousIds = snapshot.identityIndex.getContestedIds();

		// Load drafts
		progressCallback?.("Loading drafts...");
		const drafts = await this.fs.listDrafts();

		return { tasks, drafts, statuses: statuses as string[], priorities, ambiguousIds };
	}

	/**
	 * Load all tasks with cross-branch support
	 * This is the single entry point for loading tasks across all interfaces
	 */
	async loadTasks(
		progressCallback?: (msg: string) => void,
		abortSignal?: AbortSignal,
		options?: { includeArchived?: boolean },
	): Promise<Task[]> {
		return (
			await this.loadTasksWithStableBranchSnapshot({
				progressCallback,
				abortSignal,
				includeArchived: options?.includeArchived,
			})
		).tasks;
	}

	private async loadTaskCorpusSnapshot(
		progressCallback?: (message: string) => void,
		options?: { publishSharedState?: boolean },
	): Promise<TaskCorpusSnapshot> {
		return await this.loadTasksWithStableBranchSnapshot({
			progressCallback,
			publishSharedState: options?.publishSharedState,
		});
	}

	/**
	 * The ContentStore's corpus loader. By default its result becomes the shared cross-branch
	 * state; pass { publish: false } for a throwaway load (e.g. resolving one task's identity)
	 * whose result must not be installed on the store's behalf.
	 */
	private async loadContentStoreCorpus(
		progressCallback?: (message: string) => void,
		options?: { publish?: boolean },
	): Promise<TaskCorpusSnapshot> {
		if (Object.hasOwn(this, "loadTasks")) {
			const [activeTasks, archivedTasks, config] = await Promise.all([
				this.loadTasks(progressCallback),
				this.fs.listArchivedTasks(),
				this.fs.loadConfig(),
			]);
			const identityIndex = await this.buildTaskIdentityIndex(activeTasks, archivedTasks, []);
			return {
				tasks: identityIndex.getTasks(false),
				activeTasks,
				archivedTasks,
				identityIndex,
				branchStateEntries: [],
				config,
			};
		}
		return await this.loadTaskCorpusSnapshot(progressCallback, { publishSharedState: options?.publish ?? true });
	}

	private async loadTasksWithStableBranchSnapshot(
		{ scan, ...options }: TaskCorpusLoadOptions,
		snapshotAttempt = 0,
		retrySnapshot = scan?.beforeScan,
		worktreeDeadline = Date.now() + 10_000,
	): Promise<TaskCorpusSnapshot> {
		const { progressCallback, abortSignal } = options;
		const generation = this.projectGeneration;
		const filesystem = this.fs;
		const git = this.git;
		const branchTaskLoader = this.branchTaskLoader;
		const projectRoot = filesystem.rootDir;
		const backlogRoot = filesystem.backlogDir;
		const projectChanged = () =>
			generation !== this.projectGeneration ||
			filesystem !== this.fs ||
			git !== this.git ||
			branchTaskLoader !== this.branchTaskLoader ||
			projectRoot !== this.fs.rootDir ||
			backlogRoot !== filesystem.backlogDir;
		const retryForCurrentProject = async (nextSnapshot?: ActiveBranchSnapshot) => {
			if (snapshotAttempt >= 2) {
				throw new Error(
					"Branches or worktrees of this repository kept changing while tasks were loading, for example because another Git command was adding or removing a worktree. Try again when it has finished.",
				);
			}
			return await this.loadTasksWithStableBranchSnapshot(options, snapshotAttempt + 1, nextSnapshot, worktreeDeadline);
		};

		const readConfig = async () => {
			const loaded = await filesystem.loadConfig();
			return options.verifyAssigneeFor || options.verifyDependencies ? verificationConfig(loaded) : loaded;
		};
		const config = await readConfig();
		if (projectChanged()) return await retryForCurrentProject();
		git.setConfig(config);
		// A cancelled load must not wait out the fetch timeout before noticing.
		if (abortSignal?.aborted) {
			throw new Error("Loading cancelled");
		}
		if (!options.forMutation) await this.refreshRemoteRefsForTaskRead(config, git);
		if (projectChanged()) return await retryForCurrentProject();
		const settingsKey = JSON.stringify(this.getActiveBranchSettings(config, filesystem));
		const snapshotBefore =
			retrySnapshot?.settingsKey === settingsKey
				? retrySnapshot
				: await this.getActiveBranchSnapshot(config, generation, filesystem, git);
		if (projectChanged()) return await retryForCurrentProject();
		const includeArchived = options.includeArchived ?? false;
		const shouldLoadBranches = config?.checkActiveBranches !== false && config?.filesystemOnly !== true;

		// Check for cancellation
		if (abortSignal?.aborted) {
			throw new Error("Loading cancelled");
		}

		// A retry always takes a fresh working copy, even when the first read shared a locked scan.
		const { activeTasks: localTasks, archivedTasks } =
			scan?.workingCopy ?? (await filesystem.readWorkingCopyTaskLists());
		if (projectChanged()) return await retryForCurrentProject();

		// Check for cancellation
		if (abortSignal?.aborted) {
			throw new Error("Loading cancelled");
		}

		// Load tasks from remote branches and other local branches in parallel
		// Skip entirely when cross-branch scanning is disabled
		const branchStateEntries: BranchTaskStateEntry[] = [];
		let branchLoadComplete = true;

		let backlogDir: string | null = null;
		if (shouldLoadBranches) {
			progressCallback?.(getTaskLoadingMessage(config));
			backlogDir = filesystem.backlogDirName;
			// A loader for one task must not share the cache of the loader for all tasks.
			const onlyTask = options.limitBranchesToTask;
			const loader = onlyTask
				? new BranchTaskLoader(git, canBeCopyOf(onlyTask, [...localTasks, ...archivedTasks], projectRoot))
				: branchTaskLoader;
			const branchLoad = await loader
				.load(snapshotBefore.branchTips, config, backlogDir, progressCallback)
				.catch((error) => {
					if (error instanceof WorktreeChangedError && Date.now() < worktreeDeadline) return null;
					throw error;
				});
			if (!branchLoad)
				return this.loadTasksWithStableBranchSnapshot(options, snapshotAttempt, undefined, worktreeDeadline);
			for (const entry of branchLoad.entries) branchStateEntries.push(entry);
			branchLoadComplete = branchLoad.complete;
			if (projectChanged()) return await retryForCurrentProject();
		}

		// Check for cancellation after loading
		if (abortSignal?.aborted) {
			throw new Error("Loading cancelled");
		}

		if (options.forMutation && !branchLoadComplete)
			throw new RecordRefusedError("Cannot verify this change while Git objects are missing from a branch.");

		const verifyId = options.verifyAssigneeFor;
		if (verifyId && branchStateEntries.some((record) => record.unreadable && taskIdsEqual(record.id, verifyId))) {
			throw new RecordRefusedError("Cannot verify task ownership because a branch record is unreadable.");
		}
		if (shouldLoadBranches) {
			progressCallback?.("Applying latest task states from branch scans...");
		}
		const identityIndex = await this.buildTaskIdentityIndex(
			localTasks,
			archivedTasks,
			branchStateEntries,
			shouldLoadBranches ? undefined : null,
			filesystem,
			git,
		);
		if (projectChanged()) return await retryForCurrentProject();
		const filteredTasks = identityIndex.getTasks(includeArchived);

		// This read must begin after this scan finishes. Reusing an unrelated
		// in-flight pre-scan snapshot could otherwise publish a generation that
		// moved while immutable commit trees were still being indexed.
		const snapshotAfter = await this.computeActiveBranchSnapshot(await readConfig(), filesystem, git);
		if (projectChanged()) return await retryForCurrentProject();
		// An edit decides from this read what it may write, so it also starts again after a save in another worktree.
		const isValid = options.forMutation
			? snapshotBefore.stabilityFingerprint === snapshotAfter.stabilityFingerprint
			: snapshotBefore.settingsKey === snapshotAfter.settingsKey &&
				snapshotBefore.currentBranch === snapshotAfter.currentBranch &&
				onlySavesBetween(snapshotBefore.branchTips, snapshotAfter.branchTips);
		if (!isValid) {
			// A local save can change both the files and the commit of a checked-out
			// branch. Count both as checkout activity while the same sources remain.
			// Switching projects or moving an unattended ref is a different snapshot.
			if (Date.now() < worktreeDeadline) {
				const sources = (snapshot: ActiveBranchSnapshot) =>
					JSON.stringify([
						snapshot.settingsKey,
						snapshot.currentBranch,
						snapshot.branchTips.map((tip) =>
							tip.current || tip.worktree ? [tip.ref, tip.name, tip.worktree, tip.checkoutVersion] : tip,
						),
					]);
				const checkout = (snapshot: ActiveBranchSnapshot) =>
					snapshot.branchTips.find((tip) => tip.current)?.checkoutVersion;
				const switched = checkout(snapshotBefore) !== checkout(snapshotAfter);
				if ((!options.forMutation && switched) || sources(snapshotBefore) === sources(snapshotAfter))
					return this.loadTasksWithStableBranchSnapshot(options, snapshotAttempt, snapshotAfter, worktreeDeadline);
			}
			return await retryForCurrentProject(snapshotAfter);
		}
		// Only the corpus this Core installs into its ContentStore may advance shared
		// freshness state. A standalone load (statistics, ID allocation, a TUI board
		// read) that publishes its refs would make every later read believe the store
		// already holds them and serve the older corpus until the refs move again.
		// Healthy branches remain publishable after a partial read, but an
		// incomplete generation must retry even while its refs stay unchanged.
		// The fingerprint is the one from before the read, so the next read
		// notices a save that happened during this one.
		if (options.publishSharedState) {
			this.activeBranchFingerprint = branchLoadComplete ? snapshotBefore.fingerprint : null;
		}
		if (!shouldLoadBranches) branchTaskLoader.clear();
		return {
			tasks: filteredTasks,
			activeTasks: localTasks,
			archivedTasks,
			identityIndex,
			branchStateEntries,
			config,
		};
	}
}

/**
 * Builds a Core bound to the project every interface resolves the same way: the runtime working
 * directory (`--cwd`/`BACKLOG_CWD`, else `process.cwd()`), then walked up to the project root just
 * like the CLI commands do. When no project is found the resolved directory is used as-is, so
 * callers keep degrading to their own fallbacks instead of failing.
 * Prefer passing an existing Core; use this only where no instance is available.
 */
export async function createRuntimeCore(options?: { enableWatchers?: boolean }): Promise<Core> {
	const { cwd } = await resolveRuntimeCwd();
	return new Core((await findBacklogRoot(cwd)) ?? cwd, options);
}
