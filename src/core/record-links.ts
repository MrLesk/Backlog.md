import { fromMarkdown } from "mdast-util-from-markdown";
import type {
	Decision,
	Document,
	LinkedDecisionSummary,
	LinkedDocumentSummary,
	LinkedTaskSummary,
	RecordBacklinks,
	Task,
	TaskDecisionNotice,
} from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { documentIdKey, documentSelector } from "../utils/document-id.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { documentationEntryNamesFile } from "../utils/task-links.ts";
import type { Core } from "./backlog.ts";
import type { RelatedRecords } from "./content-reader.ts";
import { buildDecisionLineage } from "./record-lifecycle.ts";

interface MdastNode {
	type: string;
	value?: string;
	children?: MdastNode[];
}

const RECORD_ID_TOKEN = /(^|[^\p{L}\p{N}\p{M}_\-/\\.])#?((?:doc|decision)-\d+)(?![\p{L}\p{N}\p{M}_-]|\.[A-Za-z0-9])/giu;

export interface ExtractedRecordMentions {
	docKeys: Set<string>;
	decisionKeys: Set<string>;
}

function collectTextMentions(node: MdastNode, out: ExtractedRecordMentions): void {
	if (node.type === "code" || node.type === "inlineCode") return;
	if (node.type === "text" && typeof node.value === "string") {
		RECORD_ID_TOKEN.lastIndex = 0;
		let match = RECORD_ID_TOKEN.exec(node.value);
		while (match) {
			const token = match[2] ?? "";
			if (token.toLowerCase().startsWith("doc-")) {
				const key = documentIdKey(token);
				if (key) out.docKeys.add(key);
			} else {
				const key = decisionIdKey(token);
				if (key) out.decisionKeys.add(key);
			}
			match = RECORD_ID_TOKEN.exec(node.value);
		}
		return;
	}
	if (!node.children) return;
	for (const child of node.children) {
		collectTextMentions(child, out);
	}
}

export function extractMarkdownRecordMentions(markdown: string): ExtractedRecordMentions {
	const out: ExtractedRecordMentions = { docKeys: new Set(), decisionKeys: new Set() };
	if (!markdown.trim()) return out;
	const tree = fromMarkdown(markdown) as unknown as MdastNode;
	collectTextMentions(tree, out);
	return out;
}

export function normalizeDecisionReferenceInput(raw: string): string {
	const trimmed = raw.trim().replace(/^#/, "");
	if (!trimmed) return "";
	if (/^\d+$/.test(trimmed)) return `decision-${BigInt(trimmed).toString()}`;
	return decisionIdKey(trimmed) ?? trimmed;
}

export function normalizeDecisionReferenceList(entries: readonly string[] | undefined): string[] {
	if (!entries) return [];
	const normalized = entries.map(normalizeDecisionReferenceInput).filter((item) => item.length > 0);
	return [...new Set(normalized)];
}

function toLinkedDocSummary(doc: Document): LinkedDocumentSummary {
	return {
		id: doc.id,
		selector: documentSelector(doc),
		title: doc.title,
		...(doc.path && { path: doc.path }),
		...(doc.archived && { archived: true }),
	};
}

/** Resolve an explicit link by its ID or exact project/docs-relative path.
 * Ambiguous links do not get a guessed target. */
export function resolveTaskDocuments(core: Core, task: Task, documents: Document[]): LinkedDocumentSummary[] {
	const resolved: LinkedDocumentSummary[] = [];
	for (const reference of task.documentation ?? []) {
		const id = documentIdKey(reference.replace(/^#/, ""));
		const matches = documents.filter(
			(doc) =>
				(id && documentIdKey(doc.id) === id) ||
				(doc.path && documentationEntryNamesFile(reference, doc.path)) ||
				documentationEntryNamesFile(reference, core.fs.contentRecordProjectPath("document", doc)),
		);
		const doc = matches[0];
		if (doc && matches.length === 1) resolved.push(toLinkedDocSummary(doc));
	}
	return resolved;
}

function toLinkedDecisionSummary(decision: Decision): LinkedDecisionSummary {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		...(decision.archived && { archived: true }),
	};
}

function decisionMarkdownText(decision: Decision): string {
	return [
		decision.context,
		decision.decision,
		decision.consequences,
		decision.alternatives ?? "",
		decision.rawContent,
	].join("\n\n");
}

function taskDocRelation(
	task: Task,
	doc: Document,
	docKey: string | null,
	projectPath: string,
	mentions: ExtractedRecordMentions,
): LinkedTaskSummary["relation"] | null {
	const docsList = task.documentation ?? [];
	const explicitMatch = docsList.some((entry) => {
		const trimmed = entry.trim().replace(/^#/, "");
		if (docKey && documentIdKey(trimmed) === docKey) return true;
		if (projectPath && documentationEntryNamesFile(trimmed, projectPath)) return true;
		if (doc.path && trimmed.replace(/^\.\//, "") === doc.path) return true;
		return false;
	});
	if (explicitMatch) return "explicit";
	if (docKey && mentions.docKeys.has(docKey)) return "mention";
	return null;
}

function taskDecisionRelation(
	task: Task,
	decision: Decision,
	decKey: string,
	projectPath: string,
	mentions: ExtractedRecordMentions,
): LinkedTaskSummary["relation"] | null {
	if (decision.sourceQuestion && canonicalTaskId(decision.sourceQuestion.taskId) === canonicalTaskId(task.id)) {
		return "origin";
	}
	const explicitDecision = (task.decisions ?? []).some((entry) => decisionIdKey(entry.replace(/^#/, "")) === decKey);
	const explicitDocPath =
		Boolean(projectPath) && (task.documentation ?? []).some((entry) => documentationEntryNamesFile(entry, projectPath));
	if (explicitDecision || explicitDocPath) return "explicit";
	if (mentions.decisionKeys.has(decKey)) return "mention";
	return null;
}

export async function computeDocumentBacklinks(core: Core, target: Document): Promise<RecordBacklinks> {
	const { tasks, documents, decisions: all } = await core.readRelatedRecords(target.recordSource);
	const docs = documents.filter((item) => !item.archived);
	const decisions = all.filter((item) => !item.archived);
	const docKey = target.kind === "file" ? null : documentIdKey(target.id);
	const projectPath = core.filesystem.contentRecordProjectPath("document", target);

	const linkedTasks: LinkedTaskSummary[] = [];
	for (const task of tasks) {
		const mentions = extractMarkdownRecordMentions(task.rawContent ?? "");
		const relation = taskDocRelation(task, target, docKey, projectPath, mentions);
		if (relation) {
			linkedTasks.push({ id: task.id, title: task.title, status: task.status, relation });
		}
	}

	const linkedDocs: LinkedDocumentSummary[] = [];
	if (docKey) {
		for (const other of docs) {
			if (other.kind !== "file" && documentIdKey(other.id) === docKey) continue;
			if (other.kind === "file" && target.kind === "file" && other.path === target.path) continue;
			if (extractMarkdownRecordMentions(other.rawContent).docKeys.has(docKey)) {
				linkedDocs.push(toLinkedDocSummary(other));
			}
		}
	}

	const linkedDecisions: LinkedDecisionSummary[] = [];
	if (docKey) {
		for (const decision of decisions) {
			if (extractMarkdownRecordMentions(decisionMarkdownText(decision)).docKeys.has(docKey)) {
				linkedDecisions.push(toLinkedDecisionSummary(decision));
			}
		}
	}

	return { tasks: linkedTasks, documents: linkedDocs, decisions: linkedDecisions };
}

export async function computeDecisionBacklinks(
	core: Core,
	target: Decision,
	records?: RelatedRecords,
): Promise<RecordBacklinks> {
	const decKey = decisionIdKey(target.id);
	if (!decKey) return { tasks: [], documents: [], decisions: [] };

	const { tasks, documents, decisions: all } = records ?? (await core.readRelatedRecords(target.recordSource));
	const docs = documents.filter((item) => !item.archived);
	const decisions = all.filter((item) => !item.archived);
	const projectPath = core.filesystem.contentRecordProjectPath("decision", target);

	const linkedTasks: LinkedTaskSummary[] = [];
	for (const task of tasks) {
		const mentions = extractMarkdownRecordMentions(task.rawContent ?? "");
		const relation = taskDecisionRelation(task, target, decKey, projectPath, mentions);
		if (relation) {
			linkedTasks.push({ id: task.id, title: task.title, status: task.status, relation });
		}
	}

	const linkedDocs: LinkedDocumentSummary[] = [];
	for (const doc of docs) {
		if (extractMarkdownRecordMentions(doc.rawContent).decisionKeys.has(decKey)) {
			linkedDocs.push(toLinkedDocSummary(doc));
		}
	}

	const linkedDecisions: LinkedDecisionSummary[] = [];
	for (const other of decisions) {
		if (decisionIdKey(other.id) === decKey) continue;
		const mentionsTarget = extractMarkdownRecordMentions(decisionMarkdownText(other)).decisionKeys.has(decKey);
		const supersededByTarget = Boolean(other.supersededBy && decisionIdKey(other.supersededBy) === decKey);
		if (mentionsTarget || supersededByTarget) {
			linkedDecisions.push(toLinkedDecisionSummary(other));
		}
	}

	return { tasks: linkedTasks, documents: linkedDocs, decisions: linkedDecisions };
}

export function evaluateTaskGoverningDecisions(
	task: Task,
	activeDecisions: readonly Decision[],
	archivedDecisions: readonly Decision[],
): {
	resolvedDecisions: LinkedDecisionSummary[];
	decisionNotices: TaskDecisionNotice[];
} {
	const refs = task.decisions ?? [];
	if (refs.length === 0) return { resolvedDecisions: [], decisionNotices: [] };

	const allDecisions = [...activeDecisions, ...archivedDecisions];
	const byKey = new Map<string, Decision>();
	const duplicates = new Set<string>();
	for (const item of allDecisions) {
		const key = decisionIdKey(item.id);
		if (!key) continue;
		if (byKey.has(key)) duplicates.add(key);
		else byKey.set(key, item);
	}

	const resolvedDecisions: LinkedDecisionSummary[] = [];
	const decisionNotices: TaskDecisionNotice[] = [];

	for (const rawRef of refs) {
		const normalized = normalizeDecisionReferenceInput(rawRef);
		const key = decisionIdKey(normalized);
		if (!key || duplicates.has(key) || !byKey.has(key)) {
			decisionNotices.push({ decisionId: normalized || rawRef, status: "missing" });
			continue;
		}
		const found = byKey.get(key);
		if (!found) continue;
		resolvedDecisions.push(toLinkedDecisionSummary(found));

		if (found.archived) {
			decisionNotices.push({ decisionId: found.id, title: found.title, status: "archived" });
			continue;
		}
		const lowerStatus = found.status.trim().toLowerCase();
		if (lowerStatus === "superseded" || found.supersededBy) {
			const lineage = buildDecisionLineage(found, allDecisions);
			decisionNotices.push({
				decisionId: found.id,
				title: found.title,
				status: "superseded",
				...(found.supersededBy && { supersededBy: found.supersededBy }),
				...(lineage.activeSuccessor && {
					activeSuccessorId: lineage.activeSuccessor.id,
					activeSuccessorTitle: lineage.activeSuccessor.title,
				}),
			});
			continue;
		}
		if (lowerStatus === "rejected") {
			decisionNotices.push({ decisionId: found.id, title: found.title, status: "rejected" });
		}
	}

	return { resolvedDecisions, decisionNotices };
}
