import {
	CONTENT_RECORD_WORDS,
	type Core,
	DocumentNotFoundError,
	type EditorFile,
	RecordRefusedError,
} from "../core/backlog.ts";
import { isTaskLockError } from "../file-system/operations.ts";
import { AmbiguousDecisionSectionError } from "../markdown/structured-sections.ts";
import {
	type ContentRecordKind,
	DOCUMENT_TYPE_VALUES,
	type Document,
	type DocumentSelectorKind,
} from "../types/index.ts";
import { isDocumentFileSelector } from "../utils/document-id.ts";
import { isAmbiguousIdError } from "../utils/entity-id.ts";
import { openInEditor, readMovedState } from "./record-responses.ts";

const DOCUMENT_TYPES = new Set<Document["type"]>(DOCUMENT_TYPE_VALUES);

class DocumentPayloadValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DocumentPayloadValidationError";
	}
}

function parseDocumentType(value: unknown): Document["type"] | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (typeof value !== "string") {
		throw new DocumentPayloadValidationError("Document type must be a string.");
	}
	if (!DOCUMENT_TYPES.has(value as Document["type"])) {
		throw new DocumentPayloadValidationError(`Document type must be one of: ${DOCUMENT_TYPE_VALUES.join(", ")}.`);
	}
	return value as Document["type"];
}

function parseDocumentTags(value: unknown): string[] | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (!Array.isArray(value)) {
		throw new DocumentPayloadValidationError("Document tags must be an array of strings.");
	}
	if (value.some((tag) => typeof tag !== "string")) {
		throw new DocumentPayloadValidationError("Document tags must be an array of strings.");
	}
	return Array.from(new Set(value.map((tag) => tag.trim()).filter((tag) => tag.length > 0)));
}

function parseCreateDocumentPath(value: unknown): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (typeof value !== "string") {
		throw new DocumentPayloadValidationError("Document path must be a string.");
	}
	return value;
}

function parseUpdateDocumentPath(value: unknown): string | null | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (value === null || typeof value === "string") {
		return value;
	}
	throw new DocumentPayloadValidationError("Document path must be a string or null.");
}

function isDocumentValidationError(error: Error): boolean {
	return (
		error instanceof DocumentPayloadValidationError ||
		error.message.startsWith("Document type ") ||
		error.message.startsWith("Document path ") ||
		error.message === "Title is required to create a document." ||
		error.message === "Document title cannot be empty."
	);
}

/** Bind only document and decision operations to the scope that owns the requested URL. */
export class BrowserRecords {
	constructor(
		private readonly getCore: () => Core | Promise<Core>,
		private readonly onArchive?: () => void,
	) {}

	private async handleOpenInEditor(target: EditorFile) {
		return openInEditor(await this.getCore(), target);
	}
	/**
	 * POST /api/docs/<id>/archive and POST /api/decisions/<id>/archive: the archive the CLI runs, for
	 * the Archive button of the document and decision pages. Core decides everything; this maps its
	 * answer to HTTP the way the task archive route does: 404 when no record claims the ID, 409 for an
	 * ambiguous ID, 400 with core's message for a refusal, and 500 with `archiveState` when the record
	 * moved and only the commit failed, so the page treats it as archived.
	 */
	private async handleArchiveContentRecord(kind: ContentRecordKind, id: string): Promise<Response> {
		try {
			const core = await this.getCore();
			if (!(await core.archiveContentRecord(kind, id))) {
				return Response.json({ error: CONTENT_RECORD_WORDS[kind].notFound(id) }, { status: 404 });
			}
			this.onArchive?.();
			return Response.json({ success: true });
		} catch (error) {
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const archiveState = readMovedState(error, "archiveState");
			if (archiveState) {
				this.onArchive?.();
				console.error(`Error archiving ${kind} after it moved:`, error);
				return Response.json({ error: (error as Error).message, archiveState }, { status: 500 });
			}
			throw error;
		}
	}

	// Documentation handlers
	private async handleDocumentFile(req: Request, action: "read" | "update" | "open-in-editor"): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		if (!isDocumentFileSelector(path)) {
			return Response.json({ error: "Provide an exact Markdown path relative to the Docs folder." }, { status: 400 });
		}
		switch (action) {
			case "read":
				return this.handleGetDoc(path, "file");
			case "update":
				return this.handleUpdateDoc(req, path, "file");
			case "open-in-editor":
				return this.handleOpenInEditor({ kind: "document", id: path, selectorKind: "file" });
		}
	}

	private async handleListDocs(): Promise<Response> {
		try {
			const core = await this.getCore();
			const docs = await core.listDocuments();
			const docFiles = docs.map((doc) => ({
				...(doc.kind === "file" && { kind: doc.kind }),
				name: doc.path?.split(/[\\/]+/).pop() ?? `${doc.title}.md`,
				id: doc.id,
				title: doc.title,
				type: doc.type,
				path: doc.path,
				createdDate: doc.createdDate,
				updatedDate: doc.updatedDate,
				lastModified: doc.updatedDate || doc.createdDate,
				tags: doc.tags || [],
			}));
			return Response.json(docFiles);
		} catch (error) {
			console.error("Error listing documents:", error);
			return Response.json([]);
		}
	}

	private async handleGetDoc(docId: string, selectorKind: DocumentSelectorKind = "managed"): Promise<Response> {
		try {
			const core = await this.getCore();
			const doc = await core.getDocument(docId, selectorKind);
			if (!doc) {
				return Response.json({ error: "Document not found" }, { status: 404 });
			}
			return Response.json(doc);
		} catch (error) {
			if (isAmbiguousIdError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			console.error("Error loading document:", error);
			return Response.json({ error: "Document not found" }, { status: 404 });
		}
	}

	private async handleCreateDoc(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const body = await req.json();
			const filename = typeof body?.filename === "string" ? body.filename : undefined;
			const title = typeof body?.title === "string" ? body.title : filename?.replace(/\.md$/i, "");
			if (!title || title.trim().length === 0) {
				return Response.json({ error: "Document title is required" }, { status: 400 });
			}
			const type = parseDocumentType(body?.type);
			const path = parseCreateDocumentPath(body?.path);
			const tags = parseDocumentTags(body?.tags);

			const document = await core.createDocumentFromInput({
				title,
				content: typeof body?.content === "string" ? body.content : "",
				type,
				path,
				tags,
			});
			return Response.json({ success: true, ...document }, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (error instanceof Error && isDocumentValidationError(error)) {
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
			const content: unknown = body?.content;
			if (content !== undefined && typeof content !== "string") {
				return Response.json({ error: "Document content must be a string." }, { status: 400 });
			}
			const title = typeof body?.title === "string" ? body.title.trim() : undefined;
			if (title === "") {
				return Response.json({ error: "Document title cannot be empty" }, { status: 400 });
			}
			const changes = {
				content,
				title,
				path: parseUpdateDocumentPath(body?.path),
				type: parseDocumentType(body?.type),
				tags: parseDocumentTags(body?.tags),
			};
			if (Object.values(changes).every((value) => value === undefined)) {
				return Response.json({ error: "Provide at least one document field to update." }, { status: 400 });
			}
			const document = await core.updateDocumentFromInput({ id: docId, selectorKind, ...changes });
			return Response.json({ success: true, ...document });
		} catch (error) {
			if (error instanceof SyntaxError) {
				return Response.json({ error: "Invalid request payload" }, { status: 400 });
			}
			if (isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			// Core refused the save, for example because the document is archived. Its message is the answer.
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof DocumentNotFoundError) {
				return Response.json({ error: error.message }, { status: 404 });
			}
			if (error instanceof Error && isDocumentValidationError(error)) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			console.error("Error updating document:", error);
			return Response.json({ error: "Failed to update document" }, { status: 500 });
		}
	}

	// Decision handlers
	private async handleListDecisions(): Promise<Response> {
		try {
			const core = await this.getCore();
			const decisions = await core.listDecisions();
			const decisionFiles = decisions.map((decision) => ({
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
			console.error("Error listing decisions:", error);
			return Response.json([]);
		}
	}

	private async handleGetDecision(decisionId: string): Promise<Response> {
		try {
			const core = await this.getCore();
			// Resolve from disk through core, not the content store: the store keys decisions by raw ID
			// and would silently drop one of two files that share an ID before the ambiguity check
			// could run. Core searches the decisions folder and the archive together.
			const decision = await core.getDecisionForView(decisionId);

			if (!decision) {
				return Response.json({ error: "Decision not found" }, { status: 404 });
			}

			return Response.json(decision);
		} catch (error) {
			if (isAmbiguousIdError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			console.error("Error loading decision:", error);
			return Response.json({ error: "Decision not found" }, { status: 404 });
		}
	}

	private async handleCreateDecision(req: Request): Promise<Response> {
		try {
			const core = await this.getCore();
			const decision = await core.createDecisionFromInput(await req.json());
			return Response.json(decision, { status: 201 });
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision create" }, { status: 400 });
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
			return Response.json({ success: true });
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision update" }, { status: 400 });
			if (isAmbiguousIdError(error) || isTaskLockError(error) || error instanceof AmbiguousDecisionSectionError) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			// Core refused the save, for example because the decision is archived. Its message is the answer.
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			if (error instanceof Error && error.message.includes("not found")) {
				return Response.json({ error: "Decision not found" }, { status: 404 });
			}
			console.error("Error updating decision:", error);
			return Response.json({ error: "Failed to update decision" }, { status: 500 });
		}
	}

	routes() {
		return {
			"/api/decision-statuses": {
				GET: async () => {
					const core = await this.getCore();
					return Response.json(await core.getDecisionStatuses());
				},
			},
			"/api/docs": {
				GET: async () => await this.handleListDocs(),
				POST: async (req: Request) => await this.handleCreateDoc(req),
			},
			"/api/doc/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
			},
			"/api/document-files": {
				GET: (req: Request) => this.handleDocumentFile(req, "read"),
				PUT: (req: Request) => this.handleDocumentFile(req, "update"),
			},
			"/api/document-files/open-in-editor": {
				POST: (req: Request) => this.handleDocumentFile(req, "open-in-editor"),
			},
			"/api/docs/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDoc(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateDoc(req, req.params.id),
			},
			"/api/docs/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleArchiveContentRecord("document", req.params.id),
			},
			"/api/docs/:id/open-in-editor": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleOpenInEditor({ kind: "document", id: req.params.id, selectorKind: "managed" }),
			},
			"/api/decisions": {
				GET: async () => await this.handleListDecisions(),
				POST: async (req: Request) => await this.handleCreateDecision(req),
			},
			"/api/decision/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
			},
			"/api/decisions/:id": {
				GET: async (req: Request & { params: { id: string } }) => await this.handleGetDecision(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await this.handleUpdateDecision(req, req.params.id),
			},
			"/api/decisions/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleArchiveContentRecord("decision", req.params.id),
			},
			"/api/decisions/:id/open-in-editor": {
				POST: async (req: Request & { params: { id: string } }) =>
					await this.handleOpenInEditor({ kind: "decision", id: req.params.id }),
			},
		};
	}
}
