import { useCallback, useEffect, useRef, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import type { WorkspaceRecordIndex } from "../lib/api";
import { APP_PAGES } from "../lib/app-pages";
import DecisionDetail from "./DecisionDetail";
import DecisionLog from "./DecisionLog";
import DocumentationDetail from "./DocumentationDetail";
import DocumentationIndex from "./DocumentationIndex";
import { PageHeader } from "./PageHeader";

/** The same readers and editors as a project, backed only by this workspace's record routes. */
export default function WorkspaceRecords() {
	const { apiClient } = useBrowserAccess();
	const { pathname } = useLocation();
	const [index, setIndex] = useState<WorkspaceRecordIndex>();
	const [revision, setRevision] = useState(0);
	const [error, setError] = useState<Error>();
	const latestRead = useRef(0);
	const refresh = useCallback(async () => {
		const read = ++latestRead.current;
		try {
			const records = await apiClient.fetchWorkspaceRecordIndex();
			if (latestRead.current !== read) return;
			setIndex(records);
			setRevision(version => version + 1);
			setError(undefined);
		} catch (cause) {
			if (latestRead.current === read) setError(cause instanceof Error ? cause : new Error(String(cause)));
		}
	}, [apiClient]);
	useEffect(() => {
		void refresh();
		const changes = new EventSource("/workspace/api/record-events");
		changes.onopen = refresh;
		changes.onmessage = refresh;
		return () => {
			latestRead.current++;
			changes.close();
		};
	}, [refresh]);
	// Until the records arrive, the header of the page they belong to names it: this router serves only Docs and Decisions.
	const waitingHeader = (
		<PageHeader
			title={pathname.startsWith(APP_PAGES.decisions.path) ? APP_PAGES.decisions.label : APP_PAGES.documents.label}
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
						Retry
					</button>
				</div>
			</>
		);
	}
	if (!index) {
		return (
			<>
				{waitingHeader}
				<p role="status" className="panel-gutter py-6 text-sm">Loading workspace records…</p>
			</>
		);
	}
	return (
		<Routes>
			<Route path="documentation" element={<DocumentationIndex docs={index.docs} isLoading={false} onRetry={refresh} />} />
			<Route
				path="documentation/:id/:title?"
				element={<DocumentationDetail refreshVersion={revision} onRefreshData={refresh} />}
			/>
			<Route path="decisions" element={<DecisionLog decisions={index.decisions} statuses={index.statuses} />} />
			<Route
				path="decisions/:id/:title?"
				element={<DecisionDetail decisions={index.decisions} onRefreshData={refresh} />}
			/>
		</Routes>
	);
}
