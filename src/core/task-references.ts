import type { GromaReference } from "../types/groma.ts";
import { parseRecordReference } from "../utils/record-reference.ts";

/**
 * What one entry of a task's References names. The browser server and the browser take the kind from
 * `classifyTaskReference` and only display it. A new kind of reference is added to this union and to that function.
 */
export type TaskReference =
	| { value: string; kind: "url" | "record" | "path" | "text" }
	| { value: string; kind: "element"; element: GromaReference }
	| { value: string; kind: "flow" };

/**
 * What the checkout holds under the bare names a task references. `readTaskReferences` in groma-references.ts reads
 * it. This module reads nothing itself, so the browser can classify with it too.
 */
export interface SavedNames {
	elements: readonly GromaReference[];
	/** IDs of saved Groma flows. Groma keeps flows and elements in one ID space, so one name is never both. */
	flows: readonly string[];
	/** Files or folders at the project root without an extension, such as Makefile. */
	rootFiles: readonly string[];
}

const NOTHING_SAVED: SavedNames = { elements: [], flows: [], rootFiles: [] };

export function isUrlReference(value: string): boolean {
	return value.startsWith("http://") || value.startsWith("https://");
}

/**
 * A value without "/" or "." can be an element or flow ID, a record ID, a file or folder at the project root,
 * or text.
 */
export function isBareName(value: string): boolean {
	return !value.includes("/") && !value.includes(".");
}

/**
 * The kind of one reference. Without `saved`, as for a value the checkout has not been read for yet, a bare name
 * that is not a document or decision ID reads as text.
 *
 * A value with "/" or "." stays a path even when the file is missing: the file viewer says so and follows renames.
 */
export function classifyTaskReference(value: string, saved: SavedNames = NOTHING_SAVED): TaskReference {
	if (isUrlReference(value)) return { value, kind: "url" };
	const element = saved.elements.find((candidate) => candidate.id === value);
	if (element) return { value, kind: "element", element };
	if (saved.flows.includes(value)) return { value, kind: "flow" };
	if (parseRecordReference(value)) return { value, kind: "record" };
	if (!isBareName(value) || saved.rootFiles.includes(value)) return { value, kind: "path" };
	return { value, kind: "text" };
}
