import type { Core, EditorFile } from "../core/backlog.ts";
import { type MutationProgressState, type MutationStateKey, readMutationState } from "../core/mutation-state.ts";
import { ProjectFileError } from "../file-system/operations.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import type { RecordChangedError } from "../utils/revision.ts";

export function projectFileErrorResponse(error: ProjectFileError, path?: string): Response {
	const status = { invalid: 400, outside: 403, missing: 404, unsupported: 422 }[error.reason];
	return Response.json({ error: error.message, path }, { status });
}

/** The page then offers to load the newer version of the task, draft, document or decision. */
export function recordChangedResponse(error: RecordChangedError): Response {
	return Response.json({ error: error.message, code: "RECORD_CHANGED" }, { status: 409 });
}

/**
 * Read the marker core attaches when a mutation failed after the record had already moved. The
 * response carries it so a client refreshes and reports what happened instead of retrying a move
 * that already took place.
 */
export function readMovedState(error: unknown, key: MutationStateKey): MutationProgressState | undefined {
	return readMutationState(error, key);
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
