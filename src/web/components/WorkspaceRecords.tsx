import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { collectAvailableLabels } from "../../utils/label-filter";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { TaskIdIndexProvider } from "../contexts/TaskIdIndexContext";
import type { WorkspaceRecordIndex } from "../lib/api";
import { APP_PAGES } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import DecisionDetail from "./DecisionDetail";
import DecisionLog from "./DecisionLog";
import DocumentationDetail from "./DocumentationDetail";
import DocumentationIndex from "./DocumentationIndex";
import { PageHeader } from "./PageHeader";

/** The same readers and editors as a project, backed by workspace aggregation on index views and own routes on detail views. */
export default function WorkspaceRecords() {
	const { apiClient, projectId } = useBrowserAccess();
	const { t } = useI18n();
	const { pathname, search } = useLocation();
	const showingArchived = new URLSearchParams(search).get("archived") === "true";
	const [index, setIndex] = useState<WorkspaceRecordIndex>();
	const [archivedIndex, setArchivedIndex] = useState<WorkspaceRecordIndex>();
	const [revision, setRevision] = useState(0);
	const [error, setError] = useState<Error>();
	const latestRead = useRef(0);
	const refresh = useCallback(async () => {
		const read = ++latestRead.current;
		try {
			const [records, archivedRecords] = await Promise.all([
				apiClient.fetchWorkspaceRecordIndex({ scope: "all" }),
				showingArchived ? apiClient.fetchWorkspaceRecordIndex({ scope: "all", archived: true }) : Promise.resolve(undefined),
			]);
			if (latestRead.current !== read) return;
			setIndex(records);
			if (archivedRecords) setArchivedIndex(archivedRecords);
			setRevision((version) => version + 1);
			setError(undefined);
		} catch (cause) {
			if (latestRead.current === read) setError(cause instanceof Error ? cause : new Error(String(cause)));
		}
	}, [apiClient, showingArchived]);
	useEffect(() => {
		void refresh();
		const eventsPath = projectId ? `${projectPageBase(projectId)}/api/record-events` : "/workspace/api/record-events";
		const changes = new EventSource(eventsPath);
		changes.onopen = refresh;
		changes.onmessage = refresh;
		return () => {
			latestRead.current++;
			changes.close();
		};
	}, [projectId, refresh]);

	const localScopeId = projectId ?? ".";
	const ownDocs = useMemo(
		() => (index?.docs ?? []).filter((doc) => !doc.projectScope || doc.projectScope.id === localScopeId),
		[index?.docs, localScopeId],
	);
	const ownDecisions = useMemo(
		() =>
			(index?.decisions ?? []).filter(
				(decision) => !decision.projectScope || decision.projectScope.id === localScopeId,
			),
		[index?.decisions, localScopeId],
	);
	// Until the records arrive, the header of the page they belong to names it: this router serves only Docs and Decisions.
	const waitingHeader = (
		<PageHeader
			title={t(pathname.startsWith(APP_PAGES.decisions.path) ? APP_PAGES.decisions.labelKey : APP_PAGES.documents.labelKey)}
		/>
	);
	if (error) {
		return (
			<>
				{waitingHeader}
				<div role="alert" className="panel-gutter py-6 text-sm">
					<p>{error.message}</p>
					<button
						type="button"
						className="mt-3 rounded-control border border-line px-3 py-1.5 focus-ring"
						onClick={refresh}
					>
						{t("common.retry")}
					</button>
				</div>
			</>
		);
	}
	if (!index) {
		return (
			<>
				{waitingHeader}
				<p role="status" className="panel-gutter py-6 text-sm">{t("overview.loadingWorkspaceRecords")}</p>
			</>
		);
	}
	return (
		<TaskIdIndexProvider tasks={[]} docs={ownDocs} decisions={ownDecisions}>
			<Routes>
				<Route
					path="documentation"
					element={
						<DocumentationIndex
							docs={index.docs}
							archivedDocs={showingArchived ? (archivedIndex?.docs ?? []) : undefined}
							isLoading={showingArchived && !archivedIndex}
							onRetry={refresh}
						/>
					}
				/>
				<Route
					path="documentation/:id/:title?"
					element={
						<DocumentationDetail
							refreshVersion={revision}
							onRefreshData={refresh}
							availableLabels={collectAvailableLabels(index.docs)}
						/>
					}
				/>
				<Route
					path="decisions"
					element={
						<DecisionLog
							decisions={index.decisions}
							archivedDecisions={showingArchived ? (archivedIndex?.decisions ?? []) : undefined}
							statuses={index.statuses}
						/>
					}
				/>
				<Route
					path="decisions/:id/:title?"
					element={<DecisionDetail decisions={ownDecisions} onRefreshData={refresh} />}
				/>
			</Routes>
		</TaskIdIndexProvider>
	);
}
