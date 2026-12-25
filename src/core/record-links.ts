import { fromMarkdown } from "mdast-util-from-markdown";
import type {
	Decision,
	Document,
	LinkedDecisionSummary,
	LinkedDocumentSummary,
	Task,
	TaskDecisionNotice,
} from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import {
	decisionReferenceKey,
	documentReferenceKey,
	recordReferenceKey,
	splitProjectReference,
} from "../utils/record-reference.ts";
import { documentationEntryNamesFile } from "../utils/task-links.ts";
import type { Core } from "./backlog.ts";
import { buildDecisionLineage } from "./record-lifecycle.ts";

// Consume bare URLs first so a query or a fragment cannot be mistaken for a record mention.
// Use original source ranges, including CRLFs, to leave the surrounding Markdown untouched.
const RECORD_ID_TOKEN =
	/(?:[a-z][\w+.-]*:\/\/|www\.)[^\s<>]+|(^|[^\p{L}\p{N}\p{M}_\-/\\.@])#?((?:(?:\.|[a-z0-9][a-z0-9_-]*)::)?(?:doc|decision)-\d+)(?![\p{L}\p{N}\p{M}_/\\@-]|\.[A-Za-z0-9])/giu;

/** Only visible prose represents an automatic link. Code and explicit Markdown links have their own meaning. */
export function visitRecordMentions(markdown: string, visit: (id: string, offset: number) => void): void {
	if (!/(?:doc|decision)-\d/i.test(markdown)) return;
	const tree = fromMarkdown(markdown);
	type MarkdownNode = typeof tree | (typeof tree.children)[number];
	function walk(node: MarkdownNode) {
		if (node.type === "link" || node.type === "linkReference" || node.type === "definition") return;
		if (node.type === "text" && node.position) {
			const { start, end } = node.position;
			if (start.offset === undefined || end.offset === undefined) return;
			const text = markdown.slice(start.offset, end.offset);
			for (const match of text.matchAll(RECORD_ID_TOKEN)) {
				const token = match[2];
				if (!token || text.slice(match.index - 1, match.index + 1) === "::") continue;
				visit(token, start.offset + match.index + match[0].length - token.length);
			}
			return;
		}
		if ("children" in node) for (const child of node.children) walk(child);
	}
	walk(tree);
}

/**
 * Whether the text mentions the document or decision with this key. A key is an ID in lower case without leading zeros,
 * such as `doc-12`. For a record of another project it starts with that project, such as `api::decision-3`.
 */
export function mentionsRecord(markdown: string, key: string): boolean {
	const { project, id } = splitProjectReference(key);
	if (project && !markdown.includes("::")) return false;
	// Parsing Markdown is slow, and most texts do not contain the ID. So look for it in the plain text first.
	// RECORD_ID_TOKEN is too strict for this search: it does not find the ID in `_doc-12_`.
	const idsInText = markdown.match(/(?:doc|decision)-\d+/gi) ?? [];
	if (!idsInText.some((idInText) => recordReferenceKey(idInText) === id)) return false;

	let mentioned = false;
	visitRecordMentions(markdown, (token) => {
		if (recordReferenceKey(token) === key) mentioned = true;
	});
	return mentioned;
}

export function normalizeDecisionReferenceInput(raw: string): string {
	const trimmed = raw.trim().replace(/^#/, "");
	if (!trimmed) return "";
	if (/^\d+$/.test(trimmed)) return `decision-${BigInt(trimmed).toString()}`;
	return decisionReferenceKey(trimmed) ?? trimmed;
}

export function normalizeDecisionReferenceList(entries: readonly string[] | undefined): string[] {
	if (!entries) return [];
	const normalized = entries.map(normalizeDecisionReferenceInput).filter((item) => item.length > 0);
	return [...new Set(normalized)];
}

export function toLinkedDocSummary(doc: Document): LinkedDocumentSummary {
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
		const id = documentReferenceKey(reference);
		const matches = documents.filter(
			(doc) =>
				(id && documentReferenceKey(doc.id) === id) ||
				(!splitProjectReference(doc.id).project &&
					((doc.path && documentationEntryNamesFile(reference, doc.path)) ||
						documentationEntryNamesFile(reference, core.fs.contentRecordProjectPath("document", doc)))),
		);
		const doc = matches[0];
		if (doc && matches.length === 1) resolved.push(toLinkedDocSummary(doc));
	}
	return resolved;
}

export function toLinkedDecisionSummary(decision: Decision): LinkedDecisionSummary {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		...(decision.archived && { archived: true }),
	};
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
		const key = decisionReferenceKey(item.id);
		if (!key) continue;
		if (byKey.has(key)) duplicates.add(key);
		else byKey.set(key, item);
	}

	const resolvedDecisions: LinkedDecisionSummary[] = [];
	const decisionNotices: TaskDecisionNotice[] = [];

	for (const rawRef of refs) {
		const normalized = normalizeDecisionReferenceInput(rawRef);
		const key = decisionReferenceKey(normalized);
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
