import { useEffect, useMemo, useState } from "react";
import { useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { parseStoredUtcDate } from "../../utils/utc-timestamp";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { DecisionWithDetail } from "../lib/api";
import { createRecordUrlPath } from "../utils/urlHelpers";
import {
	DecisionStatusBadge,
	DecisionStatusMark,
	decisionStatusLabel,
	isStandardDecisionStatus,
	ReplacementDecisionLink,
} from "./DecisionStatus";
import { RecordFilterTabs, RecordIndexHeader } from "./RecordPage";
import { indexLinkTarget, RecordIndexLink, RecordProjectFilter, RecordProjects, useRecordProjects } from "./RecordProjects";
import StoredDate from "./StoredDate";

interface DecisionLogProps {
	decisions: readonly DecisionWithDetail[];
	archivedDecisions?: readonly DecisionWithDetail[];
	statuses: readonly string[];
	dateFormat?: string;
}

const columns =
	"grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-x-3.5 px-4 sm:grid-cols-[12px_96px_minmax(0,1fr)_96px] sm:px-5 min-[73.8125rem]:grid-cols-[12px_96px_minmax(0,1fr)_250px_96px]";

export default function DecisionLog({ decisions, archivedDecisions, statuses, dateFormat }: DecisionLogProps) {
	const { apiClient, canWrite, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const load = useOutletContext<{ isLoading?: boolean; error?: Error | null } | null>();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const status = params.get("status") ?? "";
	const search = params.get("q") ?? "";
	const showingArchived = canWrite && params.get("archived") === "true";
	const [fetchedArchived, setFetchedArchived] = useState<DecisionWithDetail[]>([]);
	const [archivedLoading, setArchivedLoading] = useState(false);
	const [archivedError, setArchivedError] = useState<Error | null>(null);

	useEffect(() => {
		if (!showingArchived || archivedDecisions !== undefined) return;
		let current = true;
		setArchivedLoading(true);
		setArchivedError(null);
		apiClient
			.fetchDecisions({ archived: true })
			.then((items) => {
				if (!current) return;
				setFetchedArchived(items);
				setArchivedLoading(false);
			})
			.catch((cause) => {
				if (!current) return;
				setArchivedError(cause instanceof Error ? cause : new Error(String(cause)));
				setArchivedLoading(false);
			});
		return () => {
			current = false;
		};
	}, [apiClient, archivedDecisions, showingArchived]);

	const sourceDecisions = showingArchived ? (archivedDecisions ?? fetchedArchived) : decisions;
	const effectiveError = showingArchived && archivedDecisions === undefined ? archivedError : load?.error;
	const effectiveLoading = showingArchived && archivedDecisions === undefined ? archivedLoading : load?.isLoading;

	const { projects, projectFilter } = useRecordProjects(decisions, archivedDecisions, params.get("project"));
	const ordered = useMemo(
		() =>
			[...sourceDecisions].sort((a, b) => {
				const aTime = parseStoredUtcDate(a.date)?.getTime() ?? -Infinity;
				const bTime = parseStoredUtcDate(b.date)?.getTime() ?? -Infinity;
				return bTime - aTime || b.id.localeCompare(a.id, undefined, { numeric: true });
			}),
		[sourceDecisions],
	);
	const query = search.trim().toLowerCase();
	const visible = ordered.filter(
		(item) =>
			(!status || item.status.toLowerCase() === status.toLowerCase()) &&
			(!projectFilter || item.projectScope?.id === projectFilter) &&
			(!query || item.id.toLowerCase().includes(query) || item.title.toLowerCase().includes(query)),
	);
	const title = t(workspaceRecords ? "nav.allDecisions" : "nav.decisions");

	function changeFilter(key: string, value: string) {
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (value) next.set(key, value);
				else next.delete(key);
				return next;
			},
			{ replace: true },
		);
	}

	const empty = effectiveError
		? t("decisions.unableToLoad")
		: effectiveLoading
			? t("decisions.loading")
			: sourceDecisions.length === 0
				? showingArchived
					? t("decisions.noArchivedDecisions")
					: t("decisions.noDecisions")
				: t("decisions.noDecisionsMatch");

	return (
		<section aria-label={t("decisions.logLabel")} className="text-ink">
			<RecordIndexHeader
				title={title}
				count={status || query || projectFilter
					? t("common.countOfTotal", { visible: visible.length, total: sourceDecisions.length })
					: sourceDecisions.length}
				filter={
					<div className="flex flex-wrap items-center gap-2">
						<RecordFilterTabs
							label={t("decisions.filterByStatus")}
							value={status}
							options={[
								{ value: "", label: t("common.all") },
								...statuses.map((value) => ({ value, label: decisionStatusLabel(value, t) })),
							]}
							onChange={(value) => changeFilter("status", value)}
						/>
						{canWrite && (
							<RecordFilterTabs
								label={t("recordArchive.stateFilter")}
								options={[
									{ value: "", label: t("common.active") },
									{ value: "true", label: t("common.archived") },
								]}
								value={showingArchived ? "true" : ""}
								onChange={(value) => changeFilter("archived", value)}
							/>
						)}
						<RecordProjectFilter projects={projects} value={projectFilter} onChange={(value) => changeFilter("project", value)} />
					</div>
				}
				search={{ label: t("decisions.searchDecisions"), value: search, onChange: (value) => changeFilter("q", value) }}
				create={canWrite ? { label: t("decisions.newDecision"), ...indexLinkTarget(projectFilter, "/decisions/new") } : undefined}
			/>
			{visible.length === 0 || effectiveError ? (
				<p role={effectiveError ? "alert" : "status"} className="panel-gutter py-6 text-sm text-ink-2">
					{empty}
				</p>
			) : (
				<div role="table" aria-label={title}>
					<div role="row" className={`${columns} h-8 border-b border-line-soft section-caption`}>
						<span role="columnheader" aria-label={t("decisions.decisionStatus")} />
						<span role="columnheader" className="hidden sm:block">
							{t("docs.id")}
						</span>
						<span role="columnheader">{t("common.title")}</span>
						<span role="columnheader" className="hidden min-[73.8125rem]:block">
							{t("common.status")}
						</span>
						<span role="columnheader">{t("common.date")}</span>
					</div>
					<RecordProjects projects={projects} records={visible} table>
						{(records) => records.map((item) => (
							<DecisionLogRow key={item.path ?? item.id} item={item} indexSearch={location.search} dateFormat={dateFormat} />
						))}
					</RecordProjects>
				</div>
			)}
		</section>
	);
}

function DecisionLogRow({
	item,
	indexSearch,
	dateFormat,
}: {
	item: DecisionWithDetail;
	indexSearch: string;
	dateFormat?: string;
}) {
	const { t } = useI18n();
	const recordPath = createRecordUrlPath("/decisions", item);
	const linkClassName = `focus-ring wrap-anywhere after:absolute after:inset-0 hover:underline ${
		item.status.toLowerCase() === "superseded" ? "text-ink-3" : "font-medium"
	}`;
	const statusCellVisible = Boolean(item.supersededBy || !isStandardDecisionStatus(item.status));

	return (
		<div
			role="row"
			className={`${columns} relative min-h-[42px] border-t border-line-soft py-1.5 text-[13px] hover:bg-hover focus-within:bg-hover`}
		>
			<span role="cell">
				<DecisionStatusMark status={item.status} />
			</span>
			<span role="cell" className="hidden truncate font-mono text-xs text-ink-2 sm:block">
				{item.id}
			</span>
			<div role="cell" className="flex min-w-0 flex-wrap items-center gap-2">
				<RecordIndexLink project={item.projectScope} path={recordPath} indexSearch={indexSearch} className={linkClassName}>
					{item.title}
				</RecordIndexLink>
				<span className="block basis-full font-mono text-xs text-ink-3 sm:hidden">{item.id}</span>
			</div>
			<div
				role="cell"
				className={`col-start-2 row-start-2 flex-wrap items-center gap-1 sm:col-start-3 min-[73.8125rem]:col-start-4 min-[73.8125rem]:row-start-1 min-[73.8125rem]:flex ${statusCellVisible ? "flex" : "hidden"}`}
			>
				<DecisionStatusBadge status={item.status} />
				{item.supersededBy && (
					<span className="text-xs text-ink-3">
						{t("decisions.byPrefix")}
						<ReplacementDecisionLink project={item.projectScope} id={item.supersededBy} indexSearch={indexSearch} />
					</span>
				)}
			</div>
			<span
				role="cell"
				className="col-start-3 row-start-1 text-xs text-ink-3 sm:col-start-4 min-[73.8125rem]:col-start-5"
			>
				<StoredDate value={item.date} dateFormat={dateFormat} compact />
			</span>
		</div>
	);
}
