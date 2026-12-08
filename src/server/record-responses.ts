import type { Core, EditorFile } from "../core/backlog.ts";
import { ProjectFileError } from "../file-system/operations.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";

export function projectFileErrorResponse(error: ProjectFileError, path?: string): Response {
	const status = { invalid: 400, outside: 403, missing: 404, unsupported: 422 }[error.reason];
	return Response.json({ error: error.message, path }, { status });
}

/**
 * Read the marker core attaches when a mutation failed after the record had already moved. The
 * response carries it so a client refreshes and reports what happened instead of retrying a move
 * that already took place.
 */
export function readMovedState(
	error: unknown,
	key: "archiveState" | "demotionState" | "restoreState" | "deleteState",
): "moved" | "partial" | undefined {
	const state = typeof error === "object" && error !== null ? (error as Record<string, unknown>)[key] : undefined;
	return state === "moved" || state === "partial" ? state : undefined;
}

export async function openInEditor(core: Core, target: EditorFile): Promise<Response> {
	try {
		await core.openFileInEditor(target);
		return Response.json({ success: true });
	} catch (error) {
		if (isAmbiguousIdError(error)) return Response.json({ error: error.message }, { status: 409 });
		if (error instanceof ProjectFileError) {
			return projectFileErrorResponse(error, error.path ?? (target.kind === "project" ? target.path : undefined));
		}
		if (target.kind !== "project") throw error;
		console.error("Error opening project file in the editor:", error);
		return Response.json(
			{ error: `${target.path} could not be opened in the editor.`, path: target.path },
			{ status: 500 },
		);
	}
}
