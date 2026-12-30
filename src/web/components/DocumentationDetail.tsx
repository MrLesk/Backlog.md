import { useLinkExitGuard } from "../hooks/useLinkExitGuard";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { resolveDocumentCapabilities } from "../../core/record-lifecycle";
import type { Document, DocumentSelectorKind, DocumentUpdateInput } from "../../types";
import { documentIdKey, documentKey, documentNotFoundMessage, isDocumentFileSelector } from "../../utils/document-id";
import { getDocumentSubPathFromRelativePath } from "../../utils/document-path";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import type { ReportDependencyCleanup } from "../hooks/useDependencyCleanupNotice";
import { ApiError, type DocumentWithDetail, isAmbiguousIdConflict, isRecordChangedError } from "../lib/api";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import { documentUrlPath } from "../utils/urlHelpers";
import type { MenuAction } from "./ActionsMenu";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import ChipInput from "./ChipInput";
import MarkdownEditor from "./MarkdownEditor";
import MermaidMarkdown from "./MermaidMarkdown";
import NewerVersionNotice from "./NewerVersionNotice";
import { EditorFailureNotice, useOpenInEditor } from "./OpenInEditor";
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
import { SECONDARY_BUTTON } from "./TaskPageLayout";
import { Button } from "./ui";

interface DocumentationDetailProps {
	refreshVersion: number;
	onRefreshData: () => Promise<void>;
	onDependencyCleanup: ReportDependencyCleanup;
	dateFormat?: string;
	availableLabels?: string[];
}

type DocumentChanges = Omit<DocumentUpdateInput, "id" | "selectorKind">;
/** The fields typed so far. `expectedRevision` is the version of the file they belong to. */
type EditFields = Pick<DocumentChanges, "title" | "content" | "path" | "expectedRevision">;

const FIELD_CLASS = "w-full rounded-control border border-line bg-surface px-2.5 py-1.5 text-sm text-ink focus-ring";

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
		props.onDependencyCleanup,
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
	availableLabels,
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
	const [newLabels, setNewLabels] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const [demoteOpen, setDemoteOpen] = useState(false);
	const [moveError, setMoveError] = useState("");
	const writing = useRef(false);
	const mounted = useRef(false);
	const latestRead = useRef(0);
	const checkboxQueueRef = useRef<Promise<void>>(Promise.resolve());
	const pendingCheckboxCountRef = useRef(0);
	const queueEpochRef = useRef(0);
	const latestRecordRevisionRef = useRef<string | undefined>(record?.revision);
	latestRecordRevisionRef.current = record?.revision;
	const checkboxRevisionRef = useRef<{ identity: string; revision: string | undefined }>({
		identity,
		revision: record?.revision,
	});
	useEffect(() => {
		if (checkboxRevisionRef.current.identity !== identity) {
			queueEpochRef.current++;
			pendingCheckboxCountRef.current = 0;
			checkboxRevisionRef.current = { identity, revision: record?.revision };
			return;
		}
		if (pendingCheckboxCountRef.current === 0) {
			checkboxRevisionRef.current = { identity, revision: record?.revision };
		}
	}, [identity, record?.revision]);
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
		const read = ++latestRead.current;
		let active = true;
		apiClient
			.fetchDoc(identity, kind)
			.then((updated) => {
				if (!active || read !== latestRead.current) return;
				if (!matchesDocument(updated, identity, kind)) {
					setReadError(new ApiError(documentNotFoundMessage(identity), 404));
					return;
				}
				if (pendingCheckboxCountRef.current === 0) {
					checkboxRevisionRef.current = { identity, revision: updated.revision };
				}
				onLoaded(updated);
				setReady(true);
				setReadError(null);
			})
			.catch((error: Error) => {
				if (!active || read !== latestRead.current) return;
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
	const trimmedTitle = title.trim();
	const folder = record?.kind === "file" ? "" : getDocumentSubPathFromRelativePath(record?.path);
	const content = changes?.content ?? record?.rawContent ?? "";
	const labels = creating ? newLabels : (record?.labels ?? []);
	const id = record ? documentKey(record) : creating ? t("docs.newDoc") : identity;
	const editingPath = changes?.path ?? folder;

	const input: DocumentChanges = {};
	if (changes?.title !== undefined && trimmedTitle !== (record?.title ?? "")) input.title = trimmedTitle;
	if (changes?.content !== undefined && content !== (record?.rawContent ?? "")) {
		if (!creating && !content.trim()) input.clearContent = true;
		else input.content = content;
	}
	if (changes?.path !== undefined && editingPath.trim() !== folder) input.path = editingPath.trim();
	const dirty = editing && (Object.keys(input).length > 0 || (creating && newLabels.length > 0));
	const mayDiscard = () => !dirty || window.confirm(t("taskDetails.discardUnsaved"));
	useLinkExitGuard(mayDiscard);
	// During a save the live update can bring this page's own change before the answer arrives.
	const outdated = !busy && changes?.expectedRevision !== undefined && changes.expectedRevision !== record?.revision;

	function changeFields(fields: EditFields) {
		setChanges((current) => ({ expectedRevision: record?.revision, ...current, ...fields }));
	}

	async function write(input: DocumentChanges, finishEditing: boolean) {
		if (!writable || writing.current || (!record && !creating)) return;
		writing.current = true;
		setBusy(true);
		setSaveError("");
		try {
			const updated = creating
				? await apiClient.createDoc({
						title: trimmedTitle,
						path: editingPath.trim(),
						content,
						...(newLabels.length > 0 && { labels: newLabels }),
					})
				: await apiClient.updateDoc(
						identity,
						{ ...input, expectedRevision: changes?.expectedRevision ?? record?.revision },
						kind,
					);
			// The watcher can report the same change before the request returns. A GET started
			// before this response does not supersede the server's answer to the write.
			if (mounted.current) {
				latestRead.current++;
				onLoaded(updated);
				setReadError(null);
				if (finishEditing) {
					setChanges(null);
					setSavedTitle(updated.title);
					const next = documentUrlPath(updated);
					if (creating || (updated.kind !== "file" && input.title && location.pathname !== next)) {
						navigate(next, { replace: !creating, state: location.state });
					}
				} else {
					// The labels are part of the file, so typed text now belongs to the version with the new labels.
					setChanges((current) =>
						current?.expectedRevision ? { ...current, expectedRevision: updated.revision } : current,
					);
				}
			}
			await onRefreshData();
		} catch (error) {
			if (mounted.current) {
				setSaveError(error instanceof Error ? error.message : String(error));
				// Read the changed file now instead of waiting for the live update.
				if (isRecordChangedError(error)) setRetry((count) => count + 1);
			}
		} finally {
			writing.current = false;
			if (mounted.current) setBusy(false);
		}
	}

	function toggleCheckbox(index: number, checked: boolean) {
		if (!writable || !record || editing || record.archived) return;
		const epoch = queueEpochRef.current;
		pendingCheckboxCountRef.current++;
		const next = checkboxQueueRef.current
			.then(async () => {
				if (!mounted.current || epoch !== queueEpochRef.current || checkboxRevisionRef.current.identity !== identity) {
					pendingCheckboxCountRef.current = Math.max(0, pendingCheckboxCountRef.current - 1);
					return;
				}
				setSaveError("");
				let updated: Document;
				try {
					updated = await apiClient.toggleDocCheckbox(
						identity,
						{ index, checked, expectedRevision: checkboxRevisionRef.current.revision },
						kind,
					);
				} finally {
					pendingCheckboxCountRef.current = Math.max(0, pendingCheckboxCountRef.current - 1);
				}
				if (mounted.current && epoch === queueEpochRef.current) {
					checkboxRevisionRef.current = { identity, revision: updated.revision };
					latestRead.current++;
					onLoaded(updated);
					setReadError(null);
				}
				await onRefreshData();
			})
			.catch((error) => {
				if (!mounted.current || epoch !== queueEpochRef.current) return;
				if (isRecordChangedError(error)) {
					queueEpochRef.current++;
					checkboxRevisionRef.current = { identity, revision: latestRecordRevisionRef.current };
					setRetry((count) => count + 1);
				} else if (pendingCheckboxCountRef.current === 0) {
					checkboxRevisionRef.current = { identity, revision: latestRecordRevisionRef.current };
				}
				setSaveError(error instanceof Error ? error.message : String(error));
			});
		checkboxQueueRef.current = next;
	}

	function saveText() {
		if (!trimmedTitle) {
			setSaveError(t("docs.titleRequired"));
			return;
		}
		if (!creating && Object.keys(input).length === 0) {
			setChanges(null);
			setSaveError("");
			return;
		}
		if (input.clearContent && !window.confirm(t("docs.confirmClearContent"))) return;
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
			<Button
				variant="secondary"
				disabled={busy}
				onClick={() => {
					if (!mayDiscard()) return;
					setSaveError("");
					if (creating) navigate(APP_PAGES.documents.path);
					else setChanges(null);
				}}
			>
				{t("common.cancel")}
			</Button>
			<Button variant="primary" loading={busy} disabled={!trimmedTitle || outdated} onClick={saveText}>
				{creating ? t("common.create") : t("common.save")}
			</Button>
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
				<Button variant="secondary" loading={busy} onClick={() => void adoptCurrentFile()}>
					{t("docs.adoptFile")}
				</Button>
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
			<dt>{t("common.labels")}</dt>
			<dd>
				{canEditMetadata ? (
					<ChipInput
						label={t("common.labels")}
						name="document-labels"
						placeholder={labels.length ? "" : t("common.none")}
						value={labels}
						suggestions={availableLabels}
						disabled={busy || archive.isArchiving || outdated}
						onChange={(next) => {
							if (creating) setNewLabels(next);
							else void write({ labels: next }, false);
						}}
					/>
				) : labels.length ? (
					labels.map((label) => (
						<span key={label} className="rounded-chip bg-surface-2 px-1.5 text-xs">
							{label}
						</span>
					))
				) : (
					t("common.none")
				)}
			</dd>
			<dt>{t("docs.folder")}</dt>
			<dd>
				{editing && canEditMetadata ? (
					<input
						aria-label={t("docs.folder")}
						className={FIELD_CLASS}
						placeholder={t("docs.topLevel")}
						value={editingPath}
						onChange={(event) => changeFields({ path: event.target.value })}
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
				{outdated && (
					<div className="sticky top-3 z-10">
						<NewerVersionNotice
							message={t("docs.newerVersion")}
							onRefresh={() => {
								setChanges({});
								setSaveError("");
							}}
						/>
					</div>
				)}
				{saveError && !outdated && (
					<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked">
						{saveError}
					</p>
				)}
			{editing ? (
				<RecordTitleField
					autoFocus={creating}
					value={title}
					placeholder={t("docs.titlePlaceholder")}
					onChange={(value) => changeFields({ title: value })}
				/>
			) : (
				<h1 className="record-title">{title}</h1>
			)}
			{record && (
				<div className="record-meta">
					<span className="wrap-anywhere">{record.kind === "file" ? record.path?.split("/").pop() : record.id}</span>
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
					onChange={(value) => changeFields({ content: value })}
					dirty={dirty}
					height="65vh"
					label={t("docs.bodyLabel")}
					placeholder={t("docs.bodyPlaceholder")}
				/>
			) : (
				<div className="record-markdown task-markdown" data-color-mode={theme} data-record-prose>
					{content.trim() ? (
						<MermaidMarkdown
							source={content}
							theme={theme}
							omitLeadingTitle={title}
							onToggleCheckbox={writable && record && !editing && !record.archived ? toggleCheckbox : undefined}
						/>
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
