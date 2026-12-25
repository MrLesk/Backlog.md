import type { Decision, Document, Task } from "../../types/index.ts";
import { decisionIdKey } from "../../utils/decision-id.ts";
import { documentIdKey } from "../../utils/document-id.ts";
import { splitProjectReference } from "../../utils/record-reference.ts";
import { canonicalTaskId } from "../../utils/task-id.ts";
import { recordPageBase } from "../lib/workspace.ts";
import { createRecordUrlPath } from "./urlHelpers.ts";

/** Canonical task ID -> the task it identifies. */
export type TaskIdIndex = Map<string, Task>;
export type DocumentIdIndex = Map<string, Document>;
export type DecisionIdIndex = Map<string, Decision>;

export interface RecordLinkIndices {
	tasks: TaskIdIndex;
	docs: DocumentIdIndex;
	decisions: DecisionIdIndex;
	ambiguousDocKeys?: ReadonlySet<string>;
	ambiguousDecisionKeys?: ReadonlySet<string>;
}

/**
 * Index tasks by canonical ID. Canonical collisions (BACK-1 and BACK-01 both loaded) are
 * dropped rather than resolved to the last writer, matching how route resolution refuses
 * to guess between ambiguous IDs.
 */
export function buildTaskIdIndex(tasks: Task[]): TaskIdIndex {
	const index: TaskIdIndex = new Map();
	const seen = new Set<string>();
	for (const task of tasks) {
		const canonical = canonicalTaskId(task.id);
		if (seen.has(canonical)) {
			index.delete(canonical);
			continue;
		}
		seen.add(canonical);
		index.set(canonical, task);
	}
	return index;
}

/** Resolve a task reference through the same canonical identity the markdown links use. */
export function resolveTaskReference(index: TaskIdIndex, reference: string): Task | undefined {
	return index.get(canonicalTaskId(reference));
}

export function buildDocumentIdIndex(docs: readonly Document[]): {
	index: DocumentIdIndex;
	ambiguousKeys: Set<string>;
} {
	const index: DocumentIdIndex = new Map();
	const seen = new Set<string>();
	const ambiguousKeys = new Set<string>();
	for (const doc of docs) {
		if (doc.kind === "file") continue;
		const key = documentIdKey(doc.id);
		if (!key) continue;
		if (seen.has(key)) {
			index.delete(key);
			ambiguousKeys.add(key);
			continue;
		}
		seen.add(key);
		index.set(key, doc);
	}
	return { index, ambiguousKeys };
}

export function buildDecisionIdIndex(decisions: readonly Decision[]): {
	index: DecisionIdIndex;
	ambiguousKeys: Set<string>;
} {
	const index: DecisionIdIndex = new Map();
	const seen = new Set<string>();
	const ambiguousKeys = new Set<string>();
	for (const decision of decisions) {
		const key = decisionIdKey(decision.id);
		if (!key) continue;
		if (seen.has(key)) {
			index.delete(key);
			ambiguousKeys.add(key);
			continue;
		}
		seen.add(key);
		index.set(key, decision);
	}
	return { index, ambiguousKeys };
}

/** Minimal mdast shape: only the fields this transform reads or writes. */
type MarkdownNode = {
	type: string;
	value?: string;
	url?: string;
	/** Properties the link element gets; a task link carries the ID of its task, which MermaidMarkdown links to. */
	data?: { hProperties?: Record<string, string> };
	children?: MarkdownNode[];
};

/** Covers every ID shape `isValidTaskId` accepts, including legacy non-numeric bodies. */
const TASK_ID_CANDIDATE = /(?:(?:\.|[A-Za-z0-9][A-Za-z0-9_-]*)::)?[A-Za-z]+-[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*/g;
/** A candidate preceded by one of these is part of a longer identifier or path. */
const PRECEDING_REJECT = /[\p{L}\p{N}\p{M}_\-/\\.]$/u;
/** A candidate followed by an identifier character or a file extension is not an ID reference. */
const FOLLOWING_REJECT = /^[\p{L}\p{N}\p{M}_-]|^\.[\p{L}\p{N}\p{M}]/u;
/** Text inside these nodes already points somewhere; never rewrite it. */
const SKIPPED_NODES = new Set(["link", "linkReference", "definition"]);

function toRecordLinkIndices(input: TaskIdIndex | RecordLinkIndices): RecordLinkIndices {
	if (input instanceof Map) {
		return {
			tasks: input,
			docs: new Map(),
			decisions: new Map(),
		};
	}
	return input;
}

function resolveCandidateLink(
	candidate: string,
	indices: RecordLinkIndices,
): { url: string; hProperties: Record<string, string> } | null {
	const { project, id } = splitProjectReference(candidate);
	if (project) {
		if (!/^(?:doc|decision)-\d+$/i.test(id)) return null;
		const base = /^doc-/i.test(id) ? "/documentation" : "/decisions";
		const url = recordPageBase(project) + createRecordUrlPath(base, { id, title: "" });
		return { url, hProperties: { dataRecordProject: project } };
	}
	const task = resolveTaskReference(indices.tasks, candidate);
	if (task) {
		return {
			url: `/tasks/${task.id}`,
			hProperties: { dataTaskId: task.id },
		};
	}

	if (/^doc-\d+$/i.test(candidate)) {
		const key = documentIdKey(candidate);
		if (!key || indices.ambiguousDocKeys?.has(key)) return null;
		const doc = indices.docs.get(key);
		const url = createRecordUrlPath("/documentation", doc ?? { id: key, title: "" });
		return {
			url,
			hProperties: { dataRecordPath: url, dataRecordKind: "doc", dataRecordId: doc?.id ?? key },
		};
	}

	if (/^decision-\d+$/i.test(candidate)) {
		const key = decisionIdKey(candidate);
		if (!key || indices.ambiguousDecisionKeys?.has(key)) return null;
		const decision = indices.decisions.get(key);
		const url = createRecordUrlPath("/decisions", decision ?? { id: key, title: "" });
		return {
			url,
			hProperties: { dataRecordPath: url, dataRecordKind: "decision", dataRecordId: decision?.id ?? key },
		};
	}

	return null;
}

function splitRecordIds(value: string, indices: RecordLinkIndices): MarkdownNode[] | null {
	let parts: MarkdownNode[] | null = null;
	let cursor = 0;

	TASK_ID_CANDIDATE.lastIndex = 0;
	let match = TASK_ID_CANDIDATE.exec(value);
	while (match) {
		const candidate = match[0];
		const start = match.index;
		const end = start + candidate.length;
		// Slices, not single characters, so boundary tests see whole code points.
		const preceding = value.slice(Math.max(0, start - 2), start);
		const following = value.slice(end, end + 3);
		const target =
			preceding !== "::" && !PRECEDING_REJECT.test(preceding) && !FOLLOWING_REJECT.test(following)
				? resolveCandidateLink(candidate, indices)
				: null;

		if (target) {
			parts ??= [];
			const wikiLink = preceding === "[[" && following.startsWith("]]");
			const linkStart = wikiLink ? start - 2 : start;
			if (linkStart > cursor) {
				parts.push({ type: "text", value: value.slice(cursor, linkStart) });
			}
			parts.push({
				type: "link",
				url: target.url,
				data: { hProperties: target.hProperties },
				children: [{ type: "text", value: candidate }],
			});
			cursor = wikiLink ? end + 2 : end;
		}

		match = TASK_ID_CANDIDATE.exec(value);
	}

	if (!parts) return null;
	if (cursor < value.length) {
		parts.push({ type: "text", value: value.slice(cursor) });
	}
	return parts;
}

function linkRecordIds(node: MarkdownNode, indices: RecordLinkIndices): void {
	const children = node.children;
	if (!children) return;

	const rewritten: MarkdownNode[] = [];
	let changed = false;
	for (const child of children) {
		if (child.type === "text" && typeof child.value === "string") {
			const parts = splitRecordIds(child.value, indices);
			if (parts) {
				rewritten.push(...parts);
				changed = true;
				continue;
			}
		} else if (!SKIPPED_NODES.has(child.type)) {
			linkRecordIds(child, indices);
		}
		rewritten.push(child);
	}

	if (changed) {
		node.children = rewritten;
	}
}

/**
 * Remark plugin that turns known task IDs and doc-N / decision-N references in markdown text into links.
 * Code fences and inline code hold no text children in mdast, so they are excluded by construction.
 */
export function createTaskIdLinkPlugin(indexOrIndices: TaskIdIndex | RecordLinkIndices) {
	const indices = toRecordLinkIndices(indexOrIndices);
	return () => (tree: MarkdownNode) => {
		linkRecordIds(tree, indices);
	};
}
