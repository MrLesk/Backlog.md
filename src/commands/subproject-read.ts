import type { OptionValues } from "commander";
import { Core } from "../core/backlog.ts";
import { findLocalDuplicateTaskIds } from "../core/duplicate-task-repair.ts";
import {
	collectSuperprojectDecisionSearch,
	collectSuperprojectDecisions,
	collectSuperprojectDocumentSearch,
	collectSuperprojectDocuments,
	collectSuperprojectDrafts,
	collectSuperprojectSearchHits,
	collectSuperprojectTasks,
	formatScopeTag,
	loadReadableScopes,
	parseListOption,
	resolveSuperprojectDecisionForView,
	resolveSuperprojectDocumentForView,
	resolveSuperprojectTaskForView,
	type ScopedTask,
	searchResultLabel,
} from "../core/superproject-queries.ts";
import { resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import {
	decisionListJson,
	decisionSearchJson,
	documentListJson,
	documentSearchJson,
	draftListJson,
	formatJson,
	printJson,
	searchJson,
	taskListJson,
	toCompactTaskJson,
	toDecisionSearchResultJson,
	toDecisionSummaryJson,
	toDocumentSearchResultJson,
	toDocumentSummaryJson,
	toSearchResultJson,
	toTaskSummaryJson,
	toWorkspaceEntryJson,
} from "../formatters/json-output.ts";
import { documentSelector } from "../utils/document-id.ts";
import { formatDuplicateTaskIdWarning } from "../utils/duplicate-detection.ts";
import { formatListWindowFooter, type ListWindow, printListWindow, selectListWindow } from "../utils/list-window.ts";
import type { ReadOutputMode } from "../utils/read-output-mode.ts";
import { TASK_SORT_FIELDS } from "../utils/task-sorting.ts";
import { watchTaskLists } from "./watch-json.ts";

export { resolveSuperprojectDecisionForView, resolveSuperprojectDocumentForView, resolveSuperprojectTaskForView };

export interface ListExecutionMode {
	outputMode: ReadOutputMode;
	listWindow: ListWindow;
}

function workspaceTaskListJson(collected: ScopedTask[], listWindow: ListWindow) {
	const page = selectListWindow(collected, listWindow);
	const entries = page.items.map((entry) => toWorkspaceEntryJson(entry, toTaskSummaryJson(entry.task)));
	return taskListJson(entries, page);
}

function formatWorkspaceTasksPlain(collected: ScopedTask[], listWindow: ListWindow): string {
	const page = selectListWindow(collected, listWindow);
	if (listWindow.count) return `${page.items.length}\n`;
	const lines: string[] = [];
	if (page.items.length === 0 && page.total === 0) {
		lines.push("No matching tasks across workspace projects.");
	} else {
		for (const entry of page.items) {
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			const priority = entry.task.priority ? ` (${entry.task.priority})` : "";
			lines.push(`${prefix} ${entry.task.id} [${entry.task.status}]${priority} - ${entry.task.title}`);
		}
	}
	const footer = formatListWindowFooter(page, listWindow);
	if (footer) lines.push(footer);
	return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

async function watchWorkspaceTasks(
	workspaceRoot: string,
	options: OptionValues,
	outputMode: "json" | "plain",
	listWindow: ListWindow,
): Promise<void> {
	await watchTaskLists(
		async () => (await loadReadableScopes(workspaceRoot)).map((scope) => scope.root),
		async () => {
			const collected = await collectSuperprojectTasks(workspaceRoot, options);
			if (outputMode === "json") {
				return formatJson(workspaceTaskListJson(collected, listWindow));
			}
			return formatWorkspaceTasksPlain(collected, listWindow);
		},
	);
	if (process.exitCode === 130 || process.exitCode === 143) process.exit(process.exitCode);
}

/**
 * Prints the duplicate task ID warning that `task list` and `search` print inside a project, once for each workspace
 * project with duplicate task IDs, after the tag that project's rows carry and with a `doctor` command that works
 * from the root. Sets exit code 1 as the project does and returns whether any project has duplicates. The root
 * counts as a project. Projects the workspace cannot read are skipped without a message, because the list or search
 * that follows already reports them.
 */
async function printDuplicateTaskIdWarnings(workspaceRoot: string): Promise<boolean> {
	const readableProjects = (await resolveSubprojectTree(workspaceRoot)).filter((project) => !project.error);
	const projects: WorkspaceProject[] = [{ id: ".", path: workspaceRoot }, ...readableProjects];
	let hasDuplicateIds = false;
	for (const project of projects) {
		const groups = await findLocalDuplicateTaskIds(new Core(project.path, { workspaceRoot }));
		if (groups.length === 0) continue;
		const doctorCommand = `backlog --project ${project.treePath ?? project.id} doctor`;
		console.error(`${formatScopeTag(project)} ${formatDuplicateTaskIdWarning(groups, doctorCommand)}`);
		process.exitCode = 1;
		hasDuplicateIds = true;
	}
	return hasDuplicateIds;
}

export async function runSuperprojectTaskList(
	workspaceRoot: string,
	options: OptionValues,
	listOutput: ListExecutionMode,
): Promise<void> {
	if (options.assignee && options.unassigned) {
		console.error("--unassigned cannot be combined with --assignee.");
		process.exitCode = 1;
		return;
	}
	if (options.completed && options.archived) {
		console.error("--completed cannot be combined with --archived.");
		process.exitCode = 1;
		return;
	}
	if (options.sort) {
		const normalizedSort = String(options.sort).trim().toLowerCase();
		if (!TASK_SORT_FIELDS.includes(normalizedSort)) {
			console.error(`Invalid sort field: ${options.sort}. Valid values are: ${TASK_SORT_FIELDS.join(", ")}`);
			process.exitCode = 1;
			return;
		}
	}
	const hasDuplicateIds = await printDuplicateTaskIdWarnings(workspaceRoot);
	if (hasDuplicateIds && listOutput.outputMode === "json") return;
	if (options.watch) {
		if (!options.json && !options.plain) {
			console.error("--watch requires --plain or --json.");
			process.exitCode = 1;
			return;
		}
		const watchFormat = listOutput.outputMode === "json" ? "json" : "plain";
		await watchWorkspaceTasks(workspaceRoot, options, watchFormat, listOutput.listWindow);
		return;
	}

	if (listOutput.outputMode === "interactive") {
		const { runSuperprojectTasksTui } = await import("../ui/superproject-tui.ts");
		await runSuperprojectTasksTui(workspaceRoot, options);
		return;
	}

	const collected = await collectSuperprojectTasks(workspaceRoot, options);
	if (listOutput.outputMode === "json") {
		printJson(workspaceTaskListJson(collected, listOutput.listWindow));
		return;
	}

	process.stdout.write(formatWorkspaceTasksPlain(collected, listOutput.listWindow));
}

export async function runSuperprojectSearch(
	workspaceRoot: string,
	query: string | undefined,
	options: OptionValues,
	listOutput: ListExecutionMode,
): Promise<void> {
	const rawTypes = parseListOption(options.type).map((item) => item.toLowerCase());
	if (rawTypes.length > 0) {
		if (parseListOption(options.assignee).length > 0 && !rawTypes.includes("task")) {
			console.error("--assignee filters task results. Include --type task or omit --type.");
			process.exitCode = 1;
			return;
		}
		if (parseListOption(options.labels).length > 0 && !rawTypes.includes("task") && !rawTypes.includes("document")) {
			console.error(
				"--labels filters task and document results. Include --type task or --type document, or omit --type.",
			);
			process.exitCode = 1;
			return;
		}
	}
	const searchesTasks = rawTypes.length === 0 || rawTypes.includes("task");
	const hasDuplicateIds = searchesTasks && (await printDuplicateTaskIdWarnings(workspaceRoot));
	if (hasDuplicateIds && listOutput.outputMode === "json") return;
	if (listOutput.outputMode === "interactive") {
		const { runSuperprojectSearchTui } = await import("../ui/superproject-tui.ts");
		await runSuperprojectSearchTui(workspaceRoot, query, options);
		return;
	}

	const hits = await collectSuperprojectSearchHits(workspaceRoot, query, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(hits, listOutput.listWindow);
		const entries = page.items.map((hit) =>
			toWorkspaceEntryJson(hit, toSearchResultJson(hit.result, hit.root, hit.docsDir)),
		);
		printJson(searchJson(entries, page));
		return;
	}

	printListWindow(hits, listOutput.listWindow, (windowHits) => {
		if (windowHits.length === 0) {
			console.log("No matching results across workspace projects.");
			return;
		}
		for (const hit of windowHits) {
			const prefix = formatScopeTag({ id: hit.subproject, treePath: hit.treePath });
			const { id, title, status } = searchResultLabel(hit.result);
			const statusText = status ? ` [${status}]` : "";
			console.log(`${prefix} (${hit.result.type}) ${id}${statusText} - ${title}`);
		}
	});
}

export async function runSuperprojectDraftList(
	workspaceRoot: string,
	options: OptionValues,
	listOutput: ListExecutionMode,
): Promise<void> {
	const sortField = typeof options.sort === "string" ? options.sort.toLowerCase() : "priority";
	if (!TASK_SORT_FIELDS.includes(sortField)) {
		console.error(`Invalid sort field: ${options.sort}. Valid values are: ${TASK_SORT_FIELDS.join(", ")}`);
		process.exitCode = 1;
		return;
	}

	const collected = await collectSuperprojectDrafts(workspaceRoot, sortField, {
		archived: Boolean(options.archived),
	});
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(collected, listOutput.listWindow);
		const entries = page.items.map((entry) => toWorkspaceEntryJson(entry, toCompactTaskJson(entry.draft)));
		printJson(draftListJson(entries, page));
		return;
	}

	printListWindow(collected, listOutput.listWindow, (windowDrafts) => {
		if (windowDrafts.length === 0) {
			console.log("No drafts found across workspace projects.");
			return;
		}
		for (const entry of windowDrafts) {
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			const priority = entry.draft.priority ? ` (${entry.draft.priority})` : "";
			console.log(`${prefix} ${entry.draft.id}${priority} - ${entry.draft.title}`);
		}
	});
}

function formatScoreSuffix(score: number | null): string {
	if (score === null || score === undefined) return "";
	return ` [score ${(1 - score).toFixed(2)}]`;
}

export async function runSuperprojectDocumentList(
	workspaceRoot: string,
	options: { archived?: boolean; labels?: unknown; search?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDocuments(workspaceRoot, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(collected, listOutput.listWindow);
		const entries = page.items.map((entry) =>
			toWorkspaceEntryJson(entry, toDocumentSummaryJson(entry.document, entry.root, entry.docsDir)),
		);
		printJson(documentListJson(entries, page));
		return;
	}

	printListWindow(collected, listOutput.listWindow, (windowDocs) => {
		if (windowDocs.length === 0) {
			console.log("No docs found across workspace projects.");
			return;
		}
		for (const entry of windowDocs) {
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			console.log(`${prefix} ${documentSelector(entry.document)} - ${entry.document.title}`);
		}
	});
}

export async function runSuperprojectDecisionList(
	workspaceRoot: string,
	options: { archived?: boolean; status?: unknown; search?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDecisions(workspaceRoot, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(collected, listOutput.listWindow);
		const entries = page.items.map((entry) => toWorkspaceEntryJson(entry, toDecisionSummaryJson(entry.decision)));
		printJson(decisionListJson(entries, page));
		return;
	}

	printListWindow(collected, listOutput.listWindow, (windowDecisions) => {
		if (windowDecisions.length === 0) {
			console.log("No decisions found across workspace projects.");
			return;
		}
		for (const entry of windowDecisions) {
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			const status = entry.decision.status ? ` (${entry.decision.status})` : "";
			const replacement = entry.decision.supersededBy ? ` [superseded by ${entry.decision.supersededBy}]` : "";
			console.log(`${prefix} ${entry.decision.id} - ${entry.decision.title}${status}${replacement}`);
		}
	});
}

export async function runSuperprojectDocumentSearch(
	workspaceRoot: string,
	query: string,
	options: { limit?: number },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDocumentSearch(workspaceRoot, query, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(collected, listOutput.listWindow);
		const entries = page.items.map((entry) =>
			toWorkspaceEntryJson(entry, toDocumentSearchResultJson(entry.result, entry.root, entry.docsDir)),
		);
		printJson(documentSearchJson(entries, page));
		return;
	}

	printListWindow(collected, listOutput.listWindow, (windowHits) => {
		if (windowHits.length === 0) {
			console.log(`No documents found for "${query}".`);
			return;
		}
		console.log("Documents:");
		for (const entry of windowHits) {
			const { document } = entry.result;
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			const selector = documentSelector(document);
			const labels = document.labels?.length ? document.labels.join(", ") : "(none)";
			const metadata = document.kind === "file" ? "" : ` (path: ${document.path ?? "(unknown)"}, labels: ${labels})`;
			console.log(`  ${prefix} ${selector} - ${document.title}${metadata}${formatScoreSuffix(entry.result.score)}`);
		}
	});
}

export async function runSuperprojectDecisionSearch(
	workspaceRoot: string,
	query: string,
	options: { limit?: number; status?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDecisionSearch(workspaceRoot, query, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(collected, listOutput.listWindow);
		const entries = page.items.map((entry) => toWorkspaceEntryJson(entry, toDecisionSearchResultJson(entry.result)));
		printJson(decisionSearchJson(entries, page));
		return;
	}

	printListWindow(collected, listOutput.listWindow, (windowHits) => {
		if (windowHits.length === 0) {
			console.log(`No decisions found for "${query}".`);
			return;
		}
		console.log("Decisions:");
		for (const entry of windowHits) {
			const { decision } = entry.result;
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			const status = decision.status ? ` (${decision.status})` : "";
			const replacement = decision.supersededBy ? ` [superseded by ${decision.supersededBy}]` : "";
			console.log(
				`  ${prefix} ${decision.id} - ${decision.title}${status}${replacement}${formatScoreSuffix(entry.result.score)}`,
			);
		}
	});
}
