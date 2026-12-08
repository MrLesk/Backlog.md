import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { resolveDocumentCapabilities } from "../../core/record-lifecycle";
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
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { ApiError, type DocumentWithDetail, isAmbiguousIdConflict } from "../lib/api";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import { documentUrlPath } from "../utils/urlHelpers";
import type { MenuAction } from "./ActionsMenu";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import ChipInput from "./ChipInput";
import MarkdownEditor from "./MarkdownEditor";
import MermaidMarkdown from "./MermaidMarkdown";
import { EditorFailureNotice, useOpenInEditor } from "./OpenInEditor";
import PropertySelect from "./PropertySelect";
import {
	ArchivedLabel,
	ArchivedRecordActions,
	ArchiveRefusal,
	useArchivedRecordActions,
	useRecordArchive,
} from "./RecordArchive";
import {
	DemoteToProjectModal,
	RecordBacklinksSection,
	RecordProperties,
	RecordReader,
	RecordTitleField,
} from "./RecordPage";
import RecordReadActions from "./RecordReadActions";
import StoredDate from "./StoredDate";
import { SuccessToast } from "./SuccessToast";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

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
	const { t } = useI18n();
	const creating = id === "new";
	const identity = path === null ? (documentIdKey(id) ?? "") : isDocumentFileSelector(path) ? path : "";
	const kind = path === null ? "managed" : "file";
	const sessionKey = creating ? "create" : `${kind}:${identity}`;
	const [loaded, setLoaded] = useState<DocumentWithDetail | null>(null);
	const [reloadCounter, setReloadCounter] = useState(0);
	const record = identity && loaded && matchesDocument(loaded, identity, kind) ? loaded : null;
	const capabilities = record ? (record.capabilities ?? resolveDocumentCapabilities(record, !canWrite)) : null;
	// The pending archive belongs to the reader route, even when the user opens another record.
	const archive = useRecordArchive(
		"document",
		capabilities?.canArchive && record ? record : null,
		identity ? sessionKey : null,
		props.onRefreshData,
	);
	const archivedLifecycle = useArchivedRecordActions(
		"document",
		capabilities?.canRestore || capabilities?.canDelete ? record : null,
		identity ? sessionKey : null,
		props.onRefreshData,
		() => setReloadCounter((count) => count + 1),
	);
	if (path !== null && !identity) {
		return (
			<RecordReader index={localizedAppPage(APP_PAGES.documents, t)} id={path} closeLabel={t("docs.closeDoc")}>
				<p role="alert">{t("docs.provideRelativePath")}</p>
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
			archivedLifecycle={archivedLifecycle}
			reloadCounter={reloadCounter}
			{...props}
		/>
	);
}

interface DocumentSessionProps extends DocumentationDetailProps {
	kind: DocumentSelectorKind;
	identity: string;
	creating: boolean;
	record: DocumentWithDetail | null;
	onLoaded: (record: DocumentWithDetail | null) => void;
	archive: ReturnType<typeof useRecordArchive>;
	archivedLifecycle: ReturnType<typeof useArchivedRecordActions>;
	reloadCounter: number;
}

function DocumentSession({
	identity,
	kind,
	creating,
	refreshVersion,
	record,
	onLoaded,
	archive,
	archivedLifecycle,
	reloadCounter,
	dateFormat,
	onRefreshData,
}: DocumentSessionProps) {
	const { apiClient, canWrite, projectId, workspaceRecords } = useBrowserAccess();
	const workspace = useWorkspace();
	const { t } = useI18n();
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
	const [demoteOpen, setDemoteOpen] = useState(false);
	const [moveError, setMoveError] = useState("");
	const writing = useRef(false);
	const mounted = useRef(false);
	const revision = useRef(0);
	const [saveError, setSaveError] = useState("");
	const [savedTitle, setSavedTitle] = useState("");
	const editor = useOpenInEditor(identity);
	const capabilities = record ? (record.capabilities ?? resolveDocumentCapabilities(record, !canWrite)) : null;
	const writable = creating ? canWrite : Boolean(capabilities?.canEdit);
	const canEditMetadata = creating ? canWrite : Boolean(capabilities?.canEditMetadata);
	const editing = writable && changes !== null;

	const demoteProjects = useMemo(
		() =>
			(workspace?.projects ?? [])
				.filter((project) => !project.error && !project.isSuperproject)
				.map((project) => ({ id: project.id, label: project.name ?? project.projectName ?? project.id })),
		[workspace?.projects],
	);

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
	}, [apiClient, identity, kind, creating, refreshVersion, reloadCounter, retry, onLoaded]);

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
	const id = record ? documentKey(record) : creating ? t("docs.newDoc") : identity;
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
			setSaveError(t("docs.titleRequired"));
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

	async function adoptCurrentFile() {
		if (!record || record.kind !== "file" || writing.current) return;
		if (!window.confirm(t("docs.confirmAdopt", { title: record.title }))) return;
		writing.current = true;
		setBusy(true);
		setSaveError("");
		try {
			const adopted = await apiClient.adoptDocumentFile(record.path);
			await onRefreshData();
			if (mounted.current) {
				navigate(documentUrlPath(adopted), { replace: true, state: location.state });
			}
		} catch (error) {
			if (mounted.current) setSaveError(error instanceof Error ? error.message : String(error));
		} finally {
			writing.current = false;
			if (mounted.current) setBusy(false);
		}
	}

	async function moveToWorkspace() {
		if (!record || record.kind === "file" || writing.current) return;
		if (!window.confirm(t("docs.confirmMoveToWorkspace", { title: record.title }))) return;
		writing.current = true;
		setBusy(true);
		setMoveError("");
		try {
			const moved = await apiClient.moveDocumentToWorkspace(record.id);
			if (mounted.current) {
				window.location.assign(`/workspace${documentUrlPath(moved)}`);
			}
		} catch (error) {
			if (mounted.current) setMoveError(error instanceof Error ? error.message : String(error));
		} finally {
			writing.current = false;
			if (mounted.current) setBusy(false);
		}
	}

	async function demoteToProject(targetProjectId: string) {
		if (!record || record.kind === "file" || writing.current) return;
		writing.current = true;
		setBusy(true);
		setMoveError("");
		try {
			const result = await apiClient.demoteWorkspaceDocument(record.id, targetProjectId);
			if (mounted.current) {
				setDemoteOpen(false);
				window.location.assign(`${projectPageBase(result.projectId)}${documentUrlPath(result.document)}`);
			}
		} catch (error) {
			if (mounted.current) setMoveError(error instanceof Error ? error.message : String(error));
		} finally {
			writing.current = false;
			if (mounted.current) setBusy(false);
		}
	}

	const reader = { id, index: localizedAppPage(APP_PAGES.documents, t), closeLabel: t("docs.closeDoc") };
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
								{t("common.retry")}
							</button>
						)}
						<Link className="self-start text-accent-text hover:underline focus-ring" to={APP_PAGES.documents.path}>
							{t("docs.backToDocs")}
						</Link>
					</>
				)}
			</RecordReader>
		);
	}
	if (!creating && (!record || !ready))
		return (
			<RecordReader {...reader}>
				<p role="status">{t("docs.loadingDoc")}</p>
			</RecordReader>
		);

	const extraActions: MenuAction[] = [];
	if (capabilities?.canAdopt && record?.kind === "file") {
		extraActions.push({ label: t("docs.adoptFile"), onSelect: () => void adoptCurrentFile() });
	}
	if (workspace && projectId && !workspaceRecords && record && record.kind !== "file" && capabilities?.canEdit) {
		extraActions.push({ label: t("docs.moveToWorkspace"), onSelect: () => void moveToWorkspace() });
	}
	if (
		workspace &&
		workspaceRecords &&
		!projectId &&
		record &&
		record.kind !== "file" &&
		capabilities?.canEdit &&
		demoteProjects.length > 0
	) {
		extraActions.push({
			label: t("docs.moveToProject"),
			onSelect: () => {
				setMoveError("");
				setDemoteOpen(true);
			},
		});
	}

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
				{t("common.cancel")}
			</button>
			<button type="button" className={PRIMARY_BUTTON} disabled={busy} onClick={saveText}>
				{creating ? t("common.create") : t("common.save")}
			</button>
		</>
	) : capabilities && (capabilities.canRestore || capabilities.canDelete) ? (
		<ArchivedRecordActions
			canRestore={capabilities.canRestore}
			canDelete={capabilities.canDelete}
			disabled={archivedLifecycle.isMutating || busy}
			onRestore={() => void archivedLifecycle.restore()}
			onDelete={() => void archivedLifecycle.deleteRecord()}
		/>
	) : writable && record ? (
		<>
			{capabilities?.canAdopt && record.kind === "file" && (
				<button type="button" className={SECONDARY_BUTTON} disabled={busy} onClick={() => void adoptCurrentFile()}>
					{t("docs.adoptFile")}
				</button>
			)}
			<RecordReadActions
				onEdit={() => setChanges({})}
				extraActions={extraActions}
				onOpenInEditor={() => void editor.open(() => apiClient.openDocumentInEditor(identity, kind))}
				openingEditor={editor.pending}
				onArchive={capabilities?.canArchive ? archive.archive : undefined}
				archiveDisabled={archive.isArchiving || busy}
			/>
		</>
	) : null;

	const managedProperties = (
		<RecordProperties>
			<dt>{t("common.type")}</dt>
			<dd>
				{creating ? (
					<PropertySelect
						label={t("common.type")}
						value={newType}
						disabled={busy}
						choices={DOCUMENT_TYPE_VALUES.map((value) => ({ value, label: value }))}
						onChange={(next) => setNewType(next as DocumentType)}
					>
						<span className={TYPE_CLASS}>{newType}</span>
					</PropertySelect>
				) : canEditMetadata ? (
					<PropertySelect
						label={t("common.type")}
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
					<dt>{t("common.tags")}</dt>
					<dd>
						{canEditMetadata ? (
							<ChipInput
								label={t("common.tags")}
								name="document-tags"
								placeholder={tags.length ? "" : t("common.none")}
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
							t("common.none")
						)}
					</dd>
				</>
			)}
			<dt>{t("docs.folder")}</dt>
			<dd>
				{editing && canEditMetadata ? (
					<input
						aria-label={t("docs.folder")}
						className={FIELD_CLASS}
						placeholder={t("docs.topLevel")}
						value={editingPath}
						onChange={(event) => setChanges({ ...changes, path: event.target.value })}
					/>
				) : (
					<span className="font-mono text-xs wrap-anywhere">{folder || t("docs.topLevel")}</span>
				)}
			</dd>
		</RecordProperties>
	);

	const properties = (
		<>
			{record?.kind === "file" ? (
				<RecordProperties>
					<dt>{t("docs.file")}</dt>
					<dd className="font-mono text-xs wrap-anywhere">{record.path}</dd>
				</RecordProperties>
			) : (
				managedProperties
			)}
			{!editing && <RecordBacklinksSection referencedBy={record?.referencedBy} />}
		</>
	);

	return (
		<>
			<RecordReader {...reader} actions={actions} outlineKey={editing ? undefined : content} properties={properties}>
				{archive.archiveError && (
					<ArchiveRefusal message={archive.archiveError} onDismiss={archive.dismissArchiveError} />
				)}
				{archivedLifecycle.lifecycleError && (
					<ArchiveRefusal
						message={archivedLifecycle.lifecycleError}
						onDismiss={archivedLifecycle.dismissLifecycleError}
					/>
				)}
				{moveError && !demoteOpen && (
					<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked">
						{moveError}
					</p>
				)}
				{editor.failure && <EditorFailureNotice failure={editor.failure} onDismiss={editor.dismiss} />}
				{saveError && (
					<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked">
						{saveError}
					</p>
				)}
			{editing ? (
				<RecordTitleField
					value={title}
					placeholder={t("docs.titlePlaceholder")}
					onChange={(value) => setChanges({ ...changes, title: value })}
				/>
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
							{t("common.updated")} <StoredDate value={record.updatedDate || record.createdDate} dateFormat={dateFormat} />
						</span>
					)}
					{record.createdDate && (
						<span>
							{t("common.created")} <StoredDate value={record.createdDate} dateFormat={dateFormat} />
						</span>
					)}
				</div>
			)}
			{editing ? (
				<MarkdownEditor
					value={content}
					onChange={(value) => setChanges({ ...changes, content: value })}
					height="65vh"
					label={t("docs.bodyLabel")}
					placeholder={t("docs.bodyPlaceholder")}
				/>
			) : (
				<div className="record-markdown task-markdown" data-color-mode={theme} data-record-prose>
					{content.trim() ? (
						<MermaidMarkdown source={content} theme={theme} omitLeadingTitle={title} />
					) : (
						<p className="text-ink-3">{t("docs.noContentYet")}</p>
					)}
				</div>
			)}
			{savedTitle && (
				<SuccessToast message={t("docs.savedSuccess", { title: savedTitle })} onDismiss={() => setSavedTitle("")} />
			)}
			</RecordReader>
			{record && record.kind !== "file" && (
				<DemoteToProjectModal
					isOpen={demoteOpen}
					title={t("docs.moveToProject")}
					projects={demoteProjects}
					defaultProjectId={record.sourceProject}
					busy={busy}
					error={moveError}
					onClose={() => setDemoteOpen(false)}
					onConfirm={(targetId) => void demoteToProject(targetId)}
				/>
			)}
		</>
	);
}
