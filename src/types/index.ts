export type TaskStatus = string;
/** Which list owns a task. A task in its final workflow status can still be active on the board. */
export type TaskRecordState = "active" | "completed" | "archived";

/**
 * How a multi-label filter is combined. Interactive multi-select pickers use "any" so adding a
 * label widens the result set; callers that pass an explicitly typed label list (the CLI
 * `--labels` flag and the MCP `labels` argument) use "all" so every listed label is required.
 */
export type LabelMatchMode = "any" | "all";

/**
 * Entity types in the backlog system.
 * Used for ID generation and prefix resolution.
 */
export enum EntityType {
	Task = "task",
	Draft = "draft",
	Document = "document",
	Decision = "decision",
	Milestone = "milestone",
}

// Structured Acceptance Criterion (domain-level)
export interface AcceptanceCriterion {
	index: number; // 1-based
	text: string;
	checked: boolean;
}

export interface AcceptanceCriterionInput {
	text: string;
	checked?: boolean;
}

export interface TaskComment {
	index: number;
	body: string;
	createdDate: string;
	author?: string;
}

export interface TaskQuestionMessage {
	body: string;
	createdDate: string;
	author?: string;
}

export interface TaskQuestion extends TaskQuestionMessage {
	index: number;
	answers: TaskQuestionMessage[];
	/** One-based answer number for a published or pending decision. */
	decisionAnswer?: number;
	/** Identifies this promotion even if the task and decision IDs are later reused. */
	promotionId?: string;
	/** ID of the project decision created from this answer. */
	decisionId?: string;
	/** Present only while publishing the decision and its return link. */
	pendingDecisionId?: string;
}

export interface TaskCommentInput {
	body: string;
	author?: string;
	createdDate?: string;
}

export const TASK_FIELDS = ["status", "assignee", "labels", "content"] as const;
export type TaskField = (typeof TASK_FIELDS)[number];
export type TaskFieldTimes = Partial<Record<TaskField, string>>;

/** Checklist items by their 1-based number in the list as the command saved it. A later removal renumbers the list. */
export interface ChecklistItemNumbers {
	/** Acceptance criteria. */
	ac?: number[];
	/** Definition of Done items. */
	dod?: number[];
}

/**
 * One Backlog command that put a task on the board or changed its status or checkboxes. The rules
 * that write entries live in `src/core/workflow-history.ts`.
 */
export interface WorkflowHistoryEntry {
	/** Optional self-reported name, independent of the assignee. */
	author?: string;
	/** When the command saved the task, UTC to the second. */
	at: string;
	/**
	 * The status before a status change. Absent when the task entered the board (created, or promoted
	 * from a draft) and on entries that only change checkboxes.
	 */
	from?: string;
	/** The status after the change. Present only when the status changed or the task entered the board. */
	status?: string;
	checked?: ChecklistItemNumbers;
	unchecked?: ChecklistItemNumbers;
}

export interface RecordSource {
	/** The hash of the file at `path`, as {@link Task.fileRevision}. */
	fileRevision?: string;
	branch: string;
	commit?: string;
	worktree?: string;
	path: string;
}

export interface SourceDependency {
	id: string;
	status: TaskStatus;
	archived: boolean;
}

export interface Task {
	/** Display values on browser rows. Body sections are available on a single-record read. */
	rowSummary?: {
		commentCount: number;
		acceptance: { checked: number; total: number } | null;
		/** Whether finishing the task needs a confirmation. See `hasUncheckedItems` in `src/core/task-completion.ts`. */
		hasUncheckedItems: boolean;
		openQuestion?: { question: Pick<TaskQuestion, "index" | "createdDate" | "body">; more: number };
		completionLine?: string;
	};
	/** Status in the source that declares the dependency. A null value means missing or ambiguous. */
	sourceDependencies?: Record<string, SourceDependency | null>;
	/** Only explicit changes are written to Markdown. Resolved views may also carry inferred times. */
	fieldUpdatedAt?: TaskFieldTimes;
	/** Present only on a view, never copied to a Markdown file. */
	fieldSources?: Partial<Record<TaskField, RecordSource>>;
	/** Local dependency facts when the displayed version differs. Null means no local file. */
	checkoutDependency?: Pick<Task, "id" | "title" | "status" | "dependencies"> | null;
	id: string;
	title: string;
	status: TaskStatus;
	assignee: string[];
	reporter?: string;
	createdDate: string;
	updatedDate?: string;
	dueDate?: string;
	labels: string[];
	milestone?: string;
	dependencies: string[];
	references?: string[];
	documentation?: string[];
	decisions?: string[];
	modifiedFiles?: string[];
	readonly rawContent?: string; // Raw markdown content without frontmatter (read-only: do not modify directly)
	/** Store rows keep the original Markdown. Use taskWithDetails before reading or editing its deferred sections. */
	readonly bodyDeferred?: true;
	description?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	comments?: TaskComment[];
	questions?: TaskQuestion[];
	finalSummary?: string;
	/** Structured acceptance criteria parsed from body (checked state + text + index) */
	acceptanceCriteriaItems?: AcceptanceCriterion[];
	/** Structured Definition of Done checklist parsed from body (checked state + text + index) */
	definitionOfDoneItems?: AcceptanceCriterion[];
	parentTaskId?: string;
	parentTaskTitle?: string;
	subtasks?: string[];
	subtaskSummaries?: Array<{ id: string; title: string }>;
	priority?: string;
	/** Semantic task type (e.g. bug, feature). Allowed values come from config `types` (defaults to DEFAULT_TASK_TYPES); absent means untyped. */
	type?: string;
	branch?: string;
	ordinal?: number;
	filePath?: string;
	/**
	 * The hash of the one file that this task was read from or saved to. It protects that file between a read and a write.
	 * It says nothing about a task that is shown with values of several branches. The revision that people and agents pass
	 * to an edit is `TaskDetail.revision`.
	 */
	fileRevision?: string;
	// Metadata fields
	lastModified?: Date;
	source?: "local" | "remote" | "archived" | "local-branch";
	/** Optional per-task callback command to run on status change (overrides global config) */
	onStatusChange?: string;
	/**
	 * Stored as `workflow_history`, oldest first; absent when nothing was recorded. A task shown from
	 * several branches lists the entries of every copy, but a save keeps only its own file's entries.
	 */
	workflowHistory?: WorkflowHistoryEntry[];
}

export interface MilestoneBucket {
	key: string;
	label: string;
	milestone?: string;
	isNoMilestone: boolean;
	isCompleted: boolean;
	tasks: Task[];
	statusCounts: Record<string, number>;
	total: number;
	doneCount: number;
	progress: number;
}

export interface MilestoneSummary {
	milestones: string[];
	buckets: MilestoneBucket[];
}

/**
 * Check if a task record comes from the local working copy, on the board or in the archive, rather
 * than from a remote or another local branch. It says where the record lives, not whether it can
 * be changed; see {@link isReadOnlyTask} for that.
 */
export function isWorkingCopyTask(task: Task): boolean {
	return task.source === undefined || task.source === "local" || task.source === "archived";
}

/**
 * Check if a task can be shown but not changed here: it belongs to another branch, or it is
 * archived. Every surface asks this one question before it offers or attempts a change.
 */
export function isReadOnlyTask(task: Task): boolean {
	return !isWorkingCopyTask(task) || Boolean(task.branch) || task.source === "archived";
}

export interface TaskCreateInput {
	author?: string;
	force?: boolean;
	title: string;
	dueDate?: string;
	description?: string;
	status?: TaskStatus;
	priority?: string;
	type?: string;
	ordinal?: number;
	milestone?: string;
	labels?: string[];
	assignee?: string[];
	dependencies?: string[];
	references?: string[];
	documentation?: string[];
	decisions?: string[];
	modifiedFiles?: string[];
	parentTaskId?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	finalSummary?: string;
	acceptanceCriteria?: AcceptanceCriterionInput[];
	definitionOfDoneAdd?: string[];
	disableDefinitionOfDoneDefaults?: boolean;
	rawContent?: string;
}

export interface TaskUpdateInput {
	/** A move from the workspace overview needs consent before running a project command. */
	workspaceMove?: { confirmedHook?: string };
	author?: string;
	force?: boolean;
	takeOver?: string;
	/** `TaskDetail.revision` as the caller read it. The edit is refused when the shown task has another one by now. */
	expectedRevision?: string;
	title?: string;
	dueDate?: string | null;
	description?: string;
	status?: TaskStatus;
	priority?: string;
	type?: string;
	milestone?: string | null;
	labels?: string[];
	addLabels?: string[];
	removeLabels?: string[];
	assignee?: string[];
	ordinal?: number;
	dependencies?: string[];
	addDependencies?: string[];
	removeDependencies?: string[];
	references?: string[];
	addReferences?: string[];
	removeReferences?: string[];
	documentation?: string[];
	addDocumentation?: string[];
	removeDocumentation?: string[];
	decisions?: string[];
	addDecisions?: string[];
	removeDecisions?: string[];
	modifiedFiles?: string[];
	addModifiedFiles?: string[];
	removeModifiedFiles?: string[];
	implementationPlan?: string;
	appendImplementationPlan?: string[];
	clearImplementationPlan?: boolean;
	implementationNotes?: string;
	appendImplementationNotes?: string[];
	clearImplementationNotes?: boolean;
	appendComments?: Array<TaskCommentInput | string>;
	askQuestion?: { body: string; author?: string };
	answerQuestion?: { index: number; body: string; author?: string };
	finalSummary?: string;
	appendFinalSummary?: string[];
	clearFinalSummary?: boolean;
	acceptanceCriteria?: AcceptanceCriterionInput[];
	addAcceptanceCriteria?: Array<AcceptanceCriterionInput | string>;
	removeAcceptanceCriteria?: number[];
	checkAcceptanceCriteria?: number[];
	uncheckAcceptanceCriteria?: number[];
	addDefinitionOfDone?: Array<AcceptanceCriterionInput | string>;
	removeDefinitionOfDone?: number[];
	checkDefinitionOfDone?: number[];
	uncheckDefinitionOfDone?: number[];
	rawContent?: string;
}

export interface TaskListFilter {
	needsFeedback?: boolean;
	/** Matches any of these when several are given, mirroring `excludeStatus`. */
	status?: string | string[];
	excludeStatus?: string | string[];
	type?: string | string[];
	assignee?: string;
	unassigned?: boolean;
	priority?: string;
	milestone?: string;
	parentTaskId?: string;
	labels?: string[];
	/** Defaults to "any"; callers passing an explicitly typed label list use "all". */
	labelMatch?: LabelMatchMode;
}

export interface DecisionCreateInput {
	title: string;
	status?: string;
	context?: string;
	decision?: string;
	consequences?: string;
	alternatives?: string;
}

export interface DecisionUpdateInput {
	/** The revision the caller read. The update is refused when the file has another one by now. */
	expectedRevision?: string;
	title?: string;
	status?: string;
	/** Empty text clears the replacement link; omission preserves it. */
	supersededBy?: string;
	context?: string;
	decision?: string;
	consequences?: string;
	alternatives?: string;
}

export interface DecisionSourceQuestion {
	projectId?: string;
	taskId: string;
	index: number;
}

export interface PendingPromotion {
	sourceHash: string;
	sourceFile: string;
	/** Project-relative file names and their expected contents after rewriting links, for Git retries. */
	linkHashes?: Record<string, string>;
}

export interface Decision {
	/**
	 * The hash of the file that this decision was read from or saved to. A decision is always shown from one file, so
	 * this is also the revision that people and agents pass to an edit. A task needs two values, see `Task.fileRevision`.
	 */
	revision?: string;
	recordSource?: RecordSource;
	/** Shared with the answered question when its project decision is published. */
	promotionId?: string;
	/** The task answer that originated this decision, if it was promoted. */
	sourceQuestion?: DecisionSourceQuestion;
	/** Workspace key of the project this decision was moved from. Project-local references keep that scope. */
	sourceProject?: string;
	sourceDecisionId?: string;
	/** Source revision present on the destination between publishing a workspace move and consuming the project file. */
	pendingPromotion?: PendingPromotion;
	id: string;
	title: string;
	date: string;
	updatedDate?: string;
	supersededBy?: string;
	status: string;
	context: string;
	decision: string;
	consequences: string;
	alternatives?: string;
	readonly rawContent: string; // Raw markdown content without frontmatter
	/**
	 * The file name, set when listed from disk. Decisions are stored flat, so this is a file name
	 * directly inside the decisions folder, or inside the archive folder for decisions when
	 * `archived` is set.
	 */
	path?: string;
	/** True when the decision's file is in the archive folder for decisions. An archived decision is read-only. */
	archived?: boolean;
}

export interface Milestone {
	id: string;
	/** Independent of the reusable number. Older milestone files have no key. */
	creationKey?: string;
	title: string;
	dueDate?: string;
	/**
	 * Only for a milestone of a workspace: the project milestones it is linked to, such as `web::m-1#<creation_key>`. Use the
	 * functions of src/core/milestone-links.ts to write and read these entries.
	 */
	projectMilestones?: string[];
	description: string;
	readonly rawContent: string; // Raw markdown content without frontmatter
}

/**
 * The record kinds that are files of their own folder, with an archive folder beside it: documents
 * and decisions. Archive, restore and delete are written once for them, keyed by this kind; tasks
 * and drafts have their own operations. A new kind needs an entry in `CONTENT_RECORD_WORDS` and a
 * case in `Core.contentRecords` (both in src/core/backlog.ts) and in
 * `FileSystem.contentRecordStorage`.
 */
export type ContentRecordKind = "document" | "decision";

/** The fields of a document or a decision that its archive, restore and delete read. */
export interface ContentRecord {
	id: string;
	/** Where the file is under its folder: a relative path for a document, a file name for a decision. */
	path?: string;
	/** True when the file is in the archive folder of its kind. */
	archived?: boolean;
}

export type ManagedDocument = DocumentFields & {
	kind?: "managed";
	id: string;
	path?: string;
	sourceProject?: string;
	sourceDocumentId?: string;
	pendingPromotion?: PendingPromotion;
};
export type MarkdownDocumentFile = DocumentFields & { kind: "file"; id: ""; path: string };
export type Document = ManagedDocument | MarkdownDocumentFile;

interface DocumentFields {
	/**
	 * The hash of the file that this document was read from or saved to. A document is always shown from one file, so
	 * this is also the revision that people and agents pass to an edit. A task needs two values, see `Task.fileRevision`.
	 */
	revision?: string;
	recordSource?: RecordSource;
	/** Excluded files still own their IDs on disk. */
	excludedFromBacklog?: boolean;
	title: string;
	createdDate: string;
	updatedDate?: string;
	rawContent: string; // Raw markdown content without frontmatter
	labels?: string[];
	// Web UI specific fields
	name?: string;
	lastModified?: string;
	/**
	 * True when the document's file is in the archive folder for documents. `path` is then relative
	 * to that folder instead of the docs folder. An archived document can be viewed but not changed.
	 */
	archived?: boolean;
}

export interface DocumentCreateInput {
	title: string;
	content?: string;
	path?: string;
	labels?: string[];
}

export type DocumentSelectorKind = "managed" | "file";

export interface DocumentUpdateInput {
	id: string;
	selectorKind?: DocumentSelectorKind;
	/** The revision the caller read. The update is refused when the file has another one by now. */
	expectedRevision?: string;
	content?: string;
	clearContent?: boolean;
	title?: string;
	path?: string | null;
	labels?: string[];
	addLabels?: string[];
	removeLabels?: string[];
}

export interface DecisionCapabilities {
	canEdit: boolean;
	canAccept: boolean;
	canReject: boolean;
	canSupersede: boolean;
	canArchive: boolean;
	canRestore: boolean;
	canDelete: boolean;
	acceptedStatus?: string;
	rejectedStatus?: string;
	supersededStatus?: string;
}

export interface DocumentCapabilities {
	canEdit: boolean;
	canEditMetadata: boolean;
	canAdopt: boolean;
	canArchive: boolean;
	canRestore: boolean;
	canDelete: boolean;
}

export interface LinkedTaskSummary {
	id: string;
	title: string;
	status: string;
	relation: "explicit" | "origin" | "mention";
}

export interface LinkedDocumentSummary {
	id: string;
	selector: string;
	title: string;
	path?: string;
	archived?: boolean;
}

export interface LinkedDecisionSummary {
	id: string;
	title: string;
	status: string;
	archived?: boolean;
}

export interface RecordBacklinks {
	tasks: LinkedTaskSummary[];
	documents: LinkedDocumentSummary[];
	decisions: LinkedDecisionSummary[];
}

export interface DecisionLineage {
	supersedes: LinkedDecisionSummary[];
	supersededBy?: LinkedDecisionSummary;
	activeSuccessor?: LinkedDecisionSummary;
}

export interface DecisionDetail {
	decision: Decision;
	capabilities: DecisionCapabilities;
	lineage: DecisionLineage;
	referencedBy: RecordBacklinks;
}

export interface DocumentDetail {
	document: Document;
	capabilities: DocumentCapabilities;
	referencedBy: RecordBacklinks;
}

export interface TaskDecisionNotice {
	decisionId: string;
	title?: string;
	status: "superseded" | "rejected" | "archived" | "missing";
	supersededBy?: string;
	activeSuccessorId?: string;
	activeSuccessorTitle?: string;
}

export type DecisionSupersedeTarget = { existingId: string } | DecisionCreateInput;

export interface DecisionSupersedeResult {
	superseded: Decision;
	successor: Decision;
	createdSuccessor: boolean;
}

export interface DocumentAdoptInput {
	title?: string;
	labels?: string[];
}

export interface AssetSaveInput {
	filename: string;
	bytes: Uint8Array;
	mimeType?: string;
}

export interface SavedAsset {
	filename: string;
	relativePath: string;
	absolutePath: string;
	mimeType: string;
	size: number;
	markdown: string;
	deduplicated: boolean;
}

export type SearchResultType = "task" | "document" | "decision";

export type SearchPriorityFilter = string;

export interface SearchMatch {
	key?: string;
	indices: Array<[number, number]>;
	value?: unknown;
}

export interface SearchFilters {
	needsFeedback?: boolean;
	status?: string | string[];
	excludeStatus?: string | string[];
	type?: string | string[];
	priority?: SearchPriorityFilter | SearchPriorityFilter[];
	assignee?: string | string[];
	labels?: string | string[];
	/** Defaults to "any"; callers passing an explicitly typed label list use "all". */
	labelMatch?: LabelMatchMode;
	modifiedFiles?: string | string[];
}

export interface SearchOptions {
	query?: string;
	limit?: number;
	types?: SearchResultType[];
	filters?: SearchFilters;
}

export interface TaskSearchResult {
	type: "task";
	score: number | null;
	task: Task;
	matches?: SearchMatch[];
}

export interface DocumentSearchResult {
	type: "document";
	score: number | null;
	document: Document;
	matches?: SearchMatch[];
}

export interface DecisionSearchResult {
	type: "decision";
	score: number | null;
	decision: Decision;
	matches?: SearchMatch[];
}

export type SearchResult = TaskSearchResult | DocumentSearchResult | DecisionSearchResult;

/**
 * Configuration for ID prefixes used in task files.
 * Allows customization of task prefix (e.g., "JIRA-", "issue-", "bug-").
 * Note: Draft prefix is always "draft" and not configurable.
 */
export interface PrefixConfig {
	/** Prefix for task IDs (default: "task") - produces IDs like TASK-1, TASK-2 */
	task: string;
}

export interface BacklogConfig {
	projectName: string;
	/** Set when initialization or a data upgrade has finished. */
	dataVersion?: string;
	/** Assignees applied to new tasks when none are provided. Empty or unset means no default. */
	defaultAssignee?: string[];
	defaultReporter?: string;
	statuses: string[];
	decisionStatuses?: string[];
	labels: string[];
	/** Allowed task types. Defaults to DEFAULT_TASK_TYPES when not configured. */
	types?: string[];
	/** Ordered task priority labels. Defaults to High, Medium, Low when not configured. */
	priorities?: string[];
	/** Relative directory paths to child Backlog projects composed recursively under this workspace. */
	projects?: string[];
	definitionOfDone?: string[];
	defaultStatus?: string;
	dateFormat: string;
	maxColumnWidth?: number;
	defaultEditor?: string;
	autoOpenBrowser?: boolean;
	defaultPort?: number;
	/** Manually configured browser listening hostname. Defaults to 127.0.0.1; remote interfaces expose the unauthenticated API. */
	browserHostname?: string;
	/** When true, hide board columns whose status has no tasks. Columns reappear while a task is being dragged so they remain valid drop targets. Defaults to false. */
	hideEmptyColumns?: boolean;
	remoteOperations?: boolean;
	autoCommit?: boolean;
	/** Disable all Git integration for filesystem-only projects. Only reads still notice when Git replaces the record files,
	 * see `getRecordCheckouts`. */
	filesystemOnly?: boolean;
	zeroPaddedIds?: number;
	includeDateTimeInDates?: boolean; // Whether to include time in new dates
	bypassGitHooks?: boolean;
	autoAssignDocumentIds?: boolean;
	checkActiveBranches?: boolean; // Check task states across active branches (default: true)
	activeBranchDays?: number; // Maximum branch age in days. Zero includes all branches.
	/** Project-relative backlog folder when config is stored at project root in backlog.config.yml. */
	backlogDirectory?: string;
	/** Global callback command to run on any task status change. Supports $TASK_ID, $OLD_STATUS, $NEW_STATUS, $TASK_TITLE variables. */
	onStatusChange?: string;
	/** ID prefix configuration for tasks and drafts. Defaults to { task: "task", draft: "draft" } */
	prefixes?: PrefixConfig;
}

export interface ParsedMarkdown {
	frontmatter: Record<string, unknown>;
	content: string;
}
