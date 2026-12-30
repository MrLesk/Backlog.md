import { dirname, resolve } from "node:path";
import { ASSET_MIME_TYPES } from "../core/assets.ts";
import {
	CONTENT_RECORD_WORDS,
	type Core,
	DecisionNotFoundError,
	DocumentNotFoundError,
	type EditorFile,
	RecordRefusedError,
} from "../core/backlog.ts";
import { isTaskLockError } from "../file-system/operations.ts";
import { AmbiguousDecisionSectionError } from "../markdown/structured-sections.ts";
import type {
	ContentRecordKind,
	DecisionCreateInput,
	DecisionSupersedeTarget,
	DocumentAdoptInput,
	DocumentSelectorKind,
} from "../types/index.ts";
import { isDocumentFileSelector } from "../utils/document-id.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { isWithin } from "../utils/path-within.ts";
import { RecordChangedError } from "../utils/revision.ts";
import { openInEditor, readMovedState, recordChangedResponse } from "./record-responses.ts";

const SERVED_ASSET_MIMES: Record<string, string> = {
	...ASSET_MIME_TYPES,
	txt: "text/plain",
	css: "text/css",
	js: "application/javascript",
};

export async function serveBacklogAsset(core: Core, basePath: string, req: Request): Promise<Response> {
	try {
		const url = new URL(req.url);
		const pathname = decodeURIComponent(url.pathname || "");
		const prefix = `${basePath}/assets/`;
		if (!pathname.startsWith(prefix)) return new Response("Not Found", { status: 404 });

		const relPath = pathname.slice(prefix.length);
		if (!relPath || relPath.includes("..")) return new Response("Not Found", { status: 404 });

		const backlogRoot = dirname(core.filesystem.docsDir);
		const assetsRoot = resolve(backlogRoot, "assets");
		const filePath = resolve(assetsRoot, ...relPath.split("/"));
		if (!isWithin(assetsRoot, filePath)) return new Response("Not Found", { status: 404 });

		const file = Bun.file(filePath);
		if (!(await file.exists())) return new Response("Not Found", { status: 404 });

		const ext = (filePath.match(/\.([^./\\]+)$/) || [])[1]?.toLowerCase() || "";
		const mime = SERVED_ASSET_MIMES[ext] ?? "application/octet-stream";
		const headers = new Headers({ "Content-Type": mime });
		if (ext === "svg") {
			headers.set("Content-Security-Policy", "sandbox");
			headers.set("X-Content-Type-Options", "nosniff");
		}
		return new Response(file, { headers });
	} catch (error) {
		console.error("Error serving asset:", error);
		return new Response("Internal Server Error", { status: 500 });
	}
}

async function readAssetPayload(req: Request): Promise<{ filename: string; bytes: Uint8Array; mimeType?: string }> {
	const contentType = req.headers.get("content-type") ?? "";
	if (contentType.toLowerCase().includes("multipart/form-data")) {
		const form = await req.formData();
		const entry = form.get("file");
		if (!(entry instanceof Blob)) {
			throw new RecordRefusedError('Multipart asset upload requires a "file" field.');
		}
		const rawName =
			(typeof form.get("filename") === "string" && String(form.get("filename")).trim()) ||
			("name" in entry && typeof entry.name === "string" ? entry.name : "");
		return {
			filename: rawName,
			bytes: new Uint8Array(await entry.arrayBuffer()),
			mimeType: entry.type || undefined,
		};
	}

	const headerFilename = req.headers.get("x-asset-filename") ?? new URL(req.url).searchParams.get("filename") ?? "";
	let decodedFilename = headerFilename;
	try {
		decodedFilename = decodeURIComponent(headerFilename);
	} catch {
		// Keep raw filename when header is not percent-encoded.
	}
	return {
		filename: decodedFilename,
		bytes: new Uint8Array(await req.arrayBuffer()),
		mimeType: contentType || undefined,
	};
}

function runContentRecordLifecycle(
	core: Core,
	kind: ContentRecordKind,
	operation: "archive" | "restore" | "delete",
	id: string,
) {
	if (operation === "archive") return core.archiveContentRecord(kind, id);
	if (operation === "restore") return core.restoreContentRecord(kind, id);
	return core.deleteContentRecord(kind, id);
}

/**
 * Answers a read that failed, so that the page can show the reason. An ID that matches several files answers 409,
 * and the pages recognize that case only by this status. A 404 would tell the page that the record is gone, and an
 * empty list would tell it that there are no records.
 */
function failedReadResponse(error: unknown, logMessage: string): Response {
	if (isAmbiguousIdError(error)) return Response.json({ error: error.message }, { status: 409 });
	console.error(`${logMessage}:`, error);
	return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
}

/** Bind document, decision, and asset operations to the scope that owns the requested URL. */
export class BrowserRecords {
	constructor(
		private readonly getCore: () => Core | Promise<Core>,
		private readonly onMutate?: () => void,
		private readonly basePath = "",
	) {}

	private async handleOpenInEditor(target: EditorFile) {
		return openInEditor(await this.getCore(), target);
	}

	private async handleContentRecordLifecycle(
		kind: ContentRecordKind,
		operation: "archive" | "restore" | "delete",
		id: string,
	): Promise<Response> {
		const stateKeys = {
			archive: "archiveState",
			restore: "restoreState",
			delete: "deleteState",
		} as const;
		try {
			const core = await this.getCore();
			const result = await runContentRecordLifecycle(core, kind, operation, id);
			if (!result) {
				return Response.json({ error: CONTENT_RECORD_WORDS[kind].notFound(id) }, { status: 404 });
			}
			this.onMutate?.();
			// Only a delete changes other records. It reports them as task and draft delete do.
			if ("cleanedRecordIds" in result) {
				return Response.json({
					success: true,
					cleanedRecordIds: result.cleanedRecordIds,
					notCleaned: result.notCleaned,
				});
			}
			return Response.json({ success: true });
		} catch (error) {
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const stateKey = stateKeys[operation];
			const movedState = readMovedState(error, stateKey);
			if (movedState) {
				this.onMutate?.();
				console.error(`Error running ${operation} on ${kind} after it moved:`, error);
				return Response.json({ error: (error as Error).message, [stateKey]: movedState }, { status: 500 });
			}
			throw error;
		}
	}

	// Documentation handlers
	private async handleDocumentFile(
		req: Request,
		action: "read" | "update" | "toggle-checkbox" | "open-in-editor" | "adopt",
	): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		if (!isDocumentFileSelector(path)) {
			return Response.json({ error: "Provide an exact Markdown path relative to the Docs folder." }, { status: 400 });
		}
		switch (action) {
			case "read":
				return this.handleGetDoc(path, "file");
			case "update":
				return this.handleUpdateDoc(req, path, "file");
			case "toggle-checkbox":
				return this.handleToggleDocCheckbox(req, path, "file");
			case "open-in-editor":
				return this.handleOpenInEditor({ kind: "document", id: path, selectorKind: "file" });
			case "adopt":
				return this.handleAdoptDocumentFile(req, path);
		}
	}

	private async handleAdoptDocumentFile(req: Request, path: string): Promise<Response> {
		try {
			const core = await this.getCore();
			const rawText = await req.text();
			const body = (rawText.trim() ? JSON.parse(rawText) : {}) as DocumentAdoptInput;
			const document = await core.adoptDocument(path, body);
			this.onMutate?.();
			return Response.json({ success: true, ...document });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof DocumentNotFoundError) {
				return Response.json({ error: error.message }, { status: 404 });
			}
			console.error("Error adopting document file:", error);
			return Response.json({ error: "Failed to adopt document" }, { status: 500 });
		}
	}

	private async handleListDocs(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const archived = new URL(req.url).searchParams.get("archived") === "true";
			const docs = archived ? await core.listArchivedDocuments() : await core.listDocuments();
			const docFiles = docs.map((doc) => ({
				...(doc.kind === "file" && { kind: doc.kind }),
				...(doc.archived && { archived: true }),
				...(doc.kind !== "file" && doc.sourceProject && { sourceProject: doc.sourceProject }),
				...(doc.kind !== "file" && doc.sourceDocumentId && { sourceDocumentId: doc.sourceDocumentId }),
				name: doc.path?.split(/[\\/]+/).pop() ?? `${doc.title}.md`,
				id: doc.id,
				title: doc.title,
				path: doc.path,
				createdDate: doc.createdDate,
				updatedDate: doc.updatedDate,
				lastModified: doc.updatedDate || doc.createdDate,
				labels: doc.labels || [],
			}));
			return Response.json(docFiles);
		} catch (error) {
			return failedReadResponse(error, "Error listing documents");
		}
	}

	private async handleGetDoc(docId: string, selectorKind: DocumentSelectorKind = "managed"): Promise<Response> {
		try {
			const core = await this.getCore();
			const detail = await core.getDocumentDetail(docId, selectorKind);
			if (!detail) {
				return Response.json({ error: "Document not found" }, { status: 404 });
			}
			return Response.json({
				...detail.document,
				capabilities: detail.capabilities,
				referencedBy: detail.referencedBy,
			});
		} catch (error) {
			return failedReadResponse(error, "Error loading document");
		}
	}

	private async handleCreateDoc(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const body = await req.json();
			const filename = typeof body?.filename === "string" ? body.filename : undefined;
			const title = typeof body?.title === "string" ? body.title : filename?.replace(/\.md$/i, "");
			const document = await core.createDocumentFromInput({
				title: title ?? "",
				content: body?.content === undefined ? "" : body.content,
				path: body?.path,
				labels: body?.labels,
			});
			this.onMutate?.();
			return Response.json({ success: true, ...document }, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			console.error("Error creating document:", error);
			return Response.json({ error: "Failed to create document" }, { status: 500 });
		}
	}

	private async handleUpdateDoc(
		req: Request,
		docId: string,
		selectorKind: DocumentSelectorKind = "managed",
	): Promise<Response> {
		try {
			const core = await this.getCore();
			const body = await req.json();
			if (!body || typeof body !== "object" || Array.isArray(body)) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			const hasChanges =
				body.clearContent === true ||
				["content", "title", "path", "labels", "addLabels", "removeLabels"].some((key) => body[key] !== undefined);
			if (!hasChanges) {
				return Response.json({ error: "Provide at least one document field to update." }, { status: 400 });
			}
			const document = await core.updateDocumentFromInput({
				id: docId,
				selectorKind,
				expectedRevision: body.expectedRevision,
				content: body.content,
				clearContent: body.clearContent,
				title: body.title,
				path: body.path,
				labels: body.labels,
				addLabels: body.addLabels,
				removeLabels: body.removeLabels,
			});
			this.onMutate?.();
			return Response.json({ success: true, ...document });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof DocumentNotFoundError) {
				return Response.json({ error: error.message }, { status: 404 });
			}
			console.error("Error updating document:", error);
			return Response.json({ error: "Failed to update document" }, { status: 500 });
		}
	}

	private async handleToggleDocCheckbox(
		req: Request,
		docId: string,
		selectorKind: DocumentSelectorKind = "managed",
	): Promise<Response> {
		try {
			const core = await this.getCore();
			const body = await req.json();
			if (
				!body ||
				typeof body !== "object" ||
				Array.isArray(body) ||
				!Number.isInteger(body.index) ||
				body.index < 0 ||
				typeof body.checked !== "boolean" ||
				(body.expectedRevision !== undefined && typeof body.expectedRevision !== "string")
			) {
				return Response.json({ error: "Provide a valid checkbox index and checked state." }, { status: 400 });
			}
			const document = await core.toggleDocumentMarkdownCheckbox(docId, {
				index: body.index,
				checked: body.checked,
				expectedRevision: body.expectedRevision,
				selectorKind,
			});
			this.onMutate?.();
			return Response.json({ success: true, ...document });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof DocumentNotFoundError) {
				return Response.json({ error: error.message }, { status: 404 });
			}
			console.error("Error toggling document checkbox:", error);
			return Response.json({ error: "Failed to update checkbox" }, { status: 500 });
		}
	}

	// Decision handlers
	private async handleListDecisions(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const archived = new URL(req.url).searchParams.get("archived") === "true";
			const decisions = archived ? await core.listArchivedDecisions() : await core.listDecisions();
			const decisionFiles = decisions.map((decision) => ({
				...(decision.archived && { archived: true }),
				...(decision.sourceProject && { sourceProject: decision.sourceProject }),
				...(decision.sourceDecisionId && { sourceDecisionId: decision.sourceDecisionId }),
				...(decision.sourceQuestion && { sourceQuestion: decision.sourceQuestion }),
				id: decision.id,
				title: decision.title,
				status: decision.status,
				date: decision.date,
				updatedDate: decision.updatedDate,
				supersededBy: decision.supersededBy,
				context: decision.context,
				decision: decision.decision,
				consequences: decision.consequences,
				alternatives: decision.alternatives,
			}));
			return Response.json(decisionFiles);
		} catch (error) {
			return failedReadResponse(error, "Error listing decisions");
		}
	}

	private async handleGetDecision(decisionId: string): Promise<Response> {
		try {
			const core = await this.getCore();
			const detail = await core.getDecisionDetail(decisionId);
			if (!detail) {
				return Response.json({ error: "Decision not found" }, { status: 404 });
			}
			return Response.json({
				...detail.decision,
				capabilities: detail.capabilities,
				lineage: detail.lineage,
				referencedBy: detail.referencedBy,
			});
		} catch (error) {
			return failedReadResponse(error, "Error loading decision");
		}
	}

	private async handleCreateDecision(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const decision = await core.createDecisionFromInput(await req.json());
			this.onMutate?.();
			return Response.json(decision, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid JSON decision create" }, { status: 400 });
			}
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			console.error("Error creating decision:", error);
			return Response.json({ error: "Failed to create decision" }, { status: 500 });
		}
	}

	private async handleUpdateDecision(req: Request, decisionId: string): Promise<Response> {
		try {
			const core = await this.getCore();
			const input = await req.json();
			await core.updateDecisionFromInput(decisionId, input);
			this.onMutate?.();
			return Response.json({ success: true });
		} catch (error) {
			return this.decisionMutationError(error, "Failed to update decision");
		}
	}

	private async handleTransitionDecision(decisionId: string, action: "accept" | "reject"): Promise<Response> {
		try {
			const core = await this.getCore();
			const decision =
				action === "accept" ? await core.acceptDecision(decisionId) : await core.rejectDecision(decisionId);
			this.onMutate?.();
			return Response.json(decision);
		} catch (error) {
			return this.decisionMutationError(error, `Failed to ${action} decision`);
		}
	}

	private async handleSupersedeDecision(req: Request, decisionId: string): Promise<Response> {
		try {
			const core = await this.getCore();
			const body = await req.json();
			if (!body || typeof body !== "object" || Array.isArray(body)) {
				return Response.json({ error: "Invalid supersede payload" }, { status: 400 });
			}
			const target: DecisionSupersedeTarget =
				typeof body.existingId === "string" ? { existingId: body.existingId } : (body as DecisionCreateInput);
			const result = await core.supersedeDecision(decisionId, target);
			this.onMutate?.();
			return Response.json(result);
		} catch (error) {
			return this.decisionMutationError(error, "Failed to supersede decision");
		}
	}

	private decisionMutationError(error: unknown, fallbackMessage: string): Response {
		if (error instanceof SyntaxError) {
			return Response.json({ error: "Invalid JSON decision update" }, { status: 400 });
		}
		if (error instanceof RecordChangedError) return recordChangedResponse(error);
		if (isAmbiguousIdError(error) || isTaskLockError(error) || error instanceof AmbiguousDecisionSectionError) {
			return Response.json({ error: error.message }, { status: 409 });
		}
		if (error instanceof RecordRefusedError) {
			const notFound = error.message.includes("not found");
			const status = notFound ? 404 : 400;
			const message = notFound ? "Decision not found" : error.message;
			return Response.json({ error: message }, { status });
		}
		// Match the class, not the words: Git's own messages can say "not found", for example when a fetch fails.
		if (error instanceof DecisionNotFoundError) {
			return Response.json({ error: "Decision not found" }, { status: 404 });
		}
		console.error(`${fallbackMessage}:`, error);
		return Response.json({ error: fallbackMessage }, { status: 500 });
	}

	private async handleUploadAsset(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const payload = await readAssetPayload(req);
			const saved = await core.saveAsset(payload);
			this.onMutate?.();
			return Response.json(saved, { status: 201 });
		} catch (error) {
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			console.error("Error saving asset:", error);
			return Response.json({ error: "Failed to save asset" }, { status: 500 });
		}
	}

	routes() {
		return {
			"/api/assets": {
				POST: async (req: Request) => await this.handleUploadAsset(req),
			},
			"/assets/*": {
				GET: async (req: Request) => serveBacklogAsset(await this.getCore(), this.basePath, req),
			},
			"/api/decision-statuses": {
				GET: async () => {
					const core = await this.getCore();
					return Response.json(await core.getDecisionStatuses());
				},
			},
			"/api/docs": {
				GET: async (req: Request) => await this.handleListDocs(req),
				POST: async (req: Request) => await this.handleCreateDoc(req),
			},
			"/api/doc/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
			},
			"/api/document-files": {
				GET: (req: Request) => this.handleDocumentFile(req, "read"),
				PUT: (req: Request) => this.handleDocumentFile(req, "update"),
			},
			"/api/document-files/adopt": {
				POST: (req: Request) => this.handleDocumentFile(req, "adopt"),
			},
			"/api/document-files/toggle-checkbox": {
				POST: (req: Request) => this.handleDocumentFile(req, "toggle-checkbox"),
			},
			"/api/document-files/open-in-editor": {
				POST: (req: Request) => this.handleDocumentFile(req, "open-in-editor"),
			},
			"/api/docs/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateDoc(req, req.params.id),
				DELETE: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("document", "delete", req.params.id),
			},
			"/api/docs/:id/toggle-checkbox": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleToggleDocCheckbox(req, req.params.id),
			},
			"/api/docs/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("document", "archive", req.params.id),
			},
			"/api/docs/:id/restore": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("document", "restore", req.params.id),
			},
			"/api/docs/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("document", "delete", req.params.id),
			},
			"/api/docs/:id/open-in-editor": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleOpenInEditor({ kind: "document", id: req.params.id, selectorKind: "managed" }),
			},
			"/api/decisions": {
				GET: async (req: Request) => await this.handleListDecisions(req),
				POST: async (req: Request) => await this.handleCreateDecision(req),
			},
			"/api/decision/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
			},
			"/api/decisions/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateDecision(req, req.params.id),
				DELETE: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("decision", "delete", req.params.id),
			},
			"/api/decisions/:id/accept": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleTransitionDecision(req.params.id, "accept"),
			},
			"/api/decisions/:id/reject": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleTransitionDecision(req.params.id, "reject"),
			},
			"/api/decisions/:id/supersede": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleSupersedeDecision(req, req.params.id),
			},
			"/api/decisions/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("decision", "archive", req.params.id),
			},
			"/api/decisions/:id/restore": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("decision", "restore", req.params.id),
			},
			"/api/decisions/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleContentRecordLifecycle("decision", "delete", req.params.id),
			},
			"/api/decisions/:id/open-in-editor": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleOpenInEditor({ kind: "decision", id: req.params.id }),
			},
		};
	}
}
