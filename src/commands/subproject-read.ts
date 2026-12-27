import type { OptionValues } from "commander";
import { Core } from "../core/backlog.ts";
import { findLocalDuplicateTaskIds } from "../core/duplicate-task-repair.ts";
import { parseDraftSort, parseSearchTypes } from "../core/project-list-queries.ts";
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
	projectDoctorCommand,
	resolveSuperprojectDecisionForView,
	resolveSuperprojectDocumentForView,
	resolveSuperprojectTaskForView,
	type ScopedTask,
	type WorkspaceRead,
} from "../core/superproject-queries.ts";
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
import {
	formatDecisionListRow,
	formatDecisionSearchRow,
	formatDocumentListRow,
	formatDocumentSearchRow,
	formatDraftListRow,
	formatSearchResultRow,
	formatTaskListRow,
} from "../formatters/list-row-plain-text.ts";
import { formatDuplicateTaskIdWarning, formatUnreadableTaskFilesWarning } from "../utils/duplicate-detection.ts";
import { formatListWindowFooter, type ListWindow, printListWindow, selectListWindow } from "../utils/list-window.ts";
import type { ReadOutputMode } from "../utils/read-output-mode.ts";
import { reportRefusal } from "./report-refusal.ts";
import { watchTaskLists } from "./watch-json.ts";

export { resolveSuperprojectDecisionForView, resolveSuperprojectDocumentForView, resolveSuperprojectTaskForView };

/**
 * The read for a command that prints the projects of the workspace at `workspaceRoot`. With
 * `--project <parent>`, the startup hook in src/cli.ts sets BACKLOG_SUPERPROJECT_ROOT to the workspace
 * the command ran in and the command reads the parent as a workspace; the rows then name projects as
 * that workspace does, so every printed name works as a `--project` value where the command ran.
 */
export function commandWorkspaceRead(workspaceRoot: string): WorkspaceRead {
	return { root: workspaceRoot, namedFrom: process.env.BACKLOG_SUPERPROJECT_ROOT };
}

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
			// Workspace lists have no status headings, so every row carries its status.
			lines.push(`${prefix} ${formatTaskListRow(entry.task, { includeStatus: true })}`);
		}
	}
	const footer = formatListWindowFooter(page, listWindow);
	if (footer) lines.push(footer);
	return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

async function watchWorkspaceTasks(
	workspace: WorkspaceRead,
	options: OptionValues,
	outputMode: "json" | "plain",
	listWindow: ListWindow,
): Promise<void> {
	await watchTaskLists(
		async () => (await loadReadableScopes(workspace)).map((scope) => scope.root),
		async () => {
			// A refused option prints its message instead of a list, as in a project.
			const collected = await reportRefusal(() => collectSuperprojectTasks(workspace, options));
			if (!collected) return undefined;
			if (outputMode === "json") {
				return formatJson(workspaceTaskListJson(collected, listWindow));
			}
			return formatWorkspaceTasksPlain(collected, listWindow);
		},
	);
	if (process.exitCode === 130 || process.exitCode === 143) process.exit(process.exitCode);
}

/**
 * Prints the warnings about duplicate task IDs and unreadable task files that `task list` and `search` print inside a
 * project, once for each workspace project they concern, after the tag that project's rows carry and with a `doctor`
 * command that works from the root. As in a project, only duplicates set exit code 1. Returns whether any project has
 * duplicates. The root counts as a project. Projects the workspace cannot read are skipped without a message, because
 * the list or search that follows already reports them.
 */
async function printTaskIntegrityWarnings(workspace: WorkspaceRead): Promise<boolean> {
	const projects = await loadReadableScopes(workspace, { unreadable: "skip" });
	let hasDuplicateIds = false;
	for (const project of projects) {
		const core = new Core(project.root, { workspaceRoot: workspace.root });
		const [activeTasks, archivedTasks] = await Promise.all([
			core.filesystem.listTasks(),
			core.filesystem.listArchivedTasks(),
		]);
		const projectTag = formatScopeTag(project);
		const doctorCommand = projectDoctorCommand(project);
		const unreadable = await core.filesystem.findUnreadableTaskFiles({ activeTasks, archivedTasks });
		if (unreadable.length > 0) {
			console.error(`${projectTag} ${formatUnreadableTaskFilesWarning(unreadable, doctorCommand)}`);
		}
		const groups = await findLocalDuplicateTaskIds(core, { activeTasks, archivedTasks });
		if (groups.length === 0) continue;
		console.error(`${projectTag} ${formatDuplicateTaskIdWarning(groups, doctorCommand)}`);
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
	const workspace = commandWorkspaceRead(workspaceRoot);
	// The warnings come first, as in a project. The options are checked by every project's
	// own query when the tasks are collected below.
	const hasDuplicateIds = await printTaskIntegrityWarnings(workspace);
	if (hasDuplicateIds && listOutput.outputMode === "json") return;
	if (options.watch) {
		if (!options.json && !options.plain) {
			console.error("--watch requires --plain or --json.");
			process.exitCode = 1;
			return;
		}
		const watchFormat = listOutput.outputMode === "json" ? "json" : "plain";
		await watchWorkspaceTasks(workspace, options, watchFormat, listOutput.listWindow);
		return;
	}

	if (listOutput.outputMode === "interactive") {
		const { runSuperprojectTasksTui } = await import("../ui/superproject-tui.ts");
		// The view reads its first list before it opens, so a refused option is reported without a screen.
		await reportRefusal(() => runSuperprojectTasksTui(workspaceRoot, options));
		return;
	}

	const collected = await reportRefusal(() => collectSuperprojectTasks(workspace, options));
	if (!collected) return;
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
	// The type checks do not depend on a project, so they run once. Each project checks the other
	// filters in its own search when the hits are collected below.
	const types = await reportRefusal(async () => parseSearchTypes(options));
	if (!types) return;
	const workspace = commandWorkspaceRead(workspaceRoot);
	const hasDuplicateIds = types.includes("task") && (await printTaskIntegrityWarnings(workspace));
	if (hasDuplicateIds && listOutput.outputMode === "json") return;
	if (listOutput.outputMode === "interactive") {
		const { runSuperprojectSearchTui } = await import("../ui/superproject-tui.ts");
		// The view reads its first hits before it opens, so a refused filter is reported without a screen.
		await reportRefusal(() => runSuperprojectSearchTui(workspaceRoot, query, options, types));
		return;
	}

	const hits = await reportRefusal(() => collectSuperprojectSearchHits(workspace, query, options, types));
	if (!hits) return;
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
			console.log(`${prefix} (${hit.result.type}) ${formatSearchResultRow(hit.result)}`);
		}
	});
}

export async function runSuperprojectDraftList(
	workspaceRoot: string,
	options: OptionValues,
	listOutput: ListExecutionMode,
): Promise<void> {
	const sortField = await reportRefusal(async () => parseDraftSort(options.sort));
	if (!sortField) return;
	const collected = await collectSuperprojectDrafts(
		commandWorkspaceRead(workspaceRoot),
		sortField,
		Boolean(options.archived),
	);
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
			console.log(`${prefix} ${formatDraftListRow(entry.draft)}`);
		}
	});
}

export async function runSuperprojectDocumentList(
	workspaceRoot: string,
	options: { archived?: boolean; labels?: unknown; search?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDocuments(commandWorkspaceRead(workspaceRoot), options);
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
			console.log(`${prefix} ${formatDocumentListRow(entry.document)}`);
		}
	});
}

export async function runSuperprojectDecisionList(
	workspaceRoot: string,
	options: { archived?: boolean; status?: unknown; search?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDecisions(commandWorkspaceRead(workspaceRoot), options);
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
			console.log(`${prefix} ${formatDecisionListRow(entry.decision)}`);
		}
	});
}

export async function runSuperprojectDocumentSearch(
	workspaceRoot: string,
	query: string,
	options: { limit?: number },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDocumentSearch(commandWorkspaceRead(workspaceRoot), query, options);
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
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			console.log(`  ${prefix} ${formatDocumentSearchRow(entry.result)}`);
		}
	});
}

export async function runSuperprojectDecisionSearch(
	workspaceRoot: string,
	query: string,
	options: { limit?: number; status?: unknown },
	listOutput: ListExecutionMode,
): Promise<void> {
	const collected = await collectSuperprojectDecisionSearch(commandWorkspaceRead(workspaceRoot), query, options);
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
			const prefix = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
			console.log(`  ${prefix} ${formatDecisionSearchRow(entry.result)}`);
		}
	});
}
