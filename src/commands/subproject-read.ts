import { dirname } from "node:path";
import type { OptionValues } from "commander";
import { Core } from "../core/backlog.ts";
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
} from "../core/superproject-queries.ts";
import { formatJson, printJson, toDecisionSummaryJson, toDocumentSummaryJson } from "../formatters/json-output.ts";
import { documentSelector } from "../utils/document-id.ts";
import { formatListWindowFooter, type ListWindow, printListWindow, selectListWindow } from "../utils/list-window.ts";
import type { ReadOutputMode } from "../utils/read-output-mode.ts";
import { TASK_SORT_FIELDS } from "../utils/task-sorting.ts";
import { watchJson } from "./watch-json.ts";

export { resolveSuperprojectDecisionForView, resolveSuperprojectDocumentForView, resolveSuperprojectTaskForView };

export interface ListExecutionMode {
	outputMode: ReadOutputMode;
	listWindow: ListWindow;
}

function buildWorkspaceTaskJsonPayload(collected: ScopedTask[], listWindow: ListWindow) {
	const page = selectListWindow(collected, listWindow);
	return {
		schemaVersion: 1,
		kind: "workspace-task-list" as const,
		total: page.total,
		skip: page.skip,
		nextSkip: page.nextSkip,
		tasks: page.items.map((entry) => ({
			project: entry.subproject,
			treePath: entry.treePath,
			projectName: entry.projectName,
			...entry.task,
		})),
	};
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
	const scopes = await loadReadableScopes(workspaceRoot);
	const directories: string[] = [];
	const inputs: string[] = [];
	for (const scope of scopes) {
		const fs = new Core(scope.root).filesystem;
		directories.push(fs.backlogDir, dirname(fs.configFilePath));
		inputs.push(
			fs.tasksDir,
			...(await fs.getArchivedTaskDirs()),
			fs.milestonesDir,
			fs.archiveMilestonesDir,
			fs.configFilePath,
		);
	}

	await watchJson(directories, inputs, async () => {
		const collected = await collectSuperprojectTasks(workspaceRoot, options);
		if (outputMode === "json") {
			return formatJson(buildWorkspaceTaskJsonPayload(collected, listWindow));
		}
		return formatWorkspaceTasksPlain(collected, listWindow);
	});
	if (process.exitCode === 130 || process.exitCode === 143) process.exit(process.exitCode);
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
		printJson(buildWorkspaceTaskJsonPayload(collected, listOutput.listWindow));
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
	if (listOutput.outputMode === "interactive") {
		const { runSuperprojectSearchTui } = await import("../ui/superproject-tui.ts");
		await runSuperprojectSearchTui(workspaceRoot, query, options);
		return;
	}

	const hits = await collectSuperprojectSearchHits(workspaceRoot, query, options);
	if (listOutput.outputMode === "json") {
		const page = selectListWindow(hits, listOutput.listWindow);
		printJson({
			schemaVersion: 1,
			kind: "workspace-search",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			results: page.items,
		});
		return;
	}

	printListWindow(hits, listOutput.listWindow, (windowHits) => {
		if (windowHits.length === 0) {
			console.log("No matching results across workspace projects.");
			return;
		}
		for (const hit of windowHits) {
			const prefix = formatScopeTag({ id: hit.subproject, treePath: hit.treePath });
			const status = hit.status ? ` [${hit.status}]` : "";
			console.log(`${prefix} (${hit.type}) ${hit.id}${status} - ${hit.title}`);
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
		printJson({
			schemaVersion: 1,
			kind: "workspace-draft-list",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			drafts: page.items.map((entry) => ({
				project: entry.subproject,
				treePath: entry.treePath,
				projectName: entry.projectName,
				...entry.draft,
			})),
		});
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
		printJson({
			schemaVersion: 1,
			kind: "workspace-document-list",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			documents: page.items.map((entry) => ({
				project: entry.subproject,
				treePath: entry.treePath,
				projectName: entry.projectName,
				...toDocumentSummaryJson(entry.document, entry.root, entry.docsDir),
			})),
		});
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
		printJson({
			schemaVersion: 1,
			kind: "workspace-decision-list",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			decisions: page.items.map((entry) => ({
				project: entry.subproject,
				treePath: entry.treePath,
				projectName: entry.projectName,
				...toDecisionSummaryJson(entry.decision),
			})),
		});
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
		printJson({
			schemaVersion: 1,
			kind: "workspace-document-search",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			results: page.items.map((entry) => ({
				project: entry.subproject,
				treePath: entry.treePath,
				projectName: entry.projectName,
				score: entry.result.score,
				document: toDocumentSummaryJson(entry.result.document, entry.root, entry.docsDir),
			})),
		});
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
		printJson({
			schemaVersion: 1,
			kind: "workspace-decision-search",
			total: page.total,
			skip: page.skip,
			nextSkip: page.nextSkip,
			results: page.items.map((entry) => ({
				project: entry.subproject,
				treePath: entry.treePath,
				projectName: entry.projectName,
				score: entry.result.score,
				decision: toDecisionSummaryJson(entry.result.decision),
			})),
		});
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
