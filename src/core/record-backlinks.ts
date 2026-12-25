import { mapWorkspaceProjects } from "../file-system/workspace.ts";
import type { Decision, Document, LinkedTaskSummary, RecordBacklinks, Task } from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { questionOwner } from "../utils/decision-source-question.ts";
import { documentIdKey } from "../utils/document-id.ts";
import {
	decisionReferenceKey,
	documentReferenceKey,
	parseRecordReference,
	projectReference,
} from "../utils/record-reference.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { documentationEntryNamesFile } from "../utils/task-links.ts";
import type { Core } from "./backlog.ts";
import type { RelatedRecords } from "./content-reader.ts";
import { extractMarkdownRecordMentions, toLinkedDecisionSummary, toLinkedDocSummary } from "./record-links.ts";

/** A backlink names the owner of the referring record. Its text, in turn, names the owner of the target. */
async function* backlinkSources(core: Core, local: RelatedRecords, target: Decision | Document) {
	yield { records: local, owner: undefined, targetOwner: undefined };
	// A historical revision must only be compared with the files belonging to that revision.
	if (target.recordSource || ("kind" in target && target.kind === "file")) return;
	const scope = await core.recordWorkspace();
	if (!scope) return;
	const owners = [...scope.roots.keys()].filter((id) => id !== scope.current);
	const sources = await mapWorkspaceProjects(owners, async (owner) => {
		const records = await scope.open(owner)?.readRelatedRecords();
		if (records) return { records, owner, targetOwner: scope.current };
	});
	for (const source of sources) if (source) yield source;
}

function taskRelation(
	task: Task,
	owner: string | undefined,
	target: Decision | Document,
	key: string | null,
	projectPath: string,
): LinkedTaskSummary["relation"] | null {
	const decision = "status" in target;
	const source = decision ? target.sourceQuestion : undefined;
	if (
		decision &&
		source &&
		questionOwner(target) === owner &&
		canonicalTaskId(source.taskId) === canonicalTaskId(task.id)
	) {
		return "origin";
	}
	if (key) {
		const explicit = decision ? task.decisions : task.documentation;
		const keyOf = decision ? decisionReferenceKey : documentReferenceKey;
		if (explicit?.some((entry) => keyOf(entry) === key)) return "explicit";
	}
	for (const entry of [...(task.documentation ?? []), ...(task.references ?? [])]) {
		const record = parseRecordReference(entry);
		if (record && key) {
			const keyOf = record.kind === "decision" ? decisionReferenceKey : documentReferenceKey;
			if (keyOf(record.reference) === key) return "explicit";
		}
		if (!owner && documentationEntryNamesFile(entry, projectPath)) return "explicit";
	}
	const docsPath = !owner && !decision && target.path;
	if (docsPath && task.documentation?.some((entry) => documentationEntryNamesFile(entry, docsPath))) return "explicit";
	if (!key || !task.rawContent || (owner && !task.rawContent.includes("::"))) return null;
	const mentions = extractMarkdownRecordMentions(task.rawContent);
	return (decision ? mentions.decisionKeys : mentions.docKeys).has(key) ? "mention" : null;
}

export async function computeRecordBacklinks(
	core: Core,
	target: Decision | Document,
	records?: RelatedRecords,
): Promise<RecordBacklinks> {
	const local = records ?? (await core.readRelatedRecords(target.recordSource));
	const result: RecordBacklinks = { tasks: [], documents: [], decisions: [] };
	const decision = "status" in target;
	const path = core.fs.contentRecordProjectPath(decision ? "decision" : "document", target);
	const keyOf = decision ? decisionIdKey : documentIdKey;
	const localKey = "kind" in target && target.kind === "file" ? null : keyOf(target.id);
	for await (const { records, owner, targetOwner } of backlinkSources(core, local, target)) {
		const key = localKey && projectReference(targetOwner, localKey);
		for (const task of records.tasks) {
			const relation = taskRelation(task, owner, target, key, path);
			if (!relation) continue;
			const id = projectReference(owner, task.id);
			result.tasks.push({ id, title: task.title, status: task.status, relation });
		}
		if (!key) continue;
		const mentions = (body: string) => {
			if (owner && !body.includes("::")) return false;
			const ids = extractMarkdownRecordMentions(body);
			return (decision ? ids.decisionKeys : ids.docKeys).has(key);
		};
		for (const doc of records.documents) {
			if (doc.archived || (!decision && !owner && documentIdKey(doc.id) === key)) continue;
			if (!mentions(doc.rawContent)) continue;
			const summary = toLinkedDocSummary(doc);
			if (owner) {
				summary.selector = projectReference(owner, summary.selector);
				if (summary.id) summary.id = projectReference(owner, summary.id);
			}
			result.documents.push(summary);
		}
		for (const other of records.decisions) {
			if (other.archived || (decision && !owner && decisionIdKey(other.id) === key)) continue;
			const replacement = decision && !owner && other.supersededBy && decisionIdKey(other.supersededBy) === key;
			if (replacement || mentions(other.rawContent)) {
				result.decisions.push({ ...toLinkedDecisionSummary(other), id: projectReference(owner, other.id) });
			}
		}
	}
	return result;
}
