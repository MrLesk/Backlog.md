import { mapWorkspaceProjects } from "../file-system/workspace.ts";
import type { Decision, Document, LinkedTaskSummary, RecordBacklinks, Task } from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { questionOwner } from "../utils/decision-source-question.ts";
import { documentIdKey } from "../utils/document-id.ts";
import {
	decisionReferenceKey,
	documentReferenceKey,
	projectReference,
	recordReferenceKey,
} from "../utils/record-reference.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { documentationEntryNamesFile } from "../utils/task-links.ts";
import type { Core } from "./backlog.ts";
import type { RelatedRecords } from "./content-reader.ts";
import { mentionsRecord, toLinkedDecisionSummary, toLinkedDocSummary } from "./record-links.ts";

/** The records of one project, to search them for links to the target. */
interface BacklinkSource {
	records: RelatedRecords;
	/** The ID of the project, shown in front of the IDs of its records. Undefined for the project of the target. */
	projectId: string | undefined;
	/** The name in front of the target's ID in links of these records. Undefined for the project of the target. */
	targetLinkName: string | undefined;
	/** Whether the question that the target decision answers is in this project. */
	hasSourceQuestion: boolean;
}

async function* backlinkSources(
	core: Core,
	local: RelatedRecords,
	target: Decision | Document,
): AsyncGenerator<BacklinkSource> {
	const sourceProject = "status" in target ? questionOwner(target) : undefined;
	yield { records: local, projectId: undefined, targetLinkName: undefined, hasSourceQuestion: !sourceProject };
	// A historical revision must only be compared with the files belonging to that revision.
	if (target.recordSource || ("kind" in target && target.kind === "file")) return;
	const scope = await core.recordWorkspace();
	const targetLinkName = scope?.current.linkName;
	if (!scope || !targetLinkName) return;
	const others = scope.projects.filter((project) => project !== scope.current);
	const sources = await mapWorkspaceProjects(others, async (project) => ({
		records: await project.open().readRelatedRecords(),
		projectId: project.id,
		targetLinkName,
		hasSourceQuestion: project === scope.byLinkName(sourceProject),
	}));
	yield* sources;
}

function taskRelation(
	task: Task,
	{ projectId, hasSourceQuestion }: BacklinkSource,
	target: Decision | Document,
	key: string | null,
	projectPath: string,
): LinkedTaskSummary["relation"] | null {
	const decision = "status" in target;
	const source = decision ? target.sourceQuestion : undefined;
	if (source && hasSourceQuestion && canonicalTaskId(source.taskId) === canonicalTaskId(task.id)) return "origin";
	if (key) {
		const explicit = decision ? task.decisions : task.documentation;
		const keyOf = decision ? decisionReferenceKey : documentReferenceKey;
		if (explicit?.some((entry) => keyOf(entry) === key)) return "explicit";
	}
	for (const entry of [...(task.documentation ?? []), ...(task.references ?? [])]) {
		if (key && recordReferenceKey(entry) === key) return "explicit";
		if (!projectId && documentationEntryNamesFile(entry, projectPath)) return "explicit";
	}
	const docsPath = !projectId && !decision && target.path;
	if (docsPath && task.documentation?.some((entry) => documentationEntryNamesFile(entry, docsPath))) return "explicit";
	return key && task.rawContent && mentionsRecord(task.rawContent, key) ? "mention" : null;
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
	for await (const source of backlinkSources(core, local, target)) {
		const { records, projectId, targetLinkName } = source;
		const key = localKey && projectReference(targetLinkName, localKey);
		for (const task of records.tasks) {
			const relation = taskRelation(task, source, target, key, path);
			if (!relation) continue;
			const id = projectReference(projectId, task.id);
			result.tasks.push({ id, title: task.title, status: task.status, relation });
		}
		if (!key) continue;
		for (const doc of records.documents) {
			if (doc.archived || (!decision && !projectId && documentIdKey(doc.id) === key)) continue;
			if (!mentionsRecord(doc.rawContent, key)) continue;
			const summary = toLinkedDocSummary(doc);
			if (projectId) {
				summary.selector = projectReference(projectId, summary.selector);
				if (summary.id) summary.id = projectReference(projectId, summary.id);
			}
			result.documents.push(summary);
		}
		for (const other of records.decisions) {
			if (other.archived || (decision && !projectId && decisionIdKey(other.id) === key)) continue;
			const replacement = decision && !projectId && other.supersededBy && decisionIdKey(other.supersededBy) === key;
			if (replacement || mentionsRecord(other.rawContent, key)) {
				result.decisions.push({ ...toLinkedDecisionSummary(other), id: projectReference(projectId, other.id) });
			}
		}
	}
	return result;
}
