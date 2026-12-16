import { useEffect, useId, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { documentKey, documentSelector } from "../../utils/document-id";
import { getDocumentSubPathFromRelativePath } from "../../utils/document-path";
import { collectAvailableLabels, matchesLabelFilter } from "../../utils/label-filter";
import { parseStoredUtcDate } from "../../utils/utc-timestamp";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { DocumentWithDetail } from "../lib/api";
import { documentUrlPath } from "../utils/urlHelpers";
import LabelFilterDropdown from "./LabelFilterDropdown";
import { RecordFilterTabs, RecordIndexHeader } from "./RecordPage";
import { indexLinkTarget, RecordIndexLink, RecordProjectFilter, RecordProjects, useRecordProjects } from "./RecordProjects";
import StoredDate from "./StoredDate";
import { Button, ChevronDownIcon } from "./ui";

const desktopColumns = "@4xl:grid-cols-[minmax(0,1fr)_96px_220px_84px]";
const chip =
	"inline-block max-w-full truncate rounded-chip px-1.5 py-1 text-[11.5px] font-medium leading-none text-ink-2";

function lastUpdateTime(doc: DocumentWithDetail) {
	return parseStoredUtcDate(doc.updatedDate ?? doc.createdDate)?.getTime() ?? Number.NEGATIVE_INFINITY;
}

function groupByFolder(docs: DocumentWithDetail[]) {
	const folders = new Map<string, DocumentWithDetail[]>();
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

function DocumentRow({
	doc,
	indexSearch,
	dateFormat,
}: {
	doc: DocumentWithDetail;
	indexSearch: string;
	dateFormat?: string;
}) {
	const { t } = useI18n();
	const labels = doc.labels ?? [];
	const urlPath = documentUrlPath(doc);
	const ariaLabel =
		doc.kind === "file"
			? t("docs.openFile", { path: doc.path, title: doc.title })
			: t("common.openItem", { id: doc.id, title: doc.title });
	const rowClassName = `grid min-h-[42px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-line-soft panel-gutter py-2 text-[13px] text-ink hover:bg-hover focus-ring @4xl:py-0 ${desktopColumns}`;
	return (
		<RecordIndexLink
			project={doc.projectScope}
			path={urlPath}
			indexSearch={indexSearch}
			aria-label={ariaLabel}
			className={rowClassName}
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
				<span className="flex min-w-0 flex-wrap items-center gap-1">
					{labels.slice(0, 3).map((label) => (
						<span key={label} title={label} className={`${chip} bg-surface-2`}>
							{label}
						</span>
					))}
					{labels.length > 3 && (
						<span title={labels.slice(3).join(", ")} className="font-mono text-xs text-ink-3">
							+{labels.length - 3}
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
		</RecordIndexLink>
	);
}

/** Root files sit directly under the project heading. Only a named subfolder needs another heading there. */
function DocumentFolders({
	records,
	indexSearch,
	dateFormat,
	grouped,
}: {
	records: DocumentWithDetail[];
	indexSearch: string;
	dateFormat?: string;
	grouped: boolean;
}) {
	const folders = groupByFolder(records);
	return folders.map(([folder, docs]) => (
		<DocumentFolder
			key={folder}
			folder={folder}
			docs={docs}
			indexSearch={indexSearch}
			dateFormat={dateFormat}
			grouped={grouped}
		/>
	));
}

function DocumentFolder({
	folder,
	docs,
	indexSearch,
	dateFormat,
	grouped,
}: {
	folder: string;
	docs: DocumentWithDetail[];
	indexSearch: string;
	dateFormat?: string;
	grouped: boolean;
}) {
	const { t } = useI18n();
	const [open, setOpen] = useState(true);
	const listId = useId();
	const showHeading = !grouped || Boolean(folder);
	return (
		<div>
			{showHeading && (
				<h3 className={`border-t border-line-soft panel-gutter ${grouped ? "bg-surface" : "bg-surface-2"}`}>
					<button
						type="button"
						aria-expanded={open}
						aria-controls={listId}
						onClick={() => setOpen(!open)}
						className="flex min-h-[33px] w-full items-center gap-2 rounded-control text-left text-[13px] font-semibold text-ink focus-ring"
					>
						<ChevronDownIcon className={`size-3.5 shrink-0 text-ink-3 ${open ? "" : "-rotate-90"}`} />
						{folder && (
							<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className="size-3.5 shrink-0 text-ink-3" aria-hidden="true">
								<path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
							</svg>
						)}
						<span className="truncate">{folder || t("docs.topLevel")}</span>
						<span className="font-mono text-[11.5px] font-medium text-ink-3">{docs.length}</span>
					</button>
				</h3>
			)}
			<ul id={listId} hidden={!open} className={folder && grouped ? "ml-5 border-l border-line-soft" : undefined}>
				{docs.map((doc) => (
					<li key={doc.path || doc.id}>
						<DocumentRow doc={doc} indexSearch={indexSearch} dateFormat={dateFormat} />
					</li>
				))}
			</ul>
		</div>
	);
}

interface DocumentationIndexProps {
	docs: DocumentWithDetail[];
	archivedDocs?: DocumentWithDetail[];
	isLoading: boolean;
	error?: Error | null;
	onRetry: () => void;
	dateFormat?: string;
}

/** Selected labels and search text live in the URL so a link, Back, or reload opens the same list. */
export default function DocumentationIndex({
	docs,
	archivedDocs,
	isLoading,
	error,
	onRetry,
	dateFormat,
}: DocumentationIndexProps) {
	const { apiClient, canWrite, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const showingArchived = canWrite && params.get("archived") === "true";
	const [fetchedArchived, setFetchedArchived] = useState<DocumentWithDetail[]>([]);
	const [archivedLoading, setArchivedLoading] = useState(false);
	const [archivedError, setArchivedError] = useState<Error | null>(null);
	const [archivedReload, setArchivedReload] = useState(0);

	useEffect(() => {
		if (!showingArchived || archivedDocs !== undefined) return;
		let current = true;
		setArchivedLoading(true);
		setArchivedError(null);
		apiClient
			.fetchDocs({ archived: true })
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
	}, [apiClient, archivedDocs, archivedReload, showingArchived]);

	const sourceDocs = showingArchived ? (archivedDocs ?? fetchedArchived) : docs;
	const effectiveLoading = showingArchived && archivedDocs === undefined ? archivedLoading : isLoading;
	const effectiveError = showingArchived && archivedDocs === undefined ? archivedError : error;

	const availableLabels = useMemo(() => collectAvailableLabels(sourceDocs), [sourceDocs]);
	const selectedLabels = useMemo(() => {
		const raw = params
			.getAll("label")
			.flatMap((entry) => entry.split(","))
			.map((entry) => entry.trim())
			.filter((entry) => entry.length > 0);
		const canonicalByLower = new Map(availableLabels.map((label) => [label.toLowerCase(), label]));
		const seen = new Set<string>();
		const out: string[] = [];
		for (const item of raw) {
			const key = item.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(canonicalByLower.get(key) ?? item);
		}
		return out;
	}, [availableLabels, params]);
	const dropdownLabels = useMemo(
		() => collectAvailableLabels([{ labels: selectedLabels }], availableLabels),
		[availableLabels, selectedLabels],
	);
	const { projects, projectFilter } = useRecordProjects(docs, archivedDocs, params.get("project"));
	const search = params.get("search") ?? "";
	const query = search.trim().toLowerCase();
	const visible = useMemo(
		() =>
			sourceDocs.filter(
				(doc) =>
					matchesLabelFilter(doc.labels, selectedLabels, "any") &&
					(!projectFilter || doc.projectScope?.id === projectFilter) &&
					(!query ||
						doc.title.toLowerCase().includes(query) ||
						documentKey(doc).toLowerCase().includes(query) ||
						(doc.labels ?? []).some((label) => label.toLowerCase().includes(query))),
			),
		[projectFilter, query, selectedLabels, sourceDocs],
	);
	function changeFilter(key: "search" | "archived" | "project", value: string) {
		const next = new URLSearchParams(params);
		if (value) next.set(key, value);
		else next.delete(key);
		setParams(next, { replace: true });
	}

	function changeLabels(nextLabels: string[]) {
		const next = new URLSearchParams(params);
		next.delete("label");
		for (const label of nextLabels) {
			if (label.trim()) next.append("label", label.trim());
		}
		setParams(next, { replace: true });
	}

	const isFiltered = Boolean(selectedLabels.length > 0 || query || projectFilter);
	const showLabelFilter = availableLabels.length > 0 || selectedLabels.length > 0;
	const filterControls =
		canWrite || showLabelFilter || projects.length > 1 ? (
			<div className="flex flex-wrap items-center gap-2">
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
				{showLabelFilter && (
					<LabelFilterDropdown
						availableLabels={dropdownLabels}
						selectedLabels={selectedLabels}
						onChange={changeLabels}
						menuId="doc-label-filter-menu"
						className="min-w-[160px]"
					/>
				)}
				<RecordProjectFilter projects={projects} value={projectFilter} onChange={(value) => changeFilter("project", value)} />
			</div>
		) : undefined;

	const rows = (
		<>
			<div
				aria-hidden="true"
				className={`sticky top-0 z-10 hidden h-8 items-center gap-x-3.5 border-b border-line-soft bg-surface panel-gutter section-caption @4xl:grid ${desktopColumns}`}
			>
				<span>{t("common.title")}</span>
				<span>{sourceDocs.some((doc) => doc.kind === "file") ? t("docs.idOrFile") : t("docs.id")}</span>
				<span>{t("common.labels")}</span>
				<span>{t("common.updated")}</span>
			</div>
			<RecordProjects projects={projects} records={visible}>
				{(records, project) => (
					<DocumentFolders
						records={records}
						indexSearch={location.search}
						dateFormat={dateFormat}
						grouped={Boolean(project)}
					/>
				)}
			</RecordProjects>
		</>
	);

	return (
		<section className="flex min-h-0 flex-col md:h-full">
			<RecordIndexHeader
				title={t(workspaceRecords ? "nav.allDocs" : "nav.docs")}
				count={
					effectiveLoading || effectiveError
						? "-"
						: isFiltered
							? t("common.countOfTotal", { visible: visible.length, total: sourceDocs.length })
							: sourceDocs.length
				}
				filter={filterControls}
				search={{ label: t("docs.searchDocs"), value: search, onChange: (value) => changeFilter("search", value) }}
				create={canWrite ? { label: t("docs.newDoc"), ...indexLinkTarget(projectFilter, "/documentation/new") } : undefined}
			/>
			<div className="@container min-h-0 flex-1 overflow-auto">
				{effectiveError ? (
					<div role="alert" className="panel-gutter py-10 text-center text-sm text-ink-2">
						<p>
							{t("docs.unableToLoad")} {effectiveError.message}
						</p>
						<Button
							variant="secondary"
							className="mt-3"
							onClick={() => {
								if (showingArchived && archivedDocs === undefined) setArchivedReload((value) => value + 1);
								else onRetry();
							}}
						>
							{t("common.retry")}
						</Button>
					</div>
				) : effectiveLoading ? (
					<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
						{t("docs.loadingDocs")}
					</p>
				) : visible.length === 0 ? (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">
						{sourceDocs.length ? t("docs.noDocsMatch") : showingArchived ? t("docs.noArchivedDocs") : t("docs.noDocsYet")}
					</p>
				) : (
					rows
				)}
			</div>
		</section>
	);
}
