import { decisionIdKey } from "./decision-id.ts";
import { documentIdKey } from "./document-id.ts";

/** Local references stay short. Only a link across projects needs a workspace key (. is the root). */
export function splitProjectReference(value: string) {
	const match = /^(\.|[a-z0-9][a-z0-9_-]*)::(.+)$/i.exec(value);
	return { project: match?.[1]?.toLowerCase(), id: match?.[2] ?? value };
}

export function projectReference(project: string | undefined, id: string): string {
	return project ? `${project}::${id}` : id;
}

/**
 * The project that the name in a link means, such as `web` in `web::doc-1`: the first one with this ID in the workspace
 * list, also when it cannot be read. `projects` is the whole list in its order. The workspace itself, `.`, is not in it.
 *
 * While ./web is missing, a later project such as ./shop/web gets the ID `web` too. A link still means ./web, because
 * the workspace refuses the later project when ./web is back. Every project numbers its records from 1, so in the later
 * project `doc-1` is another document.
 */
export function findProjectByLinkName<T extends { id: string }>(projects: readonly T[], name: string): T | undefined {
	return projects.find((project) => project.id === name);
}

/** A generic reference can also be a file, URL or architecture ID. Only a complete record ID counts here. */
export function parseRecordReference(input: string) {
	const match = /^#?((?:(?:\.|[a-z0-9][a-z0-9_-]*)::)?(doc|decision)-\d+)(#.*)?$/i.exec(input.trim());
	if (!match?.[1] || !match[2]) return;
	return { reference: match[1], kind: match[2].toLowerCase(), fragment: match[3] ?? "" };
}

function referenceKey(reference: string, keyOf: (id: string) => string | null): string | null {
	const [selector] = reference.trim().replace(/^#/, "").split("#", 1);
	const { project, id } = splitProjectReference(selector ?? "");
	const key = keyOf(id);
	return key && projectReference(project, key);
}

export function decisionReferenceKey(reference: string): string | null {
	return referenceKey(reference, decisionIdKey);
}

export function documentReferenceKey(reference: string): string | null {
	return referenceKey(reference, documentIdKey);
}

/** The key of a document or decision ID, or null for any other text, such as a file. The ID itself says its kind. */
export function recordReferenceKey(input: string): string | null {
	const record = parseRecordReference(input);
	if (!record) return null;
	return record.kind === "decision" ? decisionReferenceKey(record.reference) : documentReferenceKey(record.reference);
}
