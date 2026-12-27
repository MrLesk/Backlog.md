import type { Task } from "../types/index.ts";
import { canonicalTaskId } from "./task-id.ts";
import type { UnreadableTaskFile } from "./task-path.ts";

export type DuplicateGroup = {
	id: string;
	tasks: Task[];
};

/** Duplicate, missing-ID, and unreadable-file findings for documents or decisions. */
export type ContentIdentityIssues = {
	duplicates: Array<{ id: string; paths: string[] }>;
	missingIds: string[];
	unreadable: string[];
};

export function detectContentIdentityIssues(
	entries: ReadonlyArray<{ id: string; path: string }>,
	toKey: (id: string) => string | null,
	unreadable: readonly string[] = [],
): ContentIdentityIssues {
	const byKey = new Map<string, string[]>();
	const missingIds: string[] = [];
	for (const entry of entries) {
		const key = toKey(entry.id);
		if (key === null) {
			missingIds.push(entry.path);
			continue;
		}
		const paths = byKey.get(key) ?? [];
		paths.push(entry.path);
		byKey.set(key, paths);
	}
	const duplicates = Array.from(byKey.entries())
		.filter(([, paths]) => paths.length > 1)
		.map(([id, paths]) => ({ id, paths: [...paths].sort((left, right) => left.localeCompare(right)) }))
		.sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
	return {
		duplicates,
		missingIds: missingIds.sort((left, right) => left.localeCompare(right)),
		unreadable: [...unreadable].sort((left, right) => left.localeCompare(right)),
	};
}

export type ContentIdentityReport = {
	documents: ContentIdentityIssues;
	decisions: ContentIdentityIssues;
};

/** Duplicate, drifted, and unreadable findings for draft files. */
export type DraftIdentityFindings = {
	duplicates: Array<{ id: string; paths: string[] }>;
	unreadable: string[];
	drifted: Array<{ path: string; frontmatterId: string; filenameId: string }>;
};

export function hasDraftIdentityFindings(findings: DraftIdentityFindings): boolean {
	return findings.duplicates.length > 0 || findings.unreadable.length > 0 || findings.drifted.length > 0;
}

export function hasContentIdentityIssues(report: ContentIdentityReport): boolean {
	return [report.documents, report.decisions].some(
		(issues) => issues.duplicates.length > 0 || issues.missingIds.length > 0 || issues.unreadable.length > 0,
	);
}

export function detectDuplicateTaskIds(tasks: Task[]): DuplicateGroup[] {
	const byId = new Map<string, Task[]>();
	for (const task of tasks) {
		const key = canonicalTaskId(task.id);
		const group = byId.get(key) ?? [];
		group.push(task);
		byId.set(key, group);
	}
	return Array.from(byId.entries())
		.filter(([, group]) => group.length > 1)
		.map(([id, group]) => ({
			id,
			tasks: [...group].sort((left, right) =>
				(left.filePath ?? left.title).localeCompare(right.filePath ?? right.title),
			),
		}))
		.sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
}

/**
 * The one duplicate-ID warning shown by the CLI. Its second and third lines describe what the CLI does
 * while duplicates exist, so update them whenever that behavior changes. The last line suggests `doctorCommand`,
 * which must run where the warning is printed: a workspace root passes `backlog --project <project> doctor`.
 */
export function formatDuplicateTaskIdWarning(groups: DuplicateGroup[], doctorCommand = "backlog doctor"): string {
	const duplicateCount = groups.reduce((total, group) => total + group.tasks.length, 0);
	const lines = [
		`WARNING: ${groups.length} duplicate task ID ${groups.length === 1 ? "group affects" : "groups affect"} ${duplicateCount} files.`,
		"Until the duplicates are repaired, 'backlog task list', 'backlog search' and 'backlog board export' exit with an error, and their output may be incomplete.",
		"A command that names an ID listed below is refused as ambiguous; commands that name other task IDs keep working.",
	];
	for (const group of groups) {
		lines.push(`  ${group.id}:`);
		for (const task of group.tasks) {
			lines.push(`    - ${task.filePath ?? task.title}`);
		}
	}
	lines.push(`Run '${doctorCommand}' to preview a safe, human-readable repair.`);
	return lines.join("\n");
}

/**
 * The warning that `task list` and `search` print. It also names completed and archived files, so it speaks about lists
 * in general and not about the printed one. `doctorCommand` works as in the duplicate-ID warning.
 */
export function formatUnreadableTaskFilesWarning(
	files: UnreadableTaskFile[],
	doctorCommand = "backlog doctor",
): string {
	const count = `${files.length} task ${files.length === 1 ? "file" : "files"}`;
	return [
		`WARNING: Lists and searches leave out ${count} that cannot be read:`,
		...files.map((file) => `  - ${file.path}`),
		`Run '${doctorCommand}' to see what to repair.`,
	].join("\n");
}

export function formatDuplicateTaskIdSummary(groups: DuplicateGroup[]): string {
	const ids = groups.map((group) => group.id).join(", ");
	return `Duplicate task IDs detected: ${ids}. Run 'backlog doctor' to preview a safe repair.`;
}

export function formatBranchTaskIdWarning(ids: ReadonlySet<string> | undefined): string | undefined {
	if (!ids?.size) return undefined;
	return `Conflicting task IDs across branches: ${[...ids].join(", ")}. Run 'backlog doctor' to see the files.`;
}
