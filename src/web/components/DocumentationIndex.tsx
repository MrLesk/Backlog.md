import { useId, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { DOCUMENT_TYPE_VALUES, type Document, type DocumentType } from "../../types";
import { documentKey, documentSelector } from "../../utils/document-id";
import { getDocumentSubPathFromRelativePath } from "../../utils/document-path";
import { parseStoredUtcDate } from "../../utils/utc-timestamp";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { documentUrlPath } from "../utils/urlHelpers";
import { RecordFilterTabs, RecordIndexHeader } from "./RecordPage";
import StoredDate from "./StoredDate";

const typeLabels: Record<DocumentType, string> = {
	guide: "Guides",
	readme: "Readmes",
	specification: "Specifications",
	other: "Other",
};
const filterOptions = [
	{ value: "", label: "All" },
	...DOCUMENT_TYPE_VALUES.map((value) => ({ value, label: typeLabels[value] })),
];
const desktopColumns = "@4xl:grid-cols-[minmax(0,1fr)_84px_110px_220px_84px]";
const chip =
	"inline-block max-w-full truncate rounded-chip px-1.5 py-1 text-[11.5px] font-medium leading-none text-ink-2";

function lastUpdateTime(doc: Document) {
	return parseStoredUtcDate(doc.updatedDate ?? doc.createdDate)?.getTime() ?? Number.NEGATIVE_INFINITY;
}

function groupByFolder(docs: Document[]) {
	const folders = new Map<string, Document[]>();
	for (const doc of docs) {
		const folder =
			doc.kind === "file" ? doc.path.split("/").slice(0, -1).join("/") : getDocumentSubPathFromRelativePath(doc.path);
		const group = folders.get(folder);
		if (group) group.push(doc);
		else folders.set(folder, [doc]);
	}
	for (const records of folders.values()) {
		records.sort((left, right) => lastUpdateTime(right) - lastUpdateTime(left));
	}
	return [...folders].sort(([first], [second]) => first.localeCompare(second));
}

/** The mark of a document in a list of records: the Docs list and the results of search. */
export function DocumentMark() {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.4"
			strokeLinejoin="round"
			className="size-4 shrink-0 text-ink-3"
			aria-hidden="true"
		>
			<path d="M4 2.5h5l3 3v8H4zM9 2.5v3h3M6 9h4M6 11.2h4" />
		</svg>
	);
}

function DocumentRow({ doc, indexSearch, dateFormat }: { doc: Document; indexSearch: string; dateFormat?: string }) {
	const tags = doc.tags ?? [];
	return (
		<Link
			to={documentUrlPath(doc)}
			state={{ indexSearch }}
			aria-label={doc.kind === "file" ? `Open file ${doc.path}: ${doc.title}` : `Open ${doc.id}: ${doc.title}`}
			className={`grid min-h-[42px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-line-soft panel-gutter py-2 text-[13px] text-ink hover:bg-hover focus-ring @4xl:py-0 ${desktopColumns}`}
		>
			<span className="flex min-w-0 items-center gap-[9px] font-medium">
				<DocumentMark />
				<span className="min-w-0 wrap-anywhere @4xl:truncate" title={doc.title}>
					{doc.title}
				</span>
			</span>
			<span title={documentKey(doc)} className="truncate font-mono text-xs font-medium text-ink-3">
				{documentSelector(doc)}
			</span>
			<span className="col-span-2 flex min-w-0 flex-wrap items-center gap-1 @4xl:contents">
				<span className="inline-flex min-w-0">
					<span className={`${chip} ring-1 ring-line ring-inset`}>{doc.type}</span>
				</span>
				<span className="flex min-w-0 flex-wrap items-center gap-1">
					{tags.slice(0, 3).map((tag) => (
						<span key={tag} title={tag} className={`${chip} bg-surface-2`}>
							{tag}
						</span>
					))}
					{tags.length > 3 && (
						<span title={tags.slice(3).join(", ")} className="font-mono text-xs text-ink-3">
							+{tags.length - 3}
						</span>
					)}
				</span>
				<StoredDate
					value={doc.updatedDate ?? doc.createdDate}
					dateFormat={dateFormat}
					compact
					className="ml-auto text-xs text-ink-3 @4xl:ml-0"
				/>
			</span>
		</Link>
	);
}

interface DocumentFolderProps {
	folder: string;
	records: Document[];
	open: boolean;
	onToggle: () => void;
	indexSearch: string;
	dateFormat?: string;
}

function DocumentFolder({ folder, records, open, onToggle, indexSearch, dateFormat }: DocumentFolderProps) {
	const listId = useId();
	return (
		<div>
			<h3 className="border-t border-line-soft bg-surface-2 panel-gutter">
				<button
					type="button"
					aria-expanded={open}
					aria-controls={listId}
					onClick={onToggle}
					className="flex h-[33px] w-full items-center gap-2 rounded-control text-left text-[13px] font-semibold text-ink focus-ring"
				>
					<svg
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.4"
						className={`size-3.5 shrink-0 text-ink-3 ${open ? "" : "-rotate-90"}`}
						aria-hidden="true"
					>
						<path d="m4 6 4 4 4-4" />
					</svg>
					{folder && (
						<svg
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.4"
							className="size-3.5 shrink-0 text-ink-3"
							aria-hidden="true"
						>
							<path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
						</svg>
					)}
					<span className="truncate">{folder || "Top level"}</span>
					<span className="font-mono text-[11.5px] font-medium text-ink-3">{records.length}</span>
				</button>
			</h3>
			<ul id={listId} hidden={!open}>
				{records.map((doc) => (
					<li key={doc.path || doc.id}>
						<DocumentRow doc={doc} indexSearch={indexSearch} dateFormat={dateFormat} />
					</li>
				))}
			</ul>
		</div>
	);
}

interface DocumentationIndexProps {
	docs: Document[];
	isLoading: boolean;
	error?: Error | null;
	onRetry: () => void;
	dateFormat?: string;
}

/** The type and text live in the URL so a link, Back or a reload opens the same list. */
export default function DocumentationIndex({ docs, isLoading, error, onRetry, dateFormat }: DocumentationIndexProps) {
	const { canWrite } = useBrowserAccess();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const type = filterOptions.find((option) => option.value === params.get("type"))?.value ?? "";
	const search = params.get("search") ?? "";
	const query = search.trim().toLowerCase();
	const visible = useMemo(
		() =>
			docs.filter(
				(doc) =>
					(!type || doc.type === type) &&
					(doc.title.toLowerCase().includes(query) || documentKey(doc).toLowerCase().includes(query)),
			),
		[docs, query, type],
	);
	const groups = useMemo(() => groupByFolder(visible), [visible]);
	const [collapsed, setCollapsed] = useState(() => new Set<string>());

	function changeFilter(key: "type" | "search", value: string) {
		const next = new URLSearchParams(params);
		if (value) next.set(key, value);
		else next.delete(key);
		setParams(next, { replace: true });
	}

	function toggleFolder(folder: string) {
		setCollapsed((current) => {
			const next = new Set(current);
			if (next.has(folder)) next.delete(folder);
			else next.add(folder);
			return next;
		});
	}

	return (
		<section className="flex min-h-0 flex-col md:h-full">
			<RecordIndexHeader
				title={APP_PAGES.documents.label}
				count={isLoading || error ? "—" : type || query ? `${visible.length} of ${docs.length}` : docs.length}
				filter={
					<RecordFilterTabs
						label="Document type"
						options={filterOptions}
						value={type}
						onChange={(value) => changeFilter("type", value)}
					/>
				}
				search={{ label: "Search docs", value: search, onChange: (value) => changeFilter("search", value) }}
				create={canWrite ? { to: "/documentation/new", label: "New doc" } : undefined}
			/>
			<div className="@container min-h-0 flex-1 overflow-auto">
				{error ? (
					<div role="alert" className="panel-gutter py-10 text-center text-sm text-ink-2">
						<p>Unable to load documents. {error.message}</p>
						<button
							type="button"
							onClick={onRetry}
							className="mt-3 rounded-control border border-line px-3 py-1.5 text-ink hover:bg-hover focus-ring"
						>
							Retry
						</button>
					</div>
				) : isLoading ? (
					<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
						Loading documents…
					</p>
				) : groups.length === 0 ? (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">
						{docs.length ? "No documents match these filters" : "No documents yet"}
					</p>
				) : (
					<>
						<div
							aria-hidden="true"
							className={`sticky top-0 z-10 hidden h-8 items-center gap-x-3.5 border-b border-line-soft bg-surface panel-gutter section-caption @4xl:grid ${desktopColumns}`}
						>
							<span>Title</span>
							<span>{docs.some((doc) => doc.kind === "file") ? "ID or file" : "ID"}</span>
							<span>Type</span>
							<span>Tags</span>
							<span>Updated</span>
						</div>
						{groups.map(([folder, records]) => (
							<DocumentFolder
								key={folder}
								folder={folder}
								records={records}
								open={!collapsed.has(folder)}
								onToggle={() => toggleFolder(folder)}
								indexSearch={location.search}
								dateFormat={dateFormat}
							/>
						))}
					</>
				)}
			</div>
		</section>
	);
}
