import type { Task } from "../types/index.ts";
import { DRAFT_PREFIX, extractAnyPrefix } from "./prefix-config.ts";
import { taskIdsEqual } from "./task-id.ts";

/**
 * True when the reference names exactly this task rather than merely containing its ID: a URL or a
 * file path that mentions TASK-1 is not a reference to TASK-1.
 *
 * Both sides must carry a prefix, and the same one, so a bare number or a doc, draft or decision ID
 * never matches a task. Past that guard the comparison is the project's task-ID identity, not the
 * spelling: TASK-01 and TASK-1 are one task everywhere else, so a reference written either way is a
 * reference to the same record.
 */
export function isExactTaskReference(reference: string, taskId: string): boolean {
	const trimmed = reference.trim();
	if (!trimmed) {
		return false;
	}
	const taskPrefix = extractAnyPrefix(taskId);
	const referencePrefix = extractAnyPrefix(trimmed);
	if (!taskPrefix || !referencePrefix) {
		return false;
	}
	if (taskPrefix.toLowerCase() !== referencePrefix.toLowerCase()) {
		return false;
	}
	return taskIdsEqual(trimmed, taskId);
}

/**
 * True when an entry of a task's `documentation` list names the file at `projectPath`, a path
 * written from the project root with forward slashes such as
 * `backlog/docs/guides/doc-3 - API-Guidelines.md`.
 *
 * `documentation` holds free text: paths and URLs, not record IDs. An entry names the file when it
 * is that path, optionally with `./` in front of it or with `#` and a fragment after it. Nothing
 * else counts: not a URL, not an absolute path, and not a bare ID such as `doc-3`.
 */
export function documentationEntryNamesFile(entry: string, projectPath: string): boolean {
	const trimmed = entry.trim();
	const path = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
	// A file name may itself contain `#`, so the fragment is whatever follows the whole path.
	return path === projectPath || path.startsWith(`${projectPath}#`);
}

/**
 * One line naming the tasks and drafts whose `documentation` list still names a file that is no
 * longer at that path. Every interface says it in the same words, and says nothing when no record
 * names the file.
 */
export function formatDocumentationReferencesMessage(recordIds: readonly string[]): string | null {
	if (recordIds.length === 0) return null;
	return `Still listed as documentation by: ${recordIds.join(", ")}`;
}

/**
 * True when a stored dependency names `vacatedId`. A dependency written as a bare number, such as
 * `3`, names a task, which is how the dependency views read it, so it never names a draft.
 */
function dependencyNamesId(dependency: string, vacatedId: string): boolean {
	if (extractAnyPrefix(dependency) === null && extractAnyPrefix(vacatedId) === DRAFT_PREFIX) return false;
	return taskIdsEqual(dependency, vacatedId);
}

/**
 * The task or draft with every dependency and reference naming the task or draft `vacatedId`
 * removed, or `null` when it named the ID nowhere.
 *
 * Demoting or deleting a task, or deleting a draft, hands its ID back to the allocator, so a
 * reference kept anywhere - on another record, or on a demoted record itself, which keeps its old
 * links under a new identity - rebinds to whatever record is created next with that ID.
 */
export function withoutVacatedTaskLinks(task: Task, vacatedId: string): Task | null {
	const dependencies = task.dependencies ?? [];
	const references = task.references ?? [];

	const sanitizedDependencies = dependencies.filter((dependency) => !dependencyNamesId(dependency, vacatedId));
	const sanitizedReferences = references.filter((reference) => !isExactTaskReference(reference, vacatedId));

	if (sanitizedDependencies.length === dependencies.length && sanitizedReferences.length === references.length) {
		return null;
	}

	return { ...task, dependencies: sanitizedDependencies, references: sanitizedReferences };
}

/**
 * A record that still links to a vacated record because the cleanup could not tell which record it
 * is: several files claim its ID, or its stored ID does not name its own file. The second case names
 * the file, because the record's ID is the problem.
 */
export type NotCleanedRecord =
	| { reason: "several-files-claim-id"; id: string; claimingFiles: number }
	| { reason: "id-does-not-match-file-name"; fileName: string };

/**
 * What deleting or demoting a record did to the tasks and drafts that linked to it. `cleanedTaskIds`
 * names the records that lost the link. `notCleaned` names the records that keep it, with the reason.
 */
export interface VacatedIdCleanupReport {
	cleanedTaskIds: string[];
	notCleaned: NotCleanedRecord[];
}

function describeNotCleaned(record: NotCleanedRecord): string {
	if (record.reason === "several-files-claim-id") return `${record.id} (${record.claimingFiles} files claim this ID)`;
	return `${record.fileName} (its ID does not match its file name)`;
}

/**
 * The lines naming the records a vacated ID, such as TASK-3 or m-2, was removed from, and the records
 * it could not be removed from. Every surface says it in the same words, and says nothing when no
 * other record linked to the ID.
 */
export function formatVacatedIdCleanupMessage(vacatedId: string, report: VacatedIdCleanupReport): string | null {
	const lines: string[] = [];
	if (report.cleanedTaskIds.length > 0) {
		lines.push(`Removed references to ${vacatedId} from ${report.cleanedTaskIds.join(", ")}`);
	}
	if (report.notCleaned.length > 0) {
		lines.push(`Not cleaned: ${report.notCleaned.map(describeNotCleaned).join(", ")}`);
	}
	return lines.length > 0 ? lines.join("\n") : null;
}
