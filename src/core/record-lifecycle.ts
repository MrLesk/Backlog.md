import type {
	Decision,
	DecisionCapabilities,
	DecisionLineage,
	Document,
	DocumentAdoptInput,
	DocumentCapabilities,
	DocumentCreateInput,
	DocumentUpdateInput,
	LinkedDecisionSummary,
} from "../types/index.ts";
import { decisionIdKey, decisionIdsEqual } from "../utils/decision-id.ts";
import { normalizeDocumentSubPath } from "../utils/document-path.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";

function findConfiguredStatus(statuses: readonly string[], targetLower: string): string | undefined {
	return statuses.find((item) => item.trim().toLowerCase() === targetLower);
}

export function resolveDecisionCapabilities(
	decision: Decision,
	statuses: readonly string[],
	readOnly = false,
): DecisionCapabilities {
	const acceptedStatus = findConfiguredStatus(statuses, "accepted");
	const rejectedStatus = findConfiguredStatus(statuses, "rejected");
	const supersededStatus = findConfiguredStatus(statuses, "superseded");

	if (readOnly || decision.recordSource) {
		return {
			canEdit: false,
			canAccept: false,
			canReject: false,
			canSupersede: false,
			canArchive: false,
			canRestore: false,
			canDelete: false,
			acceptedStatus,
			rejectedStatus,
			supersededStatus,
		};
	}

	if (decision.archived) {
		return {
			canEdit: false,
			canAccept: false,
			canReject: false,
			canSupersede: false,
			canArchive: false,
			canRestore: true,
			canDelete: true,
			acceptedStatus,
			rejectedStatus,
			supersededStatus,
		};
	}

	const currentLower = decision.status.trim().toLowerCase();
	const isSuperseded = currentLower === "superseded" || Boolean(decision.supersededBy);

	return {
		canEdit: true,
		canAccept: Boolean(acceptedStatus && currentLower !== "accepted" && !isSuperseded),
		canReject: Boolean(rejectedStatus && currentLower !== "rejected" && !isSuperseded),
		canSupersede: Boolean(supersededStatus && currentLower !== "rejected" && !isSuperseded),
		canArchive: true,
		canRestore: false,
		canDelete: false,
		acceptedStatus,
		rejectedStatus,
		supersededStatus,
	};
}

export function resolveDocumentCapabilities(document: Document, readOnly = false): DocumentCapabilities {
	if (readOnly || document.recordSource) {
		return {
			canEdit: false,
			canEditMetadata: false,
			canAdopt: false,
			canArchive: false,
			canRestore: false,
			canDelete: false,
		};
	}
	if (document.kind === "file") {
		return {
			canEdit: true,
			canEditMetadata: false,
			canAdopt: true,
			canArchive: false,
			canRestore: false,
			canDelete: false,
		};
	}
	if (document.archived) {
		return {
			canEdit: false,
			canEditMetadata: false,
			canAdopt: false,
			canArchive: false,
			canRestore: true,
			canDelete: true,
		};
	}
	return {
		canEdit: true,
		canEditMetadata: true,
		canAdopt: false,
		canArchive: true,
		canRestore: false,
		canDelete: false,
	};
}

export function assertNoDecisionSupersessionCycle(
	sourceId: string,
	replacementId: string,
	allDecisions: readonly Decision[],
): void {
	const sourceKey = decisionIdKey(sourceId);
	const replacementKey = decisionIdKey(replacementId);
	if (!sourceKey || !replacementKey) return;
	if (sourceKey === replacementKey) {
		throw new RecordRefusedError("A decision cannot supersede itself.");
	}

	const byKey = new Map<string, Decision | null>();
	for (const item of allDecisions) {
		const key = decisionIdKey(item.id);
		if (key) byKey.set(key, byKey.has(key) ? null : item);
	}
	const successor = (key: string) => {
		const decision = byKey.get(key);
		if (decision === null) throw new RecordRefusedError(`Cannot verify replacement links because ${key} is ambiguous.`);
		return decision?.supersededBy;
	};

	const chain = [sourceKey, replacementKey];
	const visited = new Set<string>([sourceKey, replacementKey]);
	let cursor = successor(replacementKey);

	while (cursor) {
		const nextKey = decisionIdKey(cursor);
		if (!nextKey) break;
		chain.push(nextKey);
		if (nextKey === sourceKey) {
			throw new RecordRefusedError(`Decision supersession cycle detected: ${chain.join(" -> ")}.`);
		}
		if (visited.has(nextKey)) break;
		visited.add(nextKey);
		cursor = successor(nextKey);
	}
}

function toDecisionSummary(decision: Decision): LinkedDecisionSummary {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		...(decision.archived && { archived: true }),
	};
}

export function buildDecisionLineage(decision: Decision, allDecisions: readonly Decision[]): DecisionLineage {
	const byKey = new Map<string, Decision>();
	for (const item of allDecisions) {
		const key = decisionIdKey(item.id);
		if (key && !byKey.has(key)) byKey.set(key, item);
	}

	const targetKey = decisionIdKey(decision.id);
	const supersedes = allDecisions
		.filter((item) => item.supersededBy && targetKey && decisionIdsEqual(item.supersededBy, targetKey))
		.map(toDecisionSummary);

	const directKey = decision.supersededBy ? decisionIdKey(decision.supersededBy) : null;
	const direct = directKey ? byKey.get(directKey) : undefined;
	const supersededBy = direct
		? toDecisionSummary(direct)
		: decision.supersededBy
			? { id: decision.supersededBy, title: decision.supersededBy, status: "unknown" }
			: undefined;

	let activeCandidate = direct;
	const seen = new Set<string>(targetKey ? [targetKey] : []);
	while (activeCandidate?.supersededBy) {
		const currentKey = decisionIdKey(activeCandidate.id);
		if (currentKey) {
			if (seen.has(currentKey)) break;
			seen.add(currentKey);
		}
		const nextKey = decisionIdKey(activeCandidate.supersededBy);
		const next = nextKey ? byKey.get(nextKey) : undefined;
		if (!next) break;
		activeCandidate = next;
	}

	return {
		supersedes,
		...(supersededBy && { supersededBy }),
		...(activeCandidate && { activeSuccessor: toDecisionSummary(activeCandidate) }),
	};
}

export function normalizeValidatedDocumentLabels(value: unknown, fieldName = "Document labels"): string[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.some((label) => typeof label !== "string")) {
		throw new RecordRefusedError(`${fieldName} must be an array of strings.`);
	}
	const seen = new Set<string>();
	const normalized: string[] = [];
	for (const raw of value) {
		const trimmed = raw.trim();
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		normalized.push(trimmed);
	}
	return normalized;
}

export function resolveNextDocumentLabels(
	existing: readonly string[] | undefined,
	changes: { labels?: string[]; addLabels?: string[]; removeLabels?: string[] },
): string[] | undefined {
	if (changes.labels !== undefined) {
		return changes.labels.length > 0 ? changes.labels : undefined;
	}
	if (changes.addLabels === undefined && changes.removeLabels === undefined) {
		return existing && existing.length > 0 ? [...existing] : undefined;
	}
	let current = [...(existing ?? [])];
	if (changes.addLabels && changes.addLabels.length > 0) {
		const lowerSet = new Set(current.map((label) => label.toLowerCase()));
		for (const label of changes.addLabels) {
			const key = label.toLowerCase();
			if (!lowerSet.has(key)) {
				current.push(label);
				lowerSet.add(key);
			}
		}
	}
	if (changes.removeLabels && changes.removeLabels.length > 0) {
		const removalSet = new Set(changes.removeLabels.map((label) => label.toLowerCase()));
		current = current.filter((label) => !removalSet.has(label.toLowerCase()));
	}
	return current.length > 0 ? current : undefined;
}

export function normalizeValidatedDocumentPath(value: unknown, allowNull = false): string | undefined {
	if (value === undefined) return undefined;
	if (allowNull && value === null) return "";
	if (typeof value !== "string") {
		throw new RecordRefusedError(
			allowNull ? "Document path must be a string or null." : "Document path must be a string.",
		);
	}
	try {
		return normalizeDocumentSubPath(value);
	} catch (error) {
		throw new RecordRefusedError((error as Error).message, { cause: error });
	}
}

export function normalizeValidatedDocumentCreateInput(input: DocumentCreateInput): {
	title: string;
	content: string;
	subPath: string;
	labels?: string[];
} {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new RecordRefusedError("Document create must be an object.");
	}
	const title = typeof input.title === "string" ? input.title.trim() : "";
	if (!title) {
		throw new RecordRefusedError("Title is required to create a document.");
	}
	if (input.content !== undefined && typeof input.content !== "string") {
		throw new RecordRefusedError("Document content must be a string.");
	}
	const subPath = normalizeValidatedDocumentPath(input.path, false) ?? "";
	const labels = normalizeValidatedDocumentLabels(input.labels);
	return {
		title,
		content: input.content ?? "",
		subPath,
		...(labels && labels.length > 0 && { labels }),
	};
}

function documentReplacement({ content, clearContent }: Pick<DocumentUpdateInput, "content" | "clearContent">) {
	if (clearContent !== undefined && typeof clearContent !== "boolean") {
		throw new RecordRefusedError("Document clearContent must be a boolean.");
	}
	if (clearContent) {
		if (content !== undefined) throw new RecordRefusedError("Cannot combine --content with --clear-content.");
		return "";
	}
	if (content === undefined) return undefined;
	if (typeof content !== "string") throw new RecordRefusedError("Document content must be a string.");
	if (!content.trim()) {
		throw new RecordRefusedError("Document content cannot be blank. Use --clear-content to erase the body.");
	}
	return content;
}

export function normalizeValidatedDocumentUpdateChanges(input: Omit<DocumentUpdateInput, "id" | "selectorKind">): {
	title?: string;
	content?: string;
	path?: string;
	labels?: string[];
	addLabels?: string[];
	removeLabels?: string[];
} {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new RecordRefusedError("Document update must be an object.");
	}
	let title: string | undefined;
	if (input.title !== undefined) {
		if (typeof input.title !== "string" || !input.title.trim()) {
			throw new RecordRefusedError("Document title cannot be empty.");
		}
		title = input.title.trim();
	}
	const content = documentReplacement(input);
	const path = normalizeValidatedDocumentPath(input.path, true);
	const labels = normalizeValidatedDocumentLabels(input.labels);
	const addLabels = normalizeValidatedDocumentLabels(input.addLabels, "Document addLabels");
	const removeLabels = normalizeValidatedDocumentLabels(input.removeLabels, "Document removeLabels");
	if (labels !== undefined && (addLabels !== undefined || removeLabels !== undefined)) {
		throw new RecordRefusedError("Cannot combine full label replacement with incremental label additions or removals.");
	}

	return {
		...(title !== undefined && { title }),
		...(content !== undefined && { content }),
		...(path !== undefined && { path }),
		...(labels !== undefined && { labels }),
		...(addLabels !== undefined && { addLabels }),
		...(removeLabels !== undefined && { removeLabels }),
	};
}

export function normalizeValidatedDocumentAdoptInput(input: DocumentAdoptInput = {}): {
	title?: string;
	labels?: string[];
} {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new RecordRefusedError("Document adopt options must be an object.");
	}
	let title: string | undefined;
	if (input.title !== undefined) {
		if (typeof input.title !== "string" || !input.title.trim()) {
			throw new RecordRefusedError("Document title cannot be empty.");
		}
		title = input.title.trim();
	}
	const labels = normalizeValidatedDocumentLabels(input.labels);
	return {
		...(title !== undefined && { title }),
		...(labels !== undefined && { labels }),
	};
}
