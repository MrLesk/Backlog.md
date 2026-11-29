import { useState, useEffect } from "react";
import { Navigate, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { stripDecisionSectionMarkers } from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { decisionIdKey } from "../../utils/decision-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTheme } from "../contexts/ThemeContext";
import { apiClient, isAmbiguousIdConflict } from "../lib/api";
import { createRecordUrlPath } from "../utils/urlHelpers";
import AmbiguousIdNotice from "./AmbiguousIdNotice";
import DecisionEditor from "./DecisionEditor";
import ErrorBoundary from "./ErrorBoundary";
import MermaidMarkdown from "./MermaidMarkdown";
import { ArchiveButton, ArchivedLabel, ArchiveRefusal, useRecordArchive } from "./RecordArchive";
import RecordIndex from "./RecordIndex";
import { RecordEditorButton, RecordEditorFailure, useOpenInEditor } from "./OpenInEditor";
import StoredDate from "./StoredDate";
import { SuccessToast } from "./SuccessToast";

interface DecisionDetailProps {
	decisions: Decision[];
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

export default function DecisionDetail({ decisions, onRefreshData, dateFormat }: DecisionDetailProps) {
	const { id } = useParams();
	const { canWrite } = useBrowserAccess();
	const routeIdentity = id && id !== "new" ? decisionIdKey(id) : null;
	if (id === "new" && !canWrite) return <Navigate to="/decisions" replace />;
	if (id !== "new" && !routeIdentity) {
		return <RecordIndex title="Decisions" path="/decisions" records={id ? [] : decisions} emptyMessage={id ? "No decision selected" : "No decisions"} />;
	}
	const cached = routeIdentity ? decisions.find(item => decisionIdKey(item.id) === routeIdentity) : undefined;
	return <DecisionPage id={routeIdentity} cached={cached} onRefreshData={onRefreshData} dateFormat={dateFormat} />;
}

interface DecisionPageProps {
	id: string | null;
	cached?: Decision;
	onRefreshData: () => Promise<void>;
	dateFormat?: string;
}

function DecisionPage({ id, cached, onRefreshData, dateFormat }: DecisionPageProps) {
	const navigate = useNavigate();
	const [search, setSearch] = useSearchParams();
	const { canWrite } = useBrowserAccess();
	const { theme } = useTheme();
	const [read, setRead] = useState<{ id: string; decision: Decision | null; error: Error | null } | null>(null);
	const current = read && read.id === id ? read : null;
	const decision = current?.decision;
	const error = current?.error;
	const loading = Boolean(id && !current);
	const [editId, setEditId] = useState<string | null>(null);
	const [readVersion, setReadVersion] = useState(0);
	const [savedRecord, setSavedRecord] = useState<Pick<Decision, "id" | "title"> | null>(null);
	const savedTitle = savedRecord && decisionIdKey(savedRecord.id) === id ? savedRecord.title : "";
	const matched = decision && decisionIdKey(decision.id) === id ? decision : null;
	const isEditing = canWrite && (!id || (editId === id && matched && !matched.archived));
	const archiveRecord = canWrite && !isEditing && !loading && !matched?.archived ? matched : null;
	const editor = useOpenInEditor(matched?.id);
	const { archive, isArchiving, archiveError, dismissArchiveError } = useRecordArchive(
		"decision", archiveRecord, id, onRefreshData,
	);

	useEffect(() => {
		if (!id) return;
		let active = true;
		apiClient.fetchDecision(id).then(
			record => {
				if (!active) return;
				setRead({ id, decision: record, error: null });
			},
			cause => {
				if (!active) return;
				setRead({ id, decision: isAmbiguousIdConflict(cause) ? null : cached ?? null, error: cause instanceof Error ? cause : new Error("Failed to load decision.") });
			},
		);
		return () => { active = false; };
	}, [id, cached, readVersion]);

	useEffect(() => { setEditId(null); }, [id]);

	useEffect(() => {
		if (search.get("edit") !== "true") return;
		setEditId(canWrite ? id : null);
		setSearch(params => {
			params.delete("edit");
			return params;
		}, { replace: true });
	}, [search, setSearch, canWrite, id]);

	useEffect(() => {
		if (!savedRecord) return;
		const timer = setTimeout(() => setSavedRecord(null), 4000);
		return () => clearTimeout(timer);
	}, [savedRecord]);

	function finishSave(saved: Pick<Decision, "id" | "title">) {
		setEditId(null);
		setRead(null);
		setSavedRecord(saved);
		setReadVersion(version => version + 1);
		navigate(createRecordUrlPath("/decisions", saved), { replace: Boolean(id) });
		void onRefreshData();
	}

	if (isAmbiguousIdConflict(error)) return <AmbiguousIdNotice message={error.message} />;
	if (loading) return <div className="flex-1 flex items-center justify-center"><div className="text-gray-500">Loading...</div></div>;
	if (isEditing) {
		return (
			<DecisionEditor
				key={id ?? "new"}
				record={matched ?? undefined}
				onCancel={() => { if (id) setEditId(null); else navigate("/decisions"); }}
				onSaved={finishSave}
			/>
		);
	}
	if (!decision) return <p role="alert" className="p-4 text-ink">{error?.message ?? "Decision not found"}</p>;

	const getStatusColor = (status: string) => {
		const colors = {
			'proposed': 'bg-yellow-50 text-yellow-700 border-yellow-200',
			'accepted': 'bg-green-50 text-green-700 border-green-200',
			'rejected': 'bg-red-50 text-red-700 border-red-200',
			'superseded': 'bg-gray-50 text-gray-700 border-gray-200',
		} as const;
		return colors[status.toLowerCase() as keyof typeof colors] || 'bg-gray-50 text-gray-700 border-gray-200';
	};

	return (
		<ErrorBoundary>
			<div className="h-full bg-white dark:bg-gray-900 flex flex-col transition-colors duration-200">
			<div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 transition-colors duration-200">
				<div className="max-w-4xl mx-auto px-4 py-4 sm:px-8 sm:py-6">
					{/* The header and its metadata row wrap, so on a narrow window the buttons stay on the page. */}
					<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 mb-6">
						<div className="min-w-0 flex-1">
							<h1 className="wrap-anywhere text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2 transition-colors duration-200">
								{decision.title}
							</h1>
							<div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-500 dark:text-gray-400 transition-colors duration-200">
								{decision.archived && <ArchivedLabel />}
								<div className="flex items-center space-x-2">
									<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a.997.997 0 01-1.414 0l-7-7A1.997 1.997 0 013 12V7a4 4 0 014-4z" />
									</svg>
									<span>ID: {decision?.id}</span>
								</div>
								<div className="flex items-center space-x-2">
									<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
									</svg>
									<span>Decision</span>
								</div>
								{decision?.date && (
									<div className="flex items-center space-x-2">
										<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
										</svg>
										<span>Date: <StoredDate value={decision.date} dateFormat={dateFormat} /></span>
									</div>
								)}
								{decision?.status && (
									<div className="flex items-center space-x-2">
										<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
										</svg>
										<span 
											className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border ${getStatusColor(decision.status)}`}
										>
											{decision.status.charAt(0).toUpperCase() + decision.status.slice(1)}
										</span>
									</div>
								)}
							</div>
						</div>
						<div className="flex items-center space-x-3">
							{archiveRecord && <RecordEditorButton
								onClick={() => void editor.open(() => apiClient.openDecisionInEditor(archiveRecord.id))}
								disabled={editor.pending}
							/>}
							{archiveRecord && (
								<>
									<button type="button" className="compact-control border border-line bg-surface px-3 text-sm text-ink hover:bg-hover focus-ring" disabled={isArchiving} onClick={() => setEditId(id)}>Edit</button>
									<ArchiveButton onClick={archive} disabled={isArchiving} />
								</>
							)}
						</div>
					</div>
				</div>
				{archiveError && <ArchiveRefusal message={archiveError} onDismiss={dismissArchiveError} />}
				{editor.failure && <RecordEditorFailure failure={editor.failure} onDismiss={editor.dismiss} />}
			</div>

			{/* Content Section */}
			<div className="flex-1 bg-gray-50 dark:bg-gray-800 transition-colors duration-200 flex flex-col">
				<div className="flex-1 p-4 sm:p-8 flex flex-col min-h-0">
					<div className="prose prose-sm !max-w-none w-full p-3 sm:p-6 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-x-auto wrap-anywhere" data-color-mode={theme}>
						<MermaidMarkdown source={stripDecisionSectionMarkers(decision.rawContent)} />
					</div>
				</div>
			</div>
			</div>
			
		{/* Save Success Toast */}
		{savedTitle && (
			<SuccessToast
				message={`Decision "${savedTitle}" saved successfully!`}
				onDismiss={() => setSavedRecord(null)}
				icon={
					<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
					</svg>
				}
			/>
		)}
		</ErrorBoundary>
	);
}
