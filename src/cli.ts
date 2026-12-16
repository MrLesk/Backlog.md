#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { stdin as input } from "node:process";
import { createInterface } from "node:readline/promises";
import * as clack from "@clack/prompts";
import { Command, Option, type OptionValues } from "commander";
import blessed from "neo-neo-bblessed";
import { refreshAgentInstructions, refreshFailureWarning } from "./agent-instructions.ts";
import { runAdvancedConfigWizard } from "./commands/advanced-config-wizard.ts";
import { type CompletionInstallResult, installCompletion, registerCompletionCommand } from "./commands/completion.ts";
import { configureAdvancedSettings } from "./commands/configure-advanced-settings.ts";
import {
	addHelpSchema,
	choiceType,
	decisionStatusType,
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
import { runTaskFlow } from "./commands/task-flow.ts";
import { pickTaskForEditWizard, runTaskCreateWizard, runTaskEditWizard } from "./commands/task-wizard.ts";
import { watchTaskLists } from "./commands/watch-json.ts";
import { registerWorkspaceCommands, resolveWorkspaceTarget } from "./commands/workspace.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES, DEFAULT_INIT_CONFIG, DEFAULT_STATUSES } from "./constants/index.ts";
import {
	CONTENT_RECORD_WORDS,
	describeContentRecordChange,
	formatCleanupResult,
	formatCleanupTaskCount,
} from "./core/backlog.ts";
import {
	applyCliConfigSet,
	CONFIG_GET_KEYS,
	CONFIG_SET_KEYS,
	formatConfigGetValue,
	formatConfigListLines,
} from "./core/config-schema.ts";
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
import { loadSearchListItems, loadTaskDetail, loadTaskListItems } from "./core/task-detail.ts";
import { TaskAssignmentConflict } from "./core/task-fields.ts";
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
	searchJson,
	taskListJson,
	taskViewJson,
	toCompactTaskJson,
	toDecisionSearchResultJson,
	toDecisionSummaryJson,
	toDocumentSearchResultJson,
	toDocumentSummaryJson,
	toSearchResultJson,
	toTaskSummaryJson,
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
import type {
	BacklogConfig,
	ContentRecordKind,
	DecisionSearchResult,
	DecisionUpdateInput,
	Document as DocType,
	DocumentSearchResult,
	Milestone,
	SearchPriorityFilter,
	SearchResult,
	SearchResultType,
	Task,
	TaskListFilter,
	TaskSearchResult,
	TaskUpdateInput,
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
import { BACKLOG_FORCE_PROJECT_ROOT_ENV, type BacklogContext, findBacklogContext } from "./utils/find-backlog-root.ts";
import { matchesLabelFilter } from "./utils/label-filter.ts";
import {
	addListWindowOptions,
	applyDefaultPlainMaxCount,
	formatListWindowFooter,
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
import { formatValidPriorityValues, resolvePriorityValue } from "./utils/priority-config.ts";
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
import { formatValidTaskTypeValues, resolveTaskTypeValues } from "./utils/task-type-config.ts";
import { getTerminalStatus } from "./utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "./utils/utc-date-display.ts";
import { getVersion } from "./utils/version.ts";

const DOCUMENT_SEARCH_QUERY_MAX_LENGTH = 200;
const DOCUMENT_SEARCH_LIMIT_MAX = 100;
const TASK_SORT_FIELD_LIST = TASK_SORT_FIELDS.join(", ");

// Helper function for accumulating multiple CLI option values
function createMultiValueAccumulator() {
	return (value: string, previous: string | string[]) => {
		const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
		return [...soFar, value];
	};
}

/**
 * `--labels`, the older spelling of `-l, --label` on task create, draft create, doc create and doc adopt.
 * Existing scripts keep working with it, and help hides it so every command shows the `--label` spelling.
 * Read both spellings with `labelOptionValues`.
 */
function olderLabelsSpelling(): Option {
	return new Option("--labels <labels>").hideHelp().argParser(createMultiValueAccumulator());
}

/** The raw values a create command received through `-l, --label` and its older spelling `--labels`. */
function labelOptionValues(options: Record<string, unknown>): string[] {
	return [...toStringArray(options.label), ...toStringArray(options.labels)];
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
		const detail = error instanceof Error ? error.message : String(error);
		console.error(detail ? `${summary}: ${detail}` : summary);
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
	const groups = await findLocalDuplicateTaskIds(core, await core.readTaskSnapshot({ refreshCrossBranch: false }));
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

async function runMilestoneMutation(
	action: (handlers: MilestoneHandlers) => Promise<{ message: string }>,
): Promise<void> {
	const cwd = await requireProjectRoot();
	const core = new Core(cwd);
	const handlers = new MilestoneHandlers(core);

	try {
		const result = await action(handlers);
		if (result.message) {
			console.log(result.message);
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
			options.label !== undefined ||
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
			options.addDep !== undefined ||
			options.removeDep !== undefined ||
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
			options.modifiedFile !== undefined ||
			options.addModifiedFile !== undefined ||
			options.removeModifiedFile !== undefined ||
			options.clearModifiedFiles,
	);
}

/** A command-line flag and the Commander option key that holds its value. */
type CliFlag = { option: string; flag: string };

/**
 * Flags whose value cannot mean the same thing across a batch. A title, a body section, or a
 * 1-based checklist index belongs to one task, so `task edit` rejects them once the user passes
 * more than one task ID rather than writing the same value over every task.
 */
const PER_TASK_ONLY_EDIT_FLAGS: ReadonlyArray<CliFlag> = [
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
	{ option: "addModifiedFile", flag: "--add-modified-file" },
	{ option: "removeModifiedFile", flag: "--remove-modified-file" },
	{ option: "clearModifiedFiles", flag: "--clear-modified-files" },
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
 * Use the same visibility and ambiguity checks as task view. Resolve the
 * canonical ID before filtering so aliases cannot select different parents.
 */
async function resolveParentFilterId(core: Core, parentId: string, parentDisplayId: string): Promise<string> {
	let parent: Task | null;
	try {
		parent = await core.getTask(parentId);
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
 * The list fields that task create and task edit check alike. Every list follows one rule: the plain flag
 * sets the whole list (on edit it replaces the list and "" clears it), the add and remove flags change
 * single entries and keep the rest in place, and the clear flag empties the list. The add, remove and clear
 * flags exist on edit only. Labels follow the same rule but keep their own checks in performEdit: moving them
 * here would change their error messages and make `-l ""` an error on task create.
 */
const TASK_LIST_FIELDS: ReadonlyArray<{
	/** Plural name in messages, as in "remove all references". */
	subject: string;
	/** Singular name in messages, as in "the final full reference set". */
	itemName: string;
	set: ReadonlyArray<CliFlag>;
	add: CliFlag;
	remove: CliFlag;
	clear: CliFlag;
}> = [
	{
		subject: "task dependencies",
		itemName: "dependency",
		set: [
			{ option: "dependsOn", flag: "--depends-on" },
			{ option: "dep", flag: "--dep" },
		],
		add: { option: "addDep", flag: "--add-dep" },
		remove: { option: "removeDep", flag: "--remove-dep" },
		clear: { option: "clearDeps", flag: "--clear-deps" },
	},
	{
		subject: "references",
		itemName: "reference",
		set: [{ option: "ref", flag: "--ref" }],
		add: { option: "addRef", flag: "--add-ref" },
		remove: { option: "removeRef", flag: "--remove-ref" },
		clear: { option: "clearRefs", flag: "--clear-refs" },
	},
	{
		subject: "documentation",
		itemName: "documentation",
		set: [{ option: "doc", flag: "--doc" }],
		add: { option: "addDoc", flag: "--add-doc" },
		remove: { option: "removeDoc", flag: "--remove-doc" },
		clear: { option: "clearDocs", flag: "--clear-docs" },
	},
	{
		subject: "decisions",
		itemName: "decision",
		set: [{ option: "decision", flag: "--decision" }],
		add: { option: "addDecision", flag: "--add-decision" },
		remove: { option: "removeDecision", flag: "--remove-decision" },
		clear: { option: "clearDecisions", flag: "--clear-decisions" },
	},
	{
		subject: "modified files",
		itemName: "modified file",
		set: [{ option: "modifiedFile", flag: "--modified-file" }],
		add: { option: "addModifiedFile", flag: "--add-modified-file" },
		remove: { option: "removeModifiedFile", flag: "--remove-modified-file" },
		clear: { option: "clearModifiedFiles", flag: "--clear-modified-files" },
	},
];

/**
 * Validate the flags of TASK_LIST_FIELDS before anything is written. `supportsClearFlags` is false for
 * task create, which has no clear flags and where an empty value therefore stays an error rather than
 * clearing a list that does not exist yet.
 */
function validateTaskListFlags(
	options: Record<string, unknown>,
	{ supportsClearFlags }: { supportsClearFlags: boolean },
): string | undefined {
	const isBlank = (value: string) => parseDelimitedStringList(value) === undefined;
	const valuesOf = ({ option }: CliFlag) => toStringArray(options[option]);
	for (const field of TASK_LIST_FIELDS) {
		const cleared = Boolean(options[field.clear.option]);
		const clearFlag = supportsClearFlags ? field.clear.flag : undefined;
		const error =
			validateClearableListInput({
				rawValues: field.set.flatMap(valuesOf),
				cleared,
				isBlank,
				setterFlags: field.set.map(({ flag }) => flag).join(" or "),
				clearFlag,
				subject: field.subject,
				emptyClears: supportsClearFlags,
			}) ??
			validateClearableListInput({
				rawValues: valuesOf(field.add),
				cleared,
				isBlank,
				setterFlags: field.add.flag,
				clearFlag,
				subject: field.subject,
			}) ??
			validateClearableListInput({
				rawValues: valuesOf(field.remove),
				cleared,
				isBlank,
				setterFlags: field.remove.flag,
				clearFlag,
				subject: field.subject,
			});
		if (error) return error;

		const replaceFlag = field.set.find(({ option }) => options[option] !== undefined)?.flag;
		const addsOrRemoves = options[field.add.option] !== undefined || options[field.remove.option] !== undefined;
		if (replaceFlag && addsOrRemoves) {
			return `Cannot combine ${replaceFlag} with ${field.add.flag} or ${field.remove.flag}. Use ${replaceFlag} a,b for the final full ${field.itemName} set, or use add/remove flags without ${replaceFlag}.`;
		}
	}
	return undefined;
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
		activeBranchDays: existingConfig?.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays,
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

/**
 * Brings older Backlog sections and 1.x MCP blocks in the instruction files at `root` up to date (see
 * refreshAgentInstructions for which files) and reports it: one line naming the updated files, printed by
 * `printUpdated`, and one line on standard error for each file that could not be updated. Commands that print
 * text leave these files alone. Only two moments call this (`backlog init` updates the same files itself):
 * - right before the terminal UI or the web UI opens, because a person is there to see the change
 *   (`printUpdated` is console.log);
 * - when an MCP client set up by Backlog.md 1.x starts `backlog mcp`, because where only agents run Backlog
 *   nothing else replaces the old MCP block (`printUpdated` is console.error: standard output belongs to
 *   the MCP client).
 */
async function refreshAgentInstructionsAndReport(root: string, printUpdated: (line: string) => void): Promise<void> {
	const { updated, failed } = await refreshAgentInstructions(root);
	const cwd = process.cwd();
	const cwdIsFilesystemRoot = dirname(cwd) === cwd;
	// A file inside the working folder keeps a short path, as at a UI start in a project. Any other file is named
	// by its absolute path: `../shop/AGENTS.md`, or a path relative to `/`, where some MCP clients start servers,
	// is hard to place in a client log.
	const shownPath = (filePath: string) => {
		const fromCwd = relative(cwd, filePath);
		return fromCwd.startsWith("..") || cwdIsFilesystemRoot ? filePath : fromCwd;
	};
	if (updated.length > 0) {
		printUpdated(`Updated Backlog instructions: ${updated.map(shownPath).join(", ")}`);
	}
	for (const { filePath, reason } of failed) {
		console.warn(refreshFailureWarning(shownPath(filePath), reason));
	}
}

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
	options: ListWindowOptions & ReadOutputOptions & { limit?: unknown },
	command: Command,
	listOptions?: { alwaysText?: boolean },
): { outputMode: ReadOutputMode; listWindow: ListWindow } | null {
	const readOutputMode = getReadOutputMode(options);
	if (!readOutputMode) return null;
	const parsedWindow = parseListWindow(options, command, process.argv.slice(2));
	if (!parsedWindow) return null;
	const outputMode =
		readOutputMode === "interactive" && (parsedWindow.forcesText || listOptions?.alwaysText) ? "plain" : readOutputMode;
	const listWindow = applyDefaultPlainMaxCount(parsedWindow, {
		isPlainText: outputMode === "plain",
		hasExplicitLimit: options.limit !== undefined,
	});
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
	const wantsPlain = rawArgs.includes("--plain");
	const isBareRoot = rawArgs.length === 0 || (rawArgs.length === 1 && wantsPlain);
	if (isBareRoot && !wantsHelp && !wantsVersion) {
		let initialized = false;
		let workspace = false;
		let resolvedRoot: string | undefined;
		try {
			const runtimeCwd = await resolveRuntimeCwd();
			const context = await findBacklogContext(runtimeCwd.cwd).catch((error: unknown) => {
				console.error(error instanceof Error ? error.message : String(error));
				process.exit(1);
			});
			workspace = context?.kind === "workspace";
			resolvedRoot = context?.root;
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

		if (hasInteractiveTTY && !wantsPlain && resolvedRoot && (workspace || initialized)) {
			await refreshAgentInstructionsAndReport(resolvedRoot, console.log);
			try {
				if (workspace) {
					const { runSuperprojectOverviewTui } = await import("./ui/superproject-overview-tui.ts");
					await runSuperprojectOverviewTui(resolvedRoot);
				} else {
					const { runBacklogTuiShell } = await import("./ui/app-shell.ts");
					await runBacklogTuiShell({
						core: new Core(resolvedRoot),
						initialTab: "overview",
					});
				}
			} catch (tuiError) {
				reportCommandFailure("Failed to display project overview", tuiError);
				process.exit(1);
			}
			process.exit(0);
		}

		const { printRootEntry } = await import("./ui/root-entry.ts");
		await printRootEntry({
			version,
			workspace,
			initialized,
			...(wantsPlain ? { color: false } : {}),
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
	.description("Backlog.md - Markdown-native task and project management CLI")
	.option("--project <project>", "run this command in the named workspace project (or . for the workspace root)")
	.version(version, "-v, --version", "display version number")
	.showSuggestionAfterError()
	.showHelpAfterError("Run with --help to see arguments, options, and examples.");

// The top-level commands that must not look for a project when they start. Both startup hooks below
// return early for them, before choosing a project or refusing a workspace root. `init` creates the
// project. `mcp` must answer wherever an MCP client starts it, so it finds its project itself, with
// the folder lookup Backlog.md 1.x used (see findProjectStartedByMcpClient). Other commands that also
// work outside a project, such as `completion`, do not belong here: outside a project the hooks find
// nothing and let them run.
function skipsProjectLookup(topLevelCommand: Command): boolean {
	return ["init", "mcp"].includes(topLevelCommand.name());
}

// Commander renders --help before preAction. Resolve the project before dispatch so
// help and the command itself read the same task prefix and workflow configuration.
program.hook("preSubcommand", async (root, top) => {
	if (skipsProjectLookup(top)) return;
	const targetProject: string | undefined = root.opts().project;
	// A move names a child but runs from the workspace that contains it.
	const subcommand = root.args[1];
	const isWorkspaceRecordMove =
		(top.name() === "decision" || top.name() === "doc") && (subcommand === "promote" || subcommand === "demote");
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
});

/**
 * The commands that run at a workspace root and handle the workspace themselves, such as lists, search and
 * statistics, which read every project in it. With `--project <key>` naming a parent project, one that mounts
 * other projects, they see the parent as a workspace, so their lists include the projects it mounts.
 * Every handler in this group, including any new subcommand of a command listed here, must handle a workspace
 * context itself: calling requireProjectRoot() would answer "Choose a project" even under `--project <parent>`.
 * Every other command works on one project's own records; the preAction hook below gives it that project.
 * For both kinds, `--project .` means the workspace root's own records (set in the preSubcommand hook above).
 */
function handlesWorkspace(top: Command, command: Command, projectSelected: boolean): boolean {
	// The board opens Workspace Overview at a workspace root, and the selected project's own Kanban board with --project.
	if (top.name() === "board" && command.name() !== "export") return !projectSelected;
	return (
		top === browserCmd ||
		[
			"workspace",
			"instructions",
			"agent-instructions",
			"doc",
			"decision",
			"config",
			"search",
			"completion",
			"overview",
			"statistics",
		].includes(top.name()) ||
		(top.name() === "task" && (["list", "view", "flow"].includes(command.name()) || command === taskCmd)) ||
		(top.name() === "draft" && command.name() === "list")
	);
}

// Gives a command that works on one project's own records exactly one project. With --project it opens the
// selected project alone, even when that project mounts other projects. At a workspace root without --project
// it is refused, because the command cannot guess the project.
program.hook("preAction", async (root, command) => {
	let top = command;
	while (top.parent && top.parent !== program) top = top.parent;
	if (skipsProjectLookup(top)) return;
	const projectSelected = root.opts().project !== undefined;
	if (handlesWorkspace(top, command, projectSelected)) return;
	if (projectSelected) {
		process.env[BACKLOG_FORCE_PROJECT_ROOT_ENV] = "1";
		return;
	}
	const { cwd } = await resolveRuntimeCwd();
	const context = await findBacklogContext(cwd);
	if (context?.kind === "workspace") {
		throw new Error(PROJECT_SELECTION_REQUIRED);
	}
});

addHelpSchema(program.command("init [projectName]"), {
	arguments: [{ name: "projectName", description: "Project name (prompted in interactive terminals when omitted)" }],
	notes: [
		"Creates or updates the Backlog directory, config.yml, and AGENTS.md (plus CLAUDE.md when already present).",
		"Also keeps a Backlog block that Backlog.md 1.x wrote in GEMINI.md or .github/copilot-instructions.md current, without adding one.",
	],
	examples: [
		'backlog init "My Project" --defaults',
		'backlog init "My Project" --defaults --no-git',
		'backlog init "My Project" --defaults --task-prefix back',
	],
})
	.description("initialize a Backlog.md project in the current directory")
	.optionsGroup("Project setup:")
	.option("--backlog-dir <path>", "backlog folder: backlog, .backlog, or a custom project-relative path")
	.option("--config-location <location>", "where to store config.yml: folder or root")
	.option(
		"--task-prefix <prefix>",
		"task ID prefix, letters only (default: task; draft, doc, and decision are reserved)",
	)
	.option("--no-git", "initialize without Git integration")
	.option("--defaults", "use default values for all prompts")
	.optionsGroup("Advanced settings:")
	.option(
		"--check-branches <boolean>",
		"show tasks, documents and decisions across branches and worktrees (default: true)",
	)
	.option("--include-remote <boolean>", "refresh and include branches from origin (default: true)")
	.option("--branch-days <number>", "maximum branch age in days (default: 0, include all)")
	.option("--bypass-git-hooks <boolean>", "bypass git hooks when committing (default: false)")
	.option("--zero-padded-ids <number>", "zero-pad numeric IDs to N digits (0 to disable)")
	.option("--default-editor <editor>", "default editor command")
	.option("--web-port <number>", "default web UI port (default: 6420)")
	.option("--auto-open-browser <boolean>", "auto-open browser for web UI (default: true)")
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
					// Offer the existing name on re-initialization, otherwise the folder name.
					// basename is empty only at a filesystem root, where a typed name is required.
					const defaultName = existingConfig?.projectName || basename(cwd);
					const enteredName = await clack.text({
						message: defaultName ? `Project name (default: ${defaultName}):` : "Project name:",
						defaultValue: defaultName || undefined,
						validate: (value) => {
							if (!defaultName && !String(value ?? "").trim()) return "Project name is required.";
							return undefined;
						},
					});
					if (clack.isCancel(enteredName)) {
						abortInitialization();
						return;
					}
					name = String(enteredName ?? "").trim() || defaultName;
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
						result.activeBranchDays = parseNumber(
							options.branchDays,
							result.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays,
						);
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
					summaryLines.push(
						`  ${label("Automatic document IDs in writable sessions:")} ${boolValue(Boolean(config.autoAssignDocumentIds))}`,
					);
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

const taskCmd = program.command("task").aliases(["tasks"]).description("create, list, view, edit, and manage tasks");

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
	if (command.opts().json && !["list", "view", "flow"].includes(subcommand.name())) {
		// Reported by the subcommand, like any other option it does not accept.
		subcommand.error("error: unknown option '--json'", { code: "commander.unknownOption", exitCode: 1 });
	}
});

addHelpSchema(taskCmd.command("create [title]"), {
	arguments: [{ name: "title", description: "Task title (prompted in interactive terminals when omitted)" }],
	options: [
		{ flag: "--status", description: () => `set status: ${statusType({ includeDraft: true })}` },
		{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
		{ flag: "--type", description: () => `set task type: ${taskType()}` },
	],
	markdownFlag: "description",
	notes: [
		'Omitting -a applies configured defaultAssignee when set; pass -a "" to leave unassigned.',
		"--plan and --notes apply only to already-started work created in an active status; --final-summary applies only to verified work created in a terminal status.",
	],
	examples: [
		'backlog task create "Add OAuth" -d "Why OAuth is needed" --ac "Login succeeds"',
		'backlog task create "Fix session expiry" --type {{TASK_TYPE:1}} --priority high',
		'backlog task create "Show the cart total" --ref cartdrawer',
		'backlog task create "Export orders" --doc doc-1 --decision decision-1',
		'backlog task create -p {{TASK_ID:1}} "Add tests"',
	],
})
	.description("create a new task")
	.optionsGroup("Task fields:")
	.option("-d, --description <text>", "why the task exists and non-obvious context")
	.option("--desc <text>", "alias for --description")
	.option("-s, --status <status>", "set task status")
	.option("--priority <priority>", "set task priority")
	.option("--type <type>", "set task type")
	.option(
		"-a, --assignee <assignees>",
		'assign one or more @names (comma-separated or repeatable; "" leaves unassigned)',
		createMultiValueAccumulator(),
	)
	.option("-m, --milestone <milestone>", "assign to milestone by ID or title")
	.option("--due-date <date>", "set due date (YYYY-MM-DD)")
	.option("--ordinal <number>", "set non-negative manual ordering value")
	.option("--draft", "create in drafts instead of on the board")
	.optionsGroup("Checklists and body:")
	.option(
		"--ac <criteria>",
		"add a single-line acceptance criterion (repeatable; no line breaks)",
		createMultiValueAccumulator(),
	)
	.option(
		"--acceptance-criteria <criteria>",
		"set acceptance criteria (repeatable single lines)",
		createMultiValueAccumulator(),
	)
	.option("--dod <item>", "add a task-specific Definition of Done item (repeatable)", createMultiValueAccumulator())
	.option("--no-dod-defaults", "skip project Definition of Done defaults")
	.option("--plan <text>", "record plan (active status only)")
	.option("--notes <text>", "record implementation notes (active status only)")
	.option("--final-summary <text>", "record completion summary (terminal status only)")
	.optionsGroup("Links and relationships:")
	.option("-l, --label <labels>", "set task labels (comma-separated or repeatable)", createMultiValueAccumulator())
	.addOption(olderLabelsSpelling())
	.option("-p, --parent <taskId>", "specify existing parent task ID, not a milestone ID")
	.option("--dep <taskIds>", "set task dependencies (comma-separated or repeatable)", createMultiValueAccumulator())
	.option("--depends-on <taskIds>", "alias for --dep", createMultiValueAccumulator())
	.option(
		"--ref <reference>",
		"set references: URL, path, or Groma element ID (repeatable)",
		createMultiValueAccumulator(),
	)
	.option("--doc <documentation>", "link documentation ID, URL, or path (repeatable)", createMultiValueAccumulator())
	.option(
		"--decision <decisions>",
		"link project decisions that govern this task (IDs, comma-separated or repeatable)",
		createMultiValueAccumulator(),
	)
	.option(
		"--modified-file <path>",
		"record project-relative modified file path (repeatable)",
		createMultiValueAccumulator(),
	)
	.optionsGroup("Output:")
	.option("--plain", "print plain text confirmation (default)")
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
				labels: parseDelimitedStringList(labelOptionValues(options)),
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

function resolveCliSearchTypes(input: {
	rawTypes: string[] | undefined;
	hasTaskOnlyFilter: boolean;
	hasLabelFilter: boolean;
}): { ok: true; types: SearchResultType[] } | { ok: false; error: string } {
	const allowedTypes: SearchResultType[] = ["task", "document", "decision"];
	const types: SearchResultType[] = input.rawTypes
		? input.rawTypes
				.map((value: string) => value.toLowerCase())
				.filter((value: string): value is SearchResultType => {
					if (!allowedTypes.includes(value as SearchResultType)) {
						console.warn(`Ignoring unsupported type '${value}'. Supported: task, document, decision`);
						return false;
					}
					return true;
				})
		: input.hasTaskOnlyFilter
			? ["task"]
			: input.hasLabelFilter
				? ["task", "document"]
				: allowedTypes;
	return { ok: true, types };
}

const searchCommand = addHelpSchema(program.command("search [query]"), {
	arguments: [{ name: "query", description: "Fuzzy search text across tasks, documents, and decisions" }],
	options: [
		{ flag: "--type", description: "limit results to type: task, document, decision (repeatable or comma-separated)" },
		{ flag: "--task-type", description: () => `filter task results by task type: ${taskType({ multiple: true })}` },
		{ flag: "--status", description: () => `filter task results by status: ${statusType({ multiple: true })}` },
		{
			flag: "--exclude-status",
			description: () => `exclude task results by status: ${statusType({ multiple: true })}`,
		},
		{ flag: "--priority", description: () => `filter task results by priority: ${priorityType()}` },
	],
	examples: [
		'backlog search "auth"',
		'backlog search "auth" --json',
		'backlog search "api" --type task --status "{{STATUS_ACTIVE}}"',
		'backlog search "auth" -a @sara -l backend',
		'backlog search "crash" --task-type {{TASK_TYPE:1}}',
		"backlog search --modified-file src/cli.ts",
		'backlog search "auth" --max-count 20 --skip 20',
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
		"-a, --assignee <assignee>",
		"filter task results by @name (comma-separated or repeatable)",
		createMultiValueAccumulator(),
	)
	.option(
		"-l, --labels <labels>",
		"filter task and document results requiring every listed label (comma-separated or repeatable)",
		createMultiValueAccumulator(),
	)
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
		const modifiedFileFilters = parseDelimitedStringList(options.modifiedFile);
		const rawTaskTypes = parseDelimitedStringList(options.taskType) ?? [];
		const assigneeFilters = parseDelimitedStringList(options.assignee) ?? [];
		const labelFilters = parseDelimitedStringList(options.labels) ?? [];
		const rawTypes = parseDelimitedStringList(options.type);
		const resolvedTypes = resolveCliSearchTypes({
			rawTypes,
			hasTaskOnlyFilter: Boolean(modifiedFileFilters?.length || rawTaskTypes.length > 0 || assigneeFilters.length > 0),
			hasLabelFilter: labelFilters.length > 0,
		});
		if (!resolvedTypes.ok) return;
		const { types } = resolvedTypes;
		if (rawTaskTypes.length > 0 && rawTypes && !types.includes("task")) {
			console.error("--task-type filters task results. Include --type task or omit --type.");
			process.exitCode = 1;
			return;
		}
		if (assigneeFilters.length > 0 && rawTypes && !types.includes("task")) {
			console.error("--assignee filters task results. Include --type task or omit --type.");
			process.exitCode = 1;
			return;
		}
		if (labelFilters.length > 0 && rawTypes && !types.includes("task") && !types.includes("document")) {
			console.error(
				"--labels filters task and document results. Include --type task or --type document, or omit --type.",
			);
			process.exitCode = 1;
			return;
		}

		const filters: {
			status?: string | string[];
			excludeStatus?: string[];
			type?: string[];
			priority?: SearchPriorityFilter;
			assignee?: string[];
			labels?: string[];
			labelMatch?: "all";
			modifiedFiles?: string[];
		} = {};
		if (options.status) {
			filters.status = parseDelimitedStringList(options.status) ?? options.status;
		}
		const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
		if (excludeStatuses.length > 0) {
			const canonicalExcludeStatuses = await normalizeCliStatusList(core, excludeStatuses, "exclude-status");
			if (!canonicalExcludeStatuses) {
				return;
			}
			filters.excludeStatus = canonicalExcludeStatuses;
		}
		if (rawTaskTypes.length > 0) {
			const canonicalTaskTypes = await normalizeCliTaskTypes(core, rawTaskTypes, "task-type");
			if (!canonicalTaskTypes) {
				return;
			}
			filters.type = canonicalTaskTypes;
		}
		if (options.priority) {
			const priority = await normalizeCliPriority(core, String(options.priority));
			if (!priority) {
				return;
			}
			filters.priority = priority;
		}
		if (assigneeFilters.length > 0) {
			filters.assignee = assigneeFilters;
		}
		if (labelFilters.length > 0) {
			filters.labels = labelFilters;
			filters.labelMatch = "all";
		}
		if (modifiedFileFilters?.length) {
			filters.modifiedFiles = modifiedFileFilters;
		}

		let limit: number | undefined;
		if (options.limit !== undefined) {
			const parsed = parsePositiveIntegerOption(options.limit, "--limit", "backlog search --help");
			if (parsed === null) {
				return;
			}
			limit = parsed;
		}

		if (types.includes("task") && (await printDuplicateIntegrityWarning(core)) && outputMode === "json") return;
		const searchResults = await core.searchRecords(
			{ query: query ?? "", limit, types, filters },
			{ refreshCrossBranch: false },
		);
		if (outputMode !== "interactive" || !types.includes("task")) {
			const printed = searchResultsInPrintedOrder(searchResults, outputMode === "json" ? "json" : "plain");
			if (outputMode !== "json") {
				printListWindow(printed, listWindow, printSearchResults);
				return;
			}
			const page = selectListWindow(printed, listWindow);
			const pageResults = await loadSearchListItems(core, page.items);
			const entries = pageResults.map((result) => toSearchResultJson(result, cwd, core.filesystem.docsDir));
			printJson(searchJson(entries, page));
			return;
		}

		const cleanup = () => core.disposeContentStore();

		const taskResults = searchResults.filter(isTaskSearchResult);
		const searchResultTasks = taskResults.map((result) => result.task);

		const allTasks = (await core.queryTasks({ refreshCrossBranch: false })).filter(
			(task) => task.id && task.id.trim() !== "" && hasAnyPrefix(task.id),
		);

		// If no tasks exist at all, show plain text results
		if (allTasks.length === 0) {
			printSearchResults(searchResultsInPrintedOrder(searchResults, "plain"));
			cleanup();
			return;
		}

		// Only filters the interactive view cannot edit may narrow the set it loads. Modified-file
		// and assignee filters have no in-view control, so the view would never be able to widen
		// past them. Project does have one, and it is applied below as a view filter, so prefiltering
		// here would leave clearing it in the picker unable to reveal anything it had excluded.
		const requiresPrefilteredTaskSet = Boolean(modifiedFileFilters?.length || assigneeFilters.length > 0);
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
			tasksLoader: requiresPrefilteredTaskSet
				? async () => {
						const snapshot = await core.readTaskSnapshot({ refreshCrossBranch: false });
						const matches = await core.searchRecords(
							{ query, types: ["task"], filters },
							{ refreshCrossBranch: false },
						);
						return {
							tasks: matches.filter((hit) => hit.type === "task").map((hit) => hit.task),
							statuses: snapshot.config?.statuses ?? [],
							readinessTasks: snapshot.tasks,
						};
					}
				: undefined,
			filter: {
				title: query ? `Search: ${query}` : "Search",
				filterDescription: buildSearchFilterDescription({
					status: statusFilter,
					excludeStatus: filters.excludeStatus,
					type: filters.type,
					priority: priorityFilter,
					assignee: filters.assignee,
					labels: filters.labels,
					query: query ?? "",
					modifiedFiles: modifiedFileFilters ?? [],
				}),
				status: statusFilter,
				excludeStatus: filters.excludeStatus,
				type: filters.type,
				priority: priorityFilter,
				labels: filters.labels,
				labelMatch: filters.labelMatch,
				searchQuery: query ?? "", // Pre-populate search with the query
			},
		});
		cleanup();
	});

function buildSearchFilterDescription(filters: {
	status?: string | string[];
	excludeStatus?: string[];
	type?: string[];
	priority?: SearchPriorityFilter;
	assignee?: string[];
	labels?: string[];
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
	if (filters.assignee?.length) {
		parts.push(`Assignee: ${filters.assignee.join(", ")}`);
	}
	if (filters.labels?.length) {
		parts.push(`Labels: ${filters.labels.join(", ")}`);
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

/** Plain text groups results by type. JSON keeps relevance order. */
function searchResultsInPrintedOrder(results: SearchResult[], outputMode: "plain" | "json"): SearchResult[] {
	if (outputMode === "json") return results;
	return SEARCH_RESULT_TYPES.flatMap((type) => results.filter((result) => result.type === type));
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

function formatDocumentSearchLabels(document: DocType): string {
	return document.labels && document.labels.length > 0 ? document.labels.join(", ") : "(none)";
}

function printDocumentSearchResults(results: DocumentSearchResult[], query: string): void {
	if (results.length === 0) {
		console.log(`No documents found for "${query}".`);
		return;
	}

	console.log("Documents:");
	for (const result of results) {
		const { document } = result;
		const scoreText = formatScore(result.score);
		const metadata =
			document.kind === "file"
				? ""
				: ` (path: ${document.path ?? "(unknown)"}, labels: ${formatDocumentSearchLabels(document)})`;
		console.log(`  ${documentListRow(document)}${metadata}${scoreText}`);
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

function printDecisionSearchResults(results: DecisionSearchResult[], query: string): void {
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
	if (options.completed && options.archived) {
		console.error("--completed cannot be combined with --archived.");
		process.exitCode = 1;
		cleanup();
		return;
	}
	const listState: "active" | "completed" | "archived" = options.completed
		? "completed"
		: options.archived
			? "archived"
			: "active";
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
			refreshCrossBranch: false,
			query: searchQuery || undefined,
			filters: Object.keys(baseFilters).length > 0 ? baseFilters : undefined,
			state: listState,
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
			const formatted = formatJson(taskListJson(page.items.map(toTaskSummaryJson), page));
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

			updateProgress("Loading tasks...");
			const tasks = await core.queryTasks({
				refreshCrossBranch: false,
				filters: Object.keys(interactiveLoaderFilters).length > 0 ? interactiveLoaderFilters : undefined,
				state: listState,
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
				readinessTasks: prefiltersDisplayList ? await core.queryTasks({ refreshCrossBranch: false }) : undefined,
			};
		},
		filter: initialUnifiedFilter,
	});
	cleanup();
}

addHelpSchema(taskCmd.command("flow"), {
	notes: [
		"Each step waits for every prerequisite. Outside blockers stay visible when filtering.",
		"Flow compares priority, immediate unlocks, then total dependent tasks. Tied leaders get no recommendation.",
	],
	examples: ["backlog task flow", "backlog task flow -m m-1 --json"],
})
	.description("show open tasks in dependency steps for each project")
	.option("-m, --milestone <milestone>", "filter by milestone ID or title")
	.option("--plain", "print plain text output")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (options) => {
		const mode = getTaskReadOutputMode(options);
		if (!mode) return;
		try {
			const context = await findBacklogContext(await requireRuntimeCwd());
			const workspace = context?.kind === "workspace";
			await runTaskFlow(
				workspace ? context.root : await requireProjectRoot(),
				workspace,
				mode === "json",
				options.milestone,
			);
		} catch (error) {
			reportCommandFailure("Failed to show task flow", error);
		}
	});

const taskListCommand = addHelpSchema(taskCmd.command("list"), {
	notes: [
		"Includes eligible Git branches and uncommitted changes in linked worktrees. Set checkActiveBranches to false for this checkout only.",
		"Status, labels and assignment follow their latest individual changes. A local task can stay blocked until a finished dependency reaches this checkout.",
	],
	options: [
		{ flag: "--status", description: () => `filter by status: ${statusType({ multiple: true })}` },
		{ flag: "--exclude-status", description: () => `exclude status: ${statusType({ multiple: true })}` },
		{ flag: "--priority", description: () => `filter by priority: ${priorityType()}` },
		{ flag: "--type", description: () => `filter by task type: ${taskType({ multiple: true })}` },
	],
	examples: [
		"backlog task list --ready",
		'backlog task list --status "{{STATUS_INITIAL}}"',
		"backlog task list --needs-feedback --plain --watch",
		"backlog task list --json",
		"backlog task list --parent {{TASK_ID:1}}",
		'backlog task list --labels frontend,bug --search "login" --limit 10',
		'backlog task list --completed --search "oauth"',
		"backlog task list --archived",
		'backlog task list --status "{{STATUS_INITIAL}}" --count',
	],
})
	.description("list tasks grouped by status")
	.optionsGroup("Filters:")
	.option("-s, --status <status>", "filter by status", createMultiValueAccumulator())
	.option("--exclude-status <status>", "exclude tasks by status", createMultiValueAccumulator())
	.option("-a, --assignee <assignee>", "filter by @name")
	.option("--unassigned", "only tasks without an assignee (cannot combine with --assignee)")
	.option("-m, --milestone <milestone>", "filter by milestone ID or title (case-insensitive)")
	.option("-p, --parent <taskId>", "show subtasks of a parent task ID")
	.option("--priority <priority>", "filter by priority")
	.option("--type <type>", "filter by task type", createMultiValueAccumulator())
	.option(
		"-l, --labels <labels>",
		"require every listed label (comma-separated or repeatable)",
		createMultiValueAccumulator(),
	)
	.option("--search <query>", "search title, description, notes, comments, and metadata")
	.option("--needs-feedback", "only tasks with unanswered questions")
	.option("--ready", "only unblocked tasks in the first configured status")
	.option("--completed", "list completed tasks in backlog/completed/")
	.option("--archived", "list unfinished archived tasks in backlog/archive/tasks/")
	.optionsGroup("Ordering and paging:")
	.option("--sort <field>", `sort order (${TASK_SORT_FIELD_LIST}; default: ordinal, priority, ID)`)
	.option("--limit <number>", "cap total tasks after sorting");
addListWindowOptions(taskListCommand)
	.optionsGroup("Output:")
	.option("--plain", "print plain text output (default outside interactive terminals)")
	.option("--json", "print versioned machine-readable JSON output")
	.option("--watch", "stream updated full lists on change (requires --plain or --json)")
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
		await watchTaskLists(
			async () => [cwd],
			async () => {
				let result: string | undefined;
				await runTaskList(options, (text) => {
					result = text;
				});
				return result;
			},
		);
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
	resolve: (core, id) => core.getTask(id),
	listCandidates: (core) => core.queryTasks(),
	selectionValue: (candidate) => candidate.id,
	update: (core, existing, input) => core.editTask(existing.id, input),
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
	if (options.takeOver !== undefined && (taskIds.length !== 1 || options.assignee === undefined)) {
		console.error("--take-over requires one task and --assignee.");
		process.exitCode = 1;
		return;
	}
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
			let updatedTask: Task;
			try {
				updatedTask = await target.update(core, existingTaskForWizard, wizardInput);
			} catch (error) {
				if (!(error instanceof TaskAssignmentConflict)) throw error;
				const answer = await clack.confirm({ message: error.prompt, initialValue: false });
				if (answer !== true) {
					clack.cancel(NO_CHANGES_APPLIED);
					return;
				}
				updatedTask = await target.update(core, existingTaskForWizard, { ...wizardInput, takeOver: error.revision });
			}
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

	// `-l ""` is another spelling of --clear-labels, so only label values conflict with it.
	const labelValues = parseClearableStringList(options.label);
	if (
		options.clearLabels &&
		(Boolean(labelValues?.length) || options.addLabel !== undefined || options.removeLabel !== undefined)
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

	// The plain list flags read as clearable lists: an absent flag keeps the current list, and an explicit
	// empty value produces [], which the assignments below apply as the same clear as the --clear-* flag.
	const dependencyValues = parseClearableStringList([
		...toStringArray(options.dependsOn),
		...toStringArray(options.dep),
	]);
	const addDependencyValues = parseDelimitedStringList(options.addDep) ?? [];
	const removeDependencyValues = parseDelimitedStringList(options.removeDep) ?? [];
	const normalizedReferences = parseClearableStringList(options.ref);
	const addReferenceValues = parseDelimitedStringList(options.addRef) ?? [];
	const removeReferenceValues = parseDelimitedStringList(options.removeRef) ?? [];
	const normalizedDocumentation = parseClearableStringList(options.doc);
	const addDocumentationValues = parseDelimitedStringList(options.addDoc) ?? [];
	const removeDocumentationValues = parseDelimitedStringList(options.removeDoc) ?? [];
	const normalizedDecisions = parseClearableStringList(options.decision);
	const addDecisionValues = parseDelimitedStringList(options.addDecision) ?? [];
	const removeDecisionValues = parseDelimitedStringList(options.removeDecision) ?? [];
	const normalizedModifiedFiles = parseClearableStringList(options.modifiedFile);
	const addModifiedFileValues = parseDelimitedStringList(options.addModifiedFile) ?? [];
	const removeModifiedFileValues = parseDelimitedStringList(options.removeModifiedFile) ?? [];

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
	if (labelValues) {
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
	if (addDependencyValues.length > 0) {
		editArgs.addDependencies = addDependencyValues;
	}
	if (removeDependencyValues.length > 0) {
		editArgs.removeDependencies = removeDependencyValues;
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
	if (normalizedModifiedFiles) {
		editArgs.modifiedFiles = normalizedModifiedFiles;
	} else if (options.clearModifiedFiles) {
		editArgs.modifiedFiles = [];
	}
	if (addModifiedFileValues.length > 0) {
		editArgs.addModifiedFiles = addModifiedFileValues;
	}
	if (removeModifiedFileValues.length > 0) {
		editArgs.removeModifiedFiles = removeModifiedFileValues;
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
			const input = buildTaskUpdateInput(editArgs);
			if (options.takeOver !== undefined) input.takeOver = options.takeOver;
			updatedTask = await target.update(core, existingTask, input);
		} catch (error) {
			console.error(formatTaskEditError(error, existingTask.id, target.label.toLowerCase()));
			process.exitCode = 1;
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
		.optionsGroup("Core fields:")
		.option("-t, --title <title>", "set title (renames the Markdown file while keeping the ID)")
		.option("-d, --description <text>", "replace description")
		.option("--desc <text>", "alias for --description")
		.option("-s, --status <status>", "set status")
		.option("--priority <priority>", "set priority")
		.option("--type <type>", 'set task type (pass "" to clear)')
		.option(
			"-a, --assignee <assignees>",
			'replace all assignees with @names (comma-separated or repeatable; "" clears)',
			createMultiValueAccumulator(),
		)
		.option("-m, --milestone <milestone>", "assign to milestone by ID or title")
		.option("--clear-milestone", "clear milestone assignment")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option("--clear-due-date", "clear due date")
		.option("--ordinal <number>", "set non-negative manual ordering value")
		.optionsGroup("Checklists:")
		.option("--ac <criteria>", "append a single-line acceptance criterion (repeatable)", createMultiValueAccumulator())
		.option(
			"--acceptance-criteria <criteria>",
			"replace all acceptance criteria (repeatable single lines; matching text keeps checks)",
			createMultiValueAccumulator(),
		)
		.option(
			"--check-ac <index>",
			"check acceptance criterion by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-ac <index>",
			"uncheck acceptance criterion by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-ac <index>",
			"remove acceptance criterion by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-ac", "remove all acceptance criteria")
		.option("--dod <item>", "append a Definition of Done item (repeatable)", createMultiValueAccumulator())
		.option(
			"--check-dod <index>",
			"check Definition of Done item by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-dod <index>",
			"uncheck Definition of Done item by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-dod <index>",
			"remove Definition of Done item by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.optionsGroup("Plan, notes, and summary:")
		.option("--plan <text>", "replace implementation plan")
		.option("--append-plan <text>", "append to implementation plan (repeatable)", createMultiValueAccumulator())
		.option("--notes <text>", "replace implementation notes")
		.option("--append-notes <text>", "append to implementation notes (repeatable)", createMultiValueAccumulator())
		.option("--final-summary <text>", "replace final summary")
		.option("--append-final-summary <text>", "append to final summary (repeatable)", createMultiValueAccumulator())
		.option("--clear-final-summary", "remove final summary")
		.option(
			"--comment <text>",
			"append a comment (standalone '---' lines are reserved; repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--comment-author <author>", "author for all appended comments (requires --comment)")
		.option(
			"--modified-file <path>",
			'replace the complete list of changed project-relative paths ("" clears)',
			createMultiValueAccumulator(),
		)
		.option(
			"--add-modified-file <path>",
			"add a changed project-relative path, keeping the recorded ones",
			createMultiValueAccumulator(),
		)
		.option("--remove-modified-file <path>", "remove specific changed paths", createMultiValueAccumulator())
		.option("--clear-modified-files", "remove all changed paths")
		.optionsGroup("Labels and links:")
		.option("-l, --label <labels>", 'replace all labels ("" clears)', createMultiValueAccumulator())
		.option("--add-label <labels>", "add labels without replacing others", createMultiValueAccumulator())
		.option("--remove-label <labels>", "remove specific labels", createMultiValueAccumulator())
		.option("--clear-labels", "remove all labels")
		.option("--dep <taskIds>", 'replace dependencies ("" clears)', createMultiValueAccumulator())
		.option("--depends-on <taskIds>", "alias for --dep", createMultiValueAccumulator())
		.option("--add-dep <taskIds>", "add dependencies without replacing others", createMultiValueAccumulator())
		.option("--remove-dep <taskIds>", "remove specific dependencies", createMultiValueAccumulator())
		.option("--clear-deps", "remove all dependencies")
		.option("--ref <reference>", 'replace all references ("" clears)', createMultiValueAccumulator())
		.option("--add-ref <reference>", "add a URL, path, or Groma element ID", createMultiValueAccumulator())
		.option("--remove-ref <reference>", "remove specific references", createMultiValueAccumulator())
		.option("--clear-refs", "remove all references")
		.option("--doc <documentation>", 'replace all documentation links ("" clears)', createMultiValueAccumulator())
		.option("--add-doc <documentation>", "add a documentation ID, URL, or path", createMultiValueAccumulator())
		.option("--remove-doc <documentation>", "remove specific documentation links", createMultiValueAccumulator())
		.option("--clear-docs", "remove all documentation links")
		.option("--decision <decisions>", 'replace all governing decision IDs ("" clears)', createMultiValueAccumulator())
		.option(
			"--add-decision <decisions>",
			"add IDs of project decisions that govern this work",
			createMultiValueAccumulator(),
		)
		.option("--remove-decision <decisions>", "remove specific governing decision IDs", createMultiValueAccumulator())
		.option("--clear-decisions", "remove all governing decision IDs")
		.optionsGroup("Output:")
		.option("--plain", "print plain text confirmation (default)");
}

/** The list flag rule as task edit and draft edit help states it. */
const EDIT_LIST_MUTATION_NOTE =
	'Lists take comma-separated values or repeated flags. The plain flag (--label, --dep, --ref, --doc, --decision, --modified-file) replaces the whole list and "" clears it; --add-* and --remove-* change single entries and keep the rest; --clear-* empties the list. A replace or --clear-* flag cannot be combined with --add-* or --remove-* for the same list. Exceptions: checklists append with --ac and --dod and address items by 1-based index (--acceptance-criteria replaces all criteria), -a replaces the whole assignee list, and comments are an append-only log written with --comment.';

const taskEditCommand = addHelpSchema(taskCmd.command("edit [taskIds...]"), {
	arguments: [
		{
			name: "taskIds",
			description: "One or more task IDs (multiple IDs apply shared-field edits across every listed task)",
		},
	],
	options: [
		{ flag: "--status", description: () => `set status: ${statusType()}` },
		{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
		{ flag: "--type", description: () => `set task type: ${taskType()} (pass "" to clear)` },
	],
	markdownFlag: "description",
	notes: [
		EDIT_LIST_MUTATION_NOTE,
		"Edits change files in this checkout. If the task is already assigned, review the holder and repeat the edit for that task with the printed --take-over revision to confirm.",
	],
	examples: [
		'backlog task edit {{TASK_ID:1}} -s "{{STATUS_ACTIVE}}" -a @sara',
		"backlog task edit {{TASK_ID:1}} --type {{TASK_TYPE:1}}",
		"backlog task edit {{TASK_ID:1}} --check-ac 1 --check-dod 1",
		"backlog task edit {{TASK_ID:1}} --add-ref cartdrawer",
		"backlog task edit {{TASK_ID:1}} --add-modified-file src/parser.ts",
		"backlog task edit {{TASK_ID:1}} --add-doc doc-1 --add-decision decision-1",
		'backlog task edit {{TASK_ID:1}} {{TASK_ID:2}} -s "{{STATUS_ACTIVE}}"',
	],
}).description("edit an existing task");
taskEditCommand.option(
	"--take-over <revision>",
	"confirm replacing or clearing the assignment shown by the previous edit",
);
configureEditCommand(taskEditCommand).action(async (taskIds: string[] | undefined, options) => {
	await runEditCommand(taskEditTarget, taskIds, options);
});

// Note: Implementation notes appending is handled via `task edit --append-notes` only.

addHelpSchema(taskCmd.command("ask <taskId> <question>"), {
	arguments: [
		{ name: "taskId", description: "Task ID to ask about" },
		{ name: "question", description: "Question Markdown text to record on the task" },
	],
	notes: [
		"Multi-line Markdown values need real newlines (a literal \\n is stored as text), e.g. backlog task ask {{TASK_ID:1}} $'First line\\nSecond line'.",
		"Find tasks with unanswered questions using 'backlog task list --needs-feedback'.",
	],
	examples: ['backlog task ask {{TASK_ID:1}} "Which columns should this export include?" --author @sam'],
})
	.description("ask a numbered question on a task")
	.option("--author <name>", "name to record with the question")
	.action(async (id: string, body: string, options: { author?: string }) => {
		const core = new Core(await requireProjectRoot());
		const task = await core.updateTaskFromInput(id, { askQuestion: { body, author: options.author } });
		console.log(`Asked Q${task.questions?.at(-1)?.index} on ${task.id}.`);
	});

addHelpSchema(taskCmd.command("answer <taskId> <number> <answer>"), {
	arguments: [
		{ name: "taskId", description: "Task ID holding the question" },
		{ name: "number", description: "1-based question number shown by 'backlog task view'" },
		{ name: "answer", description: "Answer Markdown text to record under the question" },
	],
	notes: [
		"Multi-line Markdown values need real newlines (a literal \\n is stored as text), e.g. backlog task answer {{TASK_ID:1}} 1 $'First line\\nSecond line'.",
	],
	examples: ['backlog task answer {{TASK_ID:1}} 1 "Order ID and total." --author @alex'],
})
	.description("answer an open question to record a choice on this task")
	.option("--author <name>", "name to record with the answer")
	.action(async (id: string, number: string, body: string, options: { author?: string }) => {
		const index = parsePositiveIntegerOption(number, "Question number", "backlog task answer --help");
		if (index === null) return;
		const core = new Core(await requireProjectRoot());
		const task = await core.updateTaskFromInput(id, { answerQuestion: { index, body, author: options.author } });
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
	arguments: [{ name: "taskId", description: "Task ID to display" }],
	notes: ["In terminal task details, press Ctrl+G to read linked elements from a saved Groma map."],
	examples: ["backlog task view {{TASK_ID:1}}", "backlog task view {{TASK_ID:1}} --json"],
})
	.description("display task details")
	.option("--plain", "print plain text output (default outside interactive terminals)")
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
		const localTasks = await core.queryTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { refreshCrossBranch: false });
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
	arguments: [
		{ name: "taskId", description: "Task ID containing the answered question" },
		{ name: "number", description: "1-based question number shown by 'backlog task view'" },
	],
	markdownFlag: "decision",
	notes: [
		"Only promote an answer that sets a rule for future work. Task-specific choices stay in Questions and Answers.",
		"Links the project decision to the answer. The initial status is proposed when configured. Repeating the command returns the same record.",
	],
	examples: ['backlog task promote-answer {{TASK_ID:1}} 2 --title "Use UTC for all exports"'],
})
	.description("propose a project decision from a task answer")
	.option("-t, --title <title>", "override the decision title (defaults to question first line)")
	.option("--decision <text>", "override the decision text (defaults to the answer)")
	.action(async (id: string, number: string, edits: { title?: string; decision?: string }) => {
		const index = parsePositiveIntegerOption(number, "Question number", "backlog task promote-answer --help");
		if (index === null) return;
		const core = new Core(await requireProjectRoot());
		const record = await core.promoteTaskAnswer(id, index, edits);
		console.log(`${record.id} - ${record.title}`);
	});

addHelpSchema(taskCmd.command("archive <taskId>"), {
	arguments: [{ name: "taskId", description: "Task ID to archive (in any status)" }],
	notes: [
		"Moves finished tasks (in the final status) to backlog/completed/ and unfinished tasks to backlog/archive/tasks/. Its ID stays reserved, links are preserved, no other task is changed, and the off-board record is read-only.",
	],
	examples: ["backlog task archive {{TASK_ID:1}}"],
})
	.description("move a task off the board, keeping its ID and links")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.getTask(taskId);
		if (!task || !(await core.archiveTask(task.id))) {
			console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}
		const moved = await core.loadTaskById(task.id, { includeCrossBranch: false });
		const folder =
			moved && core.filesystem.isTaskInCompletedDir(moved)
				? `${core.filesystem.backlogDirName}/completed/`
				: `${core.filesystem.backlogDirName}/archive/tasks/`;
		console.log(`Archived task ${task.id} (${folder})`);
	});

addHelpSchema(taskCmd.command("delete <taskId>"), {
	arguments: [{ name: "taskId", description: "Off-board task ID to delete" }],
	notes: [
		"A task must be moved off the board first (backlog task archive). Unfinished tasks in backlog/archive/tasks/ delete without a prompt; completed records in backlog/completed/ require --force.",
		"Releases the ID once no other branch or worktree still holds the task, removes dependencies and references that other tasks and drafts hold to it (printing changed records), and refuses if subtasks or draft subtasks still exist. A task or draft whose ID several files claim, or a draft whose ID does not match its file name, keeps the link and is printed as not cleaned.",
	],
	examples: [
		"backlog task archive {{TASK_ID:1}}",
		"backlog task delete {{TASK_ID:1}}",
		"backlog task delete {{TASK_ID:2}} --force",
	],
})
	.description(
		"permanently delete an off-board task and release its ID once no other branch or worktree still holds the task",
	)
	.option("--force", "permanently delete a completed record in backlog/completed/")
	.action(async (taskId: string, options: { force?: boolean }) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.getTask(taskId);
		const deletion = task ? await core.deleteTask(task.id, undefined, { force: Boolean(options.force) }) : null;
		if (!task || !deletion?.success) {
			console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}
		console.log(`Deleted task ${task.id}`);
		const cleanupMessage = formatDependencyCleanupMessage(task.id, deletion);
		if (cleanupMessage) {
			console.log(cleanupMessage);
		}
	});

addHelpSchema(taskCmd.command("restore <taskId>"), {
	arguments: [{ name: "taskId", description: "Completed or archived off-board task ID to restore" }],
	notes: ["Completed and archived off-board tasks are read-only, so restore a task before editing it."],
	examples: ["backlog task restore {{TASK_ID:1}}"],
})
	.description("move an off-board task back to the board, keeping its ID and status")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const task = await core.getTask(taskId);
		if (!task || !(await core.restoreTask(task.id))) {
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

addHelpSchema(taskCmd.command("demote <taskId>"), {
	arguments: [{ name: "taskId", description: "Task ID to move back to drafts" }],
	notes: ["Allocates the next draft ID in backlog/drafts/ and moves the task off the board."],
	examples: ["backlog task demote {{TASK_ID:1}}"],
})
	.description("move a task back to drafts")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			const task = await core.getTask(taskId);
			const demotion = task ? await core.demoteTask(task.id) : null;
			if (task && demotion) {
				console.log(`Demoted task ${task.id} to draft ${demotion.draft.id}`);
				const cleanupMessage = formatDependencyCleanupMessage(task.id, demotion);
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

		const localTasks = await core.queryTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { refreshCrossBranch: false });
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
		const draft = (await core.filesystem.loadDraft(taskId)) ?? (await core.filesystem.loadArchivedDraft(taskId));
		if (!draft) {
			console.error(`Draft ${taskId} not found.`);
			process.exitCode = 1;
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

const draftCmd = program.command("draft").description("capture, list, edit, and promote draft ideas");

const draftListCommand = addHelpSchema(draftCmd.command("list"), {
	examples: [
		"backlog draft list",
		"backlog draft list --archived --plain",
		"backlog draft list --json",
		"backlog draft list --sort id --max-count 20",
	],
})
	.description("list all drafts")
	.option("--archived", "list archived drafts instead of active ones")
	.option("--sort <field>", `sort drafts by field (${TASK_SORT_FIELD_LIST}; default: priority)`);
addListWindowOptions(draftListCommand)
	.option("--plain", "print plain text output (default outside interactive terminals)")
	.option("--json", "print versioned machine-readable JSON output")
	.action(async (options: ListWindowOptions & { plain?: boolean; sort?: string; archived?: boolean }) => {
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
		const drafts = options.archived ? await core.filesystem.listArchivedDrafts() : await core.filesystem.listDrafts();
		const config = await core.filesystem.loadConfig();
		const sortedDrafts = sortTasks(drafts, sortField, config?.priorities);

		if (outputMode === "json") {
			const page = selectListWindow(sortedDrafts, listWindow);
			printJson(draftListJson(page.items.map(toCompactTaskJson), page));
			return;
		}

		if (outputMode !== "interactive" || options.archived || sortedDrafts.length === 0) {
			// Plain text output for non-interactive environments (and archived drafts)
			printListWindow(sortedDrafts, listWindow, (windowDrafts) => {
				if (windowDrafts.length === 0) {
					console.log(options.archived ? "No archived drafts found." : "No drafts found.");
					return;
				}
				console.log(options.archived ? "Archived drafts:" : "Drafts:");
				for (const draft of windowDrafts) {
					const priorityIndicator = draft.priority ? `[${draft.priority.toUpperCase()}] ` : "";
					console.log(`  ${priorityIndicator}${draft.id} - ${draft.title}`);
				}
			});
			return;
		}

		const { runBacklogTuiShell } = await import("./ui/app-shell.ts");
		await runBacklogTuiShell({
			core,
			initialTab: "drafts",
		});
	});

addHelpSchema(draftCmd.command("create <title>"), {
	arguments: [{ name: "title", description: "Draft title" }],
	markdownFlag: "description",
	examples: ['backlog draft create "Spike GraphQL" -d "Explore schema caching"'],
})
	.description("create a new draft")
	.option("-d, --description <text>", "draft description")
	.option("--desc <text>", "alias for --description")
	.option(
		"-a, --assignee <assignees>",
		'assign draft to one or more @names (comma-separated or repeatable; "" leaves unassigned)',
		createMultiValueAccumulator(),
	)
	.option("-s, --status <status>", 'draft status (only "Draft" is accepted)')
	.option("-l, --label <labels>", "set draft labels (comma-separated or repeatable)", createMultiValueAccumulator())
	.addOption(olderLabelsSpelling())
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
				labels: parseDelimitedStringList(labelOptionValues(options)),
			});
			console.log(`Created draft ${task.id}`);
			console.log(`File: ${filePath}`);
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

const draftEditCommand = addHelpSchema(draftCmd.command("edit [taskId]"), {
	arguments: [{ name: "taskId", description: "Draft ID to update (prompted in interactive terminals when omitted)" }],
	options: [
		{ flag: "--status", description: 'draft status (only "Draft" is valid; use draft promote to move onto the board)' },
		{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
		{ flag: "--type", description: () => `set task type: ${taskType()} (pass "" to clear)` },
	],
	markdownFlag: "description",
	notes: [EDIT_LIST_MUTATION_NOTE],
	examples: ['backlog draft edit DRAFT-1 -t "Renamed draft"', "backlog draft edit DRAFT-1 --check-ac 1"],
}).description("edit an existing draft");
configureEditCommand(draftEditCommand).action(async (taskId: string | undefined, options) => {
	await runEditCommand(draftEditTarget, taskId ? [taskId] : [], options);
});

addHelpSchema(draftCmd.command("archive <taskId>"), {
	arguments: [{ name: "taskId", description: "Active draft ID to archive" }],
	notes: [
		"Moves the draft to backlog/archive/drafts/ where it stays viewable via 'backlog draft view' and listable via 'backlog draft list --archived'.",
	],
	examples: ["backlog draft archive DRAFT-1"],
})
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

addHelpSchema(draftCmd.command("restore <taskId>"), {
	arguments: [{ name: "taskId", description: "Archived draft ID to restore" }],
	notes: ["Moves an archived draft back to backlog/drafts/ so it can be edited or promoted again."],
	examples: ["backlog draft restore DRAFT-1"],
})
	.description("restore an archived draft")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			if (await core.restoreDraft(taskId)) {
				console.log(`Restored draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
			} else {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

addHelpSchema(draftCmd.command("delete <taskId>"), {
	arguments: [{ name: "taskId", description: "Archived draft ID to delete permanently" }],
	notes: [
		"Archive the draft first with 'backlog draft archive <id>'. Permanently removes the archived draft file without a prompt.",
	],
	examples: ["backlog draft archive DRAFT-1", "backlog draft delete DRAFT-1"],
})
	.description("permanently delete an archived draft")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			if (await core.deleteDraft(taskId)) {
				console.log(`Deleted draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
			} else {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

addHelpSchema(draftCmd.command("promote <taskId>"), {
	arguments: [{ name: "taskId", description: "Active draft ID to promote into a board task" }],
	notes: ["Allocates the next task ID in backlog/tasks/ and moves the draft onto the board."],
	examples: ["backlog draft promote DRAFT-1"],
})
	.description("promote draft to task")
	.action(async (taskId: string) => {
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		try {
			// Same as archive: the argument selects the file, so it must not be re-resolved by ID.
			const promoted = await core.promoteDraft(taskId);
			if (promoted) {
				console.log(`Promoted draft ${normalizeId(taskId, DRAFT_PREFIX)} to task ${promoted.id}`);
			} else {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	});

addHelpSchema(draftCmd.command("view <taskId>"), {
	arguments: [{ name: "taskId", description: "Active or archived draft ID to display" }],
	examples: ["backlog draft view DRAFT-1", "backlog draft view DRAFT-1 --plain"],
})
	.description("display draft details")
	.option("--plain", "print plain text output (default outside interactive terminals)")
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

const milestoneCmd = program
	.command("milestone")
	.aliases(["milestones"])
	.description("group tasks into milestones and track progress");

const milestoneListCommand = addHelpSchema(milestoneCmd.command("list"), {
	examples: [
		"backlog milestone list",
		"backlog milestone list --show-completed --max-count 10",
		"backlog milestone list --archived",
	],
})
	.description("list milestones with completion status")
	.option("--show-completed", "include completed milestones")
	.option("--archived", "list archived milestones instead of active ones");
addListWindowOptions(milestoneListCommand)
	.option("--plain", "print plain text output (default)")
	.action(async (options: ListWindowOptions & { showCompleted?: boolean; archived?: boolean; plain?: boolean }) => {
		const listOutput = resolveListOutput(options, milestoneListCommand, { alwaysText: true });
		if (!listOutput) return;
		// Milestones have no interactive view, so every output mode prints text.
		const { listWindow } = listOutput;
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		await core.ensureConfigLoaded();

		if (options.archived) {
			const archivedMilestones = await core.filesystem.listArchivedMilestones();
			const formatArchivedMilestone = (milestone: (typeof archivedMilestones)[number]) => {
				const dueDate = milestone.dueDate ? `, due ${formatUtcDateForDisplay(milestone.dueDate)}` : "";
				return `  ${milestone.id}: ${milestone.title}${dueDate}`;
			};
			printListWindow(archivedMilestones, listWindow, (listed) => {
				const rows = archivedMilestones.length === 0 ? ["  (none)"] : listed.map(formatArchivedMilestone);
				console.log([`Archived milestones (${archivedMilestones.length}):`, ...rows].join("\n"));
			});
			return;
		}

		const [tasks, milestones, archivedMilestones, config] = await Promise.all([
			core.queryTasks(),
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
	arguments: [{ name: "name", description: "Milestone title" }],
	markdownFlag: "description",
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
	arguments: [
		{ name: "from", description: "Existing active milestone ID or title" },
		{ name: "to", description: "New milestone title" },
	],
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

// Shared by remove and archive, which move the milestone file the same way.
const MILESTONE_ARCHIVE_NOTE =
	"Moves the milestone file to the archive. 'backlog milestone restore' brings it back; 'backlog milestone delete' deletes it permanently.";

addHelpSchema(milestoneCmd.command("remove <name>"), {
	arguments: [{ name: "name", description: "Active milestone ID or title to remove" }],
	notes: [
		MILESTONE_ARCHIVE_NOTE,
		"Changes only tasks on the board. Completed and archived tasks and drafts keep the milestone. Restore does not undo task changes.",
	],
	examples: [
		'backlog milestone remove "Release 1.0"',
		'backlog milestone remove "Release 1.0" --task-handling keep',
		'backlog milestone remove "Release 1.0" --task-handling reassign --reassign-to "Release 2.0"',
	],
})
	.description("archive a milestone and clear it from board tasks by default")
	.option("--task-handling <mode>", "how to handle matching tasks: clear, keep, or reassign", "clear")
	.option("--reassign-to <milestone>", "target active milestone when --task-handling reassign")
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
	arguments: [{ name: "name", description: "Active milestone ID or title to archive" }],
	notes: [MILESTONE_ARCHIVE_NOTE],
	examples: ["backlog milestone archive m-1"],
})
	.description("archive a milestone; its tasks keep it")
	.action(async (name: string) => {
		await runMilestoneMutation((handlers) => handlers.archiveMilestone({ name }));
	});

addHelpSchema(milestoneCmd.command("restore <name>"), {
	arguments: [{ name: "name", description: "Archived milestone ID or title to restore" }],
	examples: ["backlog milestone restore m-1", 'backlog milestone restore "Release 1.0"'],
})
	.description("restore an archived milestone by id or title")
	.action(async (name: string) => {
		await runMilestoneMutation((handlers) => handlers.restoreMilestone({ name }));
	});

addHelpSchema(milestoneCmd.command("delete <name>"), {
	arguments: [{ name: "name", description: "Archived milestone ID or title to delete permanently" }],
	notes: [
		"Works only on an archived milestone. Deletes its file without a prompt; it cannot be restored.",
		"Tasks and drafts that name the milestone keep that value.",
	],
	examples: ["backlog milestone delete m-1"],
})
	.description("permanently delete an archived milestone")
	.action(async (name: string) => {
		await runMilestoneMutation((handlers) => handlers.deleteMilestone({ name }));
	});

const boardCmd = program.command("board");

function addBoardOptions(cmd: Command) {
	return cmd
		.addHelpText(
			"after",
			"\nFrom a workspace, start in Overview or use --project <key> to open a project's Kanban board.\nPress Tab to switch tabs. In task details, press Ctrl+G for linked architecture.",
		)
		.option("-l, --layout <layout>", "board layout (horizontal|vertical)", "horizontal")
		.option("--vertical", "use vertical layout (shortcut for --layout vertical)")
		.option("-m, --milestones", "group tasks by milestone");
}

async function handleBoardView(options: { layout?: string; vertical?: boolean; milestones?: boolean }) {
	const initialContext = await findBacklogContext(await requireRuntimeCwd());
	// Without a terminal the board is printed as text or refused, so no UI opens.
	if (initialContext && hasInteractiveTTY) await refreshAgentInstructionsAndReport(initialContext.root, console.log);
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
				core.getContentStore(updateProgress).then((store) => store.getTasks()),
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

async function confirmBoardExportOverwrite(outputPath: string): Promise<boolean> {
	if (!hasInteractiveTTY) {
		console.error(`File "${outputPath}" already exists. Pass --force to overwrite.`);
		process.exitCode = 1;
		return false;
	}
	const rl = createInterface({ input });
	try {
		const answer = await rl.question(`File "${outputPath}" already exists. Overwrite? (y/N): `);
		if (!answer.toLowerCase().startsWith("y")) {
			console.log("Export cancelled.");
			return false;
		}
		return true;
	} finally {
		rl.close();
	}
}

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
			finalTasks = await core.queryTasks({ refreshCrossBranch: false });

			loadingScreen?.update(`Total tasks: ${finalTasks.length}`);

			// Close loading screen before export
			loadingScreen?.close();

			// Get project name from config or use directory name
			const projectName = config?.projectName || basename(cwd);

			if (options.readme) {
				const exportVersion = options.exportVersion || version;
				await updateReadmeWithBoard(finalTasks, statuses, projectName, exportVersion);
				console.log("Updated README.md with Kanban board.");
				return;
			}

			const outputFile = filename || "Backlog.md";
			const outputPath = resolve(cwd, outputFile as string);
			const fileExists = await Bun.file(outputPath).exists();
			if (fileExists && !options.force && !(await confirmBoardExportOverwrite(outputPath))) {
				return;
			}

			await exportKanbanBoardToFile(finalTasks, statuses, outputPath, projectName, options.force || !fileExists);
			console.log(`Exported board to ${outputPath}`);
		} catch (error) {
			loadingScreen?.close();
			throw error;
		}
	});

function registerRecordCommands(parent: Command) {
	const docCmd = parent.command("doc").description("maintain reusable project guides, specifications, and conventions");
	const decisionCmd = parent.command("decision").description("record project decisions that guide future work");
	async function getCore() {
		const context = await findBacklogContext(await requireRuntimeCwd());
		if (context?.kind === "workspace") return await openWorkspaceRecords(context.root);
		if (process.env.BACKLOG_SUPERPROJECT_ROOT && process.env.BACKLOG_ACTIVE_SUBPROJECT === ".") {
			return await openWorkspaceRecords(process.env.BACKLOG_SUPERPROJECT_ROOT);
		}
		return new Core(await requireProjectRoot());
	}

	// Record moves run from the workspace. The selector names the source or destination.
	function moveExample(command: string) {
		return () => {
			const project: string | undefined = parent.opts().project;
			const child = project && project !== "." ? quoteShellArgument(project) : "shop-fe";
			return `backlog --project ${child} ${command}`;
		};
	}

	const movedLinksNote =
		"Backlog updates links in the workspace checkouts. A link like .::doc-2 points to the workspace root and api::decision-3 points to the api project. Use --project . or --project api with the local ID to open it.";

	addHelpSchema(decisionCmd.command("promote <decisionId>"), {
		arguments: [
			{
				name: "decisionId",
				description: "Decision ID in the source project to move up to this workspace",
			},
		],
		notes: ["Pass the global --project <project> option to name the source project.", movedLinksNote],
		examples: [moveExample("decision promote decision-1")],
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
		arguments: [
			{
				name: "decisionId",
				description: "Workspace decision ID to move down into a workspace project",
			},
		],
		notes: [
			"Defaults to source_project when previously promoted; otherwise pass the global --project <project> option.",
			movedLinksNote,
		],
		examples: ["backlog decision demote decision-1", moveExample("decision demote decision-1")],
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
		arguments: [
			{
				name: "docId",
				description: "Managed document ID in the source project to move up to this workspace",
			},
		],
		notes: [
			"Pass the global --project <project> option to name the source project. Exclusively referenced backlog/assets files move with the document.",
			movedLinksNote,
		],
		examples: [moveExample("doc promote doc-1")],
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
		arguments: [
			{
				name: "docId",
				description: "Workspace managed document ID to move down into a workspace project",
			},
		],
		notes: [
			"Defaults to source_project when previously promoted; otherwise pass the global --project <project> option.",
			movedLinksNote,
		],
		examples: ["backlog doc demote doc-1", moveExample("doc demote doc-1")],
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
		arguments: [{ name: "title", description: "Document title" }],
		markdownFlag: "content",
		examples: [
			'backlog doc create "How to add an export" -p guides -l guide -c "Define the columns and add a sample file."',
		],
	})
		.description("write guidance others can reuse across tasks")
		.option("-p, --path <path>", "subdirectory under backlog/docs (absolute paths and .. are rejected)")
		.option(
			"-l, --label <labels>",
			"set document labels (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.addOption(olderLabelsSpelling())
		.option("-c, --content <content>", "initial Markdown body")
		// Accepted so agent guidance that always passes --plain works; create output is already plain text.
		.option("--plain", "use plain text output")
		.action(async (title: string, options) => {
			const core = await getCore();
			const document = await core.createDocumentFromInput({
				title: title as string,
				path: options.path,
				content: typeof options.content === "string" ? options.content : "",
				labels: parseClearableStringList(labelOptionValues(options)),
			});
			console.log(`Created document ${document.id}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.backlogDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("edit <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Document ID (e.g. doc-1) or docs-relative Markdown path prefixed with ./",
			},
		],
		markdownFlag: "content",
		notes: [
			"Managed documents also support --label, --add-label, --remove-label, --clear-labels, and moving to another folder with --path.",
		],
		examples: [
			'backlog doc edit doc-1 --content "Updated markdown"',
			'backlog doc edit ./guides/README.md --title "Guide"',
			"backlog doc edit doc-1 -p guides --add-label runbook",
		],
	})
		.description("edit a document")
		.option("--title <title>", "update document title")
		.option("--content <content>", "replace document markdown content")
		.option("-p, --path <path>", "move document under a docs-relative path (absolute paths and .. are rejected)")
		.option("-l, --label <labels>", 'replace all labels ("" clears)', createMultiValueAccumulator())
		.option("--add-label <labels>", "add labels without replacing others", createMultiValueAccumulator())
		.option("--remove-label <labels>", "remove specific labels", createMultiValueAccumulator())
		.option("--clear-labels", "remove all labels")
		.option("--plain", "use plain text output")
		.action(async (docId: string, options) => {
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
			const core = await getCore();
			const document = await core.updateDocumentFromInput({
				id: docId,
				title: options.title,
				content: options.content,
				path: options.path,
				...(options.clearLabels
					? { labels: [] }
					: options.label !== undefined && { labels: parseDelimitedStringList(options.label) ?? [] }),
				...(options.addLabel !== undefined && { addLabels: parseDelimitedStringList(options.addLabel) ?? [] }),
				...(options.removeLabel !== undefined && { removeLabels: parseDelimitedStringList(options.removeLabel) ?? [] }),
			});

			console.log(`Updated document ${documentSelector(document)}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.backlogDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("exclude <docId>"), {
		arguments: [{ name: "docId", description: "Document ID or docs-relative Markdown path prefixed with ./" }],
		notes: ["Sets exclude-from-backlog: true in YAML frontmatter. Existing IDs stay reserved."],
		examples: ["backlog doc exclude ./README.md", "backlog doc exclude ./README.md --undo"],
	})
		.description("hide a Markdown file from Docs, search and automatic ID assignment")
		.option("--undo", "remove the marker and show the file again")
		.action(async (docId: string, options) => {
			const core = await getCore();
			const document = await core.setDocumentExcluded(docId, !options.undo);
			console.log(`${options.undo ? "Included" : "Excluded"} document ${documentSelector(document)}`);
		});

	addHelpSchema(docCmd.command("adopt [filePath]"), {
		arguments: [
			{
				name: "filePath",
				description: "Ordinary Markdown file under backlog/docs (for example ./guides/README.md)",
			},
		],
		notes: [
			"Adds a doc-N ID in frontmatter and keeps the filename, existing metadata and Markdown.",
			"Use --all to review pending documents. Confirm the preview to assign IDs and enable automatic IDs in writable sessions.",
		],
		examples: [
			"backlog doc adopt --all",
			"backlog doc adopt ./guides/README.md",
			'backlog doc adopt ./notes.md --title "Architecture" -l guide',
		],
	})
		.description("adopt an ordinary Markdown file in docs as an ID-managed document")
		.option("--all", "preview documents without IDs in the current checkout")
		.option("--confirm <revision>", "apply the reviewed --all selection and enable automatic IDs")
		.option("--title <title>", "set adopted document title")
		.option(
			"-l, --label <labels>",
			"set document labels (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.addOption(olderLabelsSpelling())
		.option("--plain", "use plain text output")
		.action(async (filePath: string | undefined, options) => {
			const core = await getCore();
			const labels = parseClearableStringList(labelOptionValues(options));
			if (options.all) {
				if (filePath || options.title !== undefined || labels !== undefined)
					throw new Error("Use --all on its own or with --confirm.");
				if (options.confirm) {
					const documents = await core.adoptPendingDocuments(options.confirm);
					for (const doc of documents) console.log(`${doc.path} → ${doc.id}`);
					console.log(`Assigned ${documents.length} IDs. Automatic document IDs are enabled.`);
					return;
				}
				const plan = await core.previewDocumentAdoption();
				for (const { document } of plan.files) console.log(document.path);
				console.log(
					`${plan.files.length} files will receive IDs in place. Future files will receive IDs in writable sessions.`,
				);
				console.log(`To confirm, repeat the command with --confirm ${plan.revision}`);
				return;
			}
			if (!filePath || options.confirm !== undefined)
				throw new Error("Provide a file path or use --all to preview documents.");
			const document = await core.adoptDocument(filePath, { title: options.title, labels });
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
		arguments: [{ name: "docId", description: "Document ID to archive" }],
		notes: [
			"Moves the file unchanged to backlog/archive/docs. Its ID stays reserved; the document stays viewable with 'doc view' as read-only and leaves list/search.",
		],
		examples: ["backlog doc archive doc-1"],
	})
		.description("move a document into the archive, keeping its ID reserved")
		.action((docId: string) => changeContentRecord("document", "archive", docId));

	addHelpSchema(docCmd.command("restore <docId>"), {
		arguments: [{ name: "docId", description: "Archived document ID to restore" }],
		notes: ["Moves the archived file back to backlog/docs without replacing any existing file at that path."],
		examples: ["backlog doc restore doc-1"],
	})
		.description("move an archived document back to the docs folder")
		.action((docId: string) => changeContentRecord("document", "restore", docId));

	addHelpSchema(docCmd.command("delete <docId>"), {
		arguments: [{ name: "docId", description: "Archived document ID to delete permanently" }],
		notes: [
			"Requires the document to be archived first ('backlog doc archive'). Permanently deletes the file without prompting and releases the ID when unused across branches.",
		],
		examples: ["backlog doc archive doc-1", "backlog doc delete doc-1"],
	})
		.description("permanently delete an archived document, releasing its ID")
		.action((docId: string) => changeContentRecord("document", "delete", docId));

	async function showDocument(core: Core, selector: string, plain: boolean): Promise<boolean> {
		const document = await core.getDocument(selector);
		if (!document) return false;
		if (document.kind === "file" && !document.recordSource && !plain) {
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
		examples: [
			"backlog doc list --plain",
			"backlog doc list --labels guide --plain",
			"backlog doc list --json",
			"backlog doc list --archived --plain",
			"backlog doc list --max-count 20 --plain",
		],
	}).description("list documents");
	addListWindowOptions(docListCommand)
		.option("--archived", "list archived documents instead of active ones")
		.option(
			"-l, --labels <labels>",
			"filter by labels, requiring every listed label (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "filter documents by text in selector, title, labels, or content")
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
			const wantedLabels = parseDelimitedStringList(options.labels) ?? [];
			if (wantedLabels.length > 0) {
				docs = docs.filter((doc) => matchesLabelFilter(doc.labels, wantedLabels, "all"));
			}
			const searchNeedle = typeof options.search === "string" ? options.search.trim().toLowerCase() : "";
			if (searchNeedle) {
				docs = docs.filter((doc) =>
					[documentSelector(doc), doc.title, ...(doc.labels ?? []), doc.rawContent ?? ""]
						.join(" ")
						.toLowerCase()
						.includes(searchNeedle),
				);
			}

			if (outputMode === "json") {
				const page = selectListWindow(docs, listWindow);
				const docsDir = options.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
				const entries = page.items.map((doc) => toDocumentSummaryJson(doc, core.filesystem.rootDir, docsDir));
				printJson(documentListJson(entries, page));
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
		arguments: [{ name: "query", description: "Search text (1-200 characters)" }],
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
			const listOutput = resolveListOutput(options, docSearchCommand, { alwaysText: true });
			if (!listOutput) return;
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDocumentSearch(initialContext.root, normalizedQuery, { limit }, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;

			const core = await getCore();
			const results = (
				await core.searchRecords({
					query: normalizedQuery,
					limit,
					types: ["document"],
				})
			).filter(isDocumentSearchResult);

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				const { rootDir, docsDir } = core.filesystem;
				const entries = page.items.map((result) => toDocumentSearchResultJson(result, rootDir, docsDir));
				printJson(documentSearchJson(entries, page));
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printDocumentSearchResults(windowResults, normalizedQuery),
			);
		});

	// Document view command
	addHelpSchema(docCmd.command("view <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Document ID (e.g. doc-1) or docs-relative Markdown path prefixed with ./",
			},
		],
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

	function addDecisionSectionOptions(command: Command): Command {
		return command
			.option("--context <text>", "replace Context section; empty text clears it")
			.option("--decision <text>", "replace Decision section; empty text clears it")
			.option("--consequences <text>", "replace Consequences section; empty text clears it")
			.option("--alternatives <text>", "replace Alternatives section; empty text clears it");
	}

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("create <title>"), {
			arguments: [{ name: "title", description: "Decision title" }],
			options: [
				{
					flag: "--status",
					description: () => `set decision status: ${decisionStatusType()} (defaults to proposed when configured)`,
				},
			],
			markdownFlag: "context",
			notes: [
				"Keep task-specific choices in Questions and Answers with 'task ask' and 'task answer'.",
				"Mark a project decision accepted only after approval.",
			],
			examples: [
				'backlog decision create "Use UTC for all exports" --context "Teams compare files across time zones" --decision "Write every export timestamp in UTC"',
			],
		}),
	)
		.description("record a project decision and its rationale")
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
			arguments: [{ name: "decisionId", description: "Decision ID to update" }],
			options: [
				{
					flag: "--status",
					description: () => `set decision status: ${decisionStatusType()}`,
				},
			],
			markdownFlag: "context",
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
		arguments: [{ name: "decisionId", description: "Decision ID to mark accepted" }],
		notes: ["Transitions the decision to accepted status and clears any superseded_by link."],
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
		arguments: [{ name: "decisionId", description: "Decision ID to mark rejected" }],
		notes: ["Transitions the decision to rejected status and clears any superseded_by link."],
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
			arguments: [
				{ name: "decisionId", description: "Decision ID being superseded" },
				{
					name: "newTitle",
					description: "Title of a new replacement decision to create atomically (mutually exclusive with --with)",
				},
			],
			options: [
				{
					flag: "--status",
					description: () =>
						`status for a newly created replacement decision: ${decisionStatusType()} (defaults to accepted when configured)`,
				},
			],
			markdownFlag: "decision",
			notes: [
				"Pass either --with <existingDecisionId> or a newTitle (with optional section flags) to link and mark the target decision superseded atomically.",
			],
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
		arguments: [{ name: "decisionId", description: "Active or archived decision ID to display" }],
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
		arguments: [{ name: "decisionId", description: "Decision ID to archive" }],
		notes: [
			"Moves the file unchanged to backlog/archive/decisions. Its ID stays reserved; the decision stays viewable with 'decision view' as read-only and leaves list/search.",
		],
		examples: ["backlog decision archive decision-1"],
	})
		.description("move a decision into the archive, keeping its ID reserved")
		.action((decisionId: string) => changeContentRecord("decision", "archive", decisionId));

	addHelpSchema(decisionCmd.command("restore <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Archived decision ID to restore" }],
		notes: ["Moves the archived file back to backlog/decisions without replacing any existing file of that name."],
		examples: ["backlog decision restore decision-1"],
	})
		.description("move an archived decision back to the decisions folder")
		.action((decisionId: string) => changeContentRecord("decision", "restore", decisionId));

	addHelpSchema(decisionCmd.command("delete <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Archived decision ID to delete permanently" }],
		notes: [
			"Requires the decision to be archived first ('backlog decision archive'). Permanently deletes the file without prompting and releases the ID when unused across branches.",
		],
		examples: ["backlog decision archive decision-1", "backlog decision delete decision-1"],
	})
		.description("permanently delete an archived decision, releasing its ID")
		.action((decisionId: string) => changeContentRecord("decision", "delete", decisionId));

	const decisionListCommand = addHelpSchema(decisionCmd.command("list"), {
		options: [
			{
				flag: "--status",
				description: () => `filter by decision status: ${decisionStatusType()} (repeatable or comma-separated)`,
			},
		],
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
			const listOutput = resolveListOutput(options, decisionListCommand, { alwaysText: true });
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
				printJson(decisionListJson(page.items.map(toDecisionSummaryJson), page));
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
		arguments: [{ name: "query", description: "Search text (1-200 characters)" }],
		options: [
			{
				flag: "--status",
				description: () => `filter by decision status: ${decisionStatusType()} (repeatable or comma-separated)`,
			},
		],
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
			const listOutput = resolveListOutput(options, decisionSearchCommand, { alwaysText: true });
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
			const wantedStatuses = (parseDelimitedStringList(options.status) ?? []).map((s) => s.toLowerCase());
			let results = (
				await core.searchRecords({
					query: normalizedQuery,
					types: ["decision"],
				})
			).filter(isDecisionSearchResult);
			if (wantedStatuses.length > 0) {
				results = results.filter((hit) => wantedStatuses.includes(hit.decision.status.trim().toLowerCase()));
			}
			if (limit !== undefined) {
				results = results.slice(0, limit);
			}

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				printJson(decisionSearchJson(page.items.map(toDecisionSearchResultJson), page));
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printDecisionSearchResults(windowResults, normalizedQuery),
			);
		});
}

registerRecordCommands(program);

// Config command group
const configCmd = addHelpSchema(program.command("config"), {
	notes: [
		"Running 'backlog config' without a subcommand opens the interactive configuration wizard (requires a TTY). In non-interactive shells, use 'config list', 'config get', or 'config set'.",
	],
	examples: ["backlog config", "backlog config list", "backlog config get defaultEditor"],
})
	.description("manage backlog configuration")
	.action(async () => {
		if (!hasInteractiveTTY) {
			console.error(
				"Interactive configuration requires a TTY. Use 'backlog config list', 'backlog config get <key>', or 'backlog config set <key> <value>'.",
			);
			process.exitCode = 1;
			return;
		}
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
	arguments: [{ name: "key", description: `Configuration key to print (${choiceType(CONFIG_GET_KEYS)})` }],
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

			const milestoneIds =
				key === "milestones" ? (await core.filesystem.listMilestones()).map((milestone) => milestone.id) : undefined;
			const result = formatConfigGetValue(config, key, { milestoneIds });
			if (!result.ok) {
				if (result.stdoutMessage) console.log(result.stdoutMessage);
				for (const line of result.errorLines) console.error(line);
				process.exit(1);
			}
			console.log(result.output);
		} catch (err) {
			reportCommandFailure("Failed to get config value", err);
		}
	});

addHelpSchema(configCmd.command("set <key> <value>"), {
	arguments: [
		{ name: "key", description: `Configuration key to update (${choiceType(CONFIG_SET_KEYS)})` },
		{ name: "value", description: "New value (parsed according to key type)" },
	],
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

			const applied = applyCliConfigSet(config, key, value);
			if (!applied.ok) {
				for (const line of applied.errorLines) console.error(line);
				process.exit(1);
			}

			if (applied.requiresEditorValidation) {
				const { isEditorAvailable } = await import("./utils/editor.ts");
				if (!(await isEditorAvailable(applied.requiresEditorValidation))) {
					console.error(`Editor command not found: ${applied.requiresEditorValidation}`);
					console.error("Please ensure the editor is installed and available in your PATH");
					process.exit(1);
				}
			}

			if (
				key === "autoAssignDocumentIds" &&
				applied.next.autoAssignDocumentIds &&
				(await core.previewDocumentAdoption()).files.length
			) {
				throw new Error("Review existing Markdown files first with backlog doc adopt --all.");
			}
			await core.filesystem.saveConfig(applied.next);
			console.log(`Set ${key} = ${value}`);
		} catch (err) {
			reportCommandFailure("Failed to set config value", err);
		}
	});

addHelpSchema(configCmd.command("list"), {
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

			const milestones = await core.filesystem.listMilestones();
			for (const line of formatConfigListLines(config, {
				milestoneIds: milestones.map((milestone) => milestone.id),
			})) {
				console.log(line);
			}
		} catch (err) {
			reportCommandFailure("Failed to list config values", err);
		}
	});
addHelpSchema(program.command("doctor"), {
	notes: [
		"Inspects tasks, documents, decisions, drafts, and dependencies. With --fix, atomically renames duplicate IDs and updates their frontmatter IDs while reporting text references for human review.",
	],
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
	notes: [
		"Prompts interactively for minimum age and confirmation, so both stdin and stdout must be an interactive TTY.",
	],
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

			console.log(`Found ${formatCleanupTaskCount(terminalStatusTasks.length)} marked as ${terminalStatus}.`);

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
				message: `Archive ${formatCleanupTaskCount(tasksToArchive.length)}?`,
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

/** Serves the workspace or project the command starts in, or the setup screen in an uninitialized folder. */
async function resolveBrowserTarget(context: BacklogContext | null) {
	const targetProject: string | undefined = program.opts().project;
	if (context?.kind === "workspace") {
		return { root: context.root, file: context.file, projects: await readWorkspaceProjects(context.root) };
	}
	if (context?.kind === "project") {
		return context.root;
	}
	if (targetProject) {
		return requireProjectRoot();
	}
	return requireRuntimeCwd();
}

const browserCmd = program
	.command("browser")
	.description("open the web interface with optional Groma architecture (default host 127.0.0.1, Ctrl+C to stop)")
	.option("-p, --port <port>", "port to run server on")
	.option(
		"--host <hostname>",
		"listening hostname or IP for this run. DANGER: remote access is unauthenticated; see warning below",
	)
	.option("--no-open", "don't automatically open browser")
	.option("--non-interactive", "automatically use next free port without asking")
	.addHelpText(
		"after",
		"\nOpen Architecture to set up a map. You can install or upgrade Groma there.\nAfter a manual install or upgrade, choose Check again.\n",
	)
	.addHelpText("after", `\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\n${"=".repeat(72)}\n`)
	.action(async (options) => {
		try {
			const context = await findBacklogContext(await requireRuntimeCwd());
			const target = await resolveBrowserTarget(context);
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

			// An uninitialized folder opens the setup screen, where init writes the instructions.
			if (context) await refreshAgentInstructionsAndReport(context.root, console.log);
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
	arguments: [{ name: "directory", description: "Output directory (relative to the project root or absolute)" }],
	notes: [
		"With no section flags, exports tasks, documents, decisions, and milestones (drafts and archived records are excluded). Anyone with access to the exported static site can read the included records.",
		"Review the output before publishing. The configured branches can include uncommitted work from linked checkouts.",
	],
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

// Overview command for homepage
program
	.command("overview")
	.description("display interactive project overview TUI (use 'backlog statistics' for --plain or --json)")
	.action(async () => {
		try {
			const initialContext = await findBacklogContext(await requireRuntimeCwd());
			// Without a terminal the overview is printed as text or refused, so no UI opens.
			if (initialContext && hasInteractiveTTY)
				await refreshAgentInstructionsAndReport(initialContext.root, console.log);
			if (initialContext?.kind === "workspace") {
				const { runSuperprojectOverviewTui } = await import("./ui/superproject-overview-tui.ts");
				await runSuperprojectOverviewTui(initialContext.root);
				return;
			}
			if (!hasInteractiveTTY) {
				console.error(
					"Interactive overview requires a TTY. Use 'backlog statistics --plain' or 'backlog statistics --json' instead.",
				);
				process.exitCode = 1;
				return;
			}
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();

			if (!config) {
				console.error("No backlog project found. Initialize one first with: backlog init");
				process.exit(1);
			}

			const { runBacklogTuiShell } = await import("./ui/app-shell.ts");
			await runBacklogTuiShell({
				core,
				initialTab: "overview",
			});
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
		.option("--days <days>", "time window in days (e.g. 14, 30, 90, or 'all'; default: 'all')")
		.option(
			"--section <section>",
			"narrow text or JSON output to summary, actions, flow, or portfolio (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--max-count <n>",
			"limit ranked task/item lists in plain or JSON output to at most n items (plain text shows a few per list by default; raise n to see more)",
		)
		.option("--skip <n>", "skip the first n items of ranked lists in plain or JSON output"),
	{
		notes: ["In a workspace, use --project <key> for one project or --project . for root tasks."],
		examples: [
			"backlog statistics",
			"backlog statistics --plain",
			"backlog statistics --json",
			"backlog statistics --days 30 --plain",
			"backlog statistics --section actions --max-count 5 --json",
		],
	},
).action(
	async (
		options: ReadOutputOptions & {
			days?: string;
			section?: string[];
			maxCount?: string;
			skip?: string;
		},
		command: Command,
	) => {
		try {
			const baseOutputMode = getReadOutputMode(options);
			if (!baseOutputMode) return;
			const parsedWindow = parseListWindow(
				{ maxCount: options.maxCount, skip: options.skip, json: options.json },
				command,
				process.argv.slice(2),
			);
			if (!parsedWindow) return;
			const { parseStatisticsSections, parseStatisticsWindowDays, runStatisticsCommand } = await import(
				"./commands/statistics.ts"
			);
			const windowDays = parseStatisticsWindowDays(options.days);
			if (windowDays === "invalid") {
				console.error(`Invalid --days value "${options.days}". Provide a positive integer (1-3650) or "all".`);
				process.exitCode = 1;
				return;
			}
			const sections = parseStatisticsSections(options.section);
			if (sections === "invalid") {
				console.error(
					`Invalid --section value "${(options.section ?? []).join(",")}". Use summary, actions, flow, or portfolio.`,
				);
				process.exitCode = 1;
				return;
			}
			const forcesText = parsedWindow.forcesText || (sections !== null && sections.length > 0);
			const outputMode = baseOutputMode === "interactive" && forcesText ? "plain" : baseOutputMode;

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
				sections,
				maxCount: parsedWindow.maxCount,
				skip: options.skip !== undefined ? parsedWindow.skip : undefined,
			});
		} catch (err) {
			reportCommandFailure("Failed to compute statistics", err);
		}
	},
);

registerWorkspaceCommands(program);

// Completion command group
registerCompletionCommand(program);

// Instructions command group
registerInstructionsCommand(program);

/**
 * The project or workspace root that a Backlog.md 1.x MCP client started `backlog mcp start` for, found with the
 * folder lookup 1.x did before it asked the client for its MCP roots: the folder from `--cwd <path>`, else from
 * BACKLOG_CWD, else the folder the client started the server in, then up to the nearest Backlog project or
 * workspace root. Roots need the MCP protocol, so a client that starts the server outside the project and relies
 * on roots alone gets no refresh here. Returns null when `--cwd` or BACKLOG_CWD does not name an existing folder,
 * because 1.x did not start there either, and when no Backlog project contains the folder.
 */
async function findProjectStartedByMcpClient(cwdOption: string | undefined): Promise<BacklogContext | null> {
	let clientFolder: string;
	try {
		clientFolder = (await resolveRuntimeCwd({ cwd: cwdOption })).cwd;
	} catch {
		// resolveRuntimeCwd fails only when --cwd or BACKLOG_CWD does not name an existing folder.
		return null;
	}
	return findBacklogContext(clientFolder);
}

// A removal notice, not a command: the MCP server was removed and agents now use the CLI. Agent clients
// set up with Backlog.md 1.x still run `backlog mcp start` at the start of every session, so the entry
// tells whoever reads the client log what replaced it. Then it runs the instruction refresh that a UI
// start runs, in the project the client started it for, so a 1.x MCP block in an instruction file
// becomes the current Backlog block. The running agent session keeps the text it has already read; the
// next session reads the CLI instructions.
// It is hidden from help and completion, accepts whatever follows its name except `--cwd` without a folder
// (1.x rejected that too), and exits non-zero. It skips the startup hooks (see skipsProjectLookup), so a
// workspace root never asks for --project.
// It writes to standard error only, because an MCP client reads standard output as protocol messages.
program
	.command("mcp [ignored...]", { hidden: true })
	// 1.x client configurations could name the project folder with `mcp start --cwd <path>`.
	.option("--cwd <path>")
	.allowUnknownOption()
	.helpOption(false)
	.action(async (_ignored: string[], options: { cwd?: string }) => {
		console.error(
			[
				"The Backlog.md MCP server is no longer supported. Agents now use the backlog CLI: run backlog agent-instructions.",
				"Remove the Backlog.md MCP server entry from your agent client.",
			].join("\n"),
		);
		process.exitCode = 1;
		const context = await findProjectStartedByMcpClient(options.cwd);
		if (context) await refreshAgentInstructionsAndReport(context.root, console.error);
	});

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
