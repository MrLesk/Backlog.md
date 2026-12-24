import type { Document, DocumentSelectorKind } from "../types/index.ts";
import { AmbiguousIdError, entityIdKey, entityIdsEqual, findUniqueEntityById, normalizeEntityId } from "./entity-id.ts";

const DOCUMENT_PREFIX = "doc";

type DocumentIdentity = { id: string };

/**
 * Whether a file or folder inside a record folder, such as docs or decisions, is hidden. Hidden names
 * are skipped, because they belong to another tool or are a backup, such as `.trash/` or `._Guide.md`.
 */
export function isHiddenName(name: string): boolean {
	return name.startsWith(".");
}

/**
 * Whether a path inside the docs or decisions folder can be a record. Plain Markdown files use the
 * exact path printed by the document list. Pass the path relative to the docs or decisions folder:
 * the project folder itself may be called `.backlog`, and that must not hide its records.
 */
export function isDocumentFileSelector(selector: string): boolean {
	return (
		/\.md$/i.test(selector) &&
		!selector.includes("\0") &&
		selector.split("/").every((part) => part !== "" && !isHiddenName(part))
	);
}

/** The bare ID or docs-relative path, as shown in a document list. */
export function documentKey(document: Document): string {
	return document.kind === "file" ? document.path : document.id;
}

/** A leading ./ explicitly asks for a file even when a managed ID has the same spelling. */
export function documentFileSelector(path: string): string {
	return `./${path}`;
}

export function documentSelector(document: Document): string {
	return document.kind === "file" ? documentFileSelector(document.path) : document.id;
}

/** Distinct keys for a managed ID and an ordinary path that happen to be identical. */
export function documentStoreKey(document: { kind?: "managed"; id: string } | { kind: "file"; path: string }): string {
	return document.kind === "file" ? `file:${document.path}` : `managed:${document.id}`;
}

export function findDocumentBySelector(
	docs: readonly Document[],
	selector: string,
	describe: (doc: Document) => string,
	kind?: DocumentSelectorKind,
): Document | null {
	if (kind === "managed") return findDocumentById(docs, selector, describe);
	const qualifiedFile = !kind && selector.startsWith("./");
	if (!kind && !qualifiedFile) {
		const managed = findDocumentById(docs, selector, describe);
		if (managed) return managed;
	}
	const path = qualifiedFile ? selector.slice(2) : selector;
	if (!isDocumentFileSelector(path)) return null;
	const matches = docs.filter((doc) => !doc.archived && doc.path === path);
	if (matches.length > 1)
		throw new AmbiguousIdError(
			"Document",
			selector,
			matches.map(describe),
			"Use the document ID or select the owning checkout.",
		);
	const found = matches[0];
	if (!found) return null;
	// A path remains a valid link after adoption, with the same ambiguity
	// checks as a lookup by ID.
	return found.kind === "file" ? found : findDocumentById(docs, found.id, describe);
}

export function normalizeDocumentId(id: string): string {
	return normalizeEntityId(DOCUMENT_PREFIX, id);
}

/** Canonical lookup key, or null when the document has no addressable ID. */
export function documentIdKey(id: string): string | null {
	return entityIdKey(DOCUMENT_PREFIX, id);
}

export function documentIdsEqual(left: string, right: string): boolean {
	return entityIdsEqual(DOCUMENT_PREFIX, left, right);
}

/** What a command answers when no document claims the ID it was given. */
export function documentNotFoundMessage(id: string): string {
	return `Document not found: ${id}`;
}

/**
 * Resolves one document by ID among `documents`. When several of them claim the ID the lookup
 * throws instead of picking one, and `describeFile` names each claimant in the message.
 */
export function findDocumentById<T extends DocumentIdentity>(
	documents: readonly T[],
	id: string,
	describeFile: (document: T) => string,
): T | null {
	return findUniqueEntityById("Document", DOCUMENT_PREFIX, id, documents, describeFile);
}
