import { Core } from "../core/backlog.ts";
import {
	readWorkspaceProjectData,
	readWorkspaceProjectSummary,
	type WorkspaceOverviewTask,
} from "../core/workspace.ts";
import { mapWorkspaceProjects, readWorkspaceProjects, type WorkspaceProject } from "../file-system/workspace.ts";
import { formatDecisionPlainText } from "../formatters/decision-plain-text.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type { Decision, Task } from "../types/index.ts";
import { isLeafOrRecordProject, relativeLineageLabel, subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { newestOpenQuestion } from "../utils/task-questions.ts";
import { createStatusResolver, isTerminalStatus } from "../utils/terminal-status.ts";
import type { FilterPopupChoice } from "./components/filter-popup.ts";
import { type OverviewLabel, plainOverviewLabel } from "./overview-row.ts";

export async function buildSubprojectSwitcherChoices(workspaceRoot: string): Promise<FilterPopupChoice[]> {
	const entries = await readWorkspaceProjects(workspaceRoot);
	const projects = [{ id: ".", path: workspaceRoot }, ...entries.filter(isLeafOrRecordProject)];
	const summaries = await mapWorkspaceProjects(projects, readWorkspaceProjectSummary);
	const byId = new Map(entries.map((entry) => [entry.id, entry]));
	const choices: FilterPopupChoice[] = [{ value: "__projects__", label: "★ Projects Home (Workspace Overview)" }];
	for (const summary of summaries) {
		if ("error" in summary) continue;
		const lineage = summary.id === "." ? `${summary.name} (root)` : relativeLineageLabel(summary, undefined, byId);
		const prefix = summary.taskPrefix ? `${summary.taskPrefix.toUpperCase()} · ` : "";
		choices.push({
			value: summary.id,
			label: `${lineage}  (${prefix}${summary.openTasks} open)`,
		});
	}
	return choices;
}

export interface OverviewNodeSnapshot {
	entry: WorkspaceProject;
	projectName: string;
	statuses: string[];
	openTasks: number;
	doneTasks: number;
	totalTasks: number;
	inProgress: WorkspaceOverviewTask[];
	upNext: WorkspaceOverviewTask[];
	questions: Array<{ task: WorkspaceOverviewTask; body: string; index: number }>;
	decisions: Decision[];
	drafts: Task[];
}

export type OverviewActionRow =
	| { kind: "heading"; label: string }
	| {
			kind: "domain" | "repo";
			label: OverviewLabel;
			detail: () => string;
			root: string;
			projectId: string;
			isDirectChild: boolean;
	  }
	| { kind: "question"; label: OverviewLabel; detail: () => string; projectId: string; task: Task }
	| { kind: "decision" | "draft"; label: OverviewLabel; detail: () => string; projectId: string; recordId: string };

async function loadNodeSnapshot(entry: WorkspaceProject): Promise<OverviewNodeSnapshot | null> {
	if (entry.error) return null;
	try {
		const core = new Core(entry.path);
		const data = await readWorkspaceProjectData(core);
		const statuses = data.config.statuses;
		const resolveStatus = createStatusResolver(statuses);
		const firstStatus = statuses[0];
		const doneTasks = data.tasks.filter((task) => isTerminalStatus(task.status, statuses)).length;
		const inProgress = data.tasks.filter(
			(task) =>
				!isTerminalStatus(task.status, statuses) && (!firstStatus || resolveStatus(task.status) !== firstStatus),
		);
		const questions: OverviewNodeSnapshot["questions"] = [];
		for (const task of data.tasks) {
			const newest = newestOpenQuestion(task);
			if (newest) questions.push({ task, body: newest.question.body, index: newest.question.index });
		}
		const decisions = data.decisions.filter((dec) => dec.status.trim().toLowerCase() === "proposed");
		return {
			entry,
			projectName: entry.name ?? data.config.projectName ?? entry.id,
			statuses,
			openTasks: data.openTasks,
			doneTasks,
			totalTasks: data.tasks.length,
			inProgress: inProgress.slice(0, 5),
			upNext: data.tasks.filter((task) => task.isReady).slice(0, 5),
			questions,
			decisions,
			drafts: data.drafts,
		};
	} catch {
		return null;
	}
}

function formatRepoPreview(snap: OverviewNodeSnapshot, lineage: string): string {
	const lines: string[] = [
		`{bold}${lineage} (${snap.entry.id}){/bold}`,
		`Path: ${snap.entry.relativePath ?? snap.entry.path}`,
		`Open: ${snap.openTasks}  |  Completed: ${snap.doneTasks} of ${snap.totalTasks}`,
		"",
		"{bold}In Progress:{/bold}",
	];
	if (snap.inProgress.length === 0) {
		lines.push("  Nothing in progress");
	} else {
		for (const task of snap.inProgress) {
			lines.push(`  ◒ ${task.id} - ${task.title}`);
		}
	}
	lines.push("", "{bold}Ready Up Next:{/bold}");
	if (snap.upNext.length === 0) {
		lines.push("  No tasks ready up next");
	} else {
		for (const task of snap.upNext) {
			lines.push(`  ○ ${task.id} - ${task.title}`);
		}
	}
	lines.push("", "Press Enter to open this project's Kanban Board.");
	return lines.join("\n");
}

function collectWaitingOverviewRows(
	sources: Array<{ snap: OverviewNodeSnapshot; lineage: string; projectId: string }>,
): OverviewActionRow[] {
	const waitingRows: OverviewActionRow[] = [];
	for (const { snap, lineage, projectId } of sources) {
		for (const q of snap.questions) {
			waitingRows.push({
				kind: "question",
				label: {
					prefix: `  {yellow-fg}?{/yellow-fg} ${q.task.id}: `,
					title: q.body,
					note: lineage,
					shortNote: snap.projectName,
				},
				detail: () =>
					`{bold}${lineage} / ${q.task.id}{/bold}\n${q.task.title}\n\n{yellow-fg}Open Question Q${q.index}:{/yellow-fg}\n${q.body}\n\n${taskWithDetails(q.task).description ?? ""}\n\nPress Enter to open ${q.task.id} in Tasks.`,
				projectId,
				task: q.task,
			});
		}
	}
	for (const { snap, lineage, projectId } of sources) {
		for (const dec of snap.decisions) {
			waitingRows.push({
				kind: "decision",
				projectId,
				recordId: dec.id,
				label: {
					prefix: `  {yellow-fg}◆{/yellow-fg} ${dec.id}: `,
					title: dec.title,
					note: lineage,
					shortNote: snap.projectName,
				},
				detail: () => `{bold}${lineage}{/bold}\n\n${formatDecisionPlainText(dec)}`,
			});
		}
	}
	for (const { snap, lineage, projectId } of sources) {
		for (const draft of snap.drafts) {
			waitingRows.push({
				kind: "draft",
				projectId,
				recordId: draft.id,
				label: {
					prefix: `  {gray-fg}◌{/gray-fg} ${draft.id}: `,
					title: draft.title,
					note: lineage,
					shortNote: snap.projectName,
				},
				detail: () =>
					`{bold}${lineage} / ${draft.id}{/bold}\n${draft.title}\n\n${draft.description ?? "Draft record."}`,
			});
		}
	}
	return waitingRows;
}

export async function loadWorkspaceOverviewViewModel(workspaceRoot: string, activeProjectId?: string) {
	const rootCore = new Core(workspaceRoot);
	const rootConfig = await rootCore.filesystem.loadConfig({ useCache: false });
	const rootTitle = rootConfig?.projectName || "Workspace";
	const entries = await readWorkspaceProjects(workspaceRoot);
	const [rootSnap, ...children] = await mapWorkspaceProjects(
		[{ id: ".", path: workspaceRoot, name: rootTitle }, ...entries],
		loadNodeSnapshot,
	);
	const snapshots = new Map<string, OverviewNodeSnapshot>();
	for (const snap of children) if (snap) snapshots.set(snap.entry.id, snap);

	const byId = new Map(entries.map((entry) => [entry.id, entry]));
	const sources: Array<{ snap: OverviewNodeSnapshot; lineage: string; projectId: string }> = [];
	if (rootSnap) sources.push({ snap: rootSnap, lineage: rootTitle, projectId: "." });
	for (const entry of entries) {
		const snap = snapshots.get(entry.id);
		if (!snap) continue;
		sources.push({
			snap,
			lineage: relativeLineageLabel({ ...entry, name: snap.projectName }, undefined, byId),
			projectId: entry.id,
		});
	}

	const waitingRows = collectWaitingOverviewRows(sources);
	const rows: OverviewActionRow[] = [
		{ kind: "heading", label: `{bold}{yellow-fg}WAITING FOR YOU (${waitingRows.length}){/yellow-fg}{/bold}` },
		...(waitingRows.length === 0
			? [{ kind: "heading" as const, label: "  {gray-fg}No open questions, proposed decisions, or drafts{/gray-fg}" }]
			: waitingRows),
		{ kind: "heading", label: "" },
		{ kind: "heading", label: "{bold}{cyan-fg}PROJECTS{/cyan-fg}{/bold}" },
	];

	let totalOpen = 0;
	let totalDone = 0;
	let totalTasks = 0;
	for (const { snap } of sources) {
		totalOpen += snap.openTasks;
		totalDone += snap.doneTasks;
		totalTasks += snap.totalTasks;
	}

	if (entries.length === 0) {
		rows.push({
			kind: "heading",
			label: "  {gray-fg}No projects mounted yet. Press [A] to add a project path.{/gray-fg}",
		});
	}

	for (const entry of entries) {
		const depth = entry.treePath ? entry.treePath.split("/").length - 1 : 0;
		const indent = "  ".repeat(depth + 1);
		const isDirectChild = !entry.parentId;
		if (entry.error) {
			rows.push({
				kind: "repo",
				label: `${indent}{red-fg}✕ ${entry.id}{/red-fg} {gray-fg}(${entry.relativePath ?? entry.path}){/gray-fg}`,
				detail: () =>
					`{bold}{red-fg}${entry.id} (Configuration Error){/red-fg}{/bold}\nPath: ${entry.relativePath ?? entry.path}\n\n${entry.error}`,
				root: entry.path,
				projectId: entry.id,
				isDirectChild,
			});
			continue;
		}
		if (entry.isSuperproject) {
			const subtree = subtreeProjectsOfScope(entries, entry.id);
			const children = subtree.length - 1;
			const subtreeOpen = subtree.reduce((sum, node) => sum + (snapshots.get(node.id)?.openTasks ?? 0), 0);
			const name = entry.name ?? entry.id;
			rows.push({
				kind: "domain",
				label: {
					full: `${indent}{bold}▸ ${name}{/bold} {gray-fg}(${entry.relativePath ?? entry.path}){/gray-fg} · ${children} ${children === 1 ? "project" : "projects"} · ${subtreeOpen} open`,
					compact: `${indent}{bold}▸ ${name}{/bold} · ${subtreeOpen} open`,
				},
				detail: () =>
					`{bold}${name} (Nested Workspace){/bold}\nKey: ${entry.id}\nPath: ${entry.relativePath ?? entry.path}\nNested projects: ${children}\nOpen tasks including nested projects: ${subtreeOpen}\n\nPress Enter to open ${name}.`,
				root: entry.path,
				projectId: entry.id,
				isDirectChild,
			});
			continue;
		}
		const snap = snapshots.get(entry.id);
		if (!snap) continue;
		const lineage = relativeLineageLabel({ ...entry, name: snap.projectName }, undefined, byId);
		const activeMark = entry.id === activeProjectId ? "{cyan-fg}★{/cyan-fg}" : "●";
		rows.push({
			kind: "repo",
			label: {
				full: `${indent}${activeMark} ${snap.projectName} {gray-fg}(${entry.id}){/gray-fg} · ${snap.openTasks} open`,
				compact: `${indent}${activeMark} ${snap.projectName} · ${snap.openTasks} open`,
			},
			detail: () => formatRepoPreview(snap, lineage),
			root: entry.path,
			projectId: entry.id,
			isDirectChild,
		});
	}

	const totalRepos = entries.filter((item) => !item.isSuperproject && !item.error).length;
	return { rootTitle, entries, rows, waitingCount: waitingRows.length, totalRepos, totalOpen, totalDone, totalTasks };
}

export function printPlainWorkspaceOverview(
	rootTitle: string,
	rows: OverviewActionRow[],
	totalRepos: number,
	totalOpen: number,
	totalDone: number,
	totalTasks: number,
): void {
	const pct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;
	console.log(`${rootTitle} - Workspace Overview`);
	console.log(
		`${totalRepos} ${totalRepos === 1 ? "repository" : "repositories"} · ${totalOpen} open · ${pct}% completed (${totalDone}/${totalTasks})`,
	);
	console.log("");
	for (const row of rows) {
		console.log(plainOverviewLabel(row.label));
	}
}
