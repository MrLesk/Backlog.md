import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { Decision } from "../../types";
import { parseSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question";
import { decisionIdKey } from "../../utils/decision-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { ApiError, isAmbiguousIdConflict } from "../lib/api";
import { createRecordUrlPath } from "../utils/urlHelpers";
import RecordReadActions from "./RecordReadActions";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import DecisionEditor from "./DecisionEditor";
import DecisionReader from "./DecisionReader";
import { RecordEditorFailure, useOpenInEditor } from "./OpenInEditor";
import { ArchiveRefusal, useRecordArchive } from "./RecordArchive";
import { SuccessToast } from "./SuccessToast";

interface DecisionDetailProps {
	decisions: Decision[];
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

function DecisionUnavailable({ message }: { message: string }) {
	return (
		<div className="panel-gutter space-y-2 py-6 text-sm text-ink-2">
			<p role="alert">{message}</p>
			<Link to="/decisions" className="font-medium text-ink underline focus-ring">
				Back to Decisions
			</Link>
		</div>
	);
}

export default function DecisionDetail({ decisions, onRefreshData, dateFormat }: DecisionDetailProps) {
	const { id } = useParams();
	const { canWrite } = useBrowserAccess();
	const routeIdentity = id && id !== "new" ? decisionIdKey(id) : null;
	if (id === "new" && !canWrite) return <Navigate to="/decisions" replace />;
	if (id !== "new" && !routeIdentity) return <DecisionUnavailable message="No decision selected" />;
	const listedDecision = routeIdentity ? decisions.find((item) => decisionIdKey(item.id) === routeIdentity) : undefined;
	return (
		<DecisionPage
			id={routeIdentity}
			listedDecision={listedDecision}
			onRefreshData={onRefreshData}
			dateFormat={dateFormat}
		/>
	);
}

interface DecisionPageProps {
	id: string | null;
	listedDecision?: Decision;
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

function DecisionPage({ id, listedDecision, onRefreshData, dateFormat }: DecisionPageProps) {
	const navigate = useNavigate();
	const location = useLocation();
	const [search, setSearch] = useSearchParams();
	const { apiClient, canWrite, projectId } = useBrowserAccess();
	const workspace = useWorkspace();
	const [moveError, setMoveError] = useState("");
	const [moving, setMoving] = useState(false);
	const activeMove = useRef<object | null>(null);
	useLayoutEffect(() => {
		setMoving(false);
		setMoveError("");
		return () => {
			activeMove.current = null;
		};
	}, [id]);
	const [read, setRead] = useState<{ id: string; decision?: Decision; error?: Error } | null>(null);
	const current = read?.id === id ? read : null;
	const decision = current?.decision;
	const error = current?.error;
	const [editId, setEditId] = useState<string | null>(null);
	const [readVersion, setReadVersion] = useState(0);
	const [savedRecord, setSavedRecord] = useState<Pick<Decision, "id" | "title"> | null>(null);
	const savedTitle = savedRecord && decisionIdKey(savedRecord.id) === id ? savedRecord.title : "";
	const editable = canWrite && decision && !decision.archived;
	const isEditing = canWrite && (!id || (editable && editId === id));
	const archiveRecord = editable && !isEditing ? decision : null;
	const { archive, isArchiving, archiveError, dismissArchiveError } = useRecordArchive(
		"decision",
		archiveRecord,
		id,
		onRefreshData,
	);
	const editor = useOpenInEditor(decision?.id);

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
		if (activeMove.current || !window.confirm(`Move “${record.title}” to the workspace? It will leave this project.`)) return;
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
				Loading...
			</p>
		);
	const sourceParam = search.get("fromQuestion");
	if (decision && sourceParam !== null) {
		const source = parseSourceQuestion(sourceParam);
		if (!source || !sameSourceQuestion(decision.sourceQuestion, source)) {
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
				? `Decision ${id} not found.`
				: (error?.message ?? "Decision not found.");
		return <DecisionUnavailable message={message} />;
	}
	return (
		<>
			<DecisionReader
				record={decision}
				dateFormat={dateFormat}
				// Not finishSave: the reader stays on screen while the decision is reread, so keyboard focus stays on it.
				onStatusSaved={editable ? refreshAfterSave : undefined}
				actions={
					editable && (
						<RecordReadActions
							onEdit={() => setEditId(id)}
							onOpenInEditor={() => void editor.open(() => apiClient.openDecisionInEditor(decision.id))}
							openingEditor={editor.pending}
							onArchive={archive}
							archiveDisabled={isArchiving || moving}
							extraAction={workspace && projectId
								? { label: "Move to workspace", onSelect: () => void moveToWorkspace(decision) }
								: undefined}
						/>
					)
				}
				notice={
					<>
						{moveError && <p role="alert" className="text-sm text-blocked">{moveError}</p>}
						{error && (
							<p role="alert" className="text-sm text-blocked">
								{error.message}
							</p>
						)}
						{archiveError && <ArchiveRefusal message={archiveError} onDismiss={dismissArchiveError} />}
						{editor.failure && <RecordEditorFailure failure={editor.failure} onDismiss={editor.dismiss} />}
					</>
				}
			/>
			{savedTitle && (
				<SuccessToast
					message={`Decision "${savedTitle}" saved successfully!`}
					onDismiss={() => setSavedRecord(null)}
					icon={<span aria-hidden="true">✓</span>}
				/>
			)}
		</>
	);
}
