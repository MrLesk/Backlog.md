import { useMemo } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import type { Decision } from "../../types";
import { parseStoredUtcDate } from "../../utils/utc-timestamp";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { createRecordUrlPath } from "../utils/urlHelpers";
import {
	DecisionStatusBadge,
	DecisionStatusMark,
	decisionStatusLabel,
	isStandardDecisionStatus,
	ReplacementDecisionLink,
} from "./DecisionStatus";
import { RecordFilterTabs, RecordIndexHeader } from "./RecordPage";
import StoredDate from "./StoredDate";

interface DecisionLogProps {
	decisions: readonly Decision[];
	statuses: readonly string[];
	dateFormat?: string;
}

const columns =
	"grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-x-3.5 px-4 sm:grid-cols-[12px_96px_minmax(0,1fr)_96px] sm:px-5 min-[73.8125rem]:grid-cols-[12px_96px_minmax(0,1fr)_250px_96px]";

export default function DecisionLog({ decisions, statuses, dateFormat }: DecisionLogProps) {
	const { canWrite } = useBrowserAccess();
	const load = useOutletContext<{ isLoading?: boolean; error?: Error | null } | null>();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const status = params.get("status") ?? "";
	const search = params.get("q") ?? "";
	const ordered = useMemo(
		() =>
			[...decisions].sort((a, b) => {
				const aTime = parseStoredUtcDate(a.date)?.getTime() ?? -Infinity;
				const bTime = parseStoredUtcDate(b.date)?.getTime() ?? -Infinity;
				return bTime - aTime || b.id.localeCompare(a.id, undefined, { numeric: true });
			}),
		[decisions],
	);
	const query = search.trim().toLowerCase();
	const visible = ordered.filter(
		(item) =>
			(!status || item.status.toLowerCase() === status.toLowerCase()) &&
			(!query || item.id.toLowerCase().includes(query) || item.title.toLowerCase().includes(query)),
	);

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

	const empty = load?.error
		? "Unable to load decisions."
		: load?.isLoading
			? "Loading decisions…"
			: decisions.length === 0
				? "No decisions"
				: "No decisions match these filters.";

	return (
		<section aria-label="Decision log" className="text-ink">
			<RecordIndexHeader
				title="Decisions"
				count={decisions.length}
				filter={
					<RecordFilterTabs
						label="Filter decisions by status"
						value={status}
						options={[
							{ value: "", label: "All" },
							...statuses.map((value) => ({ value, label: decisionStatusLabel(value) })),
						]}
						onChange={(value) => changeFilter("status", value)}
					/>
				}
				search={{ label: "Search decisions", value: search, onChange: (value) => changeFilter("q", value) }}
				create={canWrite ? { to: "/decisions/new", label: "New decision" } : undefined}
			/>
			{visible.length === 0 || load?.error ? (
				<p role={load?.error ? "alert" : "status"} className="panel-gutter py-6 text-sm text-ink-2">
					{empty}
				</p>
			) : (
				<div role="table" aria-label="Decisions">
					<div role="row" className={`${columns} h-8 border-b border-line-soft section-caption`}>
						<span role="columnheader" aria-label="Decision status" />
						<span role="columnheader" className="hidden sm:block">
							ID
						</span>
						<span role="columnheader">Title</span>
						<span role="columnheader" className="hidden min-[73.8125rem]:block">
							Status
						</span>
						<span role="columnheader">Date</span>
					</div>
					{visible.map((item) => (
						<div
							role="row"
							key={item.path ?? item.id}
							className={`${columns} relative min-h-[42px] border-t border-line-soft py-1.5 text-[13px] hover:bg-hover focus-within:bg-hover`}
						>
							<span role="cell">
								<DecisionStatusMark status={item.status} />
							</span>
							<span role="cell" className="hidden truncate font-mono text-xs text-ink-2 sm:block">
								{item.id}
							</span>
							<div role="cell" className="min-w-0">
								<Link
									to={createRecordUrlPath("/decisions", item)}
									state={{ indexSearch: location.search }}
									className={`focus-ring wrap-anywhere after:absolute after:inset-0 hover:underline ${item.status.toLowerCase() === "superseded" ? "text-ink-3" : "font-medium"}`}
								>
									{item.title}
								</Link>
								<span className="block font-mono text-xs text-ink-3 sm:hidden">{item.id}</span>
							</div>
							<div
								role="cell"
								className={`col-start-2 row-start-2 flex-wrap items-center gap-1 sm:col-start-3 min-[73.8125rem]:col-start-4 min-[73.8125rem]:row-start-1 min-[73.8125rem]:flex ${item.supersededBy || !isStandardDecisionStatus(item.status) ? "flex" : "hidden"}`}
							>
								<DecisionStatusBadge status={item.status} />
								{item.supersededBy && (
									<span className="text-xs text-ink-3">
										by <ReplacementDecisionLink id={item.supersededBy} indexSearch={location.search} />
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
					))}
				</div>
			)}
		</section>
	);
}
