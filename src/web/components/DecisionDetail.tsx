import { type FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DEFAULT_DECISION_STATUSES } from "../../constants";
import { resolveDecisionCapabilities } from "../../core/record-lifecycle";
import type { Decision } from "../../types";
import { decisionIdKey, decisionIdsEqual } from "../../utils/decision-id";
import { parseSourceQuestion, questionOwner, sameSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { ApiError, type DecisionWithDetail, isAmbiguousIdConflict } from "../lib/api";
import { projectPageBase } from "../lib/workspace";
import { createRecordUrlPath } from "../utils/urlHelpers";
import type { MenuAction } from "./ActionsMenu";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import DecisionEditor from "./DecisionEditor";
import DecisionReader from "./DecisionReader";
import Modal from "./Modal";
import { RecordEditorFailure, useOpenInEditor } from "./OpenInEditor";
import {
	ArchivedRecordActions,
	ArchiveRefusal,
	useArchivedRecordActions,
	useRecordArchive,
} from "./RecordArchive";
import { DemoteToProjectModal } from "./RecordPage";
import RecordReadActions from "./RecordReadActions";
import { SuccessToast } from "./SuccessToast";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

interface DecisionDetailProps {
	decisions: DecisionWithDetail[];
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

function DecisionUnavailable({ message }: { message: string }) {
	const { t } = useI18n();
	return (
		<div className="panel-gutter space-y-2 py-6 text-sm text-ink-2">
			<p role="alert">{message}</p>
			<Link to="/decisions" className="font-medium text-ink underline focus-ring">
				{t("decisions.backToDecisions")}
			</Link>
		</div>
	);
}

export default function DecisionDetail({ decisions, onRefreshData, dateFormat }: DecisionDetailProps) {
	const { id } = useParams();
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const routeIdentity = id && id !== "new" ? decisionIdKey(id) : null;
	if (id === "new" && !canWrite) return <Navigate to="/decisions" replace />;
	if (id !== "new" && !routeIdentity) return <DecisionUnavailable message={t("decisions.noDecisionSelected")} />;
	const listedDecision = routeIdentity ? decisions.find((item) => decisionIdKey(item.id) === routeIdentity) : undefined;
	return (
		<DecisionPage
			id={routeIdentity}
			decisions={decisions}
			listedDecision={listedDecision}
			onRefreshData={onRefreshData}
			dateFormat={dateFormat}
		/>
	);
}

interface DecisionPageProps {
	id: string | null;
	decisions: DecisionWithDetail[];
	listedDecision?: DecisionWithDetail;
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

function DecisionPage({ id, decisions, listedDecision, onRefreshData, dateFormat }: DecisionPageProps) {
	const navigate = useNavigate();
	const location = useLocation();
	const [search, setSearch] = useSearchParams();
	const { apiClient, canWrite, projectId, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const workspace = useWorkspace();
	const [moveError, setMoveError] = useState("");
	const [moving, setMoving] = useState(false);
	const [demoteOpen, setDemoteOpen] = useState(false);
	const [supersedeOpen, setSupersedeOpen] = useState(false);
	const activeMove = useRef<object | null>(null);
	useLayoutEffect(() => {
		setMoving(false);
		setMoveError("");
		setDemoteOpen(false);
		setSupersedeOpen(false);
		return () => {
			activeMove.current = null;
		};
	}, [id]);
	const [read, setRead] = useState<{ id: string; decision?: DecisionWithDetail; error?: Error } | null>(null);
	const current = read?.id === id ? read : null;
	const decision = current?.decision;
	const error = current?.error;
	const [editId, setEditId] = useState<string | null>(null);
	const [readVersion, setReadVersion] = useState(0);
	const [savedRecord, setSavedRecord] = useState<Pick<Decision, "id" | "title"> | null>(null);
	const savedTitle = savedRecord && decisionIdKey(savedRecord.id) === id ? savedRecord.title : "";
	const capabilities = decision
		? (decision.capabilities ?? resolveDecisionCapabilities(decision, DEFAULT_DECISION_STATUSES, !canWrite))
		: null;
	const editable = Boolean(capabilities?.canEdit && decision);
	const isEditing = canWrite && (!id || (editable && editId === id));
	const archiveRecord = capabilities?.canArchive && !isEditing && decision ? decision : null;
	const { archive, isArchiving, archiveError, dismissArchiveError } = useRecordArchive(
		"decision",
		archiveRecord,
		id,
		onRefreshData,
	);
	const archivedLifecycle = useArchivedRecordActions(
		"decision",
		capabilities && (capabilities.canRestore || capabilities.canDelete) && decision ? decision : null,
		id,
		onRefreshData,
		() => setReadVersion((version) => version + 1),
	);
	const editor = useOpenInEditor(decision?.id);

	const demoteProjects = useMemo(
		() =>
			(workspace?.projects ?? [])
				.filter((project) => !project.error && !project.isSuperproject)
				.map((project) => ({ id: project.id, label: project.name ?? project.projectName ?? project.id })),
		[workspace?.projects],
	);

	useEffect(() => {
		if (!id) return;
		let active = true;
		apiClient.fetchDecision(id).then(
			(record) => {
				if (!active) return;
				if (decisionIdKey(record.id) !== id)
					setRead({ id, error: new Error("The loaded decision does not match this URL.") });
				else setRead({ id, decision: record });
			},
			(cause) => {
				if (!active) return;
				const error = cause instanceof Error ? cause : new Error("Unable to load decision.");
				const unavailable = isAmbiguousIdConflict(cause) || (cause instanceof ApiError && cause.status === 404);
				setRead((previous) => ({
					id,
					error,
					decision: !unavailable && previous?.id === id ? previous.decision : undefined,
				}));
			},
		);
		return () => {
			active = false;
		};
		// A live change to this record in the project list also refreshes the reading page.
	}, [apiClient, id, listedDecision, readVersion]);

	useEffect(() => {
		setEditId(null);
	}, [id]);
	useEffect(() => {
		if (search.get("edit") !== "true") return;
		setEditId(canWrite ? id : null);
		setSearch(
			(params) => {
				params.delete("edit");
				return params;
			},
			{ replace: true, state: location.state },
		);
	}, [search, setSearch, canWrite, id, location.state]);

	useEffect(() => {
		if (!savedRecord) return;
		const timer = setTimeout(() => setSavedRecord(null), 4000);
		return () => clearTimeout(timer);
	}, [savedRecord]);

	async function moveToWorkspace(record: Decision) {
		if (activeMove.current || !window.confirm(t("decisions.confirmMoveToWorkspace", { title: record.title }))) return;
		const request = {};
		activeMove.current = request;
		setMoving(true);
		setMoveError("");
		try {
			const moved = await apiClient.moveDecisionToWorkspace(record.id);
			if (activeMove.current === request) window.location.assign("/workspace" + createRecordUrlPath("/decisions", moved));
		} catch (cause) {
			if (activeMove.current === request) setMoveError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			if (activeMove.current === request) {
				activeMove.current = null;
				setMoving(false);
			}
		}
	}

	async function demoteToProject(record: Decision, targetProjectId: string) {
		if (activeMove.current) return;
		const request = {};
		activeMove.current = request;
		setMoving(true);
		setMoveError("");
		try {
			const result = await apiClient.demoteWorkspaceDecision(record.id, targetProjectId);
			if (activeMove.current === request) {
				setDemoteOpen(false);
				window.location.assign(projectPageBase(result.projectId) + createRecordUrlPath("/decisions", result.decision));
			}
		} catch (cause) {
			if (activeMove.current === request) setMoveError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			if (activeMove.current === request) {
				activeMove.current = null;
				setMoving(false);
			}
		}
	}

	/** After a save: reread this decision and refresh the lists that show it, such as the decision log. */
	function refreshAfterSave() {
		setReadVersion((version) => version + 1);
		void onRefreshData();
	}

	function finishSave(saved: Pick<Decision, "id" | "title">) {
		setEditId(null);
		setRead(null);
		setSavedRecord(saved);
		navigate(createRecordUrlPath("/decisions", saved), { replace: Boolean(id), state: location.state });
		refreshAfterSave();
	}

	if (isAmbiguousIdConflict(error)) return <AmbiguousIdNotice message={error.message} />;
	if (id && !current)
		return (
			<p role="status" className="panel-gutter py-6 text-sm text-ink-2">
				{t("common.loading")}
			</p>
		);
	const sourceParam = search.get("fromQuestion");
	if (decision && sourceParam !== null) {
		const source = parseSourceQuestion(sourceParam);
		if (!source || questionOwner(decision) !== source.projectId || !sameSourceQuestion(decision.sourceQuestion, source)) {
			return <DecisionUnavailable message="The decision for this answer is no longer available in this project." />;
		}
	}
	if (isEditing) {
		return (
			<DecisionEditor
				key={id ?? "new"}
				record={decision}
				dateFormat={dateFormat}
				onCancel={() => {
					if (id) setEditId(null);
					else navigate("/decisions");
				}}
				onSaved={finishSave}
			/>
		);
	}
	if (!decision) {
		const message =
			error instanceof ApiError && error.status === 404
				? t("decisions.idNotFound", { id: id ?? "" })
				: (error?.message ?? t("decisions.notFound"));
		return <DecisionUnavailable message={message} />;
	}
	const extraActions: MenuAction[] = [];
	if (capabilities?.canSupersede) {
		extraActions.push({ label: t("decisions.supersede"), onSelect: () => setSupersedeOpen(true) });
	}
	if (workspace && projectId && !workspaceRecords) {
		extraActions.push({ label: t("decisions.moveToWorkspace"), onSelect: () => void moveToWorkspace(decision) });
	}
	if (workspace && workspaceRecords && !projectId && demoteProjects.length > 0) {
		extraActions.push({
			label: t("decisions.moveToProject"),
			onSelect: () => {
				setMoveError("");
				setDemoteOpen(true);
			},
		});
	}

	const readerActions =
		capabilities && (capabilities.canRestore || capabilities.canDelete) ? (
			<ArchivedRecordActions
				canRestore={capabilities.canRestore}
				canDelete={capabilities.canDelete}
				disabled={archivedLifecycle.isMutating || moving}
				onRestore={() => void archivedLifecycle.restore()}
				onDelete={() => void archivedLifecycle.deleteRecord()}
			/>
		) : editable ? (
			<RecordReadActions
				onEdit={() => setEditId(id)}
				onOpenInEditor={() => void editor.open(() => apiClient.openDecisionInEditor(decision.id))}
				openingEditor={editor.pending}
				onArchive={capabilities?.canArchive ? archive : undefined}
				archiveDisabled={isArchiving || moving}
				extraActions={extraActions}
			/>
		) : undefined;

	const readerNotice = (
		<DecisionNotices
			moveError={demoteOpen ? "" : moveError}
			error={error}
			archiveError={archiveError}
			onDismissArchiveError={dismissArchiveError}
			lifecycleError={archivedLifecycle.lifecycleError}
			onDismissLifecycleError={archivedLifecycle.dismissLifecycleError}
			editorFailure={editor.failure}
			onDismissEditorFailure={editor.dismiss}
		/>
	);

	return (
		<>
			<DecisionReader
				record={decision}
				dateFormat={dateFormat}
				// Not finishSave: the reader stays on screen while the decision is reread, so keyboard focus stays on it.
				onStatusSaved={editable ? refreshAfterSave : undefined}
				actions={readerActions}
				notice={readerNotice}
			/>
			{supersedeOpen && (
				<SupersedeDecisionModal
					record={decision}
					candidates={decisions.filter(
						(candidate) =>
							!candidate.archived &&
							!decisionIdsEqual(candidate.id, decision.id) &&
							!candidate.supersededBy &&
							candidate.status.toLowerCase() !== "superseded" &&
							candidate.status.toLowerCase() !== "rejected",
					)}
					onClose={() => setSupersedeOpen(false)}
					onSuperseded={(successor, createdNew) => {
						setSupersedeOpen(false);
						refreshAfterSave();
						if (createdNew) {
							navigate(createRecordUrlPath("/decisions", successor), { state: location.state });
						}
					}}
				/>
			)}
			<DemoteToProjectModal
				isOpen={demoteOpen}
				title={t("decisions.moveToProject")}
				projects={demoteProjects}
				defaultProjectId={decision.sourceProject}
				busy={moving}
				error={moveError}
				onClose={() => setDemoteOpen(false)}
				onConfirm={(targetId) => void demoteToProject(decision, targetId)}
			/>
			{savedTitle && (
				<SuccessToast
					message={t("decisions.savedSuccess", { title: savedTitle })}
					onDismiss={() => setSavedRecord(null)}
					icon={<span aria-hidden="true">✓</span>}
				/>
			)}
		</>
	);
}

function SupersedeDecisionModal({
	record,
	candidates,
	onClose,
	onSuperseded,
}: {
	record: Decision;
	candidates: readonly Decision[];
	onClose: () => void;
	onSuperseded: (successor: Decision, createdNew: boolean) => void;
}) {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const [mode, setMode] = useState<"create" | "existing">("create");
	const [title, setTitle] = useState("");
	const [decisionText, setDecisionText] = useState("");
	const [contextText, setContextText] = useState("");
	const [existingId, setExistingId] = useState(candidates[0]?.id ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	const canSubmit = !saving && (mode === "create" ? Boolean(title.trim()) : Boolean(existingId));

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSubmit) return;
		setSaving(true);
		setError("");
		try {
			const result =
				mode === "existing"
					? await apiClient.supersedeDecision(record.id, { existingId })
					: await apiClient.supersedeDecision(record.id, {
							title: title.trim(),
							...(decisionText.trim() && { decision: decisionText.trim() }),
							...(contextText.trim() && { context: contextText.trim() }),
						});
			onSuperseded(result.successor, result.createdSuccessor);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
			setSaving(false);
		}
	}

	return (
		<Modal
			isOpen
			onClose={onClose}
			title={t("decisions.supersedeTitle", { title: record.title })}
			maxWidthClass="max-w-lg"
			actions={
				<>
					<button type="button" className={SECONDARY_BUTTON} disabled={saving} onClick={onClose}>
						{t("common.cancel")}
					</button>
					<button type="submit" form="supersede-decision-form" className={PRIMARY_BUTTON} disabled={!canSubmit}>
						{saving ? t("common.saving") : t("decisions.supersede")}
					</button>
				</>
			}
		>
			<form id="supersede-decision-form" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3.5">
				{candidates.length > 0 && (
					<div className="inline-flex self-start gap-0.5 rounded-[8px] bg-surface-2 p-0.5">
						<button
							type="button"
							aria-pressed={mode === "create"}
							onClick={() => setMode("create")}
							className="rounded-[6px] px-2.5 py-1 text-xs font-medium text-ink-2 hover:text-ink focus-ring aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-line"
						>
							{t("decisions.supersedeCreateNew")}
						</button>
						<button
							type="button"
							aria-pressed={mode === "existing"}
							onClick={() => setMode("existing")}
							className="rounded-[6px] px-2.5 py-1 text-xs font-medium text-ink-2 hover:text-ink focus-ring aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-line"
						>
							{t("decisions.supersedeUseExisting")}
						</button>
					</div>
				)}
				{error && (
					<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-2.5 text-xs text-blocked">
						{error}
					</p>
				)}
				{mode === "create" ? (
					<SupersedeCreateFields
						saving={saving}
						title={title}
						contextText={contextText}
						decisionText={decisionText}
						onTitleChange={setTitle}
						onContextChange={setContextText}
						onDecisionChange={setDecisionText}
					/>
				) : (
					<SupersedeExistingField
						saving={saving}
						existingId={existingId}
						candidates={candidates}
						onChange={setExistingId}
					/>
				)}
			</form>
		</Modal>
	);
}

function DecisionNotices({
	moveError,
	error,
	archiveError,
	onDismissArchiveError,
	lifecycleError,
	onDismissLifecycleError,
	editorFailure,
	onDismissEditorFailure,
}: {
	moveError: string;
	error?: Error;
	archiveError: string | null;
	onDismissArchiveError: () => void;
	lifecycleError: string | null;
	onDismissLifecycleError: () => void;
	editorFailure: Parameters<typeof RecordEditorFailure>[0]["failure"] | null;
	onDismissEditorFailure: () => void;
}) {
	return (
		<>
			{moveError && (
				<p role="alert" className="text-sm text-blocked">
					{moveError}
				</p>
			)}
			{error && (
				<p role="alert" className="text-sm text-blocked">
					{error.message}
				</p>
			)}
			{archiveError && <ArchiveRefusal message={archiveError} onDismiss={onDismissArchiveError} />}
			{lifecycleError && <ArchiveRefusal message={lifecycleError} onDismiss={onDismissLifecycleError} />}
			{editorFailure && <RecordEditorFailure failure={editorFailure} onDismiss={onDismissEditorFailure} />}
		</>
	);
}

function SupersedeCreateFields({
	saving,
	title,
	contextText,
	decisionText,
	onTitleChange,
	onContextChange,
	onDecisionChange,
}: {
	saving: boolean;
	title: string;
	contextText: string;
	decisionText: string;
	onTitleChange: (value: string) => void;
	onContextChange: (value: string) => void;
	onDecisionChange: (value: string) => void;
}) {
	const { t } = useI18n();
	return (
		<>
			<label className="grid gap-1.5 text-sm">
				<span className="section-caption">{t("common.title")}</span>
				<input
					type="text"
					required
					disabled={saving}
					placeholder={t("decisions.titlePlaceholder")}
					value={title}
					onChange={(event) => onTitleChange(event.target.value)}
					className="h-9 w-full rounded-control border border-line bg-surface px-2.5 text-sm text-ink focus-ring"
				/>
			</label>
			<label className="grid gap-1.5 text-sm">
				<span className="section-caption">{t("decisions.section.context")}</span>
				<textarea
					rows={3}
					disabled={saving}
					value={contextText}
					onChange={(event) => onContextChange(event.target.value)}
					className="w-full rounded-control border border-line bg-surface p-2.5 text-sm text-ink focus-ring"
				/>
			</label>
			<label className="grid gap-1.5 text-sm">
				<span className="section-caption">{t("decisions.section.decision")}</span>
				<textarea
					rows={3}
					disabled={saving}
					value={decisionText}
					onChange={(event) => onDecisionChange(event.target.value)}
					className="w-full rounded-control border border-line bg-surface p-2.5 text-sm text-ink focus-ring"
				/>
			</label>
		</>
	);
}

function SupersedeExistingField({
	saving,
	existingId,
	candidates,
	onChange,
}: {
	saving: boolean;
	existingId: string;
	candidates: readonly Decision[];
	onChange: (value: string) => void;
}) {
	const { t } = useI18n();
	return (
		<label className="grid gap-1.5 text-sm">
			<span className="section-caption">{t("decisions.supersedeSelectExisting")}</span>
			<select
				value={existingId}
				disabled={saving}
				onChange={(event) => onChange(event.target.value)}
				className="h-9 w-full rounded-control border border-line bg-surface px-2.5 text-sm text-ink focus-ring"
			>
				{candidates.map((candidate) => (
					<option key={candidate.id} value={candidate.id}>
						{candidate.id} - {candidate.title}
					</option>
				))}
			</select>
		</label>
	);
}
