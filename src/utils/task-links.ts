import type { Task } from "../types/index.ts";
import { decisionIdKey } from "./decision-id.ts";
import { documentIdKey } from "./document-id.ts";
import { DRAFT_PREFIX, extractAnyPrefix } from "./prefix-config.ts";
import { parseRecordReference, splitProjectReference } from "./record-reference.ts";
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
 * An entry names the file when it is that path, optionally with `./` in front of it or with `#` and
 * a fragment after it. Nothing else counts: not a URL, not an absolute path, and not a bare ID such
 * as `doc-3`. {@link contentRecordEntryTail} also accepts the ID of a document or decision.
 */
export function documentationEntryNamesFile(entry: string, projectPath: string): boolean {
	const trimmed = entry.trim();
	const path = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
	// A file name may itself contain `#`, so the fragment is whatever follows the whole path.
	return path === projectPath || path.startsWith(`${projectPath}#`);
}

/** A document or decision as the `documentation`, `decisions` and `references` entries of tasks and drafts name it. */
export interface LinkedContentRecord {
	kind: "document" | "decision";
	/**
	 * The name of its project in links, such as `web` in `web::doc-1`, or `.` for the workspace root. Undefined when the
	 * project has no such name: the name belongs to another project (see `findProjectByLinkName`), or the project was
	 * opened on its own and has no projects. Then only entries of its own project can name the record, without a project
	 * in front.
	 */
	linkName: string | undefined;
	id: string;
	/** Paths from its project root that name its file, such as `backlog/decisions/decision-2 - Use-Bun.md`. */
	projectPaths: readonly string[];
	/** A document's path inside the docs folder, which `documentation` entries may use as well. */
	documentPath?: string;
}

/** The link fields of a task or draft that can name a document or decision. */
export type ContentRecordLinkField = "documentation" | "decisions" | "references";

/**
 * Whether `entry`, written in the `field` list of a task or draft, names `record`. `inRecordProject`
 * says whether this task or draft belongs to the project of the record. Returns what follows the
 * name in the entry (a `#fragment`, the rest of a path, or ""), or undefined when the entry names
 * something else. A workspace move writes the record's new name in front of that tail; a delete
 * drops the entry.
 *
 * An entry names the record by its ID (`decision-2`, `decision-2#why`) or by a path of its file,
 * optionally with `./` in front and a fragment after it. An entry in another project names it only
 * with the record's project in front (`api::decision-2`). A URL, an absolute path and a bare number
 * in `references` name nothing, and a bare number in `documentation` can only name a document.
 */
export function contentRecordEntryTail(
	entry: string,
	field: ContentRecordLinkField,
	inRecordProject: boolean,
	record: LinkedContentRecord,
): string | undefined {
	if (field === "decisions" && record.kind !== "decision") return undefined;
	const { project, id } = splitProjectReference(entry.trim().replace(/^#/, ""));
	const namesRecordProject = project === undefined ? inRecordProject : project === record.linkName;
	if (!namesRecordProject) return undefined;
	const path = id.replace(/^\.\//, "");
	const filePaths =
		field === "documentation" && record.documentPath
			? [...record.projectPaths, record.documentPath]
			: record.projectPaths;
	const filePath = filePaths.find((candidate) => documentationEntryNamesFile(path, candidate));
	if (filePath) return path.slice(filePath.length);
	if (field === "references" && !parseRecordReference(id)) return undefined;
	const [selector] = id.split("#", 1);
	if (!selector || (field === "documentation" && record.kind !== "document" && /^\d+$/.test(selector))) {
		return undefined;
	}
	const idKey = record.kind === "document" ? documentIdKey : decisionIdKey;
	return idKey(selector) === idKey(record.id) ? id.slice(selector.length) : undefined;
}

/**
 * The task or draft without the `documentation`, `decisions` and `references` entries that name
 * `record`, as {@link contentRecordEntryTail} reads them, or `null` when none does. Text in the body
 * is left as it is.
 */
export function withoutContentRecordLinks(
	task: Task,
	inRecordProject: boolean,
	record: LinkedContentRecord,
): Task | null {
	let updated: Task | null = null;
	for (const field of ["documentation", "decisions", "references"] as const) {
		const entries = task[field] ?? [];
		const kept = entries.filter((entry) => contentRecordEntryTail(entry, field, inRecordProject, record) === undefined);
		if (kept.length !== entries.length) updated = { ...(updated ?? task), [field]: kept };
	}
	return updated;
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

/** Delete drops links to the old ID. A move points the same entries at the new ID.
 * Return null when neither list names the record, so the caller can skip its lock and write. */
export function updateTaskOrDraftLinks(task: Task, oldId: string, newId?: string): Task | null {
	const dependencies = task.dependencies ?? [];
	const references = task.references ?? [];
	const namesDependency = (value: string) => dependencyNamesId(value, oldId);
	const namesReference = (value: string) => isExactTaskReference(value, oldId);
	if (!dependencies.some(namesDependency) && !references.some(namesReference)) return null;

	const update = (entries: string[], matches: (value: string) => boolean) => {
		const result: string[] = [];
		for (const entry of entries) {
			const value = matches(entry) ? newId : entry;
			if (value === undefined || (value === newId && result.includes(value))) continue;
			result.push(value);
		}
		return result;
	};
	return {
		...task,
		dependencies: update(dependencies, namesDependency),
		references: update(references, namesReference),
	};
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
 * What deleting or moving a record did to the records that linked to it. `cleanedRecordIds` names
 * the records whose links changed: tasks and drafts, and for a deleted decision the decisions that
 * named it as their replacement. A record of another workspace project carries its project, as in
 * `store::TASK-3`. `notCleaned` names the records that keep the link, with the reason.
 */
export interface VacatedIdCleanupReport {
	/** A move replaces the old ID with this one. Deletion removes the links. */
	newId?: string;
	cleanedRecordIds: string[];
	notCleaned: NotCleanedRecord[];
}

function describeNotCleaned(record: NotCleanedRecord): string {
	if (record.reason === "several-files-claim-id") return `${record.id} (${record.claimingFiles} files claim this ID)`;
	return `${record.fileName} (its ID does not match its file name)`;
}

/** One notice across the CLI, terminal and browser. Say nothing when no other record linked to the ID. */
export function formatVacatedIdCleanupMessage(vacatedId: string, report: VacatedIdCleanupReport): string | null {
	const lines: string[] = [];
	if (report.cleanedRecordIds.length > 0) {
		const action = report.newId
			? `Updated references from ${vacatedId} to ${report.newId} in`
			: `Removed references to ${vacatedId} from`;
		lines.push(`${action} ${report.cleanedRecordIds.join(", ")}`);
	}
	if (report.notCleaned.length > 0) {
		lines.push(`Not cleaned: ${report.notCleaned.map(describeNotCleaned).join(", ")}`);
	}
	return lines.length > 0 ? lines.join("\n") : null;
}
