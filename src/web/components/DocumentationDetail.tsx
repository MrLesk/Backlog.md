import MDEditor from "@uiw/react-md-editor";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
	DOCUMENT_TYPE_VALUES,
	type Document,
	type DocumentSelectorKind,
	type DocumentType,
	type DocumentUpdateInput,
} from "../../types";
import { documentIdKey, documentKey, documentNotFoundMessage, isDocumentFileSelector } from "../../utils/document-id";
import { getDocumentSubPathFromRelativePath } from "../../utils/document-path";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTheme } from "../contexts/ThemeContext";
import { apiClient, ApiError, isAmbiguousIdConflict } from "../lib/api";
import { APP_PAGES } from "../lib/app-pages";
import { documentUrlPath } from "../utils/urlHelpers";
import ActionsMenu from "./ActionsMenu";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import ChipInput from "./ChipInput";
import MermaidMarkdown from "./MermaidMarkdown";
import { EditorFailureNotice, RecordEditorButton, useOpenInEditor } from "./OpenInEditor";
import PropertySelect from "./PropertySelect";
import { ArchivedLabel, ArchiveRefusal, useRecordArchive } from "./RecordArchive";
import { RecordProperties, RecordReader } from "./RecordPage";
import StoredDate from "./StoredDate";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";
import { SuccessToast } from "./SuccessToast";

interface DocumentationDetailProps {
	refreshVersion: number;
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

type DocumentChanges = Omit<DocumentUpdateInput, "id" | "selectorKind">;
type EditFields = Pick<DocumentChanges, "title" | "content" | "path">;

const FIELD_CLASS = "w-full rounded-control border border-line bg-surface px-2.5 py-1.5 text-sm text-ink focus-ring";
const TYPE_CLASS =
	"inline-flex h-[21px] items-center rounded-chip border border-line bg-surface px-1.5 text-xs font-medium text-ink-2";

function matchesDocument(record: Document, identity: string, kind: DocumentSelectorKind): boolean {
	if ((record.kind ?? "managed") !== kind) return false;
	return record.kind === "file" ? record.path === identity : documentIdKey(record.id) === identity;
}

export default function DocumentationDetail(props: DocumentationDetailProps) {
	const { id = "" } = useParams();
	const [params] = useSearchParams();
	const path = id === "file" ? params.get("path") : null;
	const { canWrite } = useBrowserAccess();
	const creating = id === "new";
	const identity = path === null ? (documentIdKey(id) ?? "") : isDocumentFileSelector(path) ? path : "";
	const kind = path === null ? "managed" : "file";
	const sessionKey = creating ? "create" : `${kind}:${identity}`;
	const [loaded, setLoaded] = useState<Document | null>(null);
	const record = identity && loaded && matchesDocument(loaded, identity, kind) ? loaded : null;
	// The pending archive belongs to the reader route, even when the user opens another record.
	const archive = useRecordArchive(
		"document",
		canWrite && !record?.archived && record?.kind !== "file" ? record : null,
		identity ? sessionKey : null,
		props.onRefreshData,
	);
	if (path !== null && !identity) {
		return (
			<RecordReader index={APP_PAGES.documents} id={path} closeLabel="Close document">
				<p role="alert">Provide an exact Markdown path relative to the Docs folder.</p>
			</RecordReader>
		);
	}
	if (creating && !canWrite) return <Navigate to={APP_PAGES.documents.path} replace />;
	return (
		<DocumentSession
			key={sessionKey}
			kind={kind}
			creating={creating}
			identity={identity}
			record={record}
			onLoaded={setLoaded}
			archive={archive}
			{...props}
		/>
	);
}

interface DocumentSessionProps extends DocumentationDetailProps {
	kind: DocumentSelectorKind;
	identity: string;
	creating: boolean;
	record: Document | null;
	onLoaded: (record: Document | null) => void;
	archive: ReturnType<typeof useRecordArchive>;
}

function DocumentSession({
	identity,
	kind,
	creating,
	refreshVersion,
	record,
	onLoaded,
	archive,
	dateFormat,
	onRefreshData,
}: DocumentSessionProps) {
	const { canWrite } = useBrowserAccess();
	const { theme } = useTheme();
	const navigate = useNavigate();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const [readError, setReadError] = useState<Error | null>(null);
	const [ready, setReady] = useState(false);
	const [retry, setRetry] = useState(0);
	const [changes, setChanges] = useState<EditFields | null>(() =>
		creating || params.get("edit") === "true" ? {} : null,
	);
	const [newType, setNewType] = useState<DocumentType>("other");
	const [busy, setBusy] = useState(false);
	const writing = useRef(false);
	const mounted = useRef(false);
	const revision = useRef(0);
	const [saveError, setSaveError] = useState("");
	const [savedTitle, setSavedTitle] = useState("");
	const editor = useOpenInEditor(identity);
	const writable = canWrite && !record?.archived;
	const editing = writable && changes !== null;

	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	useEffect(() => {
		if (params.get("edit") !== "true") return;
		setChanges({});
		const next = new URLSearchParams(params);
		next.delete("edit");
		setParams(next, { replace: true, state: location.state });
	}, [location.state, params, setParams]);

	useEffect(() => {
		if (creating || !identity) return;
		const read = ++revision.current;
		let active = true;
		apiClient
			.fetchDoc(identity, kind)
			.then((updated) => {
				if (!active || read !== revision.current) return;
				if (!matchesDocument(updated, identity, kind)) {
					setReadError(new ApiError(documentNotFoundMessage(identity), 404));
					return;
				}
				onLoaded(updated);
				setReady(true);
				setReadError(null);
			})
			.catch((error: Error) => {
				if (!active || read !== revision.current) return;
				// An ambiguous or missing ID must never keep an earlier record's actions on screen.
				setReadError(error);
			});
		return () => {
			active = false;
		};
	}, [identity, kind, creating, refreshVersion, retry, onLoaded]);

	useEffect(() => {
		if (!savedTitle) return;
		const timer = window.setTimeout(() => setSavedTitle(""), 4000);
		return () => window.clearTimeout(timer);
	}, [savedTitle]);

	const title = changes?.title ?? record?.title ?? "";
	const folder = record?.kind === "file" ? "" : getDocumentSubPathFromRelativePath(record?.path);
	const content = changes?.content ?? record?.rawContent ?? "";
	const type = record?.type ?? newType;
	const tags = record?.tags ?? [];
	const id = record ? documentKey(record) : creating ? "New doc" : identity;
	const editingPath = changes?.path ?? folder;

	async function write(input: DocumentChanges, finishEditing: boolean) {
		if (!writable || writing.current || (!record && !creating)) return;
		writing.current = true;
		setBusy(true);
		setSaveError("");
		try {
			const updated = creating
				? await apiClient.createDoc({ title: title.trim(), type: newType, path: editingPath.trim(), content })
				: await apiClient.updateDoc(identity, input, kind);
			// The watcher can report the same change before the request returns. A GET started
			// before this response does not supersede the server's answer to the write.
			if (mounted.current) {
				revision.current++;
				onLoaded(updated);
				setReadError(null);
				if (finishEditing) {
					setChanges(null);
					setSavedTitle(updated.title);
					const next = documentUrlPath(updated);
					if (creating || (updated.kind !== "file" && input.title && location.pathname !== next)) {
						navigate(next, { replace: !creating, state: location.state });
					}
				}
			}
			await onRefreshData();
		} catch (error) {
			if (mounted.current) setSaveError(error instanceof Error ? error.message : String(error));
		} finally {
			writing.current = false;
			if (mounted.current) setBusy(false);
		}
	}

	function saveText() {
		if (!title.trim()) {
			setSaveError("Document title is required");
			return;
		}
		const input: DocumentChanges = {};
		if (changes?.title !== undefined && title.trim() !== record?.title) input.title = title.trim();
		if (changes?.content !== undefined && content !== record?.rawContent) input.content = content;
		if (changes?.path !== undefined && editingPath.trim() !== folder) input.path = editingPath.trim();
		if (!creating && Object.keys(input).length === 0) {
			setChanges(null);
			setSaveError("");
			return;
		}
		void write(input, true);
	}

	const reader = { id, index: APP_PAGES.documents, closeLabel: "Close document" };
	if (!creating && (!identity || readError)) {
		const notFound = !identity || (readError instanceof ApiError && readError.status === 404);
		return (
			<RecordReader {...reader}>
				{isAmbiguousIdConflict(readError) ? (
					<AmbiguousIdNotice message={readError.message} />
				) : (
					<>
						<p role="alert">{notFound ? documentNotFoundMessage(identity || "doc-") : readError?.message}</p>
						{!notFound && (
							<button type="button" className={SECONDARY_BUTTON + " self-start"} onClick={() => setRetry(retry + 1)}>
								Retry
							</button>
						)}
						<Link className="self-start text-accent-text hover:underline focus-ring" to={APP_PAGES.documents.path}>
							Back to Docs
						</Link>
					</>
				)}
			</RecordReader>
		);
	}
	if (!creating && (!record || !ready))
		return (
			<RecordReader {...reader}>
				<p role="status">Loading document…</p>
			</RecordReader>
		);

	const actions = editing ? (
		<>
			<button
				type="button"
				className={SECONDARY_BUTTON}
				disabled={busy}
				onClick={() => {
					setSaveError("");
					if (creating) navigate(APP_PAGES.documents.path);
					else setChanges(null);
				}}
			>
				Cancel
			</button>
			<button type="button" className={PRIMARY_BUTTON} disabled={busy} onClick={saveText}>
				{creating ? "Create" : "Save"}
			</button>
		</>
	) : writable && record ? (
		<>
			<button type="button" className={SECONDARY_BUTTON} onClick={() => setChanges({})}>
				<svg
					viewBox="0 0 16 16"
					className="size-3.5"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
					aria-hidden="true"
				>
					<path d="m10.8 2.8 2.4 2.4-7.7 7.7-3 .6.6-3zM9.4 4.2l2.4 2.4" />
				</svg>
				Edit
			</button>
			<RecordEditorButton
				onClick={() => void editor.open(() => apiClient.openDocumentInEditor(identity, kind))}
				disabled={editor.pending}
			/>
			{record.kind !== "file" && (
				<div className="relative">
					<ActionsMenu
						label="More actions"
						disabled={archive.isArchiving || busy}
						menuClassName="absolute right-0 top-full mt-1 w-40"
						actions={[{ label: "Archive", onSelect: () => void archive.archive() }]}
					/>
				</div>
			)}
		</>
	) : null;

	const managedProperties = (
		<RecordProperties>
			<dt>Type</dt>
			<dd>
				{creating ? (
					<select
						aria-label="Type"
						className={FIELD_CLASS}
						value={newType}
						onChange={(event) => setNewType(event.target.value as DocumentType)}
					>
						{DOCUMENT_TYPE_VALUES.map((value) => (
							<option key={value} value={value}>
								{value}
							</option>
						))}
					</select>
				) : writable ? (
					<PropertySelect
						label="Type"
						value={type}
						disabled={busy || archive.isArchiving}
						choices={(DOCUMENT_TYPE_VALUES.includes(type) ? DOCUMENT_TYPE_VALUES : [type, ...DOCUMENT_TYPE_VALUES]).map(
							(value) => ({ value, label: value }),
						)}
						onChange={(next) => {
							if (next !== type) void write({ type: next as DocumentType }, false);
						}}
					>
						<span className={TYPE_CLASS}>{type}</span>
					</PropertySelect>
				) : (
					<span className={TYPE_CLASS}>{type}</span>
				)}
			</dd>
			{!creating && (
				<>
					<dt>Tags</dt>
					<dd>
						{writable ? (
							<ChipInput
								label="Tags"
								name="document-tags"
								placeholder={tags.length ? "" : "None"}
								value={tags}
								disabled={busy || archive.isArchiving}
								onChange={(next) => void write({ tags: next }, false)}
							/>
						) : tags.length ? (
							tags.map((tag) => (
								<span key={tag} className="rounded-chip bg-surface-2 px-1.5 text-xs">
									{tag}
								</span>
							))
						) : (
							"None"
						)}
					</dd>
				</>
			)}
			<dt>Folder</dt>
			<dd>
				{editing ? (
					<input
						aria-label="Folder"
						className={FIELD_CLASS}
						placeholder="Top level"
						value={editingPath}
						onChange={(event) => setChanges({ ...changes, path: event.target.value })}
					/>
				) : (
					<span className="font-mono text-xs wrap-anywhere">{folder || "Top level"}</span>
				)}
			</dd>
		</RecordProperties>
	);

	const properties =
		record?.kind === "file" ? (
			<RecordProperties>
				<dt>File</dt>
				<dd className="font-mono text-xs wrap-anywhere">{record.path}</dd>
			</RecordProperties>
		) : (
			managedProperties
		);

	return (
		<RecordReader {...reader} actions={actions} outlineKey={editing ? undefined : content} properties={properties}>
			{archive.archiveError && (
				<ArchiveRefusal message={archive.archiveError} onDismiss={archive.dismissArchiveError} />
			)}
			{editor.failure && <EditorFailureNotice failure={editor.failure} onDismiss={editor.dismiss} />}
			{saveError && (
				<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked">
					{saveError}
				</p>
			)}
			{editing ? (
				<label className="grid gap-2">
					<span className="section-caption">Title</span>
					<input
						type="text"
						className={FIELD_CLASS + " record-title"}
						placeholder="Document title"
						value={title}
						onChange={(event) => setChanges({ ...changes, title: event.target.value })}
					/>
				</label>
			) : (
				<h1 className="record-title">{title}</h1>
			)}
			{record && (
				<div className="record-meta">
					<span className="wrap-anywhere">{record.kind === "file" ? record.path?.split("/").pop() : record.id}</span>
					<span className={TYPE_CLASS}>{record.type}</span>
					{record.archived && <ArchivedLabel />}
					{(record.updatedDate || record.createdDate) && (
						<span>
							Updated <StoredDate value={record.updatedDate || record.createdDate} dateFormat={dateFormat} />
						</span>
					)}
					{record.createdDate && (
						<span>
							Created <StoredDate value={record.createdDate} dateFormat={dateFormat} />
						</span>
					)}
				</div>
			)}
			{editing ? (
				<div className="task-markdown overflow-hidden rounded-control border border-line">
					<MDEditor
						value={content}
						onChange={(value) => setChanges({ ...changes, content: value ?? "" })}
						preview="edit"
						height="65vh"
						data-color-mode={theme}
						textareaProps={{ "aria-label": "Document text", placeholder: "Write your documentation here…" }}
					/>
				</div>
			) : (
				<div className="record-markdown task-markdown" data-color-mode={theme} data-record-prose>
					{content.trim() ? (
						<MermaidMarkdown source={content} theme={theme} omitLeadingTitle={title} />
					) : (
						<p className="text-ink-3">No content yet.</p>
					)}
				</div>
			)}
			{savedTitle && (
				<SuccessToast message={`Document "${savedTitle}" saved successfully!`} onDismiss={() => setSavedTitle("")} />
			)}
		</RecordReader>
	);
}
