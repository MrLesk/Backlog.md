#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { stdin as input } from "node:process";
import { createInterface } from "node:readline/promises";
import * as clack from "@clack/prompts";
import { Command, type OptionValues } from "commander";
import blessed from "neo-neo-bblessed";
import { runAdvancedConfigWizard } from "./commands/advanced-config-wizard.ts";
import { type CompletionInstallResult, installCompletion, registerCompletionCommand } from "./commands/completion.ts";
import { configureAdvancedSettings } from "./commands/configure-advanced-settings.ts";
import {
	addHelpSchema,
	choiceType,
	decisionStatusType,
	getCliTaskTypeValues,
	priorityType,
	statusType,
	taskType,
} from "./commands/help-schema.ts";
import { registerInstructionsCommand } from "./commands/instructions.ts";
import {
	resolveSuperprojectDecisionForView,
	resolveSuperprojectDocumentForView,
	resolveSuperprojectTaskForView,
	runSuperprojectDecisionList,
	runSuperprojectDecisionSearch,
	runSuperprojectDocumentList,
	runSuperprojectDocumentSearch,
	runSuperprojectDraftList,
	runSuperprojectSearch,
	runSuperprojectTaskList,
} from "./commands/subproject-read.ts";
import { pickTaskForEditWizard, runTaskCreateWizard, runTaskEditWizard } from "./commands/task-wizard.ts";
import { watchJson } from "./commands/watch-json.ts";
import { registerWorkspaceCommands, resolveWorkspaceTarget } from "./commands/workspace.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES, DEFAULT_STATUSES } from "./constants/index.ts";
import { CONTENT_RECORD_WORDS, describeContentRecordChange, formatCleanupResult } from "./core/backlog.ts";
import {
	type ContentDuplicateRepairPlan,
	type DuplicateRepairPlan,
	findLocalDuplicateTaskIds,
} from "./core/duplicate-task-repair.ts";
import { initializeProject } from "./core/init.ts";
import {
	buildMilestoneBuckets,
	collectArchivedMilestoneKeys,
	MilestoneHandlers,
	type MilestoneRemoveArgs,
	milestoneKey,
} from "./core/milestones.ts";
import { loadTaskDetail, loadTaskListItems } from "./core/task-detail.ts";
import { selectWorkspaceProject } from "./core/workspace.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	openWorkspaceRecords,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "./core/workspace-records.ts";
import { isConfigValueError } from "./file-system/operations.ts";
import { readWorkspaceProjects } from "./file-system/workspace.ts";
import { formatDecisionPlainText } from "./formatters/decision-plain-text.ts";
import {
	decisionListJson,
	decisionSearchJson,
	decisionViewJson,
	documentListJson,
	documentSearchJson,
	documentViewJson,
	draftListJson,
	formatJson,
	printJson,
	type SearchResultInput,
	searchJson,
	taskListJson,
	taskViewJson,
} from "./formatters/json-output.ts";
import { formatTaskPlainText } from "./formatters/task-plain-text.ts";
import {
	Core,
	exportKanbanBoardToFile,
	initializeGitRepository,
	isGitRepository,
	updateReadmeWithBoard,
} from "./index.ts";
import type { BrowserExportSections } from "./server/browser-export.ts";
import {
	type BacklogConfig,
	type ContentRecordKind,
	type DecisionSearchResult,
	type DecisionUpdateInput,
	DOCUMENT_TYPE_VALUES,
	type Document as DocType,
	type DocumentSearchResult,
	isWorkingCopyTask,
	type Milestone,
	type SearchPriorityFilter,
	type SearchResult,
	type SearchResultType,
	type Task,
	type TaskListFilter,
	type TaskSearchResult,
	type TaskUpdateInput,
} from "./types/index.ts";
import type { TaskEditArgs } from "./types/task-edit-args.ts";
import { formatAcceptanceCriteriaSummarySuffix } from "./ui/acceptance-criteria-progress.ts";
import { genericSelectList } from "./ui/components/generic-list.ts";
import { createLoadingScreen } from "./ui/loading.ts";
import { viewMarkdownDocument } from "./ui/markdown-document.ts";
import { viewTaskEnhanced } from "./ui/task-viewer-with-search.ts";
import { scrollableViewer } from "./ui/tui.ts";
import { normalizeProjectBacklogDirectory } from "./utils/backlog-directory.ts";
import { REMOTE_ACCESS_WARNING } from "./utils/browser-host.ts";
import { CLEANUP_AGE_OPTIONS } from "./utils/cleanup-age.ts";
import { getDecisionStatusValues } from "./utils/decision-status.ts";
import { formatDependencyCleanupMessage } from "./utils/dependency-graph.ts";
import { documentSelector } from "./utils/document-id.ts";
import {
	type ContentIdentityReport,
	type DraftIdentityFindings,
	formatDuplicateTaskIdWarning,
	hasContentIdentityIssues,
	hasDraftIdentityFindings,
} from "./utils/duplicate-detection.ts";
import { AmbiguousIdError, isAmbiguousIdError } from "./utils/entity-id.ts";
import { BACKLOG_FORCE_PROJECT_ROOT_ENV, findBacklogContext } from "./utils/find-backlog-root.ts";
import {
	addListWindowOptions,
	formatListWindowFooter,
	LIST_WINDOW_HELP_FIELDS,
	LIST_WINDOW_OUTPUT_HELP,
	type ListWindow,
	type ListWindowOptions,
	milestoneSectionsInWindow,
	parseListWindow,
	parsePositiveIntegerOption,
	printListWindow,
	quoteShellArgument,
	selectListWindow,
} from "./utils/list-window.ts";
import { resolveMilestoneInputForStorage } from "./utils/milestone-storage.ts";
import {
	DRAFT_PREFIX,
	getTaskPrefixError,
	hasAnyPrefix,
	isReservedTaskPrefix,
	normalizeId,
} from "./utils/prefix-config.ts";
import { formatValidPriorityValues, getPriorityOptions, resolvePriorityValue } from "./utils/priority-config.ts";
import { type ReadOutputMode, type ReadOutputOptions, resolveReadOutputMode } from "./utils/read-output-mode.ts";
import { BACKLOG_CWD_ENV, resolveRuntimeCwd } from "./utils/runtime-cwd.ts";
import { formatValidStatuses, getCanonicalStatus, getCanonicalStatuses, getValidStatuses } from "./utils/status.ts";
import {
	type DependencyDefects,
	findDependencyDefects,
	parseClearableStringList,
	parseDelimitedStringList,
	parsePositiveIndexList,
	processAcceptanceCriteriaOptions,
	toStringArray,
} from "./utils/task-builders.ts";
import { buildTaskUpdateInput } from "./utils/task-edit-builder.ts";
import {
	AmbiguousTaskIdError,
	canonicalTaskId,
	isAmbiguousTaskIdError,
	LOCAL_TASK_LOOKUP_HINT,
	taskIdsEqual,
	taskNotFoundMessage,
} from "./utils/task-path.ts";
import { sectionTasks, sortTasks, TASK_SORT_FIELDS } from "./utils/task-sorting.ts";
import { formatValidTaskTypeValues, getTaskTypeValues, resolveTaskTypeValues } from "./utils/task-type-config.ts";
import { getTerminalStatus } from "./utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "./utils/utc-date-display.ts";
import { getVersion } from "./utils/version.ts";

const CONFIG_GET_KEYS = [
	"defaultEditor",
	"projectName",
	"defaultAssignee",
	"defaultStatus",
	"statuses",
	"decisionStatuses",
	"labels",
	"priorities",
	"types",
	"milestones",
	"definitionOfDone",
	"dateFormat",
	"maxColumnWidth",
	"defaultPort",
	"autoOpenBrowser",
	"remoteOperations",
	"autoCommit",
	"filesystemOnly",
	"bypassGitHooks",
	"zeroPaddedIds",
	"checkActiveBranches",
	"activeBranchDays",
] as const;

const CONFIG_SET_KEYS = [
	"defaultEditor",
	"projectName",
	"defaultAssignee",
	"defaultStatus",
	"dateFormat",
	"maxColumnWidth",
	"autoOpenBrowser",
	"defaultPort",
	"remoteOperations",
	"autoCommit",
	"filesystemOnly",
	"bypassGitHooks",
	"zeroPaddedIds",
	"checkActiveBranches",
	"activeBranchDays",
] as const;

const DOCUMENT_SEARCH_QUERY_MAX_LENGTH = 200;
const DOCUMENT_SEARCH_LIMIT_MAX = 100;
const TASK_SORT_FIELD_LIST = TASK_SORT_FIELDS.join(", ");
const TASK_TYPE_EXAMPLE = JSON.stringify(getCliTaskTypeValues()[0] ?? "<configured-type>");

// Helper function for accumulating multiple CLI option values
function createMultiValueAccumulator() {
	return (value: string, previous: string | string[]) => {
		const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
		return [...soFar, value];
	};
}

function printMissingRequiredArgument(argumentName: string): void {
	console.error(`error: missing required argument '${argumentName}'`);
	process.exitCode = 1;
}

/**
 * Reports a command that could not finish. A config value Backlog refuses to read already states
 * the file, the key, and the fix, so it is printed as written instead of behind a stack trace.
 */
function reportCommandFailure(summary: string, error: unknown): void {
	if (isConfigValueError(error)) {
		console.error(error.message);
	} else {
		console.error(summary, error);
	}
	process.exitCode = 1;
}

function formatTaskEditError(error: unknown, taskId: string, commandKind = "task"): string {
	const message = error instanceof Error ? error.message : String(error);
	if (
		message.startsWith("Malformed Acceptance Criteria markers:") ||
		message.startsWith("Malformed Definition of Done markers:")
	) {
		return `${message}\nRun 'backlog ${commandKind} view ${taskId} --plain' to locate the ${commandKind} file, repair or remove the malformed marker block in that Markdown file, then rerun the edit.`;
	}
	if (message.startsWith("Invalid index:")) {
		return `${message} Try 'backlog ${commandKind} edit ${taskId} --help' for index options.`;
	}
	if (
		message.includes(" not found") &&
		(message.startsWith("Acceptance criterion ") || message.startsWith("Definition of Done item "))
	) {
		return `${message}\nRun 'backlog ${commandKind} view ${taskId} --plain' to inspect indexes, or 'backlog ${commandKind} edit ${taskId} --help' for edit options.`;
	}
	return message;
}

function formatPlainTaskListRow(task: Task, options: { includeStatus?: boolean } = {}): string {
	const priorityIndicator = task.priority ? `[${task.priority.toUpperCase()}] ` : "";
	const typeIndicator = task.type ? `[${task.type}] ` : "";
	const statusIndicator = options.includeStatus && task.status ? ` (${task.status})` : "";
	const acceptanceCriteria = formatAcceptanceCriteriaSummarySuffix(task);
	const dueDate = task.dueDate ? ` (due ${formatUtcDateForDisplay(task.dueDate)})` : "";
	return `  ${priorityIndicator}${typeIndicator}${task.id} - ${task.title}${statusIndicator}${acceptanceCriteria}${dueDate}`;
}

async function normalizeCliStatusList(core: Core, values: string[], optionName: string): Promise<string[] | null> {
	const { values: canonicalStatuses, invalid, validStatuses } = await getCanonicalStatuses(values, core);
	if (invalid.length > 0) {
		console.error(
			`Invalid ${optionName}: ${invalid.join(", ")}. Valid statuses are: ${formatValidStatuses(validStatuses)}`,
		);
		process.exitCode = 1;
		return null;
	}
	return canonicalStatuses;
}

async function normalizeCliPriority(core: Core, value: string): Promise<string | null> {
	const config = await core.filesystem.loadConfig();
	const normalized = resolvePriorityValue(value, config);
	if (!normalized) {
		console.error(`Invalid priority: ${value}. Valid values are: ${formatValidPriorityValues(config)}`);
		process.exitCode = 1;
		return null;
	}
	return normalized;
}

async function normalizeCliTaskTypes(core: Core, values: string[], optionName: string): Promise<string[] | null> {
	const config = await core.filesystem.loadConfig();
	const { values: canonicalTypes, invalid } = resolveTaskTypeValues(values, config);
	if (invalid.length > 0) {
		console.error(
			`Invalid ${optionName}: ${invalid.join(", ")}. Valid types are: ${formatValidTaskTypeValues(config)}`,
		);
		process.exitCode = 1;
		return null;
	}
	return canonicalTypes;
}

async function printDuplicateIntegrityWarning(core: Core): Promise<boolean> {
	const groups = await findLocalDuplicateTaskIds(core);
	if (groups.length === 0) return false;
	console.error(formatDuplicateTaskIdWarning(groups));
	process.exitCode = 1;
	return true;
}

function printDuplicateRepairPlan(plan: DuplicateRepairPlan): void {
	if (plan.groups.length > 0) {
		console.log(formatDuplicateTaskIdWarning(plan.groups));
		console.log("\nRepair preview (no files changed):");
		for (const change of plan.changes) {
			console.log(`  ${change.sourcePath}`);
			console.log(`    ${change.oldId} -> ${change.newId}`);
			console.log(`    new path: ${change.targetPath}`);
		}
	}
	if (plan.crossBranchFindings.length > 0) {
		console.log("\nPossible cross-branch ID collisions (diagnostic only):");
		for (const finding of plan.crossBranchFindings) {
			console.log(`  ${finding.id}:`);
			for (const location of finding.locations) {
				console.log(`    - ${location.branch}:${location.path} (${location.state})`);
			}
		}
		console.log("Switch to the affected branches and reconcile these paths; Backlog.md will not edit another branch.");
	}
	if (plan.groups.length > 0) {
		if (plan.references.length > 0) {
			console.log("\nReferences requiring human review after repair:");
			for (const reference of plan.references) {
				console.log(`  ${reference.path}:${reference.line} [${reference.ids.join(", ")}]`);
				if (reference.text) console.log(`    ${reference.text}`);
			}
			console.log("These references are not changed automatically because the original ID is ambiguous.");
		}
		if (!plan.referenceScanComplete) {
			console.log("\nReference scan incomplete; repair is blocked. See the failures below.");
		} else if (plan.references.length === 0) {
			console.log("\nNo textual references to the duplicate IDs were found in backlog Markdown files.");
		}
	}
	if (plan.blockedReasons.length > 0) {
		console.log("\nRepair is blocked:");
		for (const reason of plan.blockedReasons) console.log(`  - ${reason}`);
	}
}

function pluralizeFiles(count: number, noun: string): string {
	return `${count} ${noun} ${count === 1 ? "file" : "files"}`;
}

function printContentIdentityReport(report: ContentIdentityReport, repairPlan?: ContentDuplicateRepairPlan): void {
	const sections = [
		["document", report.documents],
		["decision", report.decisions],
	] as const;
	for (const [label, issues] of sections) {
		if (issues.duplicates.length > 0) {
			console.log(`\nDuplicate ${label} IDs:`);
			for (const group of issues.duplicates) {
				console.log(`  ${group.id}:`);
				for (const path of group.paths) console.log(`    - ${path}`);
			}
		}
		if (issues.missingIds.length > 0) {
			console.log(`\nMalformed ${label} files without an id in frontmatter:`);
			for (const path of issues.missingIds) console.log(`  - ${path}`);
			console.log(`Add an id to each file; these ${label}s cannot be addressed until then.`);
		}
		if (issues.unreadable.length > 0) {
			console.log(`\nUnreadable ${label} files or directories:`);
			for (const path of issues.unreadable) console.log(`  - ${path}`);
			console.log(`Repair the frontmatter or file permissions; identity could not be checked for these ${label}s.`);
		}
	}
	if (!repairPlan || repairPlan.groups.length === 0) return;
	if (repairPlan.changes.length > 0) {
		console.log("\nDocument and decision repair preview (no files changed):");
		for (const change of repairPlan.changes) {
			console.log(
				`  ${change.sourcePath} (keeps ${repairPlan.groups.find((g) => g.kind === change.kind && g.id === change.oldId.toLowerCase())?.keeperPath ?? "first record"})`,
			);
			console.log(`    ${change.oldId} -> ${change.newId}`);
			console.log(`    new path: ${change.targetPath}`);
		}
	}
	if (repairPlan.references.length > 0) {
		console.log("\nDocument and decision references requiring human review after repair:");
		for (const reference of repairPlan.references) {
			console.log(`  ${reference.path}:${reference.line} [${reference.ids.join(", ")}]`);
			if (reference.text) console.log(`    ${reference.text}`);
		}
		console.log("These references are not changed automatically because the original ID is ambiguous.");
	}
	if (!repairPlan.referenceScanComplete) {
		console.log("\nReference scan incomplete; repair is blocked. See the failures below.");
	}
	if (repairPlan.blockedReasons.length > 0) {
		console.log("\nDocument and decision repair is blocked:");
		for (const reason of repairPlan.blockedReasons) console.log(`  - ${reason}`);
	}
}

function printDraftIdentityReport(findings: DraftIdentityFindings): void {
	if (findings.duplicates.length > 0) {
		console.log("\nDuplicate draft IDs (diagnostic only):");
		for (const group of findings.duplicates) {
			console.log(`  ${group.id}:`);
			for (const path of group.paths) console.log(`    - ${path}`);
		}
		console.log("Rename one file to a distinct numeric id, then make its frontmatter agree.");
	}
	if (findings.drifted.length > 0) {
		console.log("\nDrifted draft files (frontmatter id does not match filename):");
		for (const drift of findings.drifted) {
			console.log(
				`  - ${drift.path}: frontmatter declares ${drift.frontmatterId}, filename declares ${drift.filenameId}`,
			);
		}
		console.log("Fix the frontmatter id or rename each file so they agree.");
	}
	if (findings.unreadable.length > 0) {
		console.log("\nUnreadable draft files or directories:");
		for (const path of findings.unreadable) console.log(`  - ${path}`);
		console.log("Repair the YAML/frontmatter or file permissions; identity could not be checked for these drafts.");
	}
}

function printDependencyDefectsReport(defects: DependencyDefects): void {
	if (defects.selfDependencies.length > 0) {
		console.log("\nSelf-referential dependencies (diagnostic only):");
		for (const finding of defects.selfDependencies) {
			const spelling = finding.dependency === finding.taskId ? "" : ` (recorded as "${finding.dependency}")`;
			console.log(`  - ${finding.taskId} depends on itself${spelling}`);
		}
		console.log(
			"Rewrite the task's dependencies without its own ID: 'backlog task edit <id> --dep <ids>' (or --clear-deps). Restore an archived task first: 'backlog task restore <id>'.",
		);
	}
	if (defects.cycles.length > 0) {
		console.log("\nDependency cycles (diagnostic only):");
		for (const cycle of defects.cycles) console.log(`  - ${cycle.join(" -> ")}`);
		console.log(
			"Break each cycle by rewriting one task's dependencies: 'backlog task edit <id> --dep <ids>' (or --clear-deps). Restore an archived task first: 'backlog task restore <id>'.",
		);
	}
}

async function runMilestoneMutation(action: (handlers: MilestoneHandlers) => Promise<string>): Promise<void> {
	const cwd = await requireProjectRoot();
	const core = new Core(cwd);
	const handlers = new MilestoneHandlers(core);

	try {
		const text = await action(handlers);
		if (text) {
			console.log(text);
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}

function parseMilestoneTaskHandling(value: string | undefined): MilestoneRemoveArgs["taskHandling"] | null {
	if (value === undefined) {
		return "clear";
	}
	const normalized = value.trim().toLowerCase();
	if (normalized === "clear" || normalized === "keep" || normalized === "reassign") {
		return normalized;
	}
	return null;
}

function hasCreateFieldFlags(options: Record<string, unknown>): boolean {
	return Boolean(
		options.description !== undefined ||
			options.desc !== undefined ||
			options.assignee !== undefined ||
			options.status !== undefined ||
			options.labels !== undefined ||
			options.priority !== undefined ||
			options.type !== undefined ||
			options.ordinal !== undefined ||
			options.milestone !== undefined ||
			options.dueDate !== undefined ||
			options.plain ||
			options.ac !== undefined ||
			options.acceptanceCriteria !== undefined ||
			options.dod !== undefined ||
			options.dodDefaults === false ||
			options.plan !== undefined ||
			options.notes !== undefined ||
			options.finalSummary !== undefined ||
			options.draft ||
			options.parent !== undefined ||
			options.dependsOn !== undefined ||
			options.dep !== undefined ||
			options.ref !== undefined ||
			options.doc !== undefined ||
			options.decision !== undefined ||
			options.modifiedFile !== undefined,
	);
}

function hasEditFieldFlags(options: Record<string, unknown>): boolean {
	return Boolean(
		options.title !== undefined ||
			options.description !== undefined ||
			options.desc !== undefined ||
			options.assignee !== undefined ||
			options.status !== undefined ||
			options.label !== undefined ||
			options.priority !== undefined ||
			options.type !== undefined ||
			options.ordinal !== undefined ||
			options.milestone !== undefined ||
			options.clearMilestone ||
			options.dueDate !== undefined ||
			options.clearDueDate ||
			options.clearLabels ||
			options.plain ||
			options.addLabel !== undefined ||
			options.removeLabel !== undefined ||
			options.ac !== undefined ||
			options.clearAc ||
			options.dod !== undefined ||
			options.removeAc !== undefined ||
			options.removeDod !== undefined ||
			options.checkAc !== undefined ||
			options.checkDod !== undefined ||
			options.uncheckAc !== undefined ||
			options.uncheckDod !== undefined ||
			options.acceptanceCriteria !== undefined ||
			options.plan !== undefined ||
			options.notes !== undefined ||
			options.comment !== undefined ||
			options.commentAuthor !== undefined ||
			options.finalSummary !== undefined ||
			options.appendPlan !== undefined ||
			options.appendNotes !== undefined ||
			options.appendFinalSummary !== undefined ||
			options.clearFinalSummary ||
			options.dependsOn !== undefined ||
			options.dep !== undefined ||
			options.clearDeps ||
			options.ref !== undefined ||
			options.addRef !== undefined ||
			options.removeRef !== undefined ||
			options.clearRefs ||
			options.doc !== undefined ||
			options.addDoc !== undefined ||
			options.removeDoc !== undefined ||
			options.clearDocs ||
			options.decision !== undefined ||
			options.addDecision !== undefined ||
			options.removeDecision !== undefined ||
			options.clearDecisions ||
			options.modifiedFile !== undefined,
	);
}

/**
 * Flags whose value cannot mean the same thing across a batch. A title, a body section, or a
 * 1-based checklist index belongs to one task, so `task edit` rejects them once the user passes
 * more than one task ID rather than writing the same value over every task.
 */
const PER_TASK_ONLY_EDIT_FLAGS: ReadonlyArray<{ option: string; flag: string }> = [
	{ option: "title", flag: "--title" },
	{ option: "description", flag: "--description" },
	{ option: "desc", flag: "--desc" },
	{ option: "plan", flag: "--plan" },
	{ option: "appendPlan", flag: "--append-plan" },
	{ option: "notes", flag: "--notes" },
	{ option: "appendNotes", flag: "--append-notes" },
	{ option: "finalSummary", flag: "--final-summary" },
	{ option: "appendFinalSummary", flag: "--append-final-summary" },
	{ option: "clearFinalSummary", flag: "--clear-final-summary" },
	{ option: "comment", flag: "--comment" },
	{ option: "commentAuthor", flag: "--comment-author" },
	{ option: "ordinal", flag: "--ordinal" },
	{ option: "modifiedFile", flag: "--modified-file" },
	{ option: "removeAc", flag: "--remove-ac" },
	{ option: "checkAc", flag: "--check-ac" },
	{ option: "uncheckAc", flag: "--uncheck-ac" },
	{ option: "removeDod", flag: "--remove-dod" },
	{ option: "checkDod", flag: "--check-dod" },
	{ option: "uncheckDod", flag: "--uncheck-dod" },
	// Acceptance criteria and Definition of Done are task-specific body sections like the plan and
	// notes above: replacing, clearing, or adding to them across a batch erases or duplicates
	// content that differs per task.
	{ option: "acceptanceCriteria", flag: "--acceptance-criteria" },
	{ option: "clearAc", flag: "--clear-ac" },
	{ option: "ac", flag: "--ac" },
	{ option: "dod", flag: "--dod" },
];

function findPerTaskOnlyFlag(options: Record<string, unknown>): string | null {
	for (const { option, flag } of PER_TASK_ONLY_EDIT_FLAGS) {
		if (options[option] !== undefined) {
			return `Cannot use ${flag} with more than one task ID. ${flag} applies to one task only. Run backlog task edit once per task.`;
		}
	}
	return null;
}

/**
 * Validate a clearable list option pair such as --ref/--clear-refs.
 * Returns an error message when the clear flag conflicts with a setter or a setter value is blank.
 * Omit `clearFlag` on surfaces without a clear flag (task create) so the guidance stays accurate.
 *
 * Set `emptyClears` where an explicit empty value is a second spelling of the clear flag, as it is for
 * `-a ""`. A blank value is then not a setter value at all: it cannot conflict with the clear flag and
 * needs no rejecting. Task create leaves it off because there is nothing to clear on a new task, and so
 * do the incremental --add-ref/--remove-ref flags, which have no list to replace.
 */
function validateClearableListInput(input: {
	rawValues: string[];
	cleared?: boolean;
	isBlank: (value: string) => boolean;
	setterFlags: string;
	clearFlag?: string;
	subject: string;
	emptyClears?: boolean;
}): string | undefined {
	const settingValues = input.emptyClears ? input.rawValues.filter((value) => !input.isBlank(value)) : input.rawValues;
	if (input.clearFlag && input.cleared && settingValues.length > 0) {
		return `Cannot combine ${input.clearFlag} with ${input.setterFlags}. Use ${input.clearFlag} by itself.`;
	}
	if (!input.emptyClears && input.rawValues.some(input.isBlank)) {
		const guidance = input.clearFlag
			? `Use ${input.clearFlag} to remove all ${input.subject}.`
			: `Omit the flag to leave ${input.subject} unset.`;
		return `Cannot use an empty value with ${input.setterFlags}. ${guidance}`;
	}
	return undefined;
}

/**
 * Resolve a --parent argument to the single task it names, before any child task is read.
 *
 * This is the same working-copy lookup that `task view` and `task create --parent` use, so one ID
 * cannot name a filterable parent for one command and a missing task for another. Identity fails
 * closed exactly as it does for a targeted task ID: a value matching several files must not silently
 * filter on whichever one came first. Returns the resolved canonical ID so filtering never runs on
 * the raw input.
 */
async function resolveParentFilterId(core: Core, parentId: string, parentDisplayId: string): Promise<string> {
	let parent: Task | null;
	try {
		parent = await core.loadTaskById(parentId, { includeCrossBranch: false });
	} catch (error) {
		// Report the collision under the configured prefix, which a bare numeric argument lacks.
		if (isAmbiguousTaskIdError(error)) throw new AmbiguousTaskIdError(parentDisplayId, error.candidates);
		throw error;
	}
	if (!parent) {
		throw new Error(`Parent task ${parentDisplayId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
	}
	return parent.id;
}

/**
 * Validate the dependency, reference, and documentation list flags shared by task create and task edit.
 * `supportsClearFlags` is false for task create, which has no --clear-deps/--clear-refs/--clear-docs flags
 * and where an empty value therefore stays an error rather than clearing a list that does not exist yet.
 */
function validateTaskListFlags(
	options: Record<string, unknown>,
	{ supportsClearFlags }: { supportsClearFlags: boolean },
): string | undefined {
	const isBlankListValue = (value: string) => parseDelimitedStringList(value) === undefined;
	const clearFlag = (flag: string) => (supportsClearFlags ? flag : undefined);
	return (
		validateClearableListInput({
			rawValues: [...toStringArray(options.dependsOn), ...toStringArray(options.dep)],
			cleared: Boolean(options.clearDeps),
			isBlank: isBlankListValue,
			setterFlags: "--depends-on or --dep",
			clearFlag: clearFlag("--clear-deps"),
			subject: "task dependencies",
			emptyClears: supportsClearFlags,
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.ref),
			cleared: Boolean(options.clearRefs),
			isBlank: isBlankListValue,
			setterFlags: "--ref",
			clearFlag: clearFlag("--clear-refs"),
			subject: "references",
			emptyClears: supportsClearFlags,
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.addRef),
			cleared: Boolean(options.clearRefs),
			isBlank: isBlankListValue,
			setterFlags: "--add-ref",
			clearFlag: clearFlag("--clear-refs"),
			subject: "references",
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.removeRef),
			cleared: Boolean(options.clearRefs),
			isBlank: isBlankListValue,
			setterFlags: "--remove-ref",
			clearFlag: clearFlag("--clear-refs"),
			subject: "references",
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.doc),
			cleared: Boolean(options.clearDocs),
			isBlank: isBlankListValue,
			setterFlags: "--doc",
			clearFlag: clearFlag("--clear-docs"),
			subject: "documentation",
			emptyClears: supportsClearFlags,
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.addDoc),
			cleared: Boolean(options.clearDocs),
			isBlank: isBlankListValue,
			setterFlags: "--add-doc",
			clearFlag: clearFlag("--clear-docs"),
			subject: "documentation",
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.removeDoc),
			cleared: Boolean(options.clearDocs),
			isBlank: isBlankListValue,
			setterFlags: "--remove-doc",
			clearFlag: clearFlag("--clear-docs"),
			subject: "documentation",
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.decision),
			cleared: Boolean(options.clearDecisions),
			isBlank: isBlankListValue,
			setterFlags: "--decision",
			clearFlag: clearFlag("--clear-decisions"),
			subject: "decisions",
			emptyClears: supportsClearFlags,
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.addDecision),
			cleared: Boolean(options.clearDecisions),
			isBlank: isBlankListValue,
			setterFlags: "--add-decision",
			clearFlag: clearFlag("--clear-decisions"),
			subject: "decisions",
		}) ??
		validateClearableListInput({
			rawValues: toStringArray(options.removeDecision),
			cleared: Boolean(options.clearDecisions),
			isBlank: isBlankListValue,
			setterFlags: "--remove-decision",
			clearFlag: clearFlag("--clear-decisions"),
			subject: "decisions",
		})
	);
}

async function resolveCliMilestoneInput(core: Core, milestone: string): Promise<string> {
	const [activeMilestones, archivedMilestones] = await Promise.all([
		core.filesystem.listMilestones(),
		core.filesystem.listArchivedMilestones(),
	]);
	return resolveMilestoneInputForStorage(milestone, activeMilestones, archivedMilestones);
}

// Helper function to process multiple AC operations
/**
 * Processes --ac and --acceptance-criteria options to extract acceptance criteria
 * Handles both single values and arrays from multi-value accumulators
 */
function getDefaultAdvancedConfig(existingConfig?: BacklogConfig | null): Partial<BacklogConfig> {
	return {
		checkActiveBranches: existingConfig?.checkActiveBranches ?? true,
		remoteOperations: existingConfig?.remoteOperations ?? true,
		activeBranchDays: existingConfig?.activeBranchDays ?? 30,
		bypassGitHooks: existingConfig?.bypassGitHooks ?? false,
		autoCommit: existingConfig?.autoCommit ?? false,
		zeroPaddedIds: existingConfig?.zeroPaddedIds,
		defaultEditor: existingConfig?.defaultEditor,
		definitionOfDone: existingConfig?.definitionOfDone ? [...existingConfig.definitionOfDone] : undefined,
		defaultPort: existingConfig?.defaultPort ?? 6420,
		autoOpenBrowser: existingConfig?.autoOpenBrowser ?? true,
	};
}

/**
 * Resolves the working directory commands operate on, honouring --cwd and BACKLOG_CWD.
 * Exits with the resolution error message when the override points at an invalid directory.
 */
async function requireRuntimeCwd(): Promise<string> {
	try {
		const runtimeCwd = await resolveRuntimeCwd();
		return runtimeCwd.cwd;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(message);
		process.exit(1);
	}
}

const PROJECT_SELECTION_REQUIRED =
	"Choose a project with --project <project> (or --project . for this workspace root). Run backlog workspace list to see available projects.";

/**
 * Resolves the Backlog.md project root from the current working directory.
 * Walks up the directory tree to find backlog/ or backlog.json, with git root fallback.
 * Exits with error message if no Backlog.md project is found.
 */
async function requireProjectRoot(): Promise<string> {
	const context = await findBacklogContext(await requireRuntimeCwd());
	if (context?.kind === "project") return context.root;
	console.error(
		context?.kind === "workspace"
			? PROJECT_SELECTION_REQUIRED
			: "No Backlog.md project found. Run `backlog init` to initialize.",
	);
	process.exit(1);
}

async function requireProjectOrSuperprojectRoot(): Promise<string> {
	const context = await findBacklogContext(await requireRuntimeCwd());
	if (context) return context.root;
	console.error("No Backlog.md project found. Run `backlog init` to initialize.");
	process.exit(1);
}

// Windows color fix
if (process.platform === "win32") {
	const term = process.env.TERM;
	if (!term || /^(xterm|dumb|ansi|vt100)$/i.test(term)) {
		process.env.TERM = "xterm-256color";
	}
}

// When the reader of stdout goes away early, as in `backlog task view TASK-1 --json | head -1`, the next
// stdout write fails with EPIPE. That is normal shell use and nobody is left to read the rest, so every
// command ends quietly here with the status it has already set: 0 unless it reported a failure.
// Other stdout errors, such as a full disk, still crash.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code !== "EPIPE") throw error;
	process.exit();
});

// Auto-plain fallback for commands that otherwise launch interactive UIs.
// Require both stdin and stdout to be TTY before attempting an interactive experience.
const hasInteractiveTTY = Boolean(process.stdout.isTTY && process.stdin.isTTY);
const shouldAutoPlain = !hasInteractiveTTY;
const plainFlagInArgv = process.argv.includes("--plain");

function isPlainRequested(options?: { plain?: boolean }): boolean {
	return Boolean(options?.plain || plainFlagInArgv);
}

function getReadOutputMode(options: { json?: boolean; plain?: boolean }): ReadOutputMode | null {
	try {
		return resolveReadOutputMode(options, hasInteractiveTTY);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
		return null;
	}
}

/**
 * Resolves how a listing command prints and which window of its list it prints. Every command that
 * lists tasks, drafts, milestones, documents, decisions, or search results starts here. Window and
 * count options print text, so they never open an interactive view. Returns null after reporting
 * invalid options.
 */
function resolveListOutput(
	options: ListWindowOptions & ReadOutputOptions,
	command: Command,
): { outputMode: ReadOutputMode; listWindow: ListWindow } | null {
	const readOutputMode = getReadOutputMode(options);
	if (!readOutputMode) return null;
	const listWindow = parseListWindow(options, command, process.argv.slice(2));
	if (!listWindow) return null;
	const outputMode = readOutputMode === "interactive" && listWindow.forcesText ? "plain" : readOutputMode;
	return { outputMode, listWindow };
}

// Temporarily isolate BUN_OPTIONS during CLI parsing to prevent conflicts
// Save the original value so it's available for subsequent commands
const originalBunOptions = process.env.BUN_OPTIONS;
if (process.env.BUN_OPTIONS) {
	delete process.env.BUN_OPTIONS;
}

// Get version from package.json
const version = await getVersion();

// Bare-run entry handling (before Commander parses commands)
// Show a plain local help entry when invoked without subcommands, unless help/version requested.
try {
	let rawArgs = process.argv.slice(2);
	// Some package managers (e.g., Bun global shims) may inject the resolved
	// CLI executable path as the first non-node argument. Strip it if detected.
	if (rawArgs.length > 0) {
		const first = rawArgs[0];
		if (
			typeof first === "string" &&
			/node_modules[\\/]+backlog\.md-(darwin|linux|windows)-[^\\/]+[\\/]+backlog(\.exe)?$/.test(first)
		) {
			rawArgs = rawArgs.slice(1);
		}
	}
	const wantsHelp = rawArgs.includes("-h") || rawArgs.includes("--help");
	const wantsVersion = rawArgs.includes("-v") || rawArgs.includes("--version");
	const isBareRoot = rawArgs.length === 0 || (rawArgs.length === 1 && rawArgs[0] === "--plain");
	if (isBareRoot && !wantsHelp && !wantsVersion) {
		let initialized = false;
		let workspace = false;
		try {
			const runtimeCwd = await resolveRuntimeCwd();
			const context = await findBacklogContext(runtimeCwd.cwd).catch((error: unknown) => {
				console.error(error instanceof Error ? error.message : String(error));
				process.exit(1);
			});
			workspace = context?.kind === "workspace";
			if (context?.kind === "project") {
				const core = new Core(context.root);
				const cfg = await core.filesystem.loadConfig();
				initialized = !!cfg;
			}
		} catch (error) {
			// An initialized project whose config Backlog refuses to read must not be presented as an
			// uninitialized directory: report the value and stop, as every other entry point does.
			if (isConfigValueError(error)) {
				console.error(error.message);
				process.exit(1);
			}
			initialized = false;
		}

		const { printRootEntry } = await import("./ui/root-entry.ts");
		await printRootEntry({
			version,
			workspace,
			initialized,
			...(rawArgs.includes("--plain") ? { color: false } : {}),
		});
		// Ensure we don't enter Commander command parsing
		process.exit(0);
	}
} catch {
	// Fall through to normal CLI parsing on any root entry error.
}

const program = new Command();
program
	.name("backlog")
	.description("Backlog.md - Project management CLI")
	.option("--project <project>", "run this command in the named workspace project (or . for the workspace root)")
	.version(version, "-v, --version", "display version number")
	.showSuggestionAfterError()
	.showHelpAfterError("Run with --help to see accepted fields and examples.");

program.hook("preAction", async (_program, command) => {
	let top = command;
	while (top.parent && top.parent !== program) top = top.parent;
	if (top.name() === "init") return;
	const opts = program.opts();
	const targetProject: string | undefined = opts.project;
	const isWorkspaceRecordMove =
		(top.name() === "decision" || top.name() === "doc") &&
		(command.name() === "promote" || command.name() === "demote");
	if (targetProject !== undefined && !isWorkspaceRecordMove) {
		const workspaceRoot = await resolveWorkspaceTarget();
		process.env.BACKLOG_SUPERPROJECT_ROOT = workspaceRoot;
		if (targetProject === ".") {
			process.env[BACKLOG_CWD_ENV] = workspaceRoot;
			if (top.name() !== "workspace") {
				process.env.BACKLOG_ACTIVE_SUBPROJECT = ".";
				process.env[BACKLOG_FORCE_PROJECT_ROOT_ENV] = "1";
			}
		} else {
			const project = await selectWorkspaceProject(workspaceRoot, targetProject);
			process.env.BACKLOG_ACTIVE_SUBPROJECT = project.id;
			process.env[BACKLOG_CWD_ENV] = project.path;
		}
	}
	if (top.name() === "workspace") return;
	const workspaceEntry =
		command === browserCmd ||
		["instructions", "agent-instructions", "doc", "decision", "config", "search", "completion", "overview"].includes(
			top.name(),
		) ||
		(top.name() === "board" && command.name() !== "export") ||
		(top.name() === "task" && (command.name() === "list" || command.name() === "view" || command === taskCmd)) ||
		(top.name() === "draft" && command.name() === "list");
	if (top === browserCmd) return;
	const { cwd } = await resolveRuntimeCwd();
	const context = await findBacklogContext(cwd);
	if (context?.kind === "workspace" && !workspaceEntry) {
		throw new Error(PROJECT_SELECTION_REQUIRED);
	}
});

addHelpSchema(program.command("init [projectName]"), {
	required: [],
	optional: [
		{ name: "projectName", type: "String", description: "Project name; prompted when omitted" },
		{ name: "--backlog-dir", type: "Project-relative path", description: "backlog, .backlog, or custom path" },
		{ name: "--config-location", type: choiceType(["folder", "root"]), description: "Where config.yml is stored" },
		{
			name: "--task-prefix",
			type: "String (letters only; default: task)",
			description: "Task ID prefix; draft, doc, and decision are reserved",
		},
		{ name: "--no-git", type: "Boolean", description: "Initialize without Git integration" },
		{ name: "--defaults", type: "Boolean", description: "Use default values for all prompts" },
	],
	writes: "Backlog directory, config file, AGENTS.md (plus CLAUDE.md when present), and optional git commit",
	output: "Initialization summary with configuration and updated agent instruction files",
	examples: [
		'backlog init "My Project" --defaults',
		'backlog init "My Project" --defaults --no-git',
		'backlog init "My Project" --defaults --task-prefix back',
	],
})
	.description("initialize backlog project in the current directory (or BACKLOG_CWD when set)")
	.option("--check-branches <boolean>", "check task states across active branches (default: true)")
	.option("--include-remote <boolean>", "include remote branches when checking (default: true)")
	.option("--branch-days <number>", "days to consider branch active (default: 30)")
	.option("--bypass-git-hooks <boolean>", "bypass git hooks when committing (default: false)")
	.option("--zero-padded-ids <number>", "number of digits for zero-padding IDs (0 to disable)")
	.option("--default-editor <editor>", "default editor command")
	.option("--web-port <number>", "default web UI port (default: 6420)")
	.option("--auto-open-browser <boolean>", "auto-open browser for web UI (default: true)")
	.option("--backlog-dir <path>", "backlog folder for init: backlog, .backlog, or a custom project-relative path")
	.option("--config-location <location>", "config location for init: folder or root")
	.option(
		"--task-prefix <prefix>",
		"custom task prefix, letters only (default: task); draft, doc, and decision are reserved",
	)
	.option("--no-git", "initialize without Git integration")
	.option("--defaults", "use default values for all prompts")
	.action(
		async (
			projectName: string | undefined,
			options: {
				checkBranches?: string;
				includeRemote?: string;
				branchDays?: string;
				bypassGitHooks?: string;
				zeroPaddedIds?: string;
				defaultEditor?: string;
				webPort?: string;
				autoOpenBrowser?: string;
				backlogDir?: string;
				configLocation?: string;
				taskPrefix?: string;
				git?: boolean;
				defaults?: boolean;
			},
		) => {
			try {
				// init targets the same directory every other command resolves (--cwd/BACKLOG_CWD, else process.cwd()).
				const cwd = await requireRuntimeCwd();
				const isRepo = await isGitRepository(cwd);
				let filesystemOnly = options.git === false;

				if (!isRepo && !filesystemOnly) {
					if (!hasInteractiveTTY) {
						abortInitialization(
							"No Git repository found and no interactive terminal is available. Run `git init` first, pass --no-git, or rerun in an interactive terminal to choose.",
						);
						return;
					}
					const repositoryMode = await clack.select({
						message: "No git repository found. How should Backlog.md initialize this project?",
						initialValue: "git",
						options: [
							{
								label: "Initialize a Git repository",
								value: "git",
								hint: "Use the standard Git-backed workflow",
							},
							{
								label: "Continue without Git",
								value: "filesystem",
								hint: "Use local Markdown files only",
							},
						],
					});
					if (clack.isCancel(repositoryMode)) {
						abortInitialization();
						return;
					}

					if (repositoryMode === "git") {
						await initializeGitRepository(cwd);
					} else {
						filesystemOnly = true;
					}
				}

				const core = new Core(cwd);

				// Check if project is already initialized and load existing config
				const existingConfig = await core.filesystem.loadConfig();
				const isReInitialization = !!existingConfig;

				if (isReInitialization) {
					console.log(
						"Existing backlog project detected. Current configuration will be preserved where not specified.",
					);
					if (options.backlogDir) {
						console.error(
							"The backlog directory is fixed after initialization. Re-run init without --backlog-dir for this project.",
						);
						process.exit(1);
					}
					if (options.configLocation) {
						console.error(
							"The config location is fixed after initialization. Re-run init without --config-location for this project.",
						);
						process.exit(1);
					}
				}

				// Helper function to parse boolean strings
				const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
					if (value === undefined) return defaultValue;
					return value.toLowerCase() === "true" || value === "1";
				};

				// Helper function to parse number strings
				const parseNumber = (value: string | undefined, defaultValue: number): number => {
					if (value === undefined) return defaultValue;
					const parsed = Number.parseInt(value, 10);
					return Number.isNaN(parsed) ? defaultValue : parsed;
				};
				function abortInitialization(message = "Aborting initialization.") {
					clack.cancel(message);
					process.exitCode = 1;
				}

				// Non-interactive mode when any flag is provided or --defaults is used
				const isNonInteractive = !!(
					options.defaults ||
					options.checkBranches ||
					options.includeRemote ||
					options.branchDays ||
					options.bypassGitHooks ||
					options.zeroPaddedIds ||
					options.defaultEditor !== undefined ||
					options.webPort ||
					options.autoOpenBrowser ||
					options.backlogDir ||
					options.configLocation ||
					options.taskPrefix ||
					options.git === false
				);

				// Get project name
				let name = projectName;
				if (!name) {
					if (!hasInteractiveTTY) {
						abortInitialization(
							'Project name is required when no interactive terminal is available. Supply it with `backlog init "My Project" --defaults`.',
						);
						return;
					}
					const defaultName = existingConfig?.projectName || "";
					const promptMessage = isReInitialization && defaultName ? `Project name (${defaultName}):` : "Project name:";
					const enteredName = await clack.text({
						message: promptMessage,
						defaultValue: isReInitialization && defaultName ? defaultName : undefined,
						validate: (value) => {
							if (!isReInitialization || !defaultName) {
								if (!String(value ?? "").trim()) {
									return "Project name is required.";
								}
							}
							return undefined;
						},
					});
					if (clack.isCancel(enteredName)) {
						abortInitialization();
						return;
					}
					name = String(enteredName ?? "").trim();
					// Use existing name if nothing entered during re-init
					if (!name && isReInitialization && defaultName) {
						name = defaultName;
					}
					if (!name) {
						abortInitialization();
						return;
					}
				}

				if (!isNonInteractive && !hasInteractiveTTY) {
					abortInitialization(
						"Initialization needs an interactive terminal for setup choices. Pass --defaults to use default settings.",
					);
					return;
				}

				let backlogDirectory: string | undefined;
				let backlogDirectorySource: "backlog" | ".backlog" | "custom" | undefined;
				let configLocation: "folder" | "root" | undefined;
				if (!isReInitialization) {
					const backlogResolution = core.filesystem.resolveBacklogDirectoryInfo();
					const defaultBacklogDirectory = backlogResolution.backlogDir ?? DEFAULT_DIRECTORIES.BACKLOG;
					const defaultBacklogSource = backlogResolution.source ?? "backlog";
					const defaultConfigLocation = backlogResolution.configSource ?? "folder";
					const normalizedBacklogDirOption = options.backlogDir
						? normalizeProjectBacklogDirectory(options.backlogDir)
						: undefined;
					const normalizedConfigLocation = options.configLocation?.trim().toLowerCase();
					if (options.backlogDir && !normalizedBacklogDirOption) {
						console.error(
							"Invalid --backlog-dir value. Use 'backlog', '.backlog', or a project-relative path inside the project.",
						);
						process.exit(1);
					}
					if (
						normalizedConfigLocation &&
						normalizedConfigLocation !== "folder" &&
						normalizedConfigLocation !== "root"
					) {
						console.error("Invalid --config-location value. Use 'folder' or 'root'.");
						process.exit(1);
					}

					if (isNonInteractive) {
						if (normalizedBacklogDirOption) {
							backlogDirectory = normalizedBacklogDirOption;
							backlogDirectorySource =
								normalizedBacklogDirOption === DEFAULT_DIRECTORIES.BACKLOG ||
								normalizedBacklogDirOption === DEFAULT_DIRECTORIES.HIDDEN_BACKLOG
									? (normalizedBacklogDirOption as "backlog" | ".backlog")
									: "custom";
						} else {
							backlogDirectory = defaultBacklogDirectory;
							backlogDirectorySource = defaultBacklogSource;
						}
						configLocation =
							(normalizedConfigLocation as "folder" | "root" | undefined) ??
							(backlogDirectorySource === "custom" ? "root" : defaultConfigLocation);
						if (backlogDirectorySource === "custom" && configLocation !== "root") {
							console.error("Custom backlog directories require --config-location root.");
							process.exit(1);
						}
					} else {
						const locationPrompt = await clack.select({
							message: "Where should Backlog.md store project files?",
							initialValue: defaultBacklogSource,
							options: [
								{
									label: "backlog/ (default)",
									value: "backlog",
									hint: "Store tasks and config in backlog/",
								},
								{
									label: ".backlog/",
									value: ".backlog",
									hint: "Store tasks and config in .backlog/",
								},
								{
									label: "Custom project-relative path",
									value: "custom",
									hint: `Backlog.md will store project config in ${backlogResolution.rootConfigPath}`,
								},
							],
						});
						if (clack.isCancel(locationPrompt)) {
							abortInitialization();
							return;
						}

						backlogDirectorySource = locationPrompt as "backlog" | ".backlog" | "custom";
						if (backlogDirectorySource === "custom") {
							const customDirectory = await clack.text({
								message: "Project-relative backlog directory:",
								defaultValue:
									defaultBacklogSource === "custom" && defaultBacklogDirectory ? defaultBacklogDirectory : "",
								validate: (value) => {
									const normalized = normalizeProjectBacklogDirectory(String(value ?? ""));
									if (!normalized) {
										return "Enter a project-relative path inside the current project.";
									}
									return undefined;
								},
							});
							if (clack.isCancel(customDirectory)) {
								abortInitialization();
								return;
							}
							backlogDirectory = normalizeProjectBacklogDirectory(String(customDirectory ?? "")) ?? undefined;
							configLocation = "root";
						} else {
							backlogDirectory = backlogDirectorySource;
							const configPrompt = await clack.select({
								message: "Where should Backlog.md store project configuration?",
								initialValue: defaultConfigLocation,
								options: [
									{
										label: `${backlogDirectorySource}/config.yml`,
										value: "folder",
										hint: "Keep config inside the backlog folder",
									},
									{
										label: "backlog.config.yml in project root",
										value: "root",
										hint: "Keep config at project root and point to the backlog folder there",
									},
								],
							});
							if (clack.isCancel(configPrompt)) {
								abortInitialization();
								return;
							}
							configLocation = configPrompt as "folder" | "root";
						}
					}
				}

				// Get task prefix (first-time init only, preserved on re-init)
				let taskPrefix = options.taskPrefix;
				if (!taskPrefix && !isNonInteractive && !isReInitialization) {
					const enteredPrefix = await clack.text({
						message: "Task prefix (default: task):",
						// The prompt trims what it accepts below, so judge the trimmed value here too.
						validate: (value) => getTaskPrefixError(String(value ?? "").trim()),
					});
					if (clack.isCancel(enteredPrefix)) {
						abortInitialization();
						return;
					}
					taskPrefix = String(enteredPrefix ?? "").trim();
				}
				const taskPrefixError = getTaskPrefixError(taskPrefix ?? "");
				if (taskPrefixError) {
					console.error(taskPrefixError);
					process.exit(1);
				}

				const defaultAdvancedConfig = getDefaultAdvancedConfig(existingConfig);
				const applyAdvancedOptionOverrides = () => {
					const result: Partial<BacklogConfig> = { ...defaultAdvancedConfig };
					result.checkActiveBranches = parseBoolean(options.checkBranches, result.checkActiveBranches ?? true);
					if (result.checkActiveBranches) {
						result.remoteOperations = parseBoolean(options.includeRemote, result.remoteOperations ?? true);
						result.activeBranchDays = parseNumber(options.branchDays, result.activeBranchDays ?? 30);
					} else {
						result.remoteOperations = false;
					}
					result.bypassGitHooks = parseBoolean(options.bypassGitHooks, result.bypassGitHooks ?? false);
					const paddingValue = parseNumber(options.zeroPaddedIds, result.zeroPaddedIds ?? 0);
					result.zeroPaddedIds = paddingValue > 0 ? paddingValue : undefined;
					// Only a project that has no config yet takes its editor from the environment. An existing
					// project keeps its own choice, including no editor, unless --default-editor is passed.
					result.defaultEditor =
						options.defaultEditor ??
						(existingConfig ? existingConfig.defaultEditor : process.env.EDITOR || process.env.VISUAL || undefined);
					result.defaultPort = parseNumber(options.webPort, result.defaultPort ?? 6420);
					result.autoOpenBrowser = parseBoolean(options.autoOpenBrowser, result.autoOpenBrowser ?? true);
					return result;
				};

				let advancedConfig: Partial<BacklogConfig> = { ...defaultAdvancedConfig };
				let advancedConfigured = false;
				let installShellCompletionsSelection = false;
				let completionInstallResult: CompletionInstallResult | null = null;
				let completionInstallError: string | null = null;

				if (isNonInteractive) {
					advancedConfig = applyAdvancedOptionOverrides();
				} else {
					const advancedPrompt = await clack.confirm({
						message: "Configure advanced settings now? (Runs the advanced backlog config wizard)",
						initialValue: false,
					});
					if (clack.isCancel(advancedPrompt)) {
						abortInitialization();
						return;
					}

					if (advancedPrompt) {
						const wizardResult = await runAdvancedConfigWizard({
							existingConfig,
							cancelMessage: "Aborting initialization.",
						});
						advancedConfig = { ...defaultAdvancedConfig, ...wizardResult.config };
						installShellCompletionsSelection = wizardResult.installShellCompletions;
						if (wizardResult.installShellCompletions) {
							try {
								completionInstallResult = await installCompletion();
							} catch (error) {
								completionInstallError = error instanceof Error ? error.message : String(error);
							}
						}
						advancedConfigured = true;
					}
				}
				if (filesystemOnly) {
					advancedConfig = {
						...advancedConfig,
						checkActiveBranches: false,
						remoteOperations: false,
						bypassGitHooks: false,
						autoCommit: false,
					};
				}
				// Call shared core init function
				const initResult = await initializeProject(core, {
					projectName: name,
					backlogDirectory,
					backlogDirectorySource,
					configLocation,
					advancedConfig: {
						checkActiveBranches: advancedConfig.checkActiveBranches,
						remoteOperations: advancedConfig.remoteOperations,
						activeBranchDays: advancedConfig.activeBranchDays,
						bypassGitHooks: advancedConfig.bypassGitHooks,
						autoCommit: advancedConfig.autoCommit,
						zeroPaddedIds: advancedConfig.zeroPaddedIds,
						defaultEditor: advancedConfig.defaultEditor,
						definitionOfDone: advancedConfig.definitionOfDone,
						defaultPort: advancedConfig.defaultPort,
						autoOpenBrowser: advancedConfig.autoOpenBrowser,
						taskPrefix: taskPrefix || undefined,
					},
					existingConfig,
					filesystemOnly,
				});

				const config = initResult.config;
				const gitIntegrationDisabled = Boolean(config.filesystemOnly);

				// Show configuration summary
				const supportsColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
				const colorize = (code: string, value: string): string =>
					supportsColor ? `\u001B[${code}m${value}\u001B[0m` : value;
				const label = (value: string): string => colorize("1;36", value);
				const good = (value: string): string => colorize("32", value);
				const bad = (value: string): string => colorize("31", value);
				const muted = (value: string): string => colorize("2", value);
				const boolValue = (value: boolean): string => (value ? good("true") : bad("false"));
				const formatCompletionInstructions = (instructions: string): string =>
					instructions
						.split("\n")
						.map((line) => {
							const trimmed = line.trim();
							if (!trimmed) {
								return line;
							}
							if (/^(path=|autoload|source )/.test(trimmed)) {
								return colorize("1;32", line);
							}
							if (
								/^(To enable completions, ensure the directory is in your fpath\.|Add this to your ~\/\.zshrc:|Then restart your shell or run:)$/.test(
									trimmed,
								)
							) {
								return colorize("36", line);
							}
							return line;
						})
						.join("\n");
				const summaryLines: string[] = [`${label("Project Name:")} ${colorize("1", config.projectName)}`];
				summaryLines.push(`${label("Backlog directory:")} ${backlogDirectory ?? core.filesystem.backlogDirName}`);
				summaryLines.push(
					`${label("Config location:")} ${configLocation === "root" ? DEFAULT_FILES.ROOT_CONFIG : "folder config.yml"}`,
				);
				summaryLines.push(
					`${label("Git integration:")} ${gitIntegrationDisabled ? muted("disabled (filesystem-only)") : good("enabled")}`,
				);
				summaryLines.push(
					`${label("Agent instructions:")} ${good(initResult.agentInstructionResults.map((entry) => entry.fileName).join(", "))}`,
				);
				let completionSummary: string;
				if (completionInstallResult) {
					completionSummary = `${good("installed")} to ${completionInstallResult.installPath}`;
				} else if (installShellCompletionsSelection) {
					completionSummary = `${bad("installation failed")} (${muted("see warning below")})`;
				} else if (advancedConfigured) {
					completionSummary = muted("skipped");
				} else {
					completionSummary = muted("not configured");
				}
				summaryLines.push(`${label("Shell completions:")} ${completionSummary}`);
				if (advancedConfigured || gitIntegrationDisabled) {
					summaryLines.push(label("Advanced settings:"));
					summaryLines.push(`  ${label("Check active branches:")} ${boolValue(Boolean(config.checkActiveBranches))}`);
					summaryLines.push(`  ${label("Remote operations:")} ${boolValue(Boolean(config.remoteOperations))}`);
					summaryLines.push(`  ${label("Active branch days:")} ${String(config.activeBranchDays)}`);
					summaryLines.push(`  ${label("Bypass git hooks:")} ${boolValue(Boolean(config.bypassGitHooks))}`);
					summaryLines.push(`  ${label("Auto commit:")} ${boolValue(Boolean(config.autoCommit))}`);
					summaryLines.push(
						`  ${label("Zero-padded IDs:")} ${
							config.zeroPaddedIds ? `${String(config.zeroPaddedIds)} digits` : muted("disabled")
						}`,
					);
					summaryLines.push(`  ${label("Web UI port:")} ${String(config.defaultPort)}`);
					summaryLines.push(`  ${label("Auto open browser:")} ${boolValue(Boolean(config.autoOpenBrowser))}`);
					if (config.defaultEditor) {
						summaryLines.push(`  ${label("Default editor:")} ${config.defaultEditor}`);
					}
					summaryLines.push(
						`  ${label("Definition of Done defaults:")} ${
							(config.definitionOfDone ?? []).length > 0 ? config.definitionOfDone?.join(" | ") : muted("none")
						}`,
					);
				} else {
					summaryLines.push(`${label("Advanced settings:")} ${muted("unchanged (run `backlog config` to customize)")}`);
				}
				clack.note(summaryLines.join("\n"), "Initialization Summary");

				if (completionInstallResult) {
					const instructions = completionInstallResult.instructions.trim();
					clack.note(
						[
							`${label("Path:")} ${colorize("1", completionInstallResult.installPath)}`,
							formatCompletionInstructions(instructions),
						].join("\n\n"),
						`Shell completions installed (${completionInstallResult.shell})`,
					);
				} else if (completionInstallError) {
					const indentedError = completionInstallError
						.split("\n")
						.map((line) => `  ${line}`)
						.join("\n");
					console.warn(
						`⚠️  Shell completion installation failed:\n${indentedError}\n  Run \`backlog completion install\` later to retry.\n`,
					);
				}

				// Log init result
				if (initResult.isReInitialization) {
					clack.outro(`Updated backlog project configuration: ${name}`);
				} else {
					clack.outro(`Initialized backlog project: ${name}`);
				}

				if (initResult.agentFilesSummary) {
					clack.log.info(initResult.agentFilesSummary);
				}

				// Final warning if remote operations were enabled but no git remotes are configured
				try {
					if (config.remoteOperations) {
						// Ensure git ops are ready (config not strictly required for this check)
						const hasRemotes = await core.gitOps.hasAnyRemote();
						if (!hasRemotes) {
							console.warn(
								[
									"Warning: remoteOperations is enabled but no git remotes are configured.",
									"Remote features will be skipped until a remote is added (e.g., 'git remote add origin <url>')",
									"or disable remoteOperations via 'backlog config set remoteOperations false'.",
								].join(" "),
							);
						}
					}
				} catch {
					// Ignore failures in final advisory warning
				}
			} catch (err) {
				reportCommandFailure("Failed to initialize project", err);
			}
		},
	);

const taskCmd = program.command("task").aliases(["tasks"]);

/** `--json` and `--plain` may be given to the parent `task` command as well as to its subcommand. */
function taskReadOptions(options: ReadOutputOptions): ReadOutputOptions {
	const taskOptions = taskCmd.opts<ReadOutputOptions>();
	return {
		json: Boolean(options.json || taskOptions.json),
		plain: Boolean(options.plain || taskOptions.plain),
	};
}

function getTaskReadOutputMode(options: ReadOutputOptions): ReadOutputMode | null {
	return getReadOutputMode(taskReadOptions(options));
}

taskCmd.hook("preSubcommand", (command, subcommand) => {
	if (command.opts().json && !["list", "view"].includes(subcommand.name())) {
		// Reported by the subcommand, like any other option it does not accept.
		subcommand.error("error: unknown option '--json'", { code: "commander.unknownOption", exitCode: 1 });
	}
});

addHelpSchema(taskCmd.command("create [title]"), {
	required: [{ name: "title", type: "String", description: "Task title; prompted when omitted in interactive mode" }],
	optional: [
		{ name: "description", type: "Markdown", description: "Task outcome and context" },
		{
			name: "status",
			type: () => statusType({ includeDraft: true }),
			description: "Project task status; case-insensitive",
		},
		{
			name: "assignee",
			type: "Comma-separated strings",
			description:
				'Assign one or more @names; repeat -a or use @name1,@name2; omitting it applies the configured defaultAssignee, while -a "" leaves the task unassigned',
		},
		{
			name: "labels",
			type: "Comma-separated strings",
			description: "Task labels; repeat -l or use label1,label2",
		},
		{ name: "priority", type: priorityType, description: "Task priority" },
		{ name: "type", type: taskType, description: "Task type; case-insensitive" },
		{ name: "due-date", type: "date", description: "Optional due date (YYYY-MM-DD)" },
		{
			name: "acceptanceCriteria",
			type: "Single-line text",
			description: "No line breaks; repeat --ac for multiple criteria",
		},
		{ name: "ordinal", type: "Integer", description: "Non-negative manual ordering value" },
		{ name: "parent", type: "Task ID", description: "Existing parent task for subtasks; not a milestone ID" },
		{
			name: "plan",
			type: "Markdown",
			description:
				"Only for already-started work created directly in a configured active status (for example, In Progress)",
		},
		{ name: "notes", type: "Markdown", description: "Same restriction as plan" },
		{
			name: "final-summary",
			type: "Markdown",
			description: "Only for finished, verified work created directly in a configured terminal status",
		},
		{
			name: "decision",
			type: "Comma-separated decision IDs",
			description: "Link governing decisions (for example decision-1); repeatable",
		},
	],
	writes: "Creates a task or draft markdown file through Backlog.md",
	output: "Created task details; use --plain for text output",
	examples: [
		'backlog task create "Add OAuth" --ac "Login succeeds"',
		`backlog task create "Fix session expiry" --type ${TASK_TYPE_EXAMPLE}`,
		'backlog task create -p {{TASK_ID:1}} "Add tests"',
	],
})
	.option("-d, --description <text>", "task description")
	.option("--desc <text>", "alias for --description")
	.option(
		"-a, --assignee <assignees>",
		'assign task to one or more @names (comma-separated or repeatable); pass "" to leave it unassigned',
		createMultiValueAccumulator(),
	)
	.option("-s, --status <status>")
	.option("-l, --labels <labels>", "add task labels (comma-separated or repeatable)", createMultiValueAccumulator())
	.option("--priority <priority>", "set task priority (configured priorities)")
	.option("--type <type>", "set task type (configured task types)")
	.option("--due-date <date>", "set due date (YYYY-MM-DD)")
	.option("--plain", "use plain text output after creating")
	.option(
		"--ac <criteria>",
		"add single-line acceptance criteria (can be used multiple times; no line breaks)",
		createMultiValueAccumulator(),
	)
	.option(
		"--acceptance-criteria <criteria>",
		"add single-line acceptance criteria (can be used multiple times; no line breaks)",
		createMultiValueAccumulator(),
	)
	.option("--dod <item>", "add Definition of Done item (can be used multiple times)", createMultiValueAccumulator())
	.option("--no-dod-defaults", "disable Definition of Done defaults")
	.option(
		"--plan <text>",
		"add a plan only for already-started work created directly in an active status (for example, In Progress)",
	)
	.option("--notes <text>", "add implementation notes")
	.option("--final-summary <text>", "add final summary")
	.option("--ordinal <number>", "set task ordinal for custom ordering")
	.option("-m, --milestone <milestone>", "assign task to milestone by ID or title")
	.option("--draft")
	.option("-p, --parent <taskId>", "specify existing parent task ID, not a milestone ID")
	.option(
		"--depends-on <taskIds>",
		"specify task dependencies (comma-separated or use multiple times)",
		(value, previous) => {
			const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
			return [...soFar, value];
		},
	)
	.option("--dep <taskIds>", "specify task dependencies (shortcut for --depends-on)", (value, previous) => {
		const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
		return [...soFar, value];
	})
	.option("--ref <reference>", "add reference URL or file path (can be used multiple times)", (value, previous) => {
		const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
		return [...soFar, value];
	})
	.option(
		"--modified-file <path>",
		"add modified file path from project root (can be used multiple times)",
		(value, previous) => {
			const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
			return [...soFar, value];
		},
	)
	.option(
		"--doc <documentation>",
		"add documentation URL or file path (can be used multiple times)",
		(value, previous) => {
			const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
			return [...soFar, value];
		},
	)
	.option(
		"--decision <decisions>",
		"link governing decision IDs (comma-separated or repeatable)",
		createMultiValueAccumulator(),
	)
	.action(async (title: string | undefined, options) => {
		const shouldUseWizard = hasInteractiveTTY && title === undefined && !hasCreateFieldFlags(options);
		if (!shouldUseWizard && (title === undefined || title.trim().length === 0)) {
			printMissingRequiredArgument("title");
			return;
		}

		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await core.ensureConfigLoaded();

		if (shouldUseWizard) {
			const statuses = await getValidStatuses(core);
			const config = await core.filesystem.loadConfig();
			const wizardInput = await runTaskCreateWizard({
				statuses,
				priorities: config?.priorities,
				types: config?.types,
			});
			if (!wizardInput) {
				clack.cancel("Task create cancelled.");
				return;
			}
			try {
				const { task, filePath } = await core.createTaskFromInput(wizardInput);
				console.log(`Created task ${task.id}`);
				if (filePath) {
					console.log(`File: ${filePath}`);
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
			return;
		}

		const createAsDraft = Boolean(options.draft);
		const usePlainOutput = isPlainRequested(options);
		let ordinalValue: number | undefined;

		if (options.ordinal !== undefined) {
			const parsed = Number(options.ordinal);
			if (!Number.isFinite(parsed) || parsed < 0) {
				console.error(`Invalid ordinal: ${options.ordinal}. Must be a non-negative number.`);
				process.exitCode = 1;
				return;
			}
			ordinalValue = parsed;
		}

		const listFlagError = validateTaskListFlags(options, { supportsClearFlags: false });
		if (listFlagError) {
			console.error(listFlagError);
			process.exitCode = 1;
			return;
		}

		const dependencies = parseDelimitedStringList([...toStringArray(options.dependsOn), ...toStringArray(options.dep)]);

		try {
			const criteria = processAcceptanceCriteriaOptions(options);
			const milestone =
				typeof options.milestone === "string" ? await resolveCliMilestoneInput(core, options.milestone) : undefined;
			const { task, filePath } = await core.createTaskFromInput({
				title: title ?? "",
				description: options.description || options.desc ? String(options.description || options.desc) : undefined,
				status: createAsDraft ? "Draft" : options.status ? String(options.status) : undefined,
				dueDate: typeof options.dueDate === "string" ? options.dueDate : undefined,
				assignee: parseClearableStringList(options.assignee),
				labels: parseDelimitedStringList(options.labels),
				dependencies,
				references: parseDelimitedStringList(options.ref),
				documentation: parseDelimitedStringList(options.doc),
				decisions: parseDelimitedStringList(options.decision),
				modifiedFiles: parseDelimitedStringList(options.modifiedFile),
				parentTaskId: options.parent ? String(options.parent) : undefined,
				priority: options.priority ? String(options.priority) : undefined,
				type: options.type !== undefined ? String(options.type) : undefined,
				...(ordinalValue !== undefined ? { ordinal: ordinalValue } : {}),
				milestone,
				implementationPlan: options.plan ? String(options.plan) : undefined,
				implementationNotes: options.notes ? String(options.notes) : undefined,
				finalSummary: options.finalSummary ? String(options.finalSummary) : undefined,
				acceptanceCriteria: criteria.map((text) => ({ text, checked: false })),
				definitionOfDoneAdd: toStringArray(options.dod),
				disableDefinitionOfDoneDefaults: options.dodDefaults === false,
			});

			if (usePlainOutput) {
				console.log(formatTaskPlainText(await loadTaskDetail(core, task), { filePathOverride: filePath }));
				return;
			}

			if (createAsDraft) {
				console.log(`Created draft ${task.id}`);
				console.log(`File: ${filePath}`);
				return;
			}

			console.log(`Created task ${task.id}`);
			console.log(`File: ${filePath}`);
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

const searchCommand = addHelpSchema(program.command("search [query]"), {
	reads: "Tasks, documents, and decisions from the configured backlog directory",
	required: [],
	optional: [
		{ name: "query", type: "String", description: "Fuzzy search text" },
		{
			name: "type",
			type: choiceType(["task", "document", "decision"], { multiple: true }),
			description: "Result types",
		},
		{
			name: "task-type",
			type: () => taskType({ multiple: true }),
			description: "Filter task results by one or more configured task types; repeat or comma-separate values",
		},
		{
			name: "status",
			type: () => statusType({ multiple: true }),
			description: "Filter task results by one or more statuses; repeat or comma-separate values; case-insensitive",
		},
		{
			name: "exclude-status",
			type: statusType,
			description: "Exclude task results with one or more statuses; repeat or comma-separate values",
		},
		{ name: "priority", type: priorityType, description: "Filter task results by priority" },
		{
			name: "modified-file",
			type: "Project-root-relative path",
			description: "Filter by modified file path substring",
		},
		{ name: "limit", type: "Integer", description: "Maximum number of results" },
		...LIST_WINDOW_HELP_FIELDS,
		{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
		{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
	],
	output: `Interactive search UI, plain text with --plain, or versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}; JSON adds total and nextSkip`,
	examples: [
		'backlog search "auth" --plain',
		'backlog search "auth" --json',
		'backlog search "api" --type task --status "<active status>"',
		`backlog search "crash" --task-type ${TASK_TYPE_EXAMPLE} --plain`,
		'backlog search "auth" --max-count 20 --skip 20 --plain',
	],
})
	.description("search tasks, documents, and decisions using the shared index")
	.option("--type <type>", "limit results to type (task, document, decision)", createMultiValueAccumulator())
	.option(
		"--task-type <type>",
		"filter task results by configured task type (repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option(
		"--status <status>",
		"filter task results by status (repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option(
		"--exclude-status <status>",
		"exclude task results by status (repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option("--priority <priority>", "filter task results by priority (configured priorities)")
	.option(
		"--modified-file <path>",
		"filter task results by modified file path substring",
		createMultiValueAccumulator(),
	)
	.option("--limit <number>", "limit total results returned");
addListWindowOptions(searchCommand)
	.option("--plain", "print plain text output instead of interactive UI")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (query: string | undefined, options) => {
		const listOutput = resolveListOutput(options, searchCommand);
		if (!listOutput) return;
		const initialContext = await findBacklogContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await runSuperprojectSearch(initialContext.root, query, options, listOutput);
			return;
		}
		const { outputMode, listWindow } = listOutput;
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const hasDuplicateIds = await printDuplicateIntegrityWarning(core);
		const searchService = await core.getSearchService();
		const contentStore = await core.getContentStore();
		const cleanup = () => {
			searchService.dispose();
			contentStore.dispose();
		};
		if (hasDuplicateIds && outputMode === "json") {
			cleanup();
			return;
		}

		const modifiedFileFilters = parseDelimitedStringList(options.modifiedFile);
		const rawTaskTypes = parseDelimitedStringList(options.taskType) ?? [];
		const rawTypes = options.type ? (Array.isArray(options.type) ? options.type : [options.type]) : undefined;
		const allowedTypes: SearchResultType[] = ["task", "document", "decision"];
		const types = rawTypes
			? rawTypes
					.map((value: string) => value.toLowerCase())
					.filter((value: string): value is SearchResultType => {
						if (!allowedTypes.includes(value as SearchResultType)) {
							console.warn(`Ignoring unsupported type '${value}'. Supported: task, document, decision`);
							return false;
						}
						return true;
					})
			: modifiedFileFilters?.length || rawTaskTypes.length > 0
				? ["task"]
				: allowedTypes;
		if (rawTaskTypes.length > 0 && rawTypes && !types.includes("task")) {
			console.error("--task-type filters task results. Include --type task or omit --type.");
			cleanup();
			process.exitCode = 1;
			return;
		}

		const filters: {
			status?: string | string[];
			excludeStatus?: string[];
			type?: string[];
			priority?: SearchPriorityFilter;
			modifiedFiles?: string[];
		} = {};
		if (options.status) {
			filters.status = parseDelimitedStringList(options.status) ?? options.status;
		}
		const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
		if (excludeStatuses.length > 0) {
			const canonicalExcludeStatuses = await normalizeCliStatusList(core, excludeStatuses, "exclude-status");
			if (!canonicalExcludeStatuses) {
				cleanup();
				return;
			}
			filters.excludeStatus = canonicalExcludeStatuses;
		}
		if (rawTaskTypes.length > 0) {
			const canonicalTaskTypes = await normalizeCliTaskTypes(core, rawTaskTypes, "task-type");
			if (!canonicalTaskTypes) {
				cleanup();
				return;
			}
			filters.type = canonicalTaskTypes;
		}
		if (options.priority) {
			const priority = await normalizeCliPriority(core, String(options.priority));
			if (!priority) {
				cleanup();
				return;
			}
			filters.priority = priority;
		}
		if (modifiedFileFilters?.length) {
			filters.modifiedFiles = modifiedFileFilters;
		}

		let limit: number | undefined;
		if (options.limit !== undefined) {
			const parsed = parsePositiveIntegerOption(options.limit, "--limit", "backlog search --help");
			if (parsed === null) {
				cleanup();
				return;
			}
			limit = parsed;
		}

		const searchResults = searchService.search({
			query: query ?? "",
			limit,
			types,
			filters,
		});

		if (outputMode !== "interactive") {
			const printed = searchResultsInPrintedOrder(searchResults, outputMode);
			if (outputMode === "plain") {
				printListWindow(printed, listWindow, printSearchResults);
				cleanup();
				return;
			}
			const page = selectListWindow(printed, listWindow);
			printJson(searchJson(await projectSearchTaskRows(core, page.items), cwd, core.filesystem.docsDir, page));
			cleanup();
			return;
		}

		const taskResults = searchResults.filter(isTaskSearchResult);
		const searchResultTasks = taskResults.map((result) => result.task);

		const allTasks = (await core.queryTasks()).filter(
			(task) => task.id && task.id.trim() !== "" && hasAnyPrefix(task.id),
		);

		// If no tasks exist at all, show plain text results
		if (allTasks.length === 0) {
			printSearchResults(searchResultsInPrintedOrder(searchResults, "plain"));
			cleanup();
			return;
		}

		// Only filters the interactive view cannot edit may narrow the set it loads. Modified-file
		// filters have no in-view control, so the view would never be able to widen past them.
		// Project does have one, and it is applied below as a view filter, so prefiltering here
		// would leave clearing it in the picker unable to reveal anything it had excluded.
		const requiresPrefilteredTaskSet = Boolean(modifiedFileFilters?.length);
		const interactiveTasks = requiresPrefilteredTaskSet ? searchResultTasks : allTasks;
		if (interactiveTasks.length === 0) {
			printSearchResults(searchResultsInPrintedOrder(searchResults, "plain"));
			cleanup();
			return;
		}

		// Use the first search result as the selected task, or first available task if no results
		const firstTask = searchResultTasks[0] || interactiveTasks[0];
		const priorityFilter = filters.priority ? filters.priority : undefined;
		const statusFilter = filters.status;
		const { runUnifiedView } = await import("./ui/unified-view.ts");

		await runUnifiedView({
			core,
			initialView: "task-list",
			selectedTask: firstTask,
			tasks: interactiveTasks,
			filter: {
				title: query ? `Search: ${query}` : "Search",
				filterDescription: buildSearchFilterDescription({
					status: statusFilter,
					excludeStatus: filters.excludeStatus,
					type: filters.type,
					priority: priorityFilter,
					query: query ?? "",
					modifiedFiles: modifiedFileFilters ?? [],
				}),
				status: statusFilter,
				excludeStatus: filters.excludeStatus,
				type: filters.type,
				priority: priorityFilter,
				searchQuery: query ?? "", // Pre-populate search with the query
			},
		});
		cleanup();
	});

/**
 * Gives task results the same readiness verdict `task list --json` publishes, derived in one pass
 * over the corpus for the results being printed. The projected rows are consumed in result order
 * rather than looked up by ID, so two files claiming one ID keep the verdict derived for their own
 * record instead of inheriting the other claimant's. Results that hold no task read no corpus:
 * there is nothing for a verdict to describe. Callers pass local results only.
 */
async function projectSearchTaskRows(core: Core, results: SearchResult[]): Promise<SearchResultInput[]> {
	const searchedTasks = results.flatMap((result) => (isTaskSearchResult(result) ? [result.task] : []));
	const projectedTaskRows = (searchedTasks.length > 0 ? await loadTaskListItems(core, searchedTasks) : [])[
		Symbol.iterator
	]();
	const projectedResults: SearchResultInput[] = [];
	for (const result of results) {
		if (!isTaskSearchResult(result)) {
			projectedResults.push(result);
			continue;
		}
		const projected = projectedTaskRows.next();
		// One row per task result, in order, so this never runs out.
		if (projected.done) break;
		projectedResults.push({ ...result, task: projected.value });
	}
	return projectedResults;
}

function buildSearchFilterDescription(filters: {
	status?: string | string[];
	excludeStatus?: string[];
	type?: string[];
	priority?: SearchPriorityFilter;
	query?: string;
	modifiedFiles?: string[];
}): string {
	const parts: string[] = [];
	if (filters.query) {
		parts.push(`Query: ${filters.query}`);
	}
	if (filters.status) {
		const statusText = Array.isArray(filters.status) ? filters.status.join(", ") : filters.status;
		parts.push(`Status: ${statusText}`);
	}
	if (filters.excludeStatus?.length) {
		parts.push(`Exclude status: ${filters.excludeStatus.join(", ")}`);
	}
	if (filters.type?.length) {
		parts.push(`Type: ${filters.type.join(", ")}`);
	}
	if (filters.priority) {
		parts.push(`Priority: ${filters.priority}`);
	}
	if (filters.modifiedFiles?.length) {
		parts.push(`Modified files: ${filters.modifiedFiles.join(", ")}`);
	}
	return parts.join(" • ");
}

/** Plain search output groups results by type, in this order and under these headings. */
const SEARCH_RESULT_TYPES = ["task", "document", "decision"] as const;
const SEARCH_RESULT_HEADINGS: Record<SearchResultType, string> = {
	task: "Tasks:",
	document: "Documents:",
	decision: "Decisions:",
};

/**
 * Search results as the output lists them: tasks from other branches are left out, plain text groups
 * the results by type, and JSON keeps relevance order.
 */
function searchResultsInPrintedOrder(results: SearchResult[], outputMode: "plain" | "json"): SearchResult[] {
	const printable = results.filter((result) => !isTaskSearchResult(result) || isWorkingCopyTask(result.task));
	if (outputMode === "json") return printable;
	return SEARCH_RESULT_TYPES.flatMap((type) => printable.filter((result) => result.type === type));
}

function formatSearchResultRow(result: SearchResult): string {
	const scoreText = formatScore(result.score);
	if (result.type === "task") {
		const { task } = result;
		const statusText = task.status ? ` (${task.status})` : "";
		const priorityText = task.priority ? ` [${task.priority.toUpperCase()}]` : "";
		return `  ${task.id} - ${task.title}${statusText}${priorityText}${scoreText}`;
	}
	if (result.type === "document") return `  ${documentListRow(result.document)}${scoreText}`;
	return `  ${result.decision.id} - ${result.decision.title}${scoreText}`;
}

/** Prints search results given in plain printed order, under one heading per result type. */
function printSearchResults(results: SearchResult[]): void {
	const sections = SEARCH_RESULT_TYPES.flatMap((type) => {
		const group = results.filter((result) => result.type === type);
		return group.length > 0 ? [[SEARCH_RESULT_HEADINGS[type], ...group.map(formatSearchResultRow)].join("\n")] : [];
	});
	console.log(sections.length > 0 ? sections.join("\n\n") : "No results found.");
}

function formatScore(score: number | null): string {
	if (score === null || score === undefined) {
		return "";
	}
	// Invert score so higher is better (Fuse.js uses 0=perfect match, 1=no match)
	const invertedScore = 1 - score;
	return ` [score ${invertedScore.toFixed(3)}]`;
}

function parseDocumentSearchLimit(value: unknown): number | undefined | null {
	if (value === undefined) {
		return undefined;
	}
	const rawValue = String(value).trim();
	const parsed = Number(rawValue);
	if (rawValue.length === 0 || !Number.isInteger(parsed) || parsed < 1 || parsed > DOCUMENT_SEARCH_LIMIT_MAX) {
		console.error(
			`Invalid limit: ${rawValue || "(empty)"}. Limit must be an integer between 1 and ${DOCUMENT_SEARCH_LIMIT_MAX}.`,
		);
		process.exitCode = 1;
		return null;
	}
	return parsed;
}

function documentListRow(document: DocType): string {
	return `${documentSelector(document)} - ${document.title}`;
}

function formatDocumentSearchTags(document: DocType): string {
	return document.tags && document.tags.length > 0 ? document.tags.join(", ") : "(none)";
}

function printDocumentSearchResults(results: DocumentSearchResult[], query: string, command = "backlog doc"): void {
	if (results.length === 0) {
		console.log(`No documents found for "${query}".`);
		return;
	}

	console.log("Documents:");
	for (const result of results) {
		const { document } = result;
		const scoreText = formatScore(result.score);
		const selector = documentSelector(document);
		const metadata =
			document.kind === "file"
				? ""
				: ` (path: ${document.path ?? "(unknown)"}, type: ${document.type}, tags: ${formatDocumentSearchTags(document)})`;
		console.log(`  ${documentListRow(document)}${metadata}${scoreText}`);
		const endOfOptions = selector.startsWith("-") ? "-- " : "";
		console.log(`    View: ${command} view ${endOfOptions}${quoteShellArgument(selector)}`);
	}
}

function isTaskSearchResult(result: SearchResult): result is TaskSearchResult {
	return result.type === "task";
}

function isDocumentSearchResult(result: SearchResult): result is DocumentSearchResult {
	return result.type === "document";
}

function isDecisionSearchResult(result: SearchResult): result is DecisionSearchResult {
	return result.type === "decision";
}

function printDecisionSearchResults(
	results: DecisionSearchResult[],
	query: string,
	command = "backlog decision",
): void {
	if (results.length === 0) {
		console.log(`No decisions found for "${query}".`);
		return;
	}

	console.log("Decisions:");
	for (const result of results) {
		const { decision } = result;
		const scoreText = formatScore(result.score);
		const statusText = decision.status ? ` (${decision.status})` : "";
		const replacementText = decision.supersededBy ? ` [superseded by ${decision.supersededBy}]` : "";
		console.log(`  ${decision.id} - ${decision.title}${statusText}${replacementText}${scoreText}`);
		console.log(`    View: ${command} view ${quoteShellArgument(decision.id)}`);
	}
}

/**
 * Prints the sections of a plain task list: each status under its heading, or the one section of
 * a flat priority list under its own heading with the status on every row.
 */
function formatTaskSections(tasks: Task[], sortField: string | undefined, statuses: string[]): string {
	const chunks: string[] = [];
	for (const section of sectionTasks(tasks, sortField, statuses)) {
		if (section.status === null) {
			chunks.push("Tasks (sorted by priority):\n");
			for (const task of section.tasks) {
				chunks.push(`${formatPlainTaskListRow(task, { includeStatus: true })}\n`);
			}
			continue;
		}
		chunks.push(`${section.status || "No Status"}:\n`);
		for (const task of section.tasks) {
			chunks.push(`${formatPlainTaskListRow(task)}\n`);
		}
		chunks.push("\n");
	}
	return chunks.join("");
}

async function runTaskList(options: OptionValues, emitOutput?: (text: string) => void) {
	// The read options merge in `--json` and `--plain` given to the parent `task` command.
	const mergedOptions = { ...options, ...taskReadOptions(options) };
	const listOutput = resolveListOutput(mergedOptions, taskListCommand);
	if (!listOutput) return;
	const initialContext = await findBacklogContext(await requireRuntimeCwd());
	if (initialContext?.kind === "workspace") {
		await runSuperprojectTaskList(initialContext.root, mergedOptions, listOutput);
		return;
	}
	const { outputMode, listWindow } = listOutput;
	const cwd = await requireProjectRoot();
	const core = new Core(cwd);
	const hasDuplicateIds = await printDuplicateIntegrityWarning(core);
	const cleanup = () => {
		core.disposeSearchService();
		core.disposeContentStore();
	};
	if (hasDuplicateIds && outputMode === "json") {
		cleanup();
		return;
	}
	if (options.assignee && options.unassigned) {
		console.error("--unassigned cannot be combined with --assignee.");
		process.exitCode = 1;
		cleanup();
		return;
	}
	const baseFilters: TaskListFilter = {};
	if (options.needsFeedback) baseFilters.needsFeedback = true;
	if (options.status) {
		baseFilters.status = parseDelimitedStringList(options.status) ?? options.status;
	}
	const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
	if (excludeStatuses.length > 0) {
		const canonicalExcludeStatuses = await normalizeCliStatusList(core, excludeStatuses, "exclude-status");
		if (!canonicalExcludeStatuses) {
			cleanup();
			return;
		}
		baseFilters.excludeStatus = canonicalExcludeStatuses;
	}
	if (options.assignee) {
		baseFilters.assignee = options.assignee;
	}
	if (options.unassigned) {
		baseFilters.unassigned = true;
	}
	if (options.milestone) {
		baseFilters.milestone = options.milestone;
	}
	if (options.priority) {
		const priority = await normalizeCliPriority(core, String(options.priority));
		if (!priority) {
			cleanup();
			return;
		}
		baseFilters.priority = priority;
	}
	const rawTaskTypes = parseDelimitedStringList(options.type) ?? [];
	if (rawTaskTypes.length > 0) {
		const canonicalTaskTypes = await normalizeCliTaskTypes(core, rawTaskTypes, "type");
		if (!canonicalTaskTypes) {
			cleanup();
			return;
		}
		baseFilters.type = canonicalTaskTypes;
	}

	const labelFilters = parseDelimitedStringList(options.labels) ?? [];
	if (labelFilters.length > 0) {
		// `--labels` is documented as requiring every listed label.
		baseFilters.labels = labelFilters;
		baseFilters.labelMatch = "all";
	}
	const searchQuery = typeof options.search === "string" ? options.search.trim() : "";
	let taskLimit: number | undefined;
	if (options.limit !== undefined) {
		const parsedLimit = parsePositiveIntegerOption(options.limit, "--limit", "backlog task list --help");
		if (parsedLimit === null) {
			cleanup();
			return;
		}
		taskLimit = parsedLimit;
	}

	// The raw argument reaches identity comparison untouched so bare numeric IDs resolve under any
	// configured prefix; the canonical form is only used for display.
	let parentId: string | undefined;
	let parentDisplayId: string | undefined;
	if (options.parent !== undefined) {
		parentId = String(options.parent).trim();
		if (parentId === "") {
			// A blank value must not silently degrade into "no parent filter" and list every task.
			console.error("Cannot use an empty value with --parent. Omit the flag to list every task.");
			process.exitCode = 1;
			cleanup();
			return;
		}
		baseFilters.parentTaskId = parentId;
		const config = await core.filesystem.loadConfig();
		parentDisplayId = canonicalTaskId(parentId, config?.prefixes?.task ?? "task");
	}

	if (options.sort) {
		const sortField = options.sort.toLowerCase();
		if (!TASK_SORT_FIELDS.includes(sortField)) {
			console.error(`Invalid sort field: ${options.sort}. Valid values are: ${TASK_SORT_FIELD_LIST}`);
			process.exitCode = 1;
			cleanup();
			return;
		}
	}

	if (outputMode !== "interactive") {
		// Resolve the parent before reading children so an ambiguous ID never emits task data.
		let resolvedParentId: string | undefined;
		if (parentId) {
			try {
				resolvedParentId = await resolveParentFilterId(core, parentId, parentDisplayId ?? parentId);
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
				cleanup();
				return;
			}
			baseFilters.parentTaskId = resolvedParentId;
		}

		const tasks = await core.queryTasks({
			query: searchQuery || undefined,
			filters: Object.keys(baseFilters).length > 0 ? baseFilters : undefined,
			includeCrossBranch: false,
		});
		const config = await core.filesystem.loadConfig();

		// Ordering, the parent narrowing and the limit are the same whatever the rows carry, so the
		// readiness projection below travels through them instead of being derived twice.
		const parentFilter = resolvedParentId;
		// The sort was validated above, before any task was read. Without one, sortTasks uses the
		// default order of every task list.
		const narrowForDisplay = <T extends Task>(rows: T[]): T[] => {
			const sorted = sortTasks(rows, options.sort, config?.priorities);
			const narrowed = parentFilter
				? sorted.filter((task) => task.parentTaskId && taskIdsEqual(parentFilter, task.parentTaskId))
				: sorted;
			return taskLimit !== undefined ? narrowed.slice(0, taskLimit) : narrowed;
		};

		// Readiness needs the archived corpus, so only the reads that use it pay for one: --ready
		// filters on the verdict and --json publishes it. Both read it once, from the same pass, so
		// a row selected as ready can never be serialized from a second, later verdict. A read that
		// matched nothing describes nothing, so it reads no corpus at all.
		const derivesReadiness = Boolean(options.ready) || outputMode === "json";
		const readinessRows = derivesReadiness && tasks.length > 0 ? await loadTaskListItems(core, tasks) : [];
		const readyRows = options.ready ? readinessRows.filter((row) => row.isReady) : readinessRows;
		if (outputMode === "json") {
			const page = selectListWindow(narrowForDisplay(readyRows), listWindow);
			const formatted = formatJson(taskListJson(page.items, page));
			if (emitOutput) emitOutput(formatted);
			else process.stdout.write(formatted);
			cleanup();
			return;
		}
		const displayTasks = narrowForDisplay(options.ready ? readyRows : tasks);

		// The window is taken from the sorted list, as it is for JSON, so both formats select the same
		// tasks. Only the selected tasks are then split into the sections plain output prints.
		const statuses = config?.statuses || [];
		const page = selectListWindow(displayTasks, listWindow);
		let formatted = "";
		if (listWindow.count) {
			formatted = `${page.items.length}\n`;
		} else {
			if (page.items.length === 0 && page.total === 0) {
				formatted = resolvedParentId
					? `No child tasks found for parent task ${parentDisplayId}.\n`
					: "No tasks found.\n";
			} else if (page.items.length > 0) {
				formatted = formatTaskSections(page.items, options.sort, statuses);
			}
			const footer = formatListWindowFooter(page, listWindow);
			if (footer) formatted += `${footer}\n`;
		}
		if (emitOutput) emitOutput(formatted);
		else process.stdout.write(formatted);
		cleanup();
		return;
	}

	let filterDescription = "";
	let title = "Tasks";
	const activeFilters: string[] = [];
	if (options.status) activeFilters.push(`Status: ${options.status}`);
	if (baseFilters.excludeStatus) {
		const excluded = Array.isArray(baseFilters.excludeStatus) ? baseFilters.excludeStatus : [baseFilters.excludeStatus];
		activeFilters.push(`Exclude status: ${excluded.join(", ")}`);
	}
	if (options.assignee) activeFilters.push(`Assignee: ${options.assignee}`);
	if (options.unassigned) activeFilters.push("Unassigned");
	if (options.ready) activeFilters.push("Ready");
	if (options.needsFeedback) activeFilters.push("Needs feedback");
	if (parentId) {
		activeFilters.push(`Parent: ${parentDisplayId}`);
	}
	if (options.milestone) activeFilters.push(`Milestone: ${options.milestone}`);
	if (baseFilters.priority) activeFilters.push(`Priority: ${baseFilters.priority}`);
	if (baseFilters.type) {
		const taskTypes = Array.isArray(baseFilters.type) ? baseFilters.type : [baseFilters.type];
		activeFilters.push(`Type: ${taskTypes.join(", ")}`);
	}
	if (labelFilters.length > 0) activeFilters.push(`Labels: ${labelFilters.join(", ")}`);
	if (searchQuery) activeFilters.push(`Search: ${searchQuery}`);
	if (taskLimit !== undefined) activeFilters.push(`Limit: ${taskLimit}`);
	if (options.sort) activeFilters.push(`Sort: ${options.sort}`);

	if (activeFilters.length > 0) {
		filterDescription = activeFilters.join(", ");
		title = `Tasks (${activeFilters.join(" • ")})`;
	}
	const initialUnifiedFilter: {
		status?: string | string[];
		excludeStatus?: string[];
		assignee?: string;
		milestone?: string;
		type?: string[];
		priority?: string;
		sort?: string;
		labels?: string[];
		labelMatch?: "all";
		searchQuery?: string;
		title?: string;
		filterDescription?: string;
		parentTaskId?: string;
		limit?: number;
		ready?: boolean;
		needsFeedback?: boolean;
	} = {
		status: baseFilters.status,
		excludeStatus: Array.isArray(baseFilters.excludeStatus) ? baseFilters.excludeStatus : undefined,
		assignee: options.assignee,
		milestone: options.milestone,
		type: Array.isArray(baseFilters.type) ? baseFilters.type : baseFilters.type ? [baseFilters.type] : undefined,
		priority: baseFilters.priority,
		sort: options.sort,
		labels: labelFilters,
		labelMatch: labelFilters.length > 0 ? "all" : undefined,
		title,
		filterDescription,
		parentTaskId: parentId,
		limit: taskLimit,
		ready: options.ready,
		needsFeedback: options.needsFeedback,
	};
	if (searchQuery) {
		initialUnifiedFilter.searchQuery = searchQuery;
	}

	const { runUnifiedView } = await import("./ui/unified-view.ts");
	const interactiveLoaderFilters: TaskListFilter = {};
	if (options.assignee) {
		interactiveLoaderFilters.assignee = options.assignee;
	}
	if (options.unassigned) {
		interactiveLoaderFilters.unassigned = true;
	}
	if (parentId) {
		interactiveLoaderFilters.parentTaskId = parentId;
	}
	// Assignee and parent stay loader filters because the view has no control for them.
	// Project deliberately does not: it travels in initialUnifiedFilter instead, so the
	// picker can widen it again. Loading a project-narrowed set would make that a no-op.
	const prefiltersDisplayList = Object.keys(interactiveLoaderFilters).length > 0;
	await runUnifiedView({
		core,
		initialView: "task-list",
		tasksLoader: async (updateProgress) => {
			updateProgress("Loading configuration...");
			const config = await core.filesystem.loadConfig();

			updateProgress("Loading local tasks...");
			const tasks = await core.queryTasks({
				filters: Object.keys(interactiveLoaderFilters).length > 0 ? interactiveLoaderFilters : undefined,
				includeCrossBranch: false,
			});

			// Throws before anything is displayed when the parent is missing or ambiguous.
			const resolvedParentId = parentId
				? await resolveParentFilterId(core, parentId, parentDisplayId ?? parentId)
				: undefined;

			return {
				// The view orders these rows itself, from the sort in the filter below.
				tasks: resolvedParentId
					? tasks.filter((task) => task.parentTaskId && taskIdsEqual(resolvedParentId, task.parentTaskId))
					: tasks,
				statuses: config?.statuses || [],
				// The filters above narrow what is displayed. Dependency readiness must still see
				// every task, or a dependency assigned to someone else reads as unknown.
				readinessTasks: prefiltersDisplayList ? await core.queryTasks({ includeCrossBranch: false }) : undefined,
			};
		},
		filter: initialUnifiedFilter,
	});
	cleanup();
}

const taskListCommand = addHelpSchema(taskCmd.command("list"), {
	reads: "Local editable tasks from the configured backlog directory",
	required: [],
	optional: [
		{
			name: "status",
			type: () => statusType({ multiple: true }),
			description: "Filter tasks by one or more statuses; repeat or comma-separate values; case-insensitive",
		},
		{
			name: "exclude-status",
			type: statusType,
			description: "Exclude tasks with one or more statuses; repeat or comma-separate values",
		},
		{ name: "assignee", type: "Assignee", description: "Filter by @name" },
		{
			name: "unassigned",
			type: "Boolean",
			description: "Only tasks without an assignee; cannot be combined with --assignee",
		},
		{ name: "milestone", type: "Milestone ID or title", description: "Closest case-insensitive match" },
		{ name: "parent", type: "Task ID", description: "Show subtasks of a parent task" },
		{ name: "priority", type: priorityType, description: "Filter by task priority" },
		{
			name: "type",
			type: () => taskType({ multiple: true }),
			description: "Filter by one or more configured task types; repeat or comma-separate values",
		},
		{
			name: "labels",
			type: "Comma-separated strings",
			description: "Require every listed label; repeat --labels or use label1,label2",
		},
		{ name: "search", type: "String", description: "Search task title, description, notes, comments, and metadata" },
		{ name: "needs-feedback", type: "Boolean", description: "Only tasks with unanswered questions" },
		{
			name: "ready",
			type: "Boolean",
			description: "Only show tasks in the first configured status with all dependencies completed",
		},
		{ name: "limit", type: "Positive integer", description: "Maximum tasks to display after sorting" },
		{
			name: "sort",
			type: choiceType(TASK_SORT_FIELDS),
			description: "Task order before limit and windows; without it: ordinal, then priority, then ID",
		},
		...LIST_WINDOW_HELP_FIELDS,
		{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
		{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		{
			name: "watch",
			type: "Boolean",
			description:
				"Requires --plain or --json; emit an initial full list and changed replacements until stopped or the process that started it ends",
		},
	],
	output: `Interactive task list, plain text with --plain, or versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}; JSON adds total and nextSkip. With --watch (--plain or --json), successive snapshots are emitted whenever the list changes; intermediate edits may be coalesced.`,
	examples: [
		'backlog task list --status "<todo status>" --plain',
		"backlog task list --ready --plain",
		"backlog task list --needs-feedback --plain --watch",
		"backlog task list --json --watch",
		'backlog task list --status "<todo status>" --json',
		"backlog task list --parent {{TASK_ID:1}}",
		`backlog task list --type ${TASK_TYPE_EXAMPLE} --plain`,
		'backlog task list --labels frontend,bug --search "login" --limit 10 --plain',
		'backlog task list --status "<todo status>" --max-count 20 --skip 20 --plain',
		'backlog task list --status "<todo status>" --count',
	],
})
	.description("list tasks grouped by status")
	.option(
		"-s, --status <status>",
		"filter tasks by status (case-insensitive, repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option(
		"--exclude-status <status>",
		"exclude tasks by status (repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option("-a, --assignee <assignee>", "filter tasks by assignee")
	.option("--unassigned", "filter tasks without an assignee (cannot be combined with --assignee)")
	.option("-m, --milestone <milestone>", "filter tasks by milestone (closest match, case-insensitive)")
	.option("-p, --parent <taskId>", "filter tasks by parent task ID")
	.option("--priority <priority>", "filter tasks by priority (configured priorities)")
	.option(
		"--type <type>",
		"filter tasks by configured task type (repeatable or comma-separated)",
		createMultiValueAccumulator(),
	)
	.option(
		"-l, --labels <labels>",
		"filter tasks by labels; require every comma-separated label (repeatable)",
		createMultiValueAccumulator(),
	)
	.option("--search <query>", "search task title, description, notes, comments, and metadata")
	.option("--needs-feedback", "only tasks with unanswered questions")
	.option("--ready", "only show tasks in the first configured status with all dependencies completed")
	.option("--limit <number>", "limit tasks displayed after sorting")
	.option("--sort <field>", `sort tasks by field (${TASK_SORT_FIELD_LIST}); default: ordinal, then priority, then ID`);
addListWindowOptions(taskListCommand)
	.option("--plain", "use plain text output instead of interactive UI")
	.option("--json", "print versioned machine-readable JSON output")
	.option("--watch", "keep emitting changed full lists (requires --plain or --json)")
	.action(async (options) => {
		if (!options.watch) {
			await runTaskList(options);
			return;
		}
		const mergedOptions = { ...options, ...taskReadOptions(options) };
		if (!mergedOptions.json && !mergedOptions.plain) {
			console.error("--watch requires --plain or --json.");
			process.exitCode = 1;
			return;
		}
		const listOutput = resolveListOutput(mergedOptions, taskListCommand);
		if (!listOutput) return;
		const initialContext = await findBacklogContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await runSuperprojectTaskList(initialContext.root, mergedOptions, listOutput);
			return;
		}
		const cwd = await requireProjectRoot();
		const filesystem = new Core(cwd).filesystem;
		// Notifications cover the whole backlog, including directories created later. The periodic stat
		// pass covers only what the list reads: tasks, archived tasks for readiness, milestones for
		// --milestone, and the config.
		const inputs = [
			filesystem.tasksDir,
			...(await filesystem.getArchivedTaskDirs()),
			filesystem.milestonesDir,
			filesystem.archiveMilestonesDir,
			filesystem.configFilePath,
		];
		await watchJson([filesystem.backlogDir, dirname(filesystem.configFilePath)], inputs, async () => {
			let result: string | undefined;
			await runTaskList(options, (text) => {
				result = text;
			});
			return result;
		});
		// Bun can retain a native stdout write after stream destruction when the reader
		// stops draining a pipe. Watch cleanup has finished; do not wait for that reader
		// after an explicit termination request.
		if (process.exitCode === 130 || process.exitCode === 143) process.exit(process.exitCode);
	});

type EditCommandTarget = {
	label: string;
	pluralLabel: string;
	statuses: (core: Core) => Promise<string[]>;
	resolve: (core: Core, idOrSelectedPath: string) => Promise<Task | null>;
	listCandidates: (core: Core) => Promise<Task[]>;
	selectionValue: (candidate: Task) => string;
	update: (core: Core, existing: Task, input: TaskUpdateInput) => Promise<Task>;
	notFoundMessage: (id: string) => string;
};

const taskEditTarget: EditCommandTarget = {
	label: "Task",
	pluralLabel: "tasks",
	statuses: (core) => getValidStatuses(core),
	resolve: (core, id) => core.loadTaskById(id, { includeCrossBranch: false }),
	listCandidates: (core) => core.queryTasks({ includeCrossBranch: false }),
	selectionValue: (candidate) => candidate.id,
	update: (core, existing, input) => core.editTask(existing.id, input, undefined, { includeCrossBranch: false }),
	notFoundMessage: (id) => `Task ${id} not found. ${LOCAL_TASK_LOOKUP_HINT}`,
};

const draftEditTarget: EditCommandTarget = {
	label: "Draft",
	pluralLabel: "drafts",
	statuses: async () => ["Draft"],
	async resolve(core, idOrSelectedPath) {
		// The single resolution authority for every draft entry point: direct ids go through the
		// id resolver; wizard selections arrive as the selected row's file path and are validated
		// against that exact file. Path-form handles re-resolve through the id authority so a
		// duplicate numeric identity can never bypass ambiguity detection.
		if (isAbsolute(idOrSelectedPath)) {
			const draftsDir = await core.filesystem.getDraftsDir();
			if (dirname(idOrSelectedPath) !== draftsDir) {
				throw new Error(
					`Invalid draft id: ${idOrSelectedPath}. Use a draft id (for example DRAFT-1), or pick the draft through 'backlog draft edit'.`,
				);
			}
			const direct = await core.filesystem.draftReferenceFromPath(idOrSelectedPath);
			const resolved = await core.filesystem.resolveDraftReference(direct.canonicalId);
			if (!resolved || resolved.filePath !== idOrSelectedPath) {
				throw new AmbiguousIdError(
					"Draft",
					normalizeId(direct.canonicalId, DRAFT_PREFIX),
					[idOrSelectedPath],
					"Rename one file to a distinct numeric id, then make its frontmatter agree.",
				);
			}
			return { ...resolved.task, id: resolved.canonicalId, filePath: resolved.filePath };
		}
		const reference = await core.filesystem.resolveDraftReference(idOrSelectedPath);
		return reference ? { ...reference.task, id: reference.canonicalId, filePath: reference.filePath } : null;
	},
	listCandidates: (core) => core.filesystem.listHealthyDrafts(),
	selectionValue: (candidate) => candidate.filePath ?? candidate.id,
	update: (core, existing, input) => {
		if (!existing.filePath) {
			throw new Error(`Cannot update draft ${existing.id} without its file path.`);
		}
		return core.updateDraftFromInput({ filePath: existing.filePath, canonicalId: existing.id }, input);
	},
	notFoundMessage: (id) => `Draft ${id} not found.`,
};

const NO_CHANGES_APPLIED = "No changes were applied.";

/**
 * Share rejection output across task and draft edits. performEdit must write through target.update
 * and report failures by throwing or setting exitCode, so this wrapper can finish the message.
 * A successful update or changed file suppresses it, including saves followed by commit failure.
 * Reads outside core's lock can observe another writer and conservatively suppress the sentence.
 */
async function runEditCommand(target: EditCommandTarget, requestedIds: string[] | undefined, options: OptionValues) {
	const read = (filePath: string | undefined) => (filePath ? readFile(filePath).catch(() => null) : null);
	let changesMayBeApplied = false;
	const trackedTarget: EditCommandTarget = {
		...target,
		async update(core, existing, input) {
			const before = await read(existing.filePath);
			try {
				const updated = await target.update(core, existing, input);
				changesMayBeApplied = true;
				return updated;
			} catch (error) {
				const after = await read(existing.filePath);
				// A file that cannot be read counts as changed, so the sentence is never a guess.
				if (!before || !after || !before.equals(after)) {
					changesMayBeApplied = true;
				}
				throw error;
			}
		},
	};

	try {
		await performEdit(trackedTarget, requestedIds, options);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
	if (process.exitCode && !changesMayBeApplied) {
		console.error(NO_CHANGES_APPLIED);
	}
}

async function performEdit(target: EditCommandTarget, requestedIds: string[] | undefined, options: OptionValues) {
	// Listing the same task twice is a slip, not a request to edit it twice, so identities that
	// compare equal collapse to the first spelling the user typed. Canonical identity keeps a bare
	// number on the default prefix, so "7" cannot swallow an explicit "JIRA-7".
	const taskIds: string[] = [];
	for (const value of requestedIds ?? []) {
		const trimmed = String(value).trim();
		if (!trimmed) continue;
		if (taskIds.some((seen) => canonicalTaskId(seen) === canonicalTaskId(trimmed))) continue;
		taskIds.push(trimmed);
	}
	const taskId = taskIds[0];
	const shouldUseWizard = hasInteractiveTTY && !hasEditFieldFlags(options);
	if (!shouldUseWizard && !taskId) {
		printMissingRequiredArgument("taskId");
		return;
	}

	if (taskIds.length > 1) {
		// These two guards run whether or not a terminal is attached: a batch means the same value is
		// written to every listed task, so a batch the CLI cannot apply must fail the same way in a
		// script and in a terminal rather than quietly becoming a wizard over the first ID.
		// --plain only chooses an output shape, so it never counts as a change to apply.
		if (!hasEditFieldFlags({ ...options, plain: undefined })) {
			console.error(
				`Cannot edit ${taskIds.length} ${target.pluralLabel} without any field flag. Pass the change to apply to every ${target.label.toLowerCase()}, for example --status "In Progress", or edit one ${target.label.toLowerCase()} at a time to use the interactive editor.`,
			);
			process.exitCode = 1;
			return;
		}
		const perTaskFlagError = findPerTaskOnlyFlag(options);
		if (perTaskFlagError) {
			console.error(perTaskFlagError);
			process.exitCode = 1;
			return;
		}
	}

	const cwd = await requireProjectRoot();
	const core = new Core(cwd);

	if (shouldUseWizard) {
		let selectedTaskId = taskId?.trim() || undefined;
		if (!selectedTaskId) {
			const candidates = await target.listCandidates(core);
			const taskOptions = candidates.map((candidate) => ({
				id: candidate.id,
				title: candidate.title,
				value: target.selectionValue(candidate),
			}));
			if (taskOptions.length === 0) {
				console.log(`No ${target.pluralLabel} found.`);
				return;
			}
			selectedTaskId = await pickTaskForEditWizard({ tasks: taskOptions });
			if (!selectedTaskId) {
				clack.cancel(`${target.label} edit cancelled.`);
				return;
			}
		}

		const existingTaskForWizard = await target.resolve(core, selectedTaskId);
		if (!existingTaskForWizard) {
			console.error(target.notFoundMessage(selectedTaskId));
			process.exitCode = 1;
			return;
		}

		const statuses = await target.statuses(core);
		const config = await core.filesystem.loadConfig();
		const wizardInput = await runTaskEditWizard({
			task: existingTaskForWizard,
			statuses,
			priorities: config?.priorities,
			types: config?.types,
		});
		if (!wizardInput) {
			clack.cancel(`${target.label} edit cancelled.`);
			return;
		}

		try {
			const updatedTask = await target.update(core, existingTaskForWizard, wizardInput);
			console.log(`Updated ${target.label.toLowerCase()} ${updatedTask.id}`);
		} catch (error) {
			console.error(formatTaskEditError(error, existingTaskForWizard.id, target.label.toLowerCase()));
			process.exitCode = 1;
		}
		return;
	}

	// Resolve every listed ID first so an unresolvable or ambiguous ID is reported as its own failure
	// instead of aborting the tasks that did resolve. A single ID keeps the original one-error output.
	const resolvedTasks: Task[] = [];
	const editFailures: Array<{ taskId: string; message: string }> = [];
	for (const requestedId of taskIds) {
		try {
			const loaded = await target.resolve(core, requestedId);
			// Under a custom prefix, a bare number is an alias the pre-resolution dedup cannot see
			// ("7" and "BACK-7"), so the resolved identity is the last line of defense against
			// editing the same task twice.
			if (loaded && resolvedTasks.some((seen) => seen.id === loaded.id)) continue;
			if (loaded) resolvedTasks.push(loaded);
			else editFailures.push({ taskId: requestedId, message: target.notFoundMessage(requestedId) });
		} catch (error) {
			editFailures.push({
				taskId: requestedId,
				message: formatTaskEditError(error, requestedId, target.label.toLowerCase()),
			});
		}
	}

	const existingTask = resolvedTasks[0];
	if (!existingTask) {
		for (const failure of editFailures) {
			console.error(failure.message);
		}
		process.exitCode = 1;
		return;
	}

	let canonicalStatus: string | undefined;
	if (options.status) {
		const validStatuses = await target.statuses(core);
		const canonical = await getCanonicalStatus(String(options.status), core, validStatuses);
		if (!canonical) {
			console.error(`Invalid status: ${options.status}. Valid statuses are: ${formatValidStatuses(validStatuses)}`);
			process.exitCode = 1;
			return;
		}
		canonicalStatus = canonical;
	}

	let normalizedPriority: string | undefined;
	if (options.priority) {
		const priority = await normalizeCliPriority(core, String(options.priority));
		if (!priority) {
			return;
		}
		normalizedPriority = priority;
	}

	let ordinalValue: number | undefined;
	if (options.ordinal !== undefined) {
		const parsed = Number(options.ordinal);
		if (Number.isNaN(parsed) || parsed < 0) {
			console.error(`Invalid ordinal: ${options.ordinal}. Must be a non-negative number.`);
			process.exitCode = 1;
			return;
		}
		ordinalValue = parsed;
	}

	if (options.milestone !== undefined && options.clearMilestone) {
		console.error("Cannot use --milestone and --clear-milestone together.");
		process.exitCode = 1;
		return;
	}
	if (options.dueDate !== undefined && options.clearDueDate) {
		console.error("Cannot use --due-date and --clear-due-date together.");
		process.exitCode = 1;
		return;
	}

	let milestoneValue: string | null | undefined;
	if (typeof options.milestone === "string") {
		milestoneValue = await resolveCliMilestoneInput(core, options.milestone);
	} else if (options.clearMilestone) {
		milestoneValue = null;
	}

	let removeCriteria: number[] | undefined;
	let checkCriteria: number[] | undefined;
	let uncheckCriteria: number[] | undefined;
	let removeDod: number[] | undefined;
	let checkDod: number[] | undefined;
	let uncheckDod: number[] | undefined;

	try {
		const removes = parsePositiveIndexList(options.removeAc);
		if (removes.length > 0) {
			removeCriteria = removes;
		}
		const checks = parsePositiveIndexList(options.checkAc);
		if (checks.length > 0) {
			checkCriteria = checks;
		}
		const unchecks = parsePositiveIndexList(options.uncheckAc);
		if (unchecks.length > 0) {
			uncheckCriteria = unchecks;
		}
		const dodRemoves = parsePositiveIndexList(options.removeDod);
		if (dodRemoves.length > 0) {
			removeDod = dodRemoves;
		}
		const dodChecks = parsePositiveIndexList(options.checkDod);
		if (dodChecks.length > 0) {
			checkDod = dodChecks;
		}
		const dodUnchecks = parsePositiveIndexList(options.uncheckDod);
		if (dodUnchecks.length > 0) {
			uncheckDod = dodUnchecks;
		}
	} catch (error) {
		console.error(formatTaskEditError(error, existingTask.id, target.label.toLowerCase()));
		process.exitCode = 1;
		return;
	}

	if (
		options.clearLabels &&
		(options.label !== undefined || options.addLabel !== undefined || options.removeLabel !== undefined)
	) {
		console.error(
			"Cannot combine --clear-labels with --label, --add-label, or --remove-label. Use --clear-labels by itself, or --label a,b for the final full label set.",
		);
		process.exitCode = 1;
		return;
	}

	if (options.label !== undefined && (options.addLabel !== undefined || options.removeLabel !== undefined)) {
		console.error(
			"Cannot combine --label with --add-label or --remove-label. Use --label a,b for the final full label set, or use add/remove flags without --label.",
		);
		process.exitCode = 1;
		return;
	}

	const hasIncrementalAcceptanceCriteriaMutation =
		options.ac !== undefined ||
		options.removeAc !== undefined ||
		options.checkAc !== undefined ||
		options.uncheckAc !== undefined;
	if (options.clearAc && (options.acceptanceCriteria !== undefined || hasIncrementalAcceptanceCriteriaMutation)) {
		console.error(
			"Cannot combine --clear-ac with --acceptance-criteria, --ac, --remove-ac, --check-ac, or --uncheck-ac. Use --clear-ac by itself.",
		);
		process.exitCode = 1;
		return;
	}
	if (options.acceptanceCriteria !== undefined && hasIncrementalAcceptanceCriteriaMutation) {
		console.error(
			"Cannot combine --acceptance-criteria with --ac, --remove-ac, --check-ac, or --uncheck-ac. Use replacement by itself, or use only incremental operations.",
		);
		process.exitCode = 1;
		return;
	}

	const labelValues = parseDelimitedStringList(options.label) ?? [];
	const addLabelValues = parseDelimitedStringList(options.addLabel) ?? [];
	const removeLabelValues = parseDelimitedStringList(options.removeLabel) ?? [];
	const assigneeValues = parseClearableStringList(options.assignee);
	const acceptanceAdditions = processAcceptanceCriteriaOptions({ ac: options.ac });
	const acceptanceReplacement = processAcceptanceCriteriaOptions({
		acceptanceCriteria: options.acceptanceCriteria,
	});
	const definitionOfDoneAdditions = toStringArray(options.dod)
		.map((value) => String(value).trim())
		.filter((value) => value.length > 0);

	const clearableListError = validateTaskListFlags(options, { supportsClearFlags: true });
	if (clearableListError) {
		console.error(clearableListError);
		process.exitCode = 1;
		return;
	}

	if (options.ref !== undefined && (options.addRef !== undefined || options.removeRef !== undefined)) {
		console.error(
			"Cannot combine --ref with --add-ref or --remove-ref. Use --ref a,b for the final full reference set, or use add/remove flags without --ref.",
		);
		process.exitCode = 1;
		return;
	}

	if (options.doc !== undefined && (options.addDoc !== undefined || options.removeDoc !== undefined)) {
		console.error(
			"Cannot combine --doc with --add-doc or --remove-doc. Use --doc a,b for the final full documentation set, or use add/remove flags without --doc.",
		);
		process.exitCode = 1;
		return;
	}

	if (options.decision !== undefined && (options.addDecision !== undefined || options.removeDecision !== undefined)) {
		console.error(
			"Cannot combine --decision with --add-decision or --remove-decision. Use --decision a,b for the final full decision set, or use add/remove flags without --decision.",
		);
		process.exitCode = 1;
		return;
	}
	// These four read as clearable lists: an absent flag keeps the current list, and an explicit
	// empty value produces [], which the assignments below apply as the same clear as --clear-deps.
	const dependencyValues = parseClearableStringList([
		...toStringArray(options.dependsOn),
		...toStringArray(options.dep),
	]);

	const normalizedReferences = parseClearableStringList(options.ref);
	const addReferenceValues = parseDelimitedStringList(options.addRef) ?? [];
	const removeReferenceValues = parseDelimitedStringList(options.removeRef) ?? [];
	const normalizedDocumentation = parseClearableStringList(options.doc);
	const addDocumentationValues = parseDelimitedStringList(options.addDoc) ?? [];
	const removeDocumentationValues = parseDelimitedStringList(options.removeDoc) ?? [];
	const normalizedDecisions = parseClearableStringList(options.decision);
	const addDecisionValues = parseDelimitedStringList(options.addDecision) ?? [];
	const removeDecisionValues = parseDelimitedStringList(options.removeDecision) ?? [];
	const normalizedModifiedFiles = parseDelimitedStringList(options.modifiedFile);

	const planAppendValues = toStringArray(options.appendPlan);
	const notesAppendValues = toStringArray(options.appendNotes);
	const commentsAppendValues = toStringArray(options.comment);
	const finalSummaryAppendValues = toStringArray(options.appendFinalSummary);

	const editArgs: TaskEditArgs = {};
	if (options.title) {
		editArgs.title = String(options.title);
	}
	const descriptionOption = options.description ?? options.desc;
	if (descriptionOption !== undefined) {
		editArgs.description = String(descriptionOption);
	}
	if (canonicalStatus) {
		editArgs.status = canonicalStatus;
	}
	if (normalizedPriority) {
		editArgs.priority = normalizedPriority;
	}
	if (options.type !== undefined) {
		editArgs.type = String(options.type);
	}
	if (ordinalValue !== undefined) {
		editArgs.ordinal = ordinalValue;
	}
	if (milestoneValue !== undefined) {
		editArgs.milestone = milestoneValue;
	}
	if (typeof options.dueDate === "string") {
		editArgs.dueDate = options.dueDate;
	} else if (options.clearDueDate) {
		editArgs.dueDate = null;
	}
	if (labelValues.length > 0) {
		editArgs.labels = labelValues;
	} else if (options.clearLabels) {
		editArgs.labels = [];
	}
	if (addLabelValues.length > 0) {
		editArgs.addLabels = addLabelValues;
	}
	if (removeLabelValues.length > 0) {
		editArgs.removeLabels = removeLabelValues;
	}
	if (assigneeValues) {
		editArgs.assignee = assigneeValues;
	}
	if (dependencyValues) {
		editArgs.dependencies = dependencyValues;
	} else if (options.clearDeps) {
		editArgs.dependencies = [];
	}
	if (normalizedReferences) {
		editArgs.references = normalizedReferences;
	} else if (options.clearRefs) {
		editArgs.references = [];
	}
	if (addReferenceValues.length > 0) {
		editArgs.addReferences = addReferenceValues;
	}
	if (removeReferenceValues.length > 0) {
		editArgs.removeReferences = removeReferenceValues;
	}
	if (normalizedDocumentation) {
		editArgs.documentation = normalizedDocumentation;
	} else if (options.clearDocs) {
		editArgs.documentation = [];
	}
	if (addDocumentationValues.length > 0) {
		editArgs.addDocumentation = addDocumentationValues;
	}
	if (removeDocumentationValues.length > 0) {
		editArgs.removeDocumentation = removeDocumentationValues;
	}
	if (normalizedDecisions) {
		editArgs.decisions = normalizedDecisions;
	} else if (options.clearDecisions) {
		editArgs.decisions = [];
	}
	if (addDecisionValues.length > 0) {
		editArgs.addDecisions = addDecisionValues;
	}
	if (removeDecisionValues.length > 0) {
		editArgs.removeDecisions = removeDecisionValues;
	}
	if (normalizedModifiedFiles && normalizedModifiedFiles.length > 0) {
		editArgs.modifiedFiles = normalizedModifiedFiles;
	}
	if (typeof options.plan === "string") {
		editArgs.planSet = String(options.plan);
	}
	if (typeof options.notes === "string") {
		editArgs.notesSet = String(options.notes);
	}
	if (planAppendValues.length > 0) {
		editArgs.planAppend = planAppendValues;
	}
	if (notesAppendValues.length > 0) {
		editArgs.notesAppend = notesAppendValues;
	}
	if (commentsAppendValues.length > 0) {
		editArgs.commentsAppend = commentsAppendValues;
	}
	if (typeof options.commentAuthor === "string") {
		editArgs.commentAuthor = String(options.commentAuthor);
	}
	if (typeof options.finalSummary === "string") {
		editArgs.finalSummary = String(options.finalSummary);
	}
	if (finalSummaryAppendValues.length > 0) {
		editArgs.finalSummaryAppend = finalSummaryAppendValues;
	}
	if (options.clearFinalSummary) {
		editArgs.finalSummaryClear = true;
	}
	if (options.clearAc) {
		editArgs.acceptanceCriteriaSet = [];
	} else if (options.acceptanceCriteria !== undefined) {
		editArgs.acceptanceCriteriaSet = acceptanceReplacement;
	}
	if (acceptanceAdditions.length > 0) {
		editArgs.acceptanceCriteriaAdd = acceptanceAdditions;
	}
	if (removeCriteria) {
		editArgs.acceptanceCriteriaRemove = removeCriteria;
	}
	if (checkCriteria) {
		editArgs.acceptanceCriteriaCheck = checkCriteria;
	}
	if (uncheckCriteria) {
		editArgs.acceptanceCriteriaUncheck = uncheckCriteria;
	}
	if (definitionOfDoneAdditions.length > 0) {
		editArgs.definitionOfDoneAdd = definitionOfDoneAdditions;
	}
	if (removeDod) {
		editArgs.definitionOfDoneRemove = removeDod;
	}
	if (checkDod) {
		editArgs.definitionOfDoneCheck = checkDod;
	}
	if (uncheckDod) {
		editArgs.definitionOfDoneUncheck = uncheckDod;
	}

	if (taskIds.length === 1) {
		let updatedTask: Task;
		try {
			updatedTask = await target.update(core, existingTask, buildTaskUpdateInput(editArgs));
		} catch (error) {
			console.error(formatTaskEditError(error, existingTask.id, target.label.toLowerCase()));
			process.exitCode = 1;
			return;
		}

		if (isPlainRequested(options)) {
			console.log(formatTaskPlainText(await loadTaskDetail(core, updatedTask)));
			return;
		}

		console.log(`Updated ${target.label.toLowerCase()} ${updatedTask.id}`);
		return;
	}

	// A batch writes the same change to independent files, so one failure must not stop the rest.
	// The outcome of each task is the useful output here, so a batch reports one line per task
	// rather than repeating a full task body for every ID.
	for (const task of resolvedTasks) {
		try {
			const updated = await target.update(core, task, buildTaskUpdateInput(editArgs));
			console.log(`Updated ${target.label.toLowerCase()} ${updated.id}`);
		} catch (error) {
			editFailures.push({ taskId: task.id, message: formatTaskEditError(error, task.id, target.label.toLowerCase()) });
		}
	}

	for (const failure of editFailures) {
		console.error(`Failed to update ${failure.taskId}: ${failure.message}`);
	}
	if (editFailures.length > 0) {
		process.exitCode = 1;
	}
}

/** Gives `task edit` and `draft edit` the field options they share and their error output. */
function configureEditCommand(cmd: Command) {
	// Parser errors happen before the action can write, so they always get the sentence.
	cmd.configureOutput({ outputError: (text, write) => write(`${text}${NO_CHANGES_APPLIED}\n`) });
	return cmd
		.option("-t, --title <title>")
		.option("-d, --description <text>", "task description")
		.option("--desc <text>", "alias for --description")
		.option(
			"-a, --assignee <assignees>",
			'replace all task assignees with one or more @names (comma-separated or repeatable); pass "" to clear them',
			createMultiValueAccumulator(),
		)
		.option("-s, --status <status>")
		.option(
			"-l, --label <labels>",
			"replace all task labels (comma-separated or repeatable; cannot combine with --add-label/--remove-label)",
			createMultiValueAccumulator(),
		)
		.option("--priority <priority>", "set task priority (configured priorities)")
		.option("--type <type>", "set task type (configured task types; pass an empty value to clear)")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option("--clear-due-date", "clear task due date")
		.option("--ordinal <number>", "set task ordinal for custom ordering")
		.option("-m, --milestone <milestone>", "assign task to milestone by ID or title")
		.option("--clear-milestone", "clear task milestone assignment")
		.option("--plain", "use plain text output after editing")
		.option(
			"--add-label <labels>",
			"add task labels without replacing existing labels (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-label <labels>",
			"remove task labels without replacing others (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-labels", "remove all task labels (cannot combine with --label/--add-label/--remove-label)")
		.option(
			"--ac <criteria>",
			"add single-line acceptance criteria (can be used multiple times; no line breaks)",
			createMultiValueAccumulator(),
		)
		.option("--dod <item>", "add Definition of Done item (can be used multiple times)", createMultiValueAccumulator())
		.option(
			"--remove-ac <index>",
			"remove acceptance criterion by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-dod <index>",
			"remove Definition of Done item by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--check-ac <index>",
			"check acceptance criterion by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--check-dod <index>",
			"check Definition of Done item by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-ac <index>",
			"uncheck acceptance criterion by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-dod <index>",
			"uncheck Definition of Done item by index (1-based, can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--acceptance-criteria <criteria>",
			"replace all acceptance criteria (single-line values; can be used multiple times; commas are preserved); matching trimmed text keeps checks",
			createMultiValueAccumulator(),
		)
		.option("--clear-ac", "remove all acceptance criteria (cannot combine with acceptance criteria mutation options)")
		.option("--plan <text>", "set implementation plan")
		.option("--notes <text>", "set implementation notes (replaces existing)")
		.option(
			"--comment <text>",
			"append a task comment; standalone '---' lines are reserved (can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option("--comment-author <author>", "author to record for appended comments")
		.option("--final-summary <text>", "set final summary (replaces existing)")
		.option(
			"--append-plan <text>",
			"append after --plan replacement (can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--append-notes <text>",
			"append to implementation notes (can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option(
			"--append-final-summary <text>",
			"append to final summary (can be used multiple times)",
			createMultiValueAccumulator(),
		)
		.option("--clear-final-summary", "remove final summary")
		.option("--clear-deps", "remove all task dependencies (cannot combine with --depends-on or --dep)")
		.option(
			"--depends-on <taskIds>",
			'set task dependencies (comma-separated or use multiple times); pass "" to clear them',
			(value, previous) => {
				const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
				return [...soFar, value];
			},
		)
		.option("--dep <taskIds>", "set task dependencies (shortcut for --depends-on)", (value, previous) => {
			const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
			return [...soFar, value];
		})
		.option(
			"--ref <reference>",
			'replace all references (comma-separated or repeatable; cannot combine with --add-ref/--remove-ref); pass "" to clear them',
			createMultiValueAccumulator(),
		)
		.option(
			"--add-ref <reference>",
			"add references without replacing existing references (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-ref <reference>",
			"remove references without replacing others (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-refs", "remove all references (cannot combine with --ref/--add-ref/--remove-ref)")
		.option(
			"--modified-file <path>",
			"set modified file paths from project root (can be used multiple times)",
			(value, previous) => {
				const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
				return [...soFar, value];
			},
		)
		.option(
			"--doc <documentation>",
			'replace all documentation (comma-separated or repeatable; cannot combine with --add-doc/--remove-doc); pass "" to clear it',
			createMultiValueAccumulator(),
		)
		.option(
			"--add-doc <documentation>",
			"add documentation without replacing existing documentation (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-doc <documentation>",
			"remove documentation without replacing others (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-docs", "remove all documentation (cannot combine with --doc/--add-doc/--remove-doc)")
		.option(
			"--decision <decisions>",
			'replace all governing decisions (comma-separated or repeatable; cannot combine with --add-decision/--remove-decision); pass "" to clear them',
			createMultiValueAccumulator(),
		)
		.option(
			"--add-decision <decisions>",
			"add governing decisions without replacing existing ones (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-decision <decisions>",
			"remove governing decisions without replacing others (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--clear-decisions",
			"remove all governing decisions (cannot combine with --decision/--add-decision/--remove-decision)",
		);
}

const taskEditCommand = addHelpSchema(taskCmd.command("edit [taskIds...]"), {
	required: [
		{
			name: "taskIds",
			type: "Task IDs",
			description:
				"Tasks to update; prompted when omitted in interactive mode. Several IDs apply the same shared-field change to every task",
		},
	],
	optional: [
		{
			name: "title",
			type: "String",
			description:
				"New title. Renames the file. Across branches, different filenames match by task ID and creation time to the second.",
		},
		{ name: "description", type: "Markdown", description: "Replacement description" },
		{ name: "status", type: statusType, description: "Project task status; case-insensitive" },
		{ name: "type", type: taskType, description: "Replacement task type; case-insensitive" },
		{ name: "due-date", type: "date", description: "Set the task due date (YYYY-MM-DD)" },
		{ name: "clear-due-date", type: "Boolean", description: "Clear the task due date" },
		{
			name: "assignee",
			type: "Comma-separated strings",
			description: 'Replace all assignees; repeat -a or use @name1,@name2; -a "" clears them',
		},
		{
			name: "label",
			type: "Comma-separated strings",
			description: "Replace all labels; repeat --label or use label1,label2",
		},
		{
			name: "add-label",
			type: "Comma-separated strings",
			description: "Add labels; repeat --add-label or use label1,label2",
		},
		{
			name: "remove-label",
			type: "Comma-separated strings",
			description: "Remove labels; repeat --remove-label or use label1,label2",
		},
		{
			name: "clear-labels",
			type: "Boolean",
			description: "Remove all labels; cannot combine with other label flags",
		},
		{
			name: "clear-deps",
			type: "Boolean",
			description: "Remove all task dependencies; cannot combine with dependency flags",
		},
		{
			name: "add-ref",
			type: "Comma-separated strings",
			description: "Add references; repeat --add-ref or use ref1,ref2",
		},
		{
			name: "remove-ref",
			type: "Comma-separated strings",
			description: "Remove references; repeat --remove-ref or use ref1,ref2",
		},
		{
			name: "clear-refs",
			type: "Boolean",
			description: "Remove all references; cannot combine with --ref, --add-ref, or --remove-ref",
		},
		{
			name: "add-doc",
			type: "Comma-separated strings",
			description: "Add documentation; repeat --add-doc or use doc1,doc2",
		},
		{
			name: "remove-doc",
			type: "Comma-separated strings",
			description: "Remove documentation; repeat --remove-doc or use doc1,doc2",
		},
		{
			name: "clear-docs",
			type: "Boolean",
			description: "Remove all documentation; cannot combine with --doc, --add-doc, or --remove-doc",
		},
		{
			name: "decision",
			type: "Comma-separated decision IDs",
			description: 'Replace all governing decisions; pass "" to clear them',
		},
		{
			name: "add-decision",
			type: "Comma-separated decision IDs",
			description: "Add governing decisions; repeat --add-decision or use decision-1,decision-2",
		},
		{
			name: "remove-decision",
			type: "Comma-separated decision IDs",
			description: "Remove governing decisions; repeat --remove-decision or use decision-1,decision-2",
		},
		{
			name: "clear-decisions",
			type: "Boolean",
			description:
				"Remove all governing decisions; cannot combine with --decision, --add-decision, or --remove-decision",
		},
		{ name: "plan", type: "Markdown", description: "Replacement implementation plan" },
		{
			name: "append-plan",
			type: "Markdown",
			description: "Append after --plan replacement; repeatable",
		},
		{ name: "notes", type: "Markdown", description: "Replacement implementation notes" },
		{ name: "append-notes", type: "Markdown", description: "Append to implementation notes; repeatable" },
		{ name: "comment", type: "Markdown", description: "Append a discussion comment" },
		{ name: "final-summary", type: "Markdown", description: "Completion summary" },
		{ name: "append-final-summary", type: "Markdown", description: "Append to final summary; repeatable" },
		{ name: "check-ac", type: "Integer", description: "1-based acceptance criterion index" },
	],
	writes: "Updates task metadata and structured task sections through Backlog.md",
	output: "Updated task details; use --plain for text output",
	examples: [
		'backlog task edit {{TASK_ID:1}} --status "<active status>" -a @sara',
		`backlog task edit {{TASK_ID:1}} --type ${TASK_TYPE_EXAMPLE}`,
		"backlog task edit {{TASK_ID:1}} --check-ac 1",
		'backlog task edit {{TASK_ID:1}} {{TASK_ID:2}} --status "<active status>"',
	],
}).description("edit an existing task");
configureEditCommand(taskEditCommand).action(async (taskIds: string[] | undefined, options) => {
	await runEditCommand(taskEditTarget, taskIds, options);
});

// Note: Implementation notes appending is handled via `task edit --append-notes` only.

const questionAuthorField = { name: "author", type: "String", description: "Name to record on this entry" };

addHelpSchema(taskCmd.command("ask <taskId> <question>"), {
	required: [
		{ name: "taskId", type: "Task ID", description: "Task to ask about" },
		{ name: "question", type: "Markdown", description: "Question to add to the task body" },
	],
	optional: [questionAuthorField],
	writes: "Adds a numbered question to the task body. Find unanswered questions with task list --needs-feedback.",
	output: "Task ID and question number",
	examples: ['backlog task ask {{TASK_ID:1}} "Which time zone should exports use?" --author @sam'],
})
	.description("ask a numbered question on a task")
	.option("--author <name>", "name to record with the question")
	.action(async (id: string, body: string, options: { author?: string }) => {
		const core = new Core(await requireProjectRoot());
		const task = await core.updateTaskFromInput(id, { askQuestion: { body, author: options.author } }, undefined, {
			includeCrossBranch: false,
		});
		console.log(`Asked Q${task.questions?.at(-1)?.index} on ${task.id}.`);
	});

addHelpSchema(taskCmd.command("answer <taskId> <number> <answer>"), {
	required: [
		{ name: "taskId", type: "Task ID", description: "Task holding the question" },
		{ name: "number", type: "Positive integer", description: "Question number shown by task view --plain" },
		{ name: "answer", type: "Markdown", description: "Answer to record under the question" },
	],
	optional: [questionAuthorField],
	writes: "Records one answer to an open question. After the last answer the task leaves Needs feedback.",
	output: "Task ID and answered question number",
	examples: ['backlog task answer {{TASK_ID:1}} 1 "Use UTC." --author @alex'],
})
	.description("answer an open task question")
	.option("--author <name>", "name to record with the answer")
	.action(async (id: string, number: string, body: string, options: { author?: string }) => {
		const index = parsePositiveIntegerOption(number, "Question number", "backlog task answer --help");
		if (index === null) return;
		const core = new Core(await requireProjectRoot());
		const task = await core.updateTaskFromInput(
			id,
			{ answerQuestion: { index, body, author: options.author } },
			undefined,
			{
				includeCrossBranch: false,
			},
		);
		console.log(`Answered Q${index} on ${task.id}.`);
	});

async function handleSuperprojectTaskView(
	superprojectRoot: string,
	taskId: string,
	outputMode: ReadOutputMode,
): Promise<void> {
	const resolved = await resolveSuperprojectTaskForView(superprojectRoot, taskId);
	if (resolved.kind === "not-found") {
		console.error(`Task ${taskId} not found across workspace projects.`);
		process.exitCode = 1;
		return;
	}
	if (resolved.kind === "ambiguous") {
		console.error(
			`Task ${taskId} exists in multiple projects (${resolved.subprojects.join(", ")}). Pass --project <project> to choose one.`,
		);
		process.exitCode = 1;
		return;
	}
	if (outputMode === "json") {
		printJson({
			project: resolved.scope.id,
			treePath: resolved.scope.treePath,
			...taskViewJson(await loadTaskDetail(resolved.core, resolved.task), resolved.scope.root),
		});
		return;
	}
	if (outputMode === "plain") {
		console.log(formatTaskPlainText(await loadTaskDetail(resolved.core, resolved.task)));
		return;
	}
	const { openSubprojectUnifiedSession } = await import("./ui/superproject-session.ts");
	await openSubprojectUnifiedSession(superprojectRoot, resolved.scope.id, "task-detail", resolved.task);
}

addHelpSchema(taskCmd.command("view <taskId>"), {
	reads: "Task metadata, description, plan, notes, questions and answers, comments, final summary, AC, and DoD",
	required: [{ name: "taskId", type: "Task ID", description: "Task to display" }],
	optional: [
		{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
		{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
	],
	output: "Interactive task detail view, plain text with --plain, or versioned JSON with --json",
	examples: ["backlog task view {{TASK_ID:1}} --plain", "backlog task view {{TASK_ID:1}} --json"],
})
	.description("display task details")
	.option("--plain", "use plain text output instead of interactive UI")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (taskId: string, options) => {
		const outputMode = getTaskReadOutputMode(options);
		if (!outputMode) return;
		const initialContext = await findBacklogContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await handleSuperprojectTaskView(initialContext.root, taskId, outputMode);
			return;
		}
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const localTasks = await core.fs.listTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { includeCrossBranch: false });
		if (!task) {
			console.error(`Task ${taskId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}

		const allTasks = localTasks.some((candidate) => taskIdsEqual(task.id, candidate.id))
			? localTasks
			: [...localTasks, task];

		// Plain text output for non-interactive environments
		if (outputMode === "json") {
			printJson(taskViewJson(await loadTaskDetail(core, task), cwd));
			return;
		}

		if (outputMode === "plain") {
			console.log(formatTaskPlainText(await loadTaskDetail(core, task)));
			return;
		}

		// Use enhanced task viewer with detail focus
		await viewTaskEnhanced(task, { startWithDetailFocus: true, core, tasks: allTasks });
	});

addHelpSchema(taskCmd.command("promote-answer <taskId> <number>"), {
	required: [
		{ name: "taskId", type: "Task ID", description: "Task containing the answer" },
		{ name: "number", type: "Positive integer", description: "Question number shown by task view" },
	],
	optional: [
		{ name: "title", type: "String", description: "Decision title, defaults to the first line of the question" },
		{ name: "decision", type: "Markdown", description: "Decision text, defaults to the answer" },
	],
	writes:
		"Creates a project decision and links it to the answered question. Repeating the command returns the linked decision.",
	output: "Project decision ID and title",
	examples: ['backlog task promote-answer {{TASK_ID:1}} 2 --title "Store export dates in UTC"'],
})
	.description("promote a task answer to a project decision")
	.option("-t, --title <title>", "replace the suggested decision title")
	.option("--decision <text>", "replace the suggested decision text")
	.action(async (id: string, number: string, edits: { title?: string; decision?: string }) => {
		const index = parsePositiveIntegerOption(number, "Question number", "backlog task promote-answer --help");
		if (index === null) return;
		const core = new Core(await requireProjectRoot());
		const record = await core.promoteTaskAnswer(id, index, edits, undefined, { includeCrossBranch: false });
		console.log(`${record.id} - ${record.title}`);
	});

addHelpSchema(taskCmd.command("archive <taskId>"), {
	required: [{ name: "taskId", type: "Task ID", description: "Task to archive, in any status" }],
	optional: [],
	writes:
		"Moves the task off the board into the archive. Its ID stays reserved, and its record, dependencies, and references are kept; no other task is changed.",
	output: "Archive confirmation text",
	examples: ["backlog task archive {{TASK_ID:1}}"],
})
	.description("move a task off the board into the archive, keeping its ID and links")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
		if (!task || !(await core.archiveTask(task.id, undefined, { includeCrossBranch: false }))) {
			console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}
		console.log(`Archived task ${task.id}`);
	});

addHelpSchema(taskCmd.command("delete <taskId>"), {
	required: [{ name: "taskId", type: "Task ID", description: "Archived task to delete" }],
	optional: [],
	writes:
		"Permanently removes an archived task. Its ID is released once no other branch or worktree still holds the task. Dependencies and references that other tasks and drafts hold to it are removed. A task must be archived first (backlog task archive), and a task whose subtasks still exist, as tasks or as drafts, is not deleted. There is no prompt.",
	output: "Delete confirmation text, followed by the tasks and drafts that lost a dependency or reference",
	examples: ["backlog task archive {{TASK_ID:1}}", "backlog task delete {{TASK_ID:1}}"],
})
	.description(
		"permanently delete an archived task and release its ID once no other branch or worktree still holds the task",
	)
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
		const deletion = task ? await core.deleteTask(task.id, undefined, { includeCrossBranch: false }) : null;
		if (!task || !deletion?.success) {
			console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}
		console.log(`Deleted task ${task.id}`);
		const cleanupMessage = formatDependencyCleanupMessage(task.id, deletion.cleanedTaskIds);
		if (cleanupMessage) {
			console.log(cleanupMessage);
		}
	});

addHelpSchema(taskCmd.command("restore <taskId>"), {
	required: [{ name: "taskId", type: "Task ID", description: "Archived task to restore" }],
	optional: [],
	writes:
		"Moves an archived task back to the board with the same ID and the status it had. Archived tasks are read-only, so restore a task before editing it. A task that is already on the board is left as it is.",
	output: "Restore confirmation text",
	examples: ["backlog task restore {{TASK_ID:1}}"],
})
	.description("move an archived task back to the board, keeping its ID and status")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
		if (!task || !(await core.restoreTask(task.id, undefined, { includeCrossBranch: false }))) {
			console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}
		console.log(`Restored task ${task.id}`);
	});

// A removal notice, not a command: `task complete` was replaced by `task archive`. The entry only
// answers people and scripts that still call it. It is hidden from help and completion, accepts
// whatever follows its name, changes nothing and exits non-zero. With `--json` the task-level
// check above answers first, so that call gets the parser's "unknown option" message instead.
taskCmd
	.command("complete [ignored...]", { hidden: true })
	.allowUnknownOption()
	.helpOption(false)
	.action(() => {
		console.error("backlog task complete was removed. Use backlog task archive <id>.");
		process.exitCode = 1;
	});

taskCmd
	.command("demote <taskId>")
	.description("move task back to drafts")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
			const demotion = task ? await core.demoteTask(task.id, undefined, { includeCrossBranch: false }) : null;
			if (task && demotion?.success) {
				console.log(`Demoted task ${task.id}`);
				const cleanupMessage = formatDependencyCleanupMessage(task.id, demotion.cleanedTaskIds);
				if (cleanupMessage) {
					console.log(cleanupMessage);
				}
			} else {
				console.error(`Task ${taskId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

taskCmd
	.argument("[taskId]")
	.option("--plain", "use plain text output")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (taskId: string | undefined, options: { json?: boolean; plain?: boolean }) => {
		const outputMode = getReadOutputMode(options);
		if (!outputMode) return;
		// Don't handle commands that should be handled by specific command handlers
		const reservedCommands = ["create", "list", "edit", "view", "archive", "delete", "restore", "demote"];
		if (taskId && reservedCommands.includes(taskId)) {
			console.error(`Unknown command: ${taskId}`);
			taskCmd.help();
			return;
		}

		// Handle single task view only
		if (!taskId) {
			taskCmd.help();
			return;
		}

		const initialContext = await findBacklogContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await handleSuperprojectTaskView(initialContext.root, taskId, outputMode);
			return;
		}
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);

		const localTasks = await core.fs.listTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { includeCrossBranch: false });
		if (!task) {
			console.error(`Task ${taskId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}

		const allTasks = localTasks.some((candidate) => taskIdsEqual(task.id, candidate.id))
			? localTasks
			: [...localTasks, task];

		// Plain text output for non-interactive environments
		if (outputMode === "json") {
			printJson(taskViewJson(await loadTaskDetail(core, task), cwd));
			return;
		}

		if (outputMode === "plain") {
			console.log(formatTaskPlainText(await loadTaskDetail(core, task)));
			return;
		}

		// Use unified view with detail focus and Tab switching support
		const { runUnifiedView } = await import("./ui/unified-view.ts");
		await runUnifiedView({
			core,
			initialView: "task-detail",
			selectedTask: task,
			tasks: allTasks,
		});
	});

async function viewDraftById(core: Core, taskId: string, options?: { plain?: boolean }): Promise<void> {
	try {
		const draft = await core.filesystem.loadDraft(taskId);
		if (!draft) {
			console.error(`Draft ${taskId} not found.`);
			return;
		}
		const usePlainOutput = isPlainRequested(options) || shouldAutoPlain;
		if (usePlainOutput) {
			console.log(formatTaskPlainText(await loadTaskDetail(core, draft)));
			return;
		}
		await viewTaskEnhanced(draft, { startWithDetailFocus: true, core });
	} catch (error) {
		if (isAmbiguousIdError(error)) {
			console.error(error.message);
			process.exitCode = 1;
			return;
		}
		throw error;
	}
}

const draftCmd = program.command("draft");

const draftListCommand = addHelpSchema(draftCmd.command("list"), {
	reads: "Drafts under the configured drafts directory",
	writes: "None; this is a read-only command",
	required: [],
	optional: [
		{ name: "sort", type: "String", description: `Sort drafts by field (${TASK_SORT_FIELD_LIST})` },
		...LIST_WINDOW_HELP_FIELDS,
		{ name: "plain", type: "Boolean", description: "Use plain text output" },
		{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
	],
	output: `Interactive draft list, plain text with --plain, or versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}; JSON adds total and nextSkip`,
	examples: ["backlog draft list --plain", "backlog draft list --json", "backlog draft list --sort id --max-count 20"],
})
	.description("list all drafts")
	.option("--sort <field>", `sort drafts by field (${TASK_SORT_FIELD_LIST})`);
addListWindowOptions(draftListCommand)
	.option("--plain", "use plain text output")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (options: ListWindowOptions & { plain?: boolean; sort?: string }) => {
		const listOutput = resolveListOutput({ ...options, plain: isPlainRequested(options) }, draftListCommand);
		if (!listOutput) return;
		const initialContext = await findBacklogContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await runSuperprojectDraftList(initialContext.root, options, listOutput);
			return;
		}
		const { outputMode, listWindow } = listOutput;
		// The draft list keeps its own default: drafts are sorted by priority unless --sort is given.
		const sortField = options.sort ? options.sort.toLowerCase() : "priority";
		if (!TASK_SORT_FIELDS.includes(sortField)) {
			console.error(`Invalid sort field: ${options.sort}. Valid values are: ${TASK_SORT_FIELD_LIST}`);
			process.exitCode = 1;
			return;
		}
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await core.ensureConfigLoaded();
		const drafts = await core.filesystem.listDrafts();
		const config = await core.filesystem.loadConfig();
		const sortedDrafts = sortTasks(drafts, sortField, config?.priorities);

		if (outputMode === "json") {
			const page = selectListWindow(sortedDrafts, listWindow);
			printJson(draftListJson(page.items, page));
			return;
		}

		if (outputMode !== "interactive" || sortedDrafts.length === 0) {
			// Plain text output for non-interactive environments
			printListWindow(sortedDrafts, listWindow, (windowDrafts) => {
				if (windowDrafts.length === 0) {
					console.log("No drafts found.");
					return;
				}
				console.log("Drafts:");
				for (const draft of windowDrafts) {
					const priorityIndicator = draft.priority ? `[${draft.priority.toUpperCase()}] ` : "";
					console.log(`  ${priorityIndicator}${draft.id} - ${draft.title}`);
				}
			});
			return;
		}

		// Interactive UI - use unified view with draft support
		const { runUnifiedView } = await import("./ui/unified-view.ts");
		await runUnifiedView({
			core,
			initialView: "task-list",
			selectedTask: sortedDrafts[0],
			tasks: sortedDrafts,
			filter: {
				filterDescription: "All Drafts",
				// The view orders its own rows, so it needs the sort this list was printed with.
				sort: sortField,
			},
			title: "Drafts",
		});
	});

draftCmd
	.command("create <title>")
	.option("-d, --description <text>", "task description (multi-line: include real newlines inside the quoted string)")
	.option("--desc <text>", "alias for --description")
	.option(
		"-a, --assignee <assignees>",
		'assign draft to one or more @names (comma-separated or repeatable); pass "" to leave it unassigned',
		createMultiValueAccumulator(),
	)
	.option("-s, --status <status>")
	.option("-l, --labels <labels>", "add draft labels (comma-separated or repeatable)", createMultiValueAccumulator())
	.action(async (title: string, options) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await core.ensureConfigLoaded();
		try {
			const { task, filePath } = await core.createTaskFromInput({
				title,
				description: options.description || options.desc ? String(options.description || options.desc) : undefined,
				status: "Draft",
				assignee: parseClearableStringList(options.assignee),
				labels: parseDelimitedStringList(options.labels),
			});
			console.log(`Created draft ${task.id}`);
			console.log(`File: ${filePath}`);
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

const draftEditCommand = addHelpSchema(draftCmd.command("edit [taskId]"), {
	required: [
		{ name: "taskId", type: "Draft ID", description: "Draft to update; prompted when omitted in interactive mode" },
	],
	optional: [
		{ name: "title", type: "String", description: "Replacement draft title" },
		{ name: "description", type: "Markdown", description: "Replacement description" },
		{ name: "status", type: "String", description: 'Only "Draft" is valid; drafts cannot change status' },
		{ name: "type", type: taskType, description: "Replacement task type; case-insensitive" },
		{ name: "due-date", type: "date", description: "Set the due date (YYYY-MM-DD)" },
		{ name: "clear-due-date", type: "Boolean", description: "Clear the due date" },
		{
			name: "assignee",
			type: "Comma-separated strings",
			description: 'Replace all assignees; repeat -a or use @name1,@name2; -a "" clears them',
		},
		{ name: "label", type: "Comma-separated strings", description: "Replace all labels; repeatable" },
		{ name: "add-label", type: "Comma-separated strings", description: "Add labels; repeatable" },
		{ name: "remove-label", type: "Comma-separated strings", description: "Remove labels; repeatable" },
		{ name: "clear-labels", type: "Boolean", description: "Remove all labels" },
		{ name: "priority", type: "String", description: "Set priority (configured priorities)" },
		{ name: "ordinal", type: "Number", description: "Set ordinal for custom ordering" },
		{ name: "milestone", type: "String", description: "Assign to milestone by ID or title" },
		{ name: "clear-milestone", type: "Boolean", description: "Clear the milestone assignment" },
		{
			name: "ac",
			type: "Single-line text",
			description: "Add acceptance criteria; no line breaks; repeatable; commas are preserved",
		},
		{
			name: "acceptance-criteria",
			type: "Single-line text",
			description: "Replace all acceptance criteria; no line breaks; repeatable; matching trimmed text keeps checks",
		},
		{ name: "clear-ac", type: "Boolean", description: "Remove all acceptance criteria" },
		{ name: "remove-ac", type: "Integer", description: "Remove acceptance criterion by 1-based index; repeatable" },
		{ name: "check-ac", type: "Integer", description: "Check acceptance criterion by 1-based index; repeatable" },
		{ name: "uncheck-ac", type: "Integer", description: "Uncheck acceptance criterion by 1-based index; repeatable" },
		{ name: "dod", type: "Comma-separated strings", description: "Add Definition of Done items; repeatable" },
		{ name: "remove-dod", type: "Integer", description: "Remove Definition of Done item by index; repeatable" },
		{ name: "check-dod", type: "Integer", description: "Check Definition of Done item by index; repeatable" },
		{ name: "uncheck-dod", type: "Integer", description: "Uncheck Definition of Done item by index; repeatable" },
		{ name: "plan", type: "Markdown", description: "Replacement implementation plan" },
		{ name: "append-plan", type: "Markdown", description: "Append after --plan replacement; repeatable" },
		{ name: "notes", type: "Markdown", description: "Replacement implementation notes" },
		{ name: "append-notes", type: "Markdown", description: "Append to implementation notes; repeatable" },
		{ name: "comment", type: "Markdown", description: "Append a discussion comment; repeatable" },
		{ name: "comment-author", type: "String", description: "Author to record for appended comments" },
		{ name: "final-summary", type: "Markdown", description: "Completion summary" },
		{ name: "append-final-summary", type: "Markdown", description: "Append to final summary; repeatable" },
		{ name: "clear-final-summary", type: "Boolean", description: "Remove final summary" },
		{ name: "depends-on", type: "Comma-separated strings", description: 'Set dependencies; pass "" to clear' },
		{ name: "dep", type: "Comma-separated strings", description: "Set dependencies (shortcut for --depends-on)" },
		{ name: "clear-deps", type: "Boolean", description: "Remove all dependencies" },
		{ name: "ref", type: "Comma-separated strings", description: 'Replace all references; pass "" to clear' },
		{ name: "add-ref", type: "Comma-separated strings", description: "Add references; repeatable" },
		{ name: "remove-ref", type: "Comma-separated strings", description: "Remove references; repeatable" },
		{ name: "clear-refs", type: "Boolean", description: "Remove all references" },
		{ name: "doc", type: "Comma-separated strings", description: 'Replace all documentation; pass "" to clear' },
		{ name: "add-doc", type: "Comma-separated strings", description: "Add documentation; repeatable" },
		{ name: "remove-doc", type: "Comma-separated strings", description: "Remove documentation; repeatable" },
		{
			name: "decision",
			type: "Comma-separated decision IDs",
			description: 'Replace all governing decisions; pass "" to clear',
		},
		{ name: "add-decision", type: "Comma-separated decision IDs", description: "Add governing decisions; repeatable" },
		{
			name: "remove-decision",
			type: "Comma-separated decision IDs",
			description: "Remove governing decisions; repeatable",
		},
		{ name: "clear-decisions", type: "Boolean", description: "Remove all governing decisions" },
		{ name: "modified-file", type: "Comma-separated strings", description: "Set modified file paths; repeatable" },
		{ name: "clear-docs", type: "Boolean", description: "Remove all documentation" },
		{ name: "plain", type: "Boolean", description: "Use plain text output after editing" },
	],
	writes: "Updates draft metadata and structured sections through Backlog.md",
	output: "Updated draft details; use --plain for text output",
	examples: ['backlog draft edit DRAFT-1 -t "Renamed draft"', "backlog draft edit DRAFT-1 --check-ac 1"],
}).description("edit an existing draft");
configureEditCommand(draftEditCommand).action(async (taskId: string | undefined, options) => {
	await runEditCommand(draftEditTarget, taskId ? [taskId] : [], options);
});

draftCmd
	.command("archive <taskId>")
	.description("archive a draft")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			// The argument itself selects the draft file; re-resolving by its frontmatter ID could
			// target a different file when a draft filename and its ID have drifted apart.
			if (await core.archiveDraft(taskId)) {
				console.log(`Archived draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
			} else {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

draftCmd
	.command("promote <taskId>")
	.description("promote draft to task")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			// Same as archive: the argument selects the file, so it must not be re-resolved by ID.
			if (await core.promoteDraft(taskId)) {
				console.log(`Promoted draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
			} else {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

draftCmd
	.command("view <taskId>")
	.description("display draft details")
	.option("--plain", "use plain text output instead of interactive UI")
	.action(async (taskId: string, options) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await viewDraftById(core, taskId, options);
	});

draftCmd
	.argument("[taskId]")
	.option("--plain", "use plain text output")
	.action(async (taskId: string | undefined, options: { plain?: boolean }) => {
		if (!taskId) {
			draftCmd.help();
			return;
		}

		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await viewDraftById(core, taskId, options);
	});

const milestoneCmd = program.command("milestone").aliases(["milestones"]);

const milestoneListCommand = addHelpSchema(milestoneCmd.command("list"), {
	reads: "Milestone files and local task milestone values",
	required: [],
	optional: [
		{ name: "show-completed", type: "Boolean", description: "Include completed milestones" },
		...LIST_WINDOW_HELP_FIELDS,
		{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
	],
	output: `Milestone list with completion status; active milestones come first, then completed ones with --show-completed. ${LIST_WINDOW_OUTPUT_HELP}`,
	examples: ["backlog milestone list --plain", "backlog milestone list --show-completed --max-count 10 --plain"],
})
	.description("list milestones with completion status")
	.option("--show-completed", "show completed milestones");
addListWindowOptions(milestoneListCommand)
	.option("--plain", "use plain text output")
	.action(async (options: ListWindowOptions & { showCompleted?: boolean; plain?: boolean }) => {
		const listOutput = resolveListOutput(options, milestoneListCommand);
		if (!listOutput) return;
		// Milestones have no interactive view, so every output mode prints text.
		const { listWindow } = listOutput;
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await core.ensureConfigLoaded();

		const [tasks, milestones, archivedMilestones, config] = await Promise.all([
			core.queryTasks({ includeCrossBranch: false }),
			core.filesystem.listMilestones(),
			core.filesystem.listArchivedMilestones(),
			core.filesystem.loadConfig(),
		]);

		const statuses = config?.statuses ?? ["To Do", "In Progress", "Done"];
		const archivedMilestoneIds = collectArchivedMilestoneKeys(archivedMilestones, milestones);
		const buckets = buildMilestoneBuckets(tasks, milestones, statuses, { archivedMilestoneIds, archivedMilestones });
		const active = buckets.filter((bucket) => !bucket.isNoMilestone && !bucket.isCompleted);
		const completed = buckets.filter((bucket) => !bucket.isNoMilestone && bucket.isCompleted);

		const formatBucket = (bucket: (typeof buckets)[number]) => {
			const id = bucket.milestone ?? bucket.label;
			const label = bucket.label;
			const milestone = [...milestones, ...archivedMilestones].find(
				(candidate) => milestoneKey(candidate.id) === milestoneKey(id),
			);
			const dueDate = milestone?.dueDate ? `, due ${formatUtcDateForDisplay(milestone.dueDate)}` : "";
			return `  ${id}: ${label} (${bucket.doneCount}/${bucket.total} done${dueDate})`;
		};

		const showCompleted = Boolean(options.showCompleted || process.argv.includes("--show-completed"));
		const listedMilestones = showCompleted ? [...active, ...completed] : active;
		// Section headings keep their full counts.
		printListWindow(listedMilestones, listWindow, (listed, page) => {
			const prints = milestoneSectionsInWindow(page, active.length, showCompleted && completed.length > 0);
			const sections: string[] = [];
			if (prints.active) {
				const activeRows =
					active.length === 0 ? ["  (none)"] : listed.filter((bucket) => !bucket.isCompleted).map(formatBucket);
				sections.push([`Active milestones (${active.length}):`, ...activeRows].join("\n"));
			}
			if (prints.completed) {
				const completedRows =
					completed.length === 0
						? ["  (none)"]
						: showCompleted
							? listed.filter((bucket) => bucket.isCompleted).map(formatBucket)
							: ["  (collapsed, use --show-completed to list)"];
				sections.push([`Completed milestones (${completed.length}):`, ...completedRows].join("\n"));
			}
			console.log(sections.join("\n\n"));
		});
	});

addHelpSchema(milestoneCmd.command("add <name>"), {
	reads: "Active milestone files for duplicate and alias validation",
	required: [{ name: "name", type: "String", description: "Milestone name/title, trimmed before storage" }],
	optional: [
		{ name: "description", type: "Markdown", description: "Optional milestone description" },
		{ name: "due-date", type: "date", description: "Optional milestone due date (YYYY-MM-DD)" },
	],
	writes: "Creates a milestone markdown file in the active milestones directory",
	output: "Created milestone title and ID",
	examples: ['backlog milestone add "Release 1.0"', 'backlog milestone add "Beta" --description "Beta scope"'],
})
	.description("add a milestone file")
	.option("-d, --description <text>", "milestone description")
	.option("--due-date <date>", "set due date (YYYY-MM-DD)")
	.action(async (name: string, options: { description?: string; dueDate?: string }) => {
		await runMilestoneMutation((handlers) =>
			handlers.addMilestone({ name, description: options.description, dueDate: options.dueDate }),
		);
	});

addHelpSchema(milestoneCmd.command("rename <from> <to>"), {
	reads: "Active and archived milestone files, plus local tasks when task updates are enabled",
	required: [
		{ name: "from", type: "Milestone ID or title", description: "Existing active milestone to rename" },
		{ name: "to", type: "String", description: "New milestone title; checked for alias conflicts" },
	],
	optional: [
		{
			name: "update-tasks",
			type: "Boolean",
			description: "Update local task milestone references; default true, disable with --no-update-tasks",
		},
		{ name: "due-date", type: "date", description: "Set the milestone due date (YYYY-MM-DD)" },
		{ name: "clear-due-date", type: "Boolean", description: "Clear the milestone due date" },
	],
	writes: "Renames the milestone file and, by default, updates matching local task milestone values",
	output: "Rename summary, task update count, and file move path when changed",
	examples: [
		'backlog milestone rename "Release 1.0" "Release 2.0"',
		'backlog milestone rename m-1 "Release 2.0" --no-update-tasks',
	],
})
	.description("rename a milestone file and update local tasks by default")
	.option("--no-update-tasks", "do not update local tasks that reference the milestone")
	.option("--due-date <date>", "set due date (YYYY-MM-DD)")
	.option("--clear-due-date", "clear milestone due date")
	.action(
		async (from: string, to: string, options: { updateTasks?: boolean; dueDate?: string; clearDueDate?: boolean }) => {
			if (options.dueDate !== undefined && options.clearDueDate) {
				console.error("Cannot use --due-date and --clear-due-date together.");
				process.exitCode = 1;
				return;
			}
			await runMilestoneMutation((handlers) =>
				handlers.renameMilestone({
					from,
					to,
					updateTasks: options.updateTasks !== false,
					dueDate: options.clearDueDate ? null : options.dueDate,
				}),
			);
		},
	);

addHelpSchema(milestoneCmd.command("remove <name>"), {
	reads: "Active and archived milestone files, plus local tasks unless task handling is keep",
	required: [{ name: "name", type: "Milestone ID or title", description: "Active milestone to remove" }],
	optional: [
		{
			name: "task-handling",
			type: choiceType(["clear", "keep", "reassign"]),
			description: "How to handle matching local task milestone values; default clear",
		},
		{
			name: "reassign-to",
			type: "Milestone ID or title",
			description: "Required when task-handling is reassign; target must be an active milestone",
		},
	],
	writes: "Moves the milestone file to the archived milestones directory and may clear or reassign local tasks",
	output: "Removal summary and task handling count",
	examples: [
		'backlog milestone remove "Release 1.0"',
		'backlog milestone remove "Release 1.0" --task-handling keep',
		'backlog milestone remove "Release 1.0" --task-handling reassign --reassign-to "Release 2.0"',
	],
})
	.description("remove a milestone file and clear, keep, or reassign matching tasks")
	.option("--task-handling <mode>", "how to handle matching tasks (clear|keep|reassign)", "clear")
	.option("--reassign-to <milestone>", "target milestone when --task-handling reassign")
	.action(async (name: string, options: { taskHandling?: string; reassignTo?: string }) => {
		const taskHandling = parseMilestoneTaskHandling(options.taskHandling);
		if (!taskHandling) {
			console.error(`Invalid task handling: ${options.taskHandling}. Valid values are: clear, keep, reassign`);
			process.exitCode = 1;
			return;
		}

		await runMilestoneMutation((handlers) =>
			handlers.removeMilestone({
				name,
				taskHandling,
				reassignTo: options.reassignTo,
			}),
		);
	});

addHelpSchema(milestoneCmd.command("archive <name>"), {
	reads: "Active milestone files",
	required: [{ name: "name", type: "Milestone ID or title", description: "Milestone to archive" }],
	optional: [],
	writes: "Moves a milestone file into the archived milestones directory",
	output: "Archive confirmation text",
	examples: ["backlog milestone archive m-1"],
})
	.description("archive a milestone by id or title")
	.action(async (name: string) => {
		await runMilestoneMutation((handlers) => handlers.archiveMilestone({ name }));
	});

const boardCmd = program.command("board");

function addBoardOptions(cmd: Command) {
	return cmd
		.option("-l, --layout <layout>", "board layout (horizontal|vertical)", "horizontal")
		.option("--vertical", "use vertical layout (shortcut for --layout vertical)")
		.option("-m, --milestones", "group tasks by milestone");
}

async function handleBoardView(options: { layout?: string; vertical?: boolean; milestones?: boolean }) {
	const initialContext = await findBacklogContext(await requireRuntimeCwd());
	if (initialContext?.kind === "workspace") {
		if (!process.stdout.isTTY || !process.stdin.isTTY) {
			throw new Error(PROJECT_SELECTION_REQUIRED);
		}
		const { runSuperprojectBoardTui } = await import("./ui/superproject-session.ts");
		await runSuperprojectBoardTui(initialContext.root, options);
		return;
	}
	if (
		process.env.BACKLOG_SUPERPROJECT_ROOT &&
		process.env.BACKLOG_ACTIVE_SUBPROJECT &&
		process.env.BACKLOG_ACTIVE_SUBPROJECT !== "."
	) {
		if (!process.stdout.isTTY || !process.stdin.isTTY) {
			throw new Error("Board view requires an interactive terminal.");
		}
		const { openSubprojectUnifiedSession } = await import("./ui/superproject-session.ts");
		await openSubprojectUnifiedSession(
			process.env.BACKLOG_SUPERPROJECT_ROOT,
			process.env.BACKLOG_ACTIVE_SUBPROJECT,
			"kanban",
			undefined,
			options.milestones,
		);
		return;
	}
	const cwd = await requireProjectRoot();
	const core = new Core(cwd);
	const config = await core.filesystem.loadConfig();

	const statuses = config?.statuses || [];

	// Use unified view for Tab switching support
	const { runUnifiedView } = await import("./ui/unified-view.ts");
	await runUnifiedView({
		core,
		initialView: "kanban",
		milestoneMode: options.milestones,
		tasksLoader: async (updateProgress) => {
			const [tasks, milestoneEntities, archivedMilestones] = await Promise.all([
				core.loadTasks((msg) => {
					updateProgress(msg);
				}),
				core.filesystem.listMilestones(),
				core.filesystem.listArchivedMilestones(),
			]);
			const resolveMilestoneAlias = (value?: string): string => {
				const normalized = (value ?? "").trim();
				if (!normalized) {
					return "";
				}
				const key = normalized.toLowerCase();
				const looksLikeMilestoneId = /^\d+$/.test(normalized) || /^m-\d+$/i.test(normalized);
				const canonicalInputId = looksLikeMilestoneId
					? `m-${String(Number.parseInt(normalized.replace(/^m-/i, ""), 10))}`
					: null;
				const aliasKeys = new Set<string>([key]);
				if (/^\d+$/.test(normalized)) {
					const numericAlias = String(Number.parseInt(normalized, 10));
					aliasKeys.add(numericAlias);
					aliasKeys.add(`m-${numericAlias}`);
				} else {
					const idMatch = normalized.match(/^m-(\d+)$/i);
					if (idMatch?.[1]) {
						const numericAlias = String(Number.parseInt(idMatch[1], 10));
						aliasKeys.add(numericAlias);
						aliasKeys.add(`m-${numericAlias}`);
					}
				}
				const idMatchesAlias = (milestoneId: string): boolean => {
					const idKey = milestoneId.trim().toLowerCase();
					if (aliasKeys.has(idKey)) {
						return true;
					}
					const idMatch = milestoneId.trim().match(/^m-(\d+)$/i);
					if (!idMatch?.[1]) {
						return false;
					}
					const numericAlias = String(Number.parseInt(idMatch[1], 10));
					return aliasKeys.has(numericAlias) || aliasKeys.has(`m-${numericAlias}`);
				};
				const findIdMatch = (milestones: Milestone[]): Milestone | undefined => {
					const rawExactMatch = milestones.find((milestone) => milestone.id.trim().toLowerCase() === key);
					if (rawExactMatch) {
						return rawExactMatch;
					}
					if (canonicalInputId) {
						const canonicalRawMatch = milestones.find(
							(milestone) => milestone.id.trim().toLowerCase() === canonicalInputId,
						);
						if (canonicalRawMatch) {
							return canonicalRawMatch;
						}
					}
					return milestones.find((milestone) => idMatchesAlias(milestone.id));
				};

				const activeIdMatch = findIdMatch(milestoneEntities);
				if (activeIdMatch) {
					return activeIdMatch.id;
				}
				if (looksLikeMilestoneId) {
					const archivedIdMatch = findIdMatch(archivedMilestones);
					if (archivedIdMatch) {
						return archivedIdMatch.id;
					}
				}
				const activeTitleMatches = milestoneEntities.filter(
					(milestone) => milestone.title.trim().toLowerCase() === key,
				);
				if (activeTitleMatches.length === 1) {
					return activeTitleMatches[0]?.id ?? normalized;
				}
				if (activeTitleMatches.length > 1) {
					return normalized;
				}
				const archivedIdMatch = findIdMatch(archivedMilestones);
				if (archivedIdMatch) {
					return archivedIdMatch.id;
				}
				const archivedTitleMatches = archivedMilestones.filter(
					(milestone) => milestone.title.trim().toLowerCase() === key,
				);
				if (archivedTitleMatches.length === 1) {
					return archivedTitleMatches[0]?.id ?? normalized;
				}
				return normalized;
			};
			const archivedKeys = new Set(collectArchivedMilestoneKeys(archivedMilestones, milestoneEntities));
			const normalizedTasks =
				archivedKeys.size > 0
					? tasks.map((task) => {
							const key = milestoneKey(resolveMilestoneAlias(task.milestone));
							if (!key || !archivedKeys.has(key)) {
								return task;
							}
							return { ...task, milestone: undefined };
						})
					: tasks;
			return {
				tasks: normalizedTasks.map((t) => ({ ...t, status: t.status || "" })),
				statuses,
			};
		},
	});
}

addBoardOptions(boardCmd).description("display tasks in a Kanban board").action(handleBoardView);

addBoardOptions(boardCmd.command("view").description("display tasks in a Kanban board")).action(handleBoardView);

boardCmd
	.command("export [filename]")
	.description("export kanban board to markdown file")
	.option("--force", "overwrite existing file without confirmation")
	.option("--readme", "export to README.md with markers")
	.option("--export-version <version>", "version to include in the export")
	.action(async (filename, options) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const config = await core.filesystem.loadConfig();
		const statuses = config?.statuses || [];
		if (await printDuplicateIntegrityWarning(core)) return;

		// Load tasks with progress tracking
		const loadingScreen = await createLoadingScreen("Loading tasks for export");

		let finalTasks: Task[];
		try {
			// Use the shared Core method for loading board tasks
			finalTasks = await core.loadTasks((msg) => {
				loadingScreen?.update(msg);
			});

			loadingScreen?.update(`Total tasks: ${finalTasks.length}`);

			// Close loading screen before export
			loadingScreen?.close();

			// Get project name from config or use directory name
			const { basename } = await import("node:path");
			const projectName = config?.projectName || basename(cwd);

			if (options.readme) {
				// Use version from option if provided, otherwise use the CLI version
				const exportVersion = options.exportVersion || version;
				await updateReadmeWithBoard(finalTasks, statuses, projectName, exportVersion);
				console.log("Updated README.md with Kanban board.");
			} else {
				// Use filename argument or default to Backlog.md
				const outputFile = filename || "Backlog.md";
				const outputPath = resolve(cwd, outputFile as string);

				// Check if file exists and handle overwrite confirmation
				const fileExists = await Bun.file(outputPath).exists();
				if (fileExists && !options.force) {
					const rl = createInterface({ input });
					try {
						const answer = await rl.question(`File "${outputPath}" already exists. Overwrite? (y/N): `);
						if (!answer.toLowerCase().startsWith("y")) {
							console.log("Export cancelled.");
							return;
						}
					} finally {
						rl.close();
					}
				}

				await exportKanbanBoardToFile(finalTasks, statuses, outputPath, projectName, options.force || !fileExists);
				console.log(`Exported board to ${outputPath}`);
			}
		} catch (error) {
			loadingScreen?.close();
			throw error;
		}
	});

function registerRecordCommands(parent: Command) {
	const docCmd = parent.command("doc");
	const decisionCmd = parent.command("decision");
	async function getCore() {
		const context = await findBacklogContext(await requireRuntimeCwd());
		if (context?.kind === "workspace") return await openWorkspaceRecords(context.root);
		if (process.env.BACKLOG_SUPERPROJECT_ROOT && process.env.BACKLOG_ACTIVE_SUBPROJECT === ".") {
			return await openWorkspaceRecords(process.env.BACKLOG_SUPERPROJECT_ROOT);
		}
		return new Core(await requireProjectRoot());
	}

	addHelpSchema(decisionCmd.command("promote <decisionId>"), {
		required: [
			{
				name: "decisionId",
				type: "Decision ID",
				description: "Decision in the source project to move up to this workspace",
			},
		],
		optional: [{ name: "project", type: "Workspace project ID", description: "Source project holding the decision" }],
		writes: "Moves the decision file from the source project into the workspace decisions directory",
		output: "Confirmation with source project, original ID, and workspace decision ID",
		examples: ["backlog decision promote decision-1 --project shop-fe"],
	})
		.description("move a project decision up into this workspace")
		.action(async (decisionId: string) => {
			const project = program.opts().project;
			if (typeof project !== "string" || !project.trim() || project.trim() === ".") {
				throw new Error("Pass --project <project> to name the source project.");
			}
			const decision = await promoteWorkspaceDecision(await resolveWorkspaceTarget(), project, decisionId);
			console.log(`Promoted ${project}/${decisionId} to workspace as ${decision.id}.`);
		});

	addHelpSchema(decisionCmd.command("demote <decisionId>"), {
		required: [
			{
				name: "decisionId",
				type: "Decision ID",
				description: "Workspace decision to move down into a workspace project",
			},
		],
		optional: [
			{
				name: "project",
				type: "Workspace project ID",
				description: "Destination project; defaults to source_project when previously promoted",
			},
		],
		writes: "Moves the decision file from the workspace decisions directory into the target project",
		output: "Confirmation with workspace ID, destination project, and project decision ID",
		examples: ["backlog decision demote decision-1", "backlog decision demote decision-1 --project shop-fe"],
	})
		.description("move a workspace decision down into a workspace project")
		.action(async (decisionId: string) => {
			const project = program.opts().project;
			if (project === ".") {
				throw new Error("Pass a child workspace project with --project <project>, not --project .");
			}
			const result = await demoteWorkspaceDecision(
				await resolveWorkspaceTarget(),
				decisionId,
				typeof project === "string" && project.trim() ? project : undefined,
			);
			console.log(`Demoted ${decisionId} to ${result.projectId}/${result.decision.id}.`);
		});

	addHelpSchema(docCmd.command("promote <docId>"), {
		required: [
			{
				name: "docId",
				type: "Document ID",
				description: "Managed document in the source project to move up to this workspace",
			},
		],
		optional: [{ name: "project", type: "Workspace project ID", description: "Source project holding the document" }],
		writes:
			"Moves the managed document file and any exclusively referenced backlog/assets files from the source project into the workspace docs directory",
		output: "Confirmation with source project, original ID, and workspace document ID",
		examples: ["backlog doc promote doc-1 --project shop-fe"],
	})
		.description("move a project document up into this workspace")
		.action(async (docId: string) => {
			const project = program.opts().project;
			if (typeof project !== "string" || !project.trim() || project.trim() === ".") {
				throw new Error("Pass --project <project> to name the source project.");
			}
			const document = await promoteWorkspaceDocument(await resolveWorkspaceTarget(), project, docId);
			console.log(`Promoted ${project}/${docId} to workspace as ${document.id}.`);
		});

	addHelpSchema(docCmd.command("demote <docId>"), {
		required: [
			{
				name: "docId",
				type: "Document ID",
				description: "Workspace managed document to move down into a workspace project",
			},
		],
		optional: [
			{
				name: "project",
				type: "Workspace project ID",
				description: "Destination project; defaults to source_project when previously promoted",
			},
		],
		writes:
			"Moves the managed document file and any exclusively referenced backlog/assets files from the workspace docs directory into the target project",
		output: "Confirmation with workspace ID, destination project, and project document ID",
		examples: ["backlog doc demote doc-1", "backlog doc demote doc-1 --project shop-fe"],
	})
		.description("move a workspace document down into a workspace project")
		.action(async (docId: string) => {
			const project = program.opts().project;
			if (project === ".") {
				throw new Error("Pass a child workspace project with --project <project>, not --project .");
			}
			const result = await demoteWorkspaceDocument(
				await resolveWorkspaceTarget(),
				docId,
				typeof project === "string" && project.trim() ? project : undefined,
			);
			console.log(`Demoted ${docId} to ${result.projectId}/${result.document.id}.`);
		});

	addHelpSchema(docCmd.command("create <title>"), {
		required: [{ name: "title", type: "String", description: "Document title" }],
		optional: [
			{
				name: "path",
				type: "Docs-relative path",
				description: "Subdirectory under backlog/docs; absolute paths and .. are rejected",
			},
			{ name: "type", type: choiceType(DOCUMENT_TYPE_VALUES), description: "Document type" },
			{ name: "tags", type: "Comma-separated strings", description: "Document tags" },
			{ name: "content", type: "Markdown", description: "Initial document body" },
			{ name: "plain", type: "Boolean", description: "Use plain text output" },
		],
		writes: "Creates a document markdown file under the configured docs directory",
		output: "Created document ID and path",
		examples: ['backlog doc create "API Guidelines" -p guides/api -c "# API Guidelines"'],
	})
		.option("-p, --path <path>")
		.option("-t, --type <type>", `document type (${DOCUMENT_TYPE_VALUES.join(", ")})`)
		.option("--tags <tags>", "set tags (comma-separated or use multiple times)", createMultiValueAccumulator())
		.option("-c, --content <content>", "initial markdown body")
		// Accepted so agent guidance that always passes --plain works; create output is already plain text.
		.option("--plain", "use plain text output")
		.action(async (title: string, options) => {
			const core = await getCore();
			const document = await core.createDocumentFromInput({
				title: title as string,
				type: (options.type || "other") as DocType["type"],
				path: options.path,
				content: typeof options.content === "string" ? options.content : "",
				...(options.tags !== undefined && { tags: parseDelimitedStringList(options.tags) ?? [] }),
			});
			console.log(`Created document ${document.id}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.backlogDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("edit <docId>"), {
		required: [
			{
				name: "docId",
				type: "Document ID or docs-relative Markdown path",
				description: "For ordinary Markdown files, prefix the exact docs-relative path with ./",
			},
		],
		optional: [
			{ name: "title", type: "String", description: "Replacement title" },
			{ name: "content", type: "Markdown", description: "Replacement document body" },
			{ name: "path", type: "Docs-relative path", description: "Move document under backlog/docs" },
			{ name: "type", type: choiceType(DOCUMENT_TYPE_VALUES), description: "Document type" },
			{ name: "tags", type: "Comma-separated strings", description: "Replacement tags" },
			{ name: "plain", type: "Boolean", description: "Use plain text output" },
		],
		writes:
			"Updates title or content for any document. Managed documents also support type, tags and moving to a different folder.",
		output: "Updated document ID or docs-relative filename, and path",
		examples: [
			'backlog doc edit doc-1 --content "Updated markdown"',
			'backlog doc edit ./guides/README.md --title "Guide"',
			"backlog doc edit doc-1 -p guides",
		],
	})
		.description("edit a document")
		.option("--title <title>", "update document title")
		.option("--content <content>", "replace document markdown content")
		.option("-p, --path <path>", "move document under a docs-relative path (absolute paths and .. are rejected)")
		.option("-t, --type <type>", `document type (${DOCUMENT_TYPE_VALUES.join(", ")})`)
		.option("--tags <tags>", "set tags (comma-separated or use multiple times)", createMultiValueAccumulator())
		.option("--plain", "use plain text output")
		.action(async (docId: string, options) => {
			const core = await getCore();
			const document = await core.updateDocumentFromInput({
				id: docId,
				title: options.title,
				content: options.content,
				type: options.type,
				path: options.path,
				...(options.tags !== undefined && { tags: parseDelimitedStringList(options.tags) ?? [] }),
			});

			console.log(`Updated document ${documentSelector(document)}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.backlogDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("adopt <filePath>"), {
		required: [
			{
				name: "filePath",
				type: "Docs-relative Markdown path",
				description: "Ordinary Markdown file under backlog/docs (for example ./guides/README.md)",
			},
		],
		optional: [
			{ name: "title", type: "String", description: "Override adopted document title" },
			{ name: "type", type: choiceType(DOCUMENT_TYPE_VALUES), description: "Document type" },
			{ name: "tags", type: "Comma-separated strings", description: "Initial tags" },
			{ name: "plain", type: "Boolean", description: "Use plain text output" },
		],
		writes:
			"Assigns a managed doc-N ID, writes standard frontmatter while preserving unknown frontmatter keys, and renames the file to doc-N - Title.md in its folder",
		output: "Adopted document ID and path",
		examples: ["backlog doc adopt ./guides/README.md", 'backlog doc adopt ./notes.md --title "Architecture" -t guide'],
	})
		.description("adopt an ordinary Markdown file in docs as an ID-managed document")
		.option("--title <title>", "set adopted document title")
		.option("-t, --type <type>", `document type (${DOCUMENT_TYPE_VALUES.join(", ")})`)
		.option("--tags <tags>", "set tags (comma-separated or use multiple times)", createMultiValueAccumulator())
		.option("--plain", "use plain text output")
		.action(async (filePath: string, options) => {
			const core = await getCore();
			const document = await core.adoptDocument(filePath, {
				title: options.title,
				type: options.type,
				...(options.tags !== undefined && { tags: parseDelimitedStringList(options.tags) ?? [] }),
			});
			console.log(`Adopted document ${document.id}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.backlogDirName}/docs/${document.path}`);
			}
		});

	/**
	 * The action of `doc archive|restore|delete` and `decision archive|restore|delete`: runs the core
	 * operation for the kind and prints the lines core describes for the change. An ID that no record
	 * of the kind claims is answered with the kind's not-found message.
	 */
	async function changeContentRecord(
		kind: ContentRecordKind,
		operation: "archive" | "restore" | "delete",
		id: string,
	): Promise<void> {
		const core = await getCore();
		const operations = {
			archive: () => core.archiveContentRecord(kind, id),
			restore: () => core.restoreContentRecord(kind, id),
			delete: () => core.deleteContentRecord(kind, id),
		};
		const result = await operations[operation]();
		if (!result) {
			throw new Error(CONTENT_RECORD_WORDS[kind].notFound(id));
		}
		for (const line of describeContentRecordChange(kind, operation, result)) {
			console.log(line);
		}
	}

	addHelpSchema(docCmd.command("archive <docId>"), {
		required: [{ name: "docId", type: "Document ID", description: "Document to archive" }],
		optional: [],
		writes:
			"Moves the document's file, unchanged, to the same relative path under backlog/archive/docs. Its ID stays reserved. The document stays viewable with doc view, becomes read-only, and leaves doc list and search. No task or draft is changed.",
		output: "Archive confirmation text, followed by the tasks and drafts whose documentation list names the moved file",
		examples: ["backlog doc archive doc-1"],
	})
		.description("move a document into the archive, keeping its ID reserved")
		.action((docId: string) => changeContentRecord("document", "archive", docId));

	addHelpSchema(docCmd.command("restore <docId>"), {
		required: [{ name: "docId", type: "Document ID", description: "Archived document to restore" }],
		optional: [],
		writes:
			"Moves an archived document's file, unchanged, from backlog/archive/docs back to the same relative path under backlog/docs. It keeps its ID and can be listed, searched and edited again. A file already at that path is never replaced. No task or draft is changed.",
		output:
			"Restore confirmation text, followed by the tasks and drafts whose documentation list names the archive path the file left",
		examples: ["backlog doc restore doc-1"],
	})
		.description("move an archived document back to the docs folder")
		.action((docId: string) => changeContentRecord("document", "restore", docId));

	addHelpSchema(docCmd.command("delete <docId>"), {
		required: [{ name: "docId", type: "Document ID", description: "Archived document to delete" }],
		optional: [],
		writes:
			"Permanently removes an archived document's file from backlog/archive/docs; a file that is a symbolic link is removed as a link. A document must be archived first (backlog doc archive). There is no prompt. Its ID is released once no other file and no committed file on any branch still uses the number. No task or draft is changed.",
		output:
			"Delete confirmation text, followed by the tasks and drafts whose documentation list names the removed file, by its archive path or by the path it had before it was archived",
		examples: ["backlog doc archive doc-1", "backlog doc delete doc-1"],
	})
		.description("permanently delete an archived document, releasing its ID")
		.action((docId: string) => changeContentRecord("document", "delete", docId));

	async function showDocument(core: Core, selector: string, plain: boolean): Promise<boolean> {
		const document = await core.getDocument(selector);
		if (!document) return false;
		if (document.kind === "file" && !plain) {
			await viewMarkdownDocument(document, (changes) =>
				core.updateDocumentFromInput({ id: document.path, selectorKind: "file", ...changes }),
			);
			return true;
		}
		const content = await core.getDocumentViewText(document);
		if (content === null) return false;
		if (plain) console.log(content);
		else await scrollableViewer(content);
		return true;
	}

	const docListCommand = addHelpSchema(docCmd.command("list"), {
		reads: "Documents under the configured docs directory (or across workspace projects at a workspace root)",
		required: [],
		optional: [
			{ name: "archived", type: "Boolean", description: "List archived documents instead of active ones" },
			{
				name: "type",
				type: choiceType(DOCUMENT_TYPE_VALUES, { multiple: true }),
				description: "Filter by document type",
			},
			{ name: "search", type: "String", description: "Filter by substring in ID, title, tags, or content" },
			...LIST_WINDOW_HELP_FIELDS,
			{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output: `Document selectors (ID or exact docs-relative path) and titles, ordered by title; versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}`,
		examples: [
			"backlog doc list --plain",
			"backlog doc list --json",
			"backlog doc list --archived --plain",
			"backlog doc list --max-count 20 --plain",
		],
	});
	addListWindowOptions(docListCommand)
		.option("--archived", "list archived documents instead of active ones")
		.option(
			"-t, --type <type>",
			"filter by document type (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "filter documents by text in selector, title, tags, or content")
		.option("--plain", "use plain text output instead of interactive UI")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options) => {
			const listOutput = resolveListOutput(
				{ ...options, ...(options.json ? {} : { plain: isPlainRequested(options) }) },
				docListCommand,
			);
			if (!listOutput) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDocumentList(initialContext.root, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await getCore();
			let docs = options.archived ? await core.listArchivedDocuments() : await core.listDocuments();
			const wantedTypes = (parseDelimitedStringList(options.type) ?? []).map((t) => t.toLowerCase());
			if (wantedTypes.length > 0) {
				docs = docs.filter((doc) => doc.type && wantedTypes.includes(doc.type.toLowerCase()));
			}
			const searchNeedle = typeof options.search === "string" ? options.search.trim().toLowerCase() : "";
			if (searchNeedle) {
				docs = docs.filter((doc) =>
					[documentSelector(doc), doc.title, ...(doc.tags ?? []), doc.rawContent ?? ""]
						.join(" ")
						.toLowerCase()
						.includes(searchNeedle),
				);
			}

			if (outputMode === "json") {
				const page = selectListWindow(docs, listWindow);
				const docsDir = options.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
				printJson(documentListJson(page.items, core.filesystem.rootDir, docsDir, page));
				return;
			}

			// Plain text output for non-interactive environments
			if (outputMode !== "interactive" || docs.length === 0) {
				printListWindow(docs, listWindow, (windowDocs) => {
					if (windowDocs.length === 0) console.log("No docs found.");
					for (const d of windowDocs) {
						console.log(documentListRow(d));
					}
				});
				return;
			}

			// Interactive UI
			const selected = await genericSelectList("Select a document", docs, {
				itemRenderer: (doc) => blessed.helpers.escape(documentListRow(doc)),
			});
			if (selected) await showDocument(core, documentSelector(selected), false);
		});

	const docSearchCommand = addHelpSchema(docCmd.command("search <query>"), {
		reads: "Documents under the configured docs directory using the shared fuzzy search index",
		writes: "None; this is a read-only command",
		required: [{ name: "query", type: "String", description: "Search text, 1-200 characters" }],
		optional: [
			{
				name: "limit",
				type: "Integer",
				description: `Maximum matching documents to return, 1-${DOCUMENT_SEARCH_LIMIT_MAX}`,
			},
			...LIST_WINDOW_HELP_FIELDS,
			{ name: "plain", type: "Boolean", description: "Use plain text output (the default)" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output: `Plain text Documents list with selector, title, score, and a follow-up doc view command, or versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}`,
		examples: [
			'backlog doc search "architecture"',
			'backlog doc search "architecture" --json',
			'backlog doc search "runbook" --limit 5',
			'backlog doc search "runbook" --max-count 5 --skip 5',
		],
	}).option("-l, --limit <number>", `limit results returned (1-${DOCUMENT_SEARCH_LIMIT_MAX})`);
	addListWindowOptions(docSearchCommand)
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.description("search documents using the shared fuzzy index")
		.action(async (query: string, options) => {
			const normalizedQuery = query.trim();
			if (normalizedQuery.length === 0) {
				console.error('Query is required. Provide non-empty text, for example: backlog doc search "architecture"');
				process.exitCode = 1;
				return;
			}
			if (normalizedQuery.length > DOCUMENT_SEARCH_QUERY_MAX_LENGTH) {
				console.error(`Query must be ${DOCUMENT_SEARCH_QUERY_MAX_LENGTH} characters or fewer.`);
				process.exitCode = 1;
				return;
			}

			const limit = parseDocumentSearchLimit(options.limit);
			if (limit === null) {
				return;
			}
			const listOutput = resolveListOutput(options, docSearchCommand);
			if (!listOutput) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDocumentSearch(initialContext.root, normalizedQuery, { limit }, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;

			const core = await getCore();
			const searchService = await core.getSearchService();
			const contentStore = await core.getContentStore();
			const cleanup = () => {
				searchService.dispose();
				contentStore.dispose();
			};

			const command = "backlog doc";
			const results = searchService
				.search({
					query: normalizedQuery,
					limit,
					types: ["document"],
				})
				.filter(isDocumentSearchResult);

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				printJson(documentSearchJson(page.items, core.filesystem.rootDir, core.filesystem.docsDir, page));
				cleanup();
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printDocumentSearchResults(windowResults, normalizedQuery, command),
			);
			cleanup();
		});

	// Document view command
	addHelpSchema(docCmd.command("view <docId>"), {
		reads: "Document metadata and markdown body",
		required: [
			{
				name: "docId",
				type: "Document ID or docs-relative Markdown path",
				description: "Use a managed ID or prefix the exact docs-relative file path with ./",
			},
		],
		optional: [
			{ name: "plain", type: "Boolean", description: "Use text output instead of interactive UI" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output: "Document metadata and markdown content, or versioned JSON with --json",
		examples: [
			"backlog doc view doc-1",
			"backlog doc view doc-1 --json",
			"backlog doc view ./guides/README.md --plain",
		],
	})
		.description("view a document")
		.option("--plain", "use plain text output instead of interactive UI")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (docId: string, options) => {
			if (options.plain && options.json) {
				getReadOutputMode(options);
				return;
			}
			try {
				const initialContext = await findBacklogContext(await requireRuntimeCwd());
				if (initialContext?.kind === "workspace") {
					const resolved = await resolveSuperprojectDocumentForView(initialContext.root, docId);
					if (resolved.kind === "not-found") {
						console.error(`Document ${docId} not found across workspace projects.`);
						process.exitCode = 1;
						return;
					}
					if (resolved.kind === "ambiguous") {
						console.error(
							`Document ${docId} exists in multiple projects (${resolved.subprojects.join(", ")}). Pass --project <project> to choose one.`,
						);
						process.exitCode = 1;
						return;
					}
					if (options.json) {
						const detail = await resolved.core.getDocumentDetail(docId);
						if (!detail) {
							console.error(`Document ${docId} not found across workspace projects.`);
							process.exitCode = 1;
							return;
						}
						const docsDir = detail.document.archived
							? resolved.core.filesystem.archiveDocsDir
							: resolved.core.filesystem.docsDir;
						printJson({
							project: resolved.scope.id,
							treePath: resolved.scope.treePath,
							projectName: resolved.projectName,
							...documentViewJson(detail, resolved.scope.root, docsDir),
						});
						return;
					}
					await showDocument(resolved.core, docId, isPlainRequested(options) || shouldAutoPlain);
					return;
				}

				const core = await getCore();
				if (options.json) {
					const detail = await core.getDocumentDetail(docId);
					if (!detail) {
						console.error(`Document ${docId} not found.`);
						process.exitCode = 1;
						return;
					}
					const docsDir = detail.document.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
					printJson(documentViewJson(detail, core.filesystem.rootDir, docsDir));
					return;
				}
				if (!(await showDocument(core, docId, isPlainRequested(options) || shouldAutoPlain))) {
					console.error(`Document ${docId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				process.exitCode = 1;
				console.error(error instanceof Error ? error.message : String(error));
			}
		});

	const decisionSectionHelpFields = [
		{ name: "context", type: "Markdown", description: "Replace Context; empty text clears it, omission keeps it" },
		{ name: "decision", type: "Markdown", description: "Replace Decision; empty text clears it, omission keeps it" },
		{
			name: "consequences",
			type: "Markdown",
			description: "Replace Consequences; empty text clears it, omission keeps it",
		},
		{
			name: "alternatives",
			type: "Markdown",
			description: "Replace Alternatives; empty text clears it, omission keeps it",
		},
	];

	function addDecisionSectionOptions(command: Command): Command {
		return command
			.option("--context <text>", "replace Context (multi-line: use real newlines); empty text clears it")
			.option("--decision <text>", "replace Decision (multi-line: use real newlines); empty text clears it")
			.option("--consequences <text>", "replace Consequences (multi-line: use real newlines); empty text clears it")
			.option("--alternatives <text>", "replace Alternatives (multi-line: use real newlines); empty text clears it");
	}

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("create <title>"), {
			required: [{ name: "title", type: "String", description: "Decision title" }],
			optional: [
				{
					name: "status",
					type: decisionStatusType,
					description: "Defaults to proposed if configured, otherwise the first status",
				},
				...decisionSectionHelpFields,
				{ name: "plain", type: "Boolean", description: "Use plain text output" },
			],
			writes: "Creates a decision markdown file; sections not given are empty",
			output: "Created decision ID",
			examples: [
				'backlog decision create "Use PostgreSQL" --context "Need transactions" --decision "Use PostgreSQL" -s accepted',
			],
		}),
	)
		.description("create a decision")
		.option("-s, --status <status>", "set decision status")
		.option("--plain", "use plain text output")
		.action(async (title: string, options) => {
			const core = await getCore();
			const decision = await core.createDecisionFromInput({
				title,
				status: options.status,
				context: options.context,
				decision: options.decision,
				consequences: options.consequences,
				alternatives: options.alternatives,
			});
			console.log(`Created decision ${decision.id}`);
		});

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("edit <decisionId>"), {
			required: [{ name: "decisionId", type: "Decision ID", description: "Decision to update" }],
			optional: [
				{ name: "title", type: "String", description: "Replacement title" },
				{ name: "status", type: decisionStatusType, description: "New decision status" },
				...decisionSectionHelpFields,
				{
					name: "superseded-by",
					type: "Decision ID",
					description: "Existing replacement decision; empty value to clear; does not change status",
				},
				{ name: "plain", type: "Boolean", description: "Use plain text output" },
			],
			writes: "Updates named decision fields and updated_date when the record changes; preserves other content",
			output: "Updated decision ID",
			examples: [
				'backlog decision edit decision-1 -t "Revised choice" --context "New context" --alternatives ""',
				"backlog decision edit decision-1 -s superseded --superseded-by decision-2",
				'backlog decision edit decision-1 --superseded-by ""',
			],
		}),
	)
		.description("edit decision content, title, status or replacement link")
		.option("-t, --title <title>", "set decision title")
		.option("-s, --status <status>", "set decision status")
		.option("--superseded-by <id>", "set the replacing decision; pass an empty value to clear")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string, options) => {
			const input: DecisionUpdateInput = {
				title: options.title,
				status: options.status,
				supersededBy: options.supersededBy,
				context: options.context,
				decision: options.decision,
				consequences: options.consequences,
				alternatives: options.alternatives,
			};
			if (!Object.values(input).some((value) => value !== undefined)) {
				console.error(
					'Provide at least one edit field. For example: backlog decision edit decision-1 --context "New context"',
				);
				process.exitCode = 1;
				return;
			}
			const core = await getCore();
			const decision = await core.updateDecisionFromInput(decisionId, input);
			console.log(`Updated decision ${decision.id}`);
		});

	addHelpSchema(decisionCmd.command("accept <decisionId>"), {
		required: [{ name: "decisionId", type: "Decision ID", description: "Decision to mark accepted" }],
		optional: [{ name: "plain", type: "Boolean", description: "Use plain text output" }],
		writes: "Transitions the decision to accepted status and clears any superseded_by link",
		output: "Accepted decision ID",
		examples: ["backlog decision accept decision-1"],
	})
		.description("transition an active decision to accepted")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string) => {
			const core = await getCore();
			const decision = await core.acceptDecision(decisionId);
			console.log(`Accepted decision ${decision.id}`);
		});

	addHelpSchema(decisionCmd.command("reject <decisionId>"), {
		required: [{ name: "decisionId", type: "Decision ID", description: "Decision to mark rejected" }],
		optional: [{ name: "plain", type: "Boolean", description: "Use plain text output" }],
		writes: "Transitions the decision to rejected status and clears any superseded_by link",
		output: "Rejected decision ID",
		examples: ["backlog decision reject decision-1"],
	})
		.description("transition an active decision to rejected")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string) => {
			const core = await getCore();
			const decision = await core.rejectDecision(decisionId);
			console.log(`Rejected decision ${decision.id}`);
		});

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("supersede <decisionId> [newTitle]"), {
			required: [{ name: "decisionId", type: "Decision ID", description: "Decision being superseded" }],
			optional: [
				{
					name: "newTitle",
					type: "String",
					description: "Title of a new replacement decision to create atomically (mutually exclusive with --with)",
				},
				{
					name: "with",
					type: "Decision ID",
					description: "Existing replacement decision ID (mutually exclusive with newTitle)",
				},
				{
					name: "status",
					type: decisionStatusType,
					description: "Status for a newly created replacement decision (defaults to accepted when configured)",
				},
				...decisionSectionHelpFields,
				{ name: "plain", type: "Boolean", description: "Use plain text output" },
			],
			writes:
				"Atomically creates or links the replacement decision, prevents supersession cycles, and marks the target decision superseded",
			output: "Superseded decision ID and replacement decision ID",
			examples: [
				"backlog decision supersede decision-1 --with decision-2",
				'backlog decision supersede decision-1 "Use SQLite for embedded mode" --decision "Use SQLite"',
			],
		}),
	)
		.description("supersede a decision with an existing or newly created replacement decision")
		.option("--with <existingDecisionId>", "supersede with an existing decision ID")
		.option("-s, --status <status>", "status for newly created replacement decision")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string, newTitle: string | undefined, options) => {
			const hasNewFields =
				options.status !== undefined ||
				options.context !== undefined ||
				options.decision !== undefined ||
				options.consequences !== undefined ||
				options.alternatives !== undefined;
			if (options.with !== undefined && (newTitle !== undefined || hasNewFields)) {
				console.error(
					"Choose either --with <existingDecisionId> or a new replacement title and section flags, not both.",
				);
				process.exitCode = 1;
				return;
			}
			if (options.with === undefined && !newTitle?.trim()) {
				console.error(
					"Provide either --with <existingDecisionId> or a new replacement title. For example: backlog decision supersede decision-1 --with decision-2",
				);
				process.exitCode = 1;
				return;
			}
			const core = await getCore();
			const result =
				options.with !== undefined
					? await core.supersedeDecision(decisionId, { existingId: String(options.with) })
					: await core.supersedeDecision(decisionId, {
							title: String(newTitle),
							status: options.status,
							context: options.context,
							decision: options.decision,
							consequences: options.consequences,
							alternatives: options.alternatives,
						});
			console.log(
				`Superseded decision ${result.superseded.id} with ${result.successor.id}${result.createdSuccessor ? " (created)" : ""}`,
			);
		});

	addHelpSchema(decisionCmd.command("view <decisionId>"), {
		reads: "Active or archived decision metadata and full Markdown content",
		required: [{ name: "decisionId", type: "Decision ID", description: "Decision to display" }],
		optional: [
			{ name: "plain", type: "Boolean", description: "Use plain text output (the default)" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		writes: "None; this is a read-only command",
		output:
			"ID, title, date, status, lineage, backlinks, last update and content; archived records are marked read-only",
		examples: ["backlog decision view decision-1 --plain", "backlog decision view decision-1 --json"],
	})
		.description("view an active or archived decision")
		.option("--plain", "use plain text output (the default)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (decisionId: string, options) => {
			const mode = getReadOutputMode(options);
			if (!mode) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				const resolved = await resolveSuperprojectDecisionForView(initialContext.root, decisionId);
				if (resolved.kind === "not-found") {
					console.error(`Decision ${decisionId} not found across workspace projects.`);
					process.exitCode = 1;
					return;
				}
				if (resolved.kind === "ambiguous") {
					console.error(
						`Decision ${decisionId} exists in multiple projects (${resolved.subprojects.join(", ")}). Pass --project <project> to choose one.`,
					);
					process.exitCode = 1;
					return;
				}
				const detail = (await resolved.core.getDecisionDetail(resolved.decision.id)) ?? resolved.decision;
				if (mode === "json") {
					printJson({
						project: resolved.scope.id,
						treePath: resolved.scope.treePath,
						projectName: resolved.projectName,
						...decisionViewJson(detail),
					});
				} else {
					console.log(formatDecisionPlainText(detail));
				}
				return;
			}
			const core = await getCore();
			const detail = await core.getDecisionDetail(decisionId);
			if (!detail) {
				console.error(`Decision ${decisionId} not found.`);
				process.exitCode = 1;
				return;
			}
			if (mode === "json") printJson(decisionViewJson(detail));
			else console.log(formatDecisionPlainText(detail));
		});

	addHelpSchema(decisionCmd.command("archive <decisionId>"), {
		required: [{ name: "decisionId", type: "Decision ID", description: "Decision to archive" }],
		optional: [],
		writes:
			"Moves the decision's file, unchanged and under the same name, to backlog/archive/decisions. Its ID stays reserved. The decision becomes read-only and leaves decision list and search. No task or draft is changed.",
		output: "Archive confirmation text, followed by the tasks and drafts whose documentation list names the moved file",
		examples: ["backlog decision archive decision-1"],
	})
		.description("move a decision into the archive, keeping its ID reserved")
		.action((decisionId: string) => changeContentRecord("decision", "archive", decisionId));

	addHelpSchema(decisionCmd.command("restore <decisionId>"), {
		required: [{ name: "decisionId", type: "Decision ID", description: "Archived decision to restore" }],
		optional: [],
		writes:
			"Moves an archived decision's file, unchanged and under the same name, from backlog/archive/decisions back to backlog/decisions. It keeps its ID and is listed again. A file of that name already in backlog/decisions is never replaced. No task or draft is changed.",
		output:
			"Restore confirmation text, followed by the tasks and drafts whose documentation list names the archive path the file left",
		examples: ["backlog decision restore decision-1"],
	})
		.description("move an archived decision back to the decisions folder")
		.action((decisionId: string) => changeContentRecord("decision", "restore", decisionId));

	addHelpSchema(decisionCmd.command("delete <decisionId>"), {
		required: [{ name: "decisionId", type: "Decision ID", description: "Archived decision to delete" }],
		optional: [],
		writes:
			"Permanently removes an archived decision's file from backlog/archive/decisions; a file that is a symbolic link is removed as a link. A decision must be archived first (backlog decision archive). There is no prompt. Its ID is released once no other file and no committed file on any branch still uses the number. No task or draft is changed.",
		output:
			"Delete confirmation text, followed by the tasks and drafts whose documentation list names the removed file, by its archive path or by the path it had before it was archived",
		examples: ["backlog decision archive decision-1", "backlog decision delete decision-1"],
	})
		.description("permanently delete an archived decision, releasing its ID")
		.action((decisionId: string) => changeContentRecord("decision", "delete", decisionId));

	const decisionListCommand = addHelpSchema(decisionCmd.command("list"), {
		reads: "Decisions under the configured decisions directory (or across workspace projects at a workspace root)",
		writes: "None; this is a read-only command",
		required: [],
		optional: [
			{ name: "archived", type: "Boolean", description: "List archived decisions instead of active ones" },
			{ name: "status", type: decisionStatusType, description: "Filter by decision status" },
			{ name: "search", type: "String", description: "Filter by substring in ID, title, status, or content" },
			...LIST_WINDOW_HELP_FIELDS,
			{ name: "plain", type: "Boolean", description: "Use plain text output, which is the default for this command" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output: `Decision list with IDs, titles, and statuses, ordered by ID; versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}; JSON adds total and nextSkip`,
		examples: [
			"backlog decision list --plain",
			"backlog decision list --json",
			"backlog decision list --archived --plain",
			"backlog decision list --max-count 20",
		],
	}).description("list decisions");
	addListWindowOptions(decisionListCommand)
		.option("--archived", "list archived decisions instead of active ones")
		.option(
			"-s, --status <status>",
			"filter by decision status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "filter decisions by text in ID, title, status, or content")
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options) => {
			const listOutput = resolveListOutput(options, decisionListCommand);
			if (!listOutput) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDecisionList(initialContext.root, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await getCore();
			let decisions = options.archived ? await core.listArchivedDecisions() : await core.listDecisions();
			const wantedStatuses = (parseDelimitedStringList(options.status) ?? []).map((s) => s.toLowerCase());
			if (wantedStatuses.length > 0) {
				decisions = decisions.filter((dec) => wantedStatuses.includes(dec.status.trim().toLowerCase()));
			}
			const searchNeedle = typeof options.search === "string" ? options.search.trim().toLowerCase() : "";
			if (searchNeedle) {
				decisions = decisions.filter((dec) =>
					[
						dec.id,
						dec.title,
						dec.status,
						dec.context,
						dec.decision,
						dec.consequences,
						dec.alternatives ?? "",
						dec.rawContent,
					]
						.join(" ")
						.toLowerCase()
						.includes(searchNeedle),
				);
			}

			if (outputMode === "json") {
				const page = selectListWindow(decisions, listWindow);
				printJson(decisionListJson(page.items, page));
				return;
			}

			// Decisions have no interactive detail view, so text output covers plain and TTY runs.
			printListWindow(decisions, listWindow, (windowDecisions) => {
				if (windowDecisions.length === 0) console.log("No decisions found.");
				for (const decision of windowDecisions) {
					const status = decision.status ? ` (${decision.status})` : "";
					const replacement = decision.supersededBy ? ` [superseded by ${decision.supersededBy}]` : "";
					console.log(`${decision.id} - ${decision.title}${status}${replacement}`);
				}
			});
		});

	const decisionSearchCommand = addHelpSchema(decisionCmd.command("search <query>"), {
		reads: "Decisions under the configured decisions directory using the shared fuzzy search index",
		writes: "None; this is a read-only command",
		required: [{ name: "query", type: "String", description: "Search text, 1-200 characters" }],
		optional: [
			{
				name: "limit",
				type: "Integer",
				description: `Maximum matching decisions to return, 1-${DOCUMENT_SEARCH_LIMIT_MAX}`,
			},
			{ name: "status", type: decisionStatusType, description: "Filter by decision status" },
			...LIST_WINDOW_HELP_FIELDS,
			{ name: "plain", type: "Boolean", description: "Use plain text output (the default)" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output: `Plain text Decisions list with ID, title, status, score, and a follow-up decision view command, or versioned JSON with --json. ${LIST_WINDOW_OUTPUT_HELP}`,
		examples: [
			'backlog decision search "postgres"',
			'backlog decision search "postgres" --json',
			'backlog decision search "auth" -s accepted --limit 5',
		],
	})
		.option("-l, --limit <number>", `limit results returned (1-${DOCUMENT_SEARCH_LIMIT_MAX})`)
		.option(
			"-s, --status <status>",
			"filter by decision status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		);
	addListWindowOptions(decisionSearchCommand)
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.description("search decisions using the shared fuzzy index")
		.action(async (query: string, options) => {
			const normalizedQuery = query.trim();
			if (normalizedQuery.length === 0) {
				console.error('Query is required. Provide non-empty text, for example: backlog decision search "postgres"');
				process.exitCode = 1;
				return;
			}
			if (normalizedQuery.length > DOCUMENT_SEARCH_QUERY_MAX_LENGTH) {
				console.error(`Query must be ${DOCUMENT_SEARCH_QUERY_MAX_LENGTH} characters or fewer.`);
				process.exitCode = 1;
				return;
			}

			const limit = parseDocumentSearchLimit(options.limit);
			if (limit === null) {
				return;
			}
			const listOutput = resolveListOutput(options, decisionSearchCommand);
			if (!listOutput) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDecisionSearch(
					initialContext.root,
					normalizedQuery,
					{ limit, status: options.status },
					listOutput,
				);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await getCore();
			const searchService = await core.getSearchService();
			const contentStore = await core.getContentStore();
			const cleanup = () => {
				searchService.dispose();
				contentStore.dispose();
			};

			const wantedStatuses = (parseDelimitedStringList(options.status) ?? []).map((s) => s.toLowerCase());
			let results = searchService
				.search({
					query: normalizedQuery,
					types: ["decision"],
				})
				.filter(isDecisionSearchResult);
			if (wantedStatuses.length > 0) {
				results = results.filter((hit) => wantedStatuses.includes(hit.decision.status.trim().toLowerCase()));
			}
			if (limit !== undefined) {
				results = results.slice(0, limit);
			}

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				printJson(decisionSearchJson(page.items, page));
				cleanup();
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printDecisionSearchResults(windowResults, normalizedQuery, "backlog decision"),
			);
			cleanup();
		});
}

registerRecordCommands(program);

// Config command group
const CONFIG_AVAILABLE_KEYS =
	"Available keys: defaultEditor, projectName, defaultAssignee, defaultStatus, statuses, decisionStatuses, labels, priorities, types, milestones, definitionOfDone, dateFormat, maxColumnWidth, defaultPort, autoOpenBrowser, hideEmptyColumns, remoteOperations, autoCommit, filesystemOnly, bypassGitHooks, zeroPaddedIds, checkActiveBranches, activeBranchDays";

const configCmd = addHelpSchema(program.command("config"), {
	reads: "Project Backlog.md configuration",
	required: [],
	optional: [],
	writes: "Interactive configuration updates when run without a subcommand",
	output: "Interactive wizard results or subcommand output",
	examples: ["backlog config", "backlog config list", "backlog config get defaultEditor"],
})
	.description("manage backlog configuration")
	.action(async () => {
		try {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const existingConfig = await core.filesystem.loadConfig();

			if (!existingConfig) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			const { mergedConfig, installShellCompletions: shouldInstallCompletions } = await configureAdvancedSettings(core);

			let completionResult: CompletionInstallResult | null = null;
			let completionError: string | null = null;
			if (shouldInstallCompletions) {
				try {
					completionResult = await installCompletion();
				} catch (error) {
					completionError = error instanceof Error ? error.message : String(error);
				}
			}

			console.log("\nAdvanced configuration updated.");
			console.log(`  Check active branches: ${mergedConfig.checkActiveBranches ?? true}`);
			console.log(`  Remote operations: ${mergedConfig.remoteOperations ?? true}`);
			console.log(
				`  Zero-padded IDs: ${
					typeof mergedConfig.zeroPaddedIds === "number" ? `${mergedConfig.zeroPaddedIds} digits` : "disabled"
				}`,
			);
			console.log(`  Web UI port: ${mergedConfig.defaultPort ?? 6420}`);
			console.log(`  Auto open browser: ${mergedConfig.autoOpenBrowser ?? true}`);
			console.log(`  Bypass git hooks: ${mergedConfig.bypassGitHooks ?? false}`);
			console.log(`  Auto commit: ${mergedConfig.autoCommit ?? false}`);
			console.log(`  Definition of Done defaults: ${(mergedConfig.definitionOfDone ?? []).join(" | ") || "(none)"}`);
			if (completionResult) {
				console.log(`  Shell completions: installed to ${completionResult.installPath}`);
			} else if (completionError) {
				console.log("  Shell completions: installation failed (see warning below)");
			} else {
				console.log("  Shell completions: skipped");
			}
			if (mergedConfig.defaultEditor) {
				console.log(`  Default editor: ${mergedConfig.defaultEditor}`);
			}
			if (completionResult) {
				const instructions = completionResult.instructions.trim();
				console.log(
					[
						"",
						`Shell completion script installed for ${completionResult.shell}.`,
						`  Path: ${completionResult.installPath}`,
						instructions,
						"",
					].join("\n"),
				);
			} else if (completionError) {
				const indentedError = completionError
					.split("\n")
					.map((line) => `  ${line}`)
					.join("\n");
				console.warn(
					`⚠️  Shell completion installation failed:\n${indentedError}\n  Run \`backlog completion install\` later to retry.\n`,
				);
			}
			console.log("\nUse `backlog config list` to review all configuration values.");
		} catch (err) {
			reportCommandFailure("Failed to update configuration", err);
		}
	});

addHelpSchema(configCmd.command("get <key>"), {
	reads: "Project Backlog.md configuration",
	required: [{ name: "key", type: choiceType(CONFIG_GET_KEYS), description: "Configuration value to print" }],
	optional: [],
	output: "The selected configuration value",
	examples: ["backlog config get defaultEditor", "backlog config get types"],
})
	.description("get a configuration value")
	.action(async (key: string) => {
		try {
			const cwd = await requireProjectOrSuperprojectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();

			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			// Handle specific config keys
			switch (key) {
				case "defaultEditor":
					if (config.defaultEditor) {
						console.log(config.defaultEditor);
					} else {
						console.log("defaultEditor is not set");
						process.exit(1);
					}
					break;
				case "projectName":
					console.log(config.projectName);
					break;
				case "defaultAssignee":
					console.log(config.defaultAssignee?.join(", ") || "");
					break;
				case "defaultStatus":
					console.log(config.defaultStatus || "");
					break;
				case "statuses":
					console.log(config.statuses.join(", "));
					break;
				case "decisionStatuses":
					console.log(getDecisionStatusValues(config).join(", "));
					break;
				case "labels":
					console.log(config.labels.join(", "));
					break;
				case "priorities":
					console.log(
						getPriorityOptions(config)
							.map((priority) => priority.label)
							.join(", "),
					);
					break;
				case "types":
					console.log(getTaskTypeValues(config).join(", "));
					break;
				case "milestones": {
					const milestones = await core.filesystem.listMilestones();
					console.log(milestones.map((milestone) => milestone.id).join(", "));
					break;
				}
				case "definitionOfDone":
					console.log(config.definitionOfDone?.join(", ") || "");
					break;
				case "dateFormat":
					console.log(config.dateFormat);
					break;
				case "maxColumnWidth":
					console.log(config.maxColumnWidth?.toString() || "");
					break;
				case "defaultPort":
					console.log(config.defaultPort?.toString() || "");
					break;
				case "autoOpenBrowser":
					console.log(config.autoOpenBrowser?.toString() || "");
					break;
				case "hideEmptyColumns":
					console.log(config.hideEmptyColumns?.toString() || "false");
					break;
				case "remoteOperations":
					console.log(config.remoteOperations?.toString() || "");
					break;
				case "autoCommit":
					console.log(config.autoCommit?.toString() || "");
					break;
				case "filesystemOnly":
					console.log(config.filesystemOnly?.toString() || "false");
					break;
				case "bypassGitHooks":
					console.log(config.bypassGitHooks?.toString() || "");
					break;
				case "zeroPaddedIds":
					console.log(config.zeroPaddedIds?.toString() || "(disabled)");
					break;
				case "checkActiveBranches":
					console.log(config.checkActiveBranches?.toString() || "true");
					break;
				case "activeBranchDays":
					console.log(config.activeBranchDays?.toString() || "30");
					break;
				default:
					console.error(`Unknown config key: ${key}`);
					console.error(CONFIG_AVAILABLE_KEYS);
					process.exit(1);
			}
		} catch (err) {
			reportCommandFailure("Failed to get config value", err);
		}
	});

addHelpSchema(configCmd.command("set <key> <value>"), {
	required: [
		{ name: "key", type: choiceType(CONFIG_SET_KEYS), description: "Configuration value to update" },
		{ name: "value", type: "String", description: "New value; parsed based on key type" },
	],
	optional: [],
	writes: "Updates the project Backlog.md configuration file",
	output: "Confirmation of the updated config value",
	examples: [
		'backlog config set defaultEditor "code --wait"',
		"backlog config set autoCommit true",
		'backlog config set defaultAssignee "@alice,@bob"',
	],
})
	.description("set a configuration value")
	.action(async (key: string, value: string) => {
		try {
			const cwd = await requireProjectOrSuperprojectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();

			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			// Handle specific config keys
			switch (key) {
				case "defaultEditor": {
					// An explicitly empty value means "no editor" and skips executable validation
					if (value) {
						// Validate that the editor command exists
						const { isEditorAvailable } = await import("./utils/editor.ts");
						const isAvailable = await isEditorAvailable(value);
						if (!isAvailable) {
							console.error(`Editor command not found: ${value}`);
							console.error("Please ensure the editor is installed and available in your PATH");
							process.exit(1);
						}
					}
					config.defaultEditor = value;
					break;
				}
				case "projectName":
					config.projectName = value;
					break;
				case "defaultAssignee":
					// An empty value clears the default; comma-separated values set several assignees.
					config.defaultAssignee = parseDelimitedStringList(value);
					break;
				case "defaultStatus":
					config.defaultStatus = value;
					break;
				case "dateFormat":
					config.dateFormat = value;
					break;
				case "maxColumnWidth": {
					const width = Number.parseInt(value, 10);
					if (Number.isNaN(width) || width <= 0) {
						console.error("maxColumnWidth must be a positive number");
						process.exit(1);
					}
					config.maxColumnWidth = width;
					break;
				}
				case "autoOpenBrowser": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.autoOpenBrowser = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.autoOpenBrowser = false;
					} else {
						console.error("autoOpenBrowser must be true or false");
						process.exit(1);
					}
					break;
				}
				case "hideEmptyColumns": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.hideEmptyColumns = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.hideEmptyColumns = false;
					} else {
						console.error("hideEmptyColumns must be true or false");
						process.exit(1);
					}
					break;
				}
				case "defaultPort": {
					const port = Number.parseInt(value, 10);
					if (Number.isNaN(port) || port < 1 || port > 65535) {
						console.error("defaultPort must be a valid port number (1-65535)");
						process.exit(1);
					}
					config.defaultPort = port;
					break;
				}
				case "remoteOperations": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.remoteOperations = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.remoteOperations = false;
					} else {
						console.error("remoteOperations must be true or false");
						process.exit(1);
					}
					break;
				}
				case "autoCommit": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.autoCommit = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.autoCommit = false;
					} else {
						console.error("autoCommit must be true or false");
						process.exit(1);
					}
					break;
				}
				case "filesystemOnly": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.filesystemOnly = true;
						config.checkActiveBranches = false;
						config.remoteOperations = false;
						config.autoCommit = false;
						config.bypassGitHooks = false;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.filesystemOnly = false;
					} else {
						console.error("filesystemOnly must be true or false");
						process.exit(1);
					}
					break;
				}
				case "bypassGitHooks": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.bypassGitHooks = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.bypassGitHooks = false;
					} else {
						console.error("bypassGitHooks must be true or false");
						process.exit(1);
					}
					break;
				}
				case "zeroPaddedIds": {
					const padding = Number.parseInt(value, 10);
					if (Number.isNaN(padding) || padding < 0) {
						console.error("zeroPaddedIds must be a non-negative number.");
						process.exit(1);
					}
					// Set to undefined if 0 to remove it from config
					config.zeroPaddedIds = padding > 0 ? padding : undefined;
					break;
				}
				case "checkActiveBranches": {
					const boolValue = value.toLowerCase();
					if (boolValue === "true" || boolValue === "1" || boolValue === "yes") {
						config.checkActiveBranches = true;
					} else if (boolValue === "false" || boolValue === "0" || boolValue === "no") {
						config.checkActiveBranches = false;
					} else {
						console.error("checkActiveBranches must be true or false");
						process.exit(1);
					}
					break;
				}
				case "activeBranchDays": {
					const days = Number.parseInt(value, 10);
					if (Number.isNaN(days) || days < 0) {
						console.error("activeBranchDays must be a non-negative number.");
						process.exit(1);
					}
					config.activeBranchDays = days;
					break;
				}
				case "projects":
					console.error("projects cannot be set directly.");
					console.error(
						"Manage workspace projects with `backlog workspace add`, `backlog workspace list`, and `backlog workspace remove`.",
					);
					process.exit(1);
					break;
				case "statuses":
				case "decisionStatuses":
				case "labels":
				case "types":
				case "priorities":
				case "milestones":
				case "definitionOfDone":
					if (key === "milestones") {
						console.error("milestones cannot be set directly.");
						console.error(
							"Use milestone files via milestone commands (e.g. `backlog milestone list`, `backlog milestone add`).",
						);
					} else if (key === "definitionOfDone") {
						console.error("definitionOfDone cannot be set directly.");
						console.error(
							"Use `backlog config` for interactive editing, update the project config file (`backlog/config.yml`, `.backlog/config.yml`, or `backlog.config.yml`), or use Web UI Settings.",
						);
					} else {
						console.error(`${key} cannot be set directly. View current values with 'backlog config get ${key}'.`);
						console.error(
							"Edit the list in the project config file (`backlog/config.yml`, `.backlog/config.yml`, or `backlog.config.yml`) directly.",
						);
					}
					process.exit(1);
					break;
				case "taskPrefix":
				case "prefixes":
					console.error("Task prefix cannot be changed after initialization.");
					console.error(
						"The prefix is set during 'backlog init' and is permanent to avoid breaking existing task IDs.",
					);
					process.exit(1);
					break;
				default:
					console.error(`Unknown config key: ${key}`);
					console.error(CONFIG_AVAILABLE_KEYS);
					process.exit(1);
			}

			await core.filesystem.saveConfig(config);
			console.log(`Set ${key} = ${value}`);
		} catch (err) {
			reportCommandFailure("Failed to set config value", err);
		}
	});

addHelpSchema(configCmd.command("list"), {
	reads: "Project Backlog.md configuration",
	required: [],
	optional: [],
	output: "All public configuration values",
	examples: ["backlog config list"],
})
	.description("list all configuration values")
	.action(async () => {
		try {
			const cwd = await requireProjectOrSuperprojectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();

			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			console.log("Configuration:");
			console.log(`  projectName: ${config.projectName}`);
			console.log(`  defaultEditor: ${config.defaultEditor || "(not set)"}`);
			console.log(`  defaultAssignee: [${(config.defaultAssignee ?? []).join(", ")}]`);
			console.log(`  defaultStatus: ${config.defaultStatus || "(not set)"}`);
			console.log(`  statuses: [${config.statuses.join(", ")}]`);
			console.log(`  decisionStatuses: [${getDecisionStatusValues(config).join(", ")}]`);
			console.log(`  labels: [${config.labels.join(", ")}]`);
			console.log(
				`  priorities: [${getPriorityOptions(config)
					.map((priority) => priority.label)
					.join(", ")}]`,
			);
			console.log(`  types: [${getTaskTypeValues(config).join(", ")}]`);
			const milestones = await core.filesystem.listMilestones();
			console.log(`  milestones: [${milestones.map((milestone) => milestone.id).join(", ")}]`);
			console.log(`  definitionOfDone: [${(config.definitionOfDone ?? []).join(", ")}]`);
			console.log(`  dateFormat: ${config.dateFormat}`);
			console.log(`  maxColumnWidth: ${config.maxColumnWidth || "(not set)"}`);
			console.log(`  autoOpenBrowser: ${config.autoOpenBrowser ?? "(not set)"}`);
			console.log(`  hideEmptyColumns: ${config.hideEmptyColumns ?? "(not set)"}`);
			console.log(`  defaultPort: ${config.defaultPort ?? "(not set)"}`);
			console.log(`  remoteOperations: ${config.remoteOperations ?? "(not set)"}`);
			console.log(`  autoCommit: ${config.autoCommit ?? "(not set)"}`);
			console.log(`  filesystemOnly: ${config.filesystemOnly ?? "false"}`);
			console.log(`  bypassGitHooks: ${config.bypassGitHooks ?? "(not set)"}`);
			console.log(`  zeroPaddedIds: ${config.zeroPaddedIds ?? "(disabled)"}`);
			console.log(`  taskPrefix: ${config.prefixes?.task || "task"} (read-only)`);
			console.log(`  checkActiveBranches: ${config.checkActiveBranches ?? "true"}`);
			console.log(`  activeBranchDays: ${config.activeBranchDays ?? "30"}`);
		} catch (err) {
			reportCommandFailure("Failed to list config values", err);
		}
	});
addHelpSchema(program.command("doctor"), {
	reads: "Active and archived task files, document, decision, and draft files, plus Backlog Markdown references",
	required: [],
	optional: [
		{
			name: "fix",
			type: "Boolean",
			description: "Apply the displayed duplicate-ID repair",
		},
		{ name: "yes", type: "Boolean", description: "Confirm --fix without an interactive prompt" },
	],
	writes:
		"With --fix, atomically renames duplicate task, document, and decision files and updates only their frontmatter IDs; ambiguous references are reported for human review",
	output:
		"Duplicate-ID diagnosis and deterministic repair preview for tasks, documents, and decisions, draft identity diagnosis, a reference-review report, and a report of self-referential and cyclic task dependencies",
	examples: ["backlog doctor", "backlog doctor --fix", "backlog doctor --fix --yes"],
})
	.description("diagnose and safely repair duplicate task, document, and decision IDs and report dependency defects")
	.option("--fix", "apply the displayed duplicate task, document, and decision ID repairs")
	.option("--yes", "confirm --fix without prompting")
	.action(async (options: { fix?: boolean; yes?: boolean }) => {
		if (options.yes && !options.fix) {
			console.error("--yes can only be used together with --fix.");
			process.exitCode = 1;
			return;
		}

		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			const config = await core.filesystem.loadConfig();
			const taskPrefix = config?.prefixes?.task;
			const reservedTaskPrefix = taskPrefix && isReservedTaskPrefix(taskPrefix) ? taskPrefix : null;
			if (reservedTaskPrefix) {
				console.error(
					`Task prefix "${reservedTaskPrefix}" collides with a reserved prefix (draft, doc, decision); tasks are misrouted as that entity type.`,
				);
				console.error(
					"There is no automated migration. Rename the affected task files and IDs to a non-reserved prefix, then set task_prefix in the project config file to match.",
				);
				process.exitCode = 1;
				if (options.fix) {
					console.error("Resolve the reserved task prefix before running --fix.");
					return;
				}
			}

			const plan = await core.previewDuplicateTaskIdRepair({ includeBranches: true });
			const contentIdentity = await core.diagnoseContentIdentity();
			const contentPlan = await core.previewDuplicateContentIdRepair();
			const contentIdentityBroken = hasContentIdentityIssues(contentIdentity);
			const nonRepairableContentIssues =
				contentIdentity.documents.missingIds.length > 0 ||
				contentIdentity.documents.unreadable.length > 0 ||
				contentIdentity.decisions.missingIds.length > 0 ||
				contentIdentity.decisions.unreadable.length > 0;
			const draftIdentity = await core.filesystem.diagnoseDraftIdentity();
			const draftIdentityBroken = hasDraftIdentityFindings(draftIdentity);
			const dependencyDefects = await findDependencyDefects(core);
			const dependenciesBroken = dependencyDefects.selfDependencies.length > 0 || dependencyDefects.cycles.length > 0;
			const hasFindings =
				plan.groups.length > 0 ||
				plan.crossBranchFindings.length > 0 ||
				contentIdentityBroken ||
				draftIdentityBroken ||
				dependenciesBroken;
			if (!hasFindings && !reservedTaskPrefix) {
				console.log("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
			}
			if (!hasFindings) return;

			const repairsTaskDuplicates = plan.groups.length > 0;
			const repairsContentDuplicates = contentPlan.groups.length > 0;
			const anyDuplicateRepair = repairsTaskDuplicates || repairsContentDuplicates;
			const allDuplicatesRepairable =
				(!repairsTaskDuplicates || plan.repairable) && (!repairsContentDuplicates || contentPlan.repairable);
			printDuplicateRepairPlan(plan);
			printContentIdentityReport(contentIdentity, contentPlan);
			printDraftIdentityReport(draftIdentity);
			printDependencyDefectsReport(dependencyDefects);
			if (!options.fix) {
				if (anyDuplicateRepair && allDuplicatesRepairable) {
					console.log("\nRun 'backlog doctor --fix' to apply this repair after reviewing the preview.");
				} else if (anyDuplicateRepair) {
					console.log("\nResolve the blocked reasons above, then run 'backlog doctor' again.");
				}
				if (hasFindings) process.exitCode = 1;
				return;
			}
			if (!anyDuplicateRepair) {
				console.error("The reported findings cannot be repaired automatically; resolve them by hand.");
				process.exitCode = 1;
				return;
			}
			if (!allDuplicatesRepairable) {
				process.exitCode = 1;
				return;
			}

			let confirmed = Boolean(options.yes);
			if (!confirmed) {
				if (!hasInteractiveTTY) {
					console.error("Interactive confirmation is unavailable. Review the preview, then use --fix --yes.");
					process.exitCode = 1;
					return;
				}
				const actions: string[] = [];
				if (repairsTaskDuplicates) actions.push(`rename ${pluralizeFiles(plan.changes.length, "duplicate task")}`);
				const docChangesCount = contentPlan.changes.filter((change) => change.kind === "document").length;
				const decisionChangesCount = contentPlan.changes.filter((change) => change.kind === "decision").length;
				if (docChangesCount > 0) actions.push(`rename ${pluralizeFiles(docChangesCount, "duplicate document")}`);
				if (decisionChangesCount > 0) {
					actions.push(`rename ${pluralizeFiles(decisionChangesCount, "duplicate decision")}`);
				}
				const question = actions.join(" and ");
				const confirmation = await clack.confirm({
					message: `${question.charAt(0).toUpperCase()}${question.slice(1)}?`,
					initialValue: false,
				});
				confirmed = !clack.isCancel(confirmation) && confirmation === true;
			}
			if (!confirmed) {
				console.log("Repair cancelled. No files changed.");
				return;
			}

			if (repairsTaskDuplicates) {
				const result = await core.repairDuplicateTaskIds(plan.fingerprint);
				console.log(`\nRepaired ${pluralizeFiles(result.repairedFiles, "duplicate task")}.`);
				for (const change of result.changes) {
					console.log(`  ${change.sourcePath} -> ${change.targetPath} (${change.oldId} -> ${change.newId})`);
				}
				if (result.references.length > 0) {
					console.log(
						`Review the ${result.references.length} reported reference ${result.references.length === 1 ? "line" : "lines"}; they were intentionally not changed.`,
					);
				}
				console.log("Verification passed: no duplicate task IDs remain.");
			}
			if (repairsContentDuplicates) {
				const result = await core.repairDuplicateContentIds(contentPlan.fingerprint);
				const docRepaired = result.changes.filter((change) => change.kind === "document").length;
				const decisionRepaired = result.changes.filter((change) => change.kind === "decision").length;
				const summaryParts: string[] = [];
				if (docRepaired > 0) summaryParts.push(pluralizeFiles(docRepaired, "duplicate document"));
				if (decisionRepaired > 0) summaryParts.push(pluralizeFiles(decisionRepaired, "duplicate decision"));
				console.log(`\nRepaired ${summaryParts.join(" and ")}.`);
				for (const change of result.changes) {
					console.log(`  ${change.sourcePath} -> ${change.targetPath} (${change.oldId} -> ${change.newId})`);
				}
				if (result.references.length > 0) {
					console.log(
						`Review the ${result.references.length} reported reference ${result.references.length === 1 ? "line" : "lines"}; they were intentionally not changed.`,
					);
				}
				console.log("Verification passed: no duplicate document or decision IDs remain.");
			}
			if (plan.crossBranchFindings.length > 0) {
				console.log("Cross-branch findings remain diagnostic-only and still require branch-by-branch review.");
				process.exitCode = 1;
			}
			if (nonRepairableContentIssues) {
				console.log("Malformed or unreadable document and decision findings still require manual review.");
				process.exitCode = 1;
			}
			if (draftIdentityBroken) {
				console.log("Draft identity findings remain diagnostic-only and still require manual review.");
				process.exitCode = 1;
			}
			// Diagnosed again after the repair: renaming a duplicate can resolve a dependency finding
			// or materialize a new one from a dangling reference, so the report and final status must
			// reflect the repaired corpus, not the preview snapshot.
			const remainingDependencyDefects = await findDependencyDefects(core);
			if (remainingDependencyDefects.selfDependencies.length > 0 || remainingDependencyDefects.cycles.length > 0) {
				printDependencyDefectsReport(remainingDependencyDefects);
				console.log("Dependency findings remain diagnostic-only and still require manual repair.");
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

// Cleanup command: bulk-archive finished tasks by age
addHelpSchema(program.command("cleanup"), {
	reads: "Tasks in terminal status from the configured backlog directory",
	required: [],
	optional: [],
	writes: "Archives the selected terminal-status tasks: moves them off the board into the archive, keeping their IDs",
	output:
		"Interactive cleanup summary. The command asks for an age and a confirmation, so it needs an interactive terminal for both its input and its output; without that it exits non-zero and archives nothing",
	examples: ["backlog cleanup"],
})
	.description("archive tasks in the final status, optionally filtered by age")
	.action(async () => {
		// Cleanup asks two questions. Unless its input and its output are both a terminal nobody can
		// answer them, and exiting 0 after archiving nothing would read as success.
		if (!hasInteractiveTTY) {
			clack.cancel(
				"Cleanup needs an interactive terminal for both its input and its output, because it asks which tasks to archive. Nothing was archived.",
			);
			process.exitCode = 1;
			return;
		}
		try {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);

			// Check if backlog project is initialized
			const config = await core.filesystem.loadConfig();
			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			const statuses = config.statuses ?? [...DEFAULT_STATUSES];
			const terminalStatus = getTerminalStatus(statuses);
			if (!terminalStatus) {
				console.log("No terminal status configured for cleanup.");
				return;
			}

			const terminalStatusTasks = await core.getTerminalStatusTasksByAge(0);

			if (terminalStatusTasks.length === 0) {
				console.log(`No ${terminalStatus} tasks found to clean up.`);
				return;
			}

			console.log(`Found ${terminalStatusTasks.length} tasks marked as ${terminalStatus}.`);

			const selectedAgePrompt = await clack.select({
				message: "Minimum age for cleanup",
				options: CLEANUP_AGE_OPTIONS,
			});
			const selectedAge = clack.isCancel(selectedAgePrompt) ? undefined : selectedAgePrompt;

			if (selectedAge === undefined) {
				console.log("Cleanup cancelled.");
				return;
			}

			const tasksToArchive = await core.getTerminalStatusTasksByAge(selectedAge);

			if (tasksToArchive.length === 0) {
				console.log("No finished tasks match this selection.");
				return;
			}

			console.log(`\nFound ${tasksToArchive.length} to archive:`);
			for (const task of tasksToArchive.slice(0, 5)) {
				const date = formatUtcDateForDisplay(task.updatedDate || task.createdDate, {
					dateFormat: config.dateFormat,
				});
				console.log(`  - ${task.id}: ${task.title} (${date})`);
			}
			if (tasksToArchive.length > 5) {
				console.log(`  ... and ${tasksToArchive.length - 5} more`);
			}

			const confirmedPrompt = await clack.confirm({
				message: `Archive ${tasksToArchive.length} tasks?`,
				initialValue: false,
			});
			const confirmed = clack.isCancel(confirmedPrompt) ? false : confirmedPrompt;

			if (!confirmed) {
				console.log("Cleanup cancelled.");
				return;
			}

			console.log("Archiving tasks...");
			// Only the tasks that were just shown and confirmed, not whatever matches the age by now.
			const result = await core.archiveTerminalStatusTasks(tasksToArchive.map((task) => task.id));
			const lines = formatCleanupResult(result, tasksToArchive.length);
			for (const line of lines.skipped) console.log(line);
			for (const line of lines.failed) console.error(line);
			console.log(lines.summary);
		} catch (err) {
			reportCommandFailure("Failed to run cleanup", err);
		}
	});

async function resolveBrowserTarget() {
	const cwd = await requireRuntimeCwd();
	const targetProject: string | undefined = program.opts().project;
	const context = await findBacklogContext(cwd);
	if (context?.kind === "workspace") {
		return { root: context.root, file: context.file, projects: await readWorkspaceProjects(context.root) };
	}
	if (context?.kind === "project") {
		return context.root;
	}
	if (targetProject) {
		return requireProjectRoot();
	}
	return cwd;
}

const browserCmd = program
	.command("browser")
	.description("open browser interface (default host: 127.0.0.1; press Ctrl+C or Cmd+C to stop)")
	.option("-p, --port <port>", "port to run server on")
	.option(
		"--host <hostname>",
		"listening hostname or IP for this run. DANGER: remote access is unauthenticated; see warning below",
	)
	.option("--no-open", "don't automatically open browser")
	.option("--non-interactive", "automatically use next free port without asking")
	.addHelpText("after", `\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\n${"=".repeat(72)}\n`)
	.action(async (options) => {
		try {
			const target = await resolveBrowserTarget();
			const { BacklogServer, findNextAvailablePort, isPortAvailable, resolveBrowserHost } = await import(
				"./server/index.ts"
			);
			const server = new BacklogServer(target);
			const core = server.standaloneProject?.core;
			const config = await core?.filesystem.loadConfig();
			const defaultPort = config?.defaultPort ?? 6420;
			const host = await resolveBrowserHost(options.host ?? config?.browserHostname);

			let port = Number.parseInt(options.port || defaultPort.toString(), 10);
			if (Number.isNaN(port) || port < 1 || port > 65535) {
				console.error("Invalid port number. Must be between 1 and 65535.");
				process.exit(1);
			}

			// Pre-check port availability and offer interactive retry
			if (!(await isPortAvailable(port, host.address))) {
				const nextPort = await findNextAvailablePort(port + 1, 65535, host.address);
				if (nextPort === null) {
					console.error(`No available port found after ${port}. Use --port to specify an available port.`);
					process.exit(1);
				}

				const shouldPromptForPort = !options.nonInteractive && hasInteractiveTTY;
				if (!shouldPromptForPort) {
					console.log(`⚠️  Port ${port} is already in use. Using port ${nextPort} instead.`);
					port = nextPort;
				} else {
					const rl = createInterface({ input, output: process.stdout });
					const answer = (
						await rl.question(
							`\n⚠️  Port ${port} is already in use.\n💡 Port ${nextPort} is available. Start on port ${nextPort}? [Y/n] `,
						)
					)
						.trim()
						.toLowerCase();
					rl.close();
					if (answer === "" || answer === "y") {
						port = nextPort;
					} else {
						console.log("Aborted.");
						process.exit(0);
					}
				}
			}

			await server.start(port, options.open !== false, host);

			// Graceful shutdown on common termination signals.
			let shuttingDown = false;
			const shutdown = async (signal: string) => {
				if (shuttingDown) return;
				shuttingDown = true;
				console.log(`\nReceived ${signal}. Shutting down server...`);
				try {
					const stopPromise = server.stop();
					const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500));
					await Promise.race([stopPromise, timeout]);
				} finally {
					process.exit(0);
				}
			};

			process.once("SIGINT", () => void shutdown("SIGINT"));
			process.on("SIGTERM", () => void shutdown("SIGTERM"));
			process.on("SIGQUIT", () => void shutdown("SIGQUIT"));
		} catch (err) {
			reportCommandFailure("Failed to start browser interface", err);
		}
	});

addHelpSchema(browserCmd.command("export <directory>"), {
	reads:
		"The current checkout. Pass flags to include only the named collections. With no flags, all four collections are included. Drafts and archived records are excluded.",
	required: [
		{ name: "directory", type: "path", description: "Output directory, relative to the project root or absolute" },
	],
	optional: [
		{ name: "--tasks", type: "Boolean", description: "Include tasks and task statistics" },
		{ name: "--docs", type: "Boolean", description: "Include documents" },
		{ name: "--decisions", type: "Boolean", description: "Include decisions" },
		{ name: "--milestones", type: "Boolean", description: "Include milestones" },
	],
	writes: "A read-only static site in the output directory",
	output: "The exported directory. Anyone who can access the site can read its included records.",
	examples: ["backlog browser export public/backlog", "backlog browser export public/backlog --tasks --milestones"],
})
	.description("export the browser as a read-only static site")
	.option("--tasks", "include tasks and task statistics")
	.option("--docs", "include documents")
	.option("--decisions", "include decisions")
	.option("--milestones", "include milestones")
	.action(async (directory: string, options: BrowserExportSections) => {
		try {
			const sections =
				options.tasks || options.docs || options.decisions || options.milestones
					? options
					: { tasks: true, docs: true, decisions: true, milestones: true };
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			if (sections.tasks && (await printDuplicateIntegrityWarning(core))) return;
			const { exportBrowserSite } = await import("./server/browser-export.ts");
			const output = resolve(cwd, directory);
			await exportBrowserSite(core, output, version, sections);
			console.log(`Exported browser to ${output}`);
		} catch (error) {
			reportCommandFailure("Failed to export browser", error);
		}
	});

// Overview command for statistics
program
	.command("overview")
	.description("display project statistics and metrics")
	.action(async () => {
		try {
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				const { runSuperprojectOverviewTui } = await import("./ui/superproject-overview-tui.ts");
				await runSuperprojectOverviewTui(initialContext.root);
				return;
			}
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();

			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			// Import and run the overview command
			const { runOverviewCommand } = await import("./commands/overview.ts");
			await runOverviewCommand(core);
		} catch (err) {
			reportCommandFailure("Failed to display project overview", err);
		}
	});

addHelpSchema(
	program
		.command("statistics")
		.alias("stats")
		.description("query project or workspace statistics as interactive TUI, --plain text, or --json")
		.option("--plain", "print plain text statistics output")
		.option("--json", "print versioned machine-readable JSON output")
		.option("--days <days>", "velocity window in days (default: 30, or 'all')"),
	{
		examples: [
			"backlog statistics",
			"backlog statistics --plain",
			"backlog statistics --json",
			"backlog statistics --days 90 --plain",
			"backlog --project commerce statistics --json",
		],
	},
).action(async (options: ReadOutputOptions & { days?: string }) => {
	try {
		const outputMode = getReadOutputMode(options);
		if (!outputMode) return;
		const { parseStatisticsWindowDays, runStatisticsCommand } = await import("./commands/statistics.ts");
		const windowDays = parseStatisticsWindowDays(options.days);
		if (windowDays === null) {
			console.error(`Invalid --days value "${options.days}". Provide a positive integer (1-3650) or "all".`);
			process.exitCode = 1;
			return;
		}

		const context = await findBacklogContext(await requireRuntimeCwd());
		if (!context) {
			console.error("No Backlog.md project found. Run `backlog init` to initialize.");
			process.exit(1);
		}
		if (context.kind === "project") {
			const config = await new Core(context.root).filesystem.loadConfig();
			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}
		}

		await runStatisticsCommand({
			kind: context.kind,
			root: context.root,
			outputMode,
			windowDays,
		});
	} catch (err) {
		reportCommandFailure("Failed to compute statistics", err);
	}
});

registerWorkspaceCommands(program);

// Completion command group
registerCompletionCommand(program);

// Instructions command group
registerInstructionsCommand(program);

program
	.parseAsync(process.argv)
	.catch((error) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	})
	.finally(() => {
		// Restore BUN_OPTIONS after CLI parsing completes so it's available for subsequent commands
		if (originalBunOptions) {
			process.env.BUN_OPTIONS = originalBunOptions;
		}
	});
