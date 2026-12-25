import { isHiddenName } from "./document-id.ts";

const WINDOWS_ABSOLUTE_PATH = /^[a-zA-Z]:[\\/]/;

function hasAbsolutePrefix(value: string): boolean {
	return value.startsWith("/") || value.startsWith("\\") || WINDOWS_ABSOLUTE_PATH.test(value);
}

export function normalizeDocumentSubPath(path?: string | null): string {
	const trimmed = path?.trim();
	if (!trimmed || trimmed === ".") {
		return "";
	}

	if (hasAbsolutePrefix(trimmed)) {
		throw new Error("Document path must be relative to the docs directory.");
	}

	const segments = trimmed
		.split(/[\\/]+/)
		.map((segment) => segment.trim())
		.filter((segment) => segment.length > 0 && segment !== ".");
	if (segments.some((segment) => segment === "..")) {
		throw new Error("Document path cannot include traversal segments.");
	}
	const hidden = segments.find((segment) => isHiddenName(segment));
	if (hidden) {
		throw new Error(`Document path cannot include the hidden folder ${hidden}. Backlog.md skips hidden folders.`);
	}

	return segments.join("/");
}

/** Path discovered on disk. Whitespace is part of a filename. */
export function normalizeDocumentRelativePath(path: string): string {
	if (!path || hasAbsolutePrefix(path) || path.includes("\0"))
		throw new Error("Document path must be relative to the docs directory.");
	const segments = path.split(/[\\/]/);
	if (segments.some((segment) => !segment || segment === "." || segment === ".."))
		throw new Error("Document path cannot include traversal segments.");
	return segments.join("/");
}

export function getDocumentSubPathFromRelativePath(path?: string): string {
	if (!path) return "";
	const normalized = normalizeDocumentRelativePath(path);
	return normalized.split("/").slice(0, -1).join("/");
}
