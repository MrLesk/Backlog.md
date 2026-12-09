import { useEffect, useId, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { documentKey, documentSelector } from "../../utils/document-id";
import { getDocumentSubPathFromRelativePath } from "../../utils/document-path";
import { collectAvailableLabels, matchesLabelFilter } from "../../utils/label-filter";
import { parseStoredUtcDate } from "../../utils/utc-timestamp";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { DocumentWithDetail } from "../lib/api";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import { documentUrlPath } from "../utils/urlHelpers";
import LabelFilterDropdown from "./LabelFilterDropdown";
import { RecordFilterTabs, RecordIndexHeader } from "./RecordPage";
import StoredDate from "./StoredDate";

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
	localScopeId,
	showScopeBadge,
}: {
	doc: DocumentWithDetail;
	indexSearch: string;
	dateFormat?: string;
	localScopeId: string;
	showScopeBadge: boolean;
}) {
	const { t } = useI18n();
	const labels = doc.labels ?? [];
	const urlPath = documentUrlPath(doc);
	const scope = doc.projectScope;
	const crossScopeHref = scope && scope.id !== localScopeId ? `${projectPageBase(scope.id)}${urlPath}` : null;
	const scopeLabel =
		scope?.id === "." ? t("workspace.rootScope") : (scope?.projectName || scope?.treePath || scope?.id || "");
	const ariaLabel =
		doc.kind === "file"
			? t("docs.openFile", { path: doc.path, title: doc.title })
			: t("common.openItem", { id: doc.id, title: doc.title });
	const rowClassName = `grid min-h-[42px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-line-soft panel-gutter py-2 text-[13px] text-ink hover:bg-hover focus-ring @4xl:py-0 ${desktopColumns}`;
	const rowContent = (
		<>
			<span className="flex min-w-0 items-center gap-[9px] font-medium">
				<DocumentMark />
				<span className="min-w-0 wrap-anywhere @4xl:truncate" title={doc.title}>
					{doc.title}
				</span>
				{showScopeBadge && scopeLabel && (
					<span className={`${chip} shrink-0 bg-surface-2 font-mono text-[11px]`}>{scopeLabel}</span>
				)}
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
		</>
	);
	if (crossScopeHref) {
		return (
			<a href={crossScopeHref} aria-label={ariaLabel} className={rowClassName}>
				{rowContent}
			</a>
		);
	}
	return (
		<Link to={urlPath} state={{ indexSearch }} aria-label={ariaLabel} className={rowClassName}>
			{rowContent}
		</Link>
	);
}

interface DocumentFolderProps {
	folder: string;
	records: DocumentWithDetail[];
	open: boolean;
	onToggle: () => void;
	indexSearch: string;
	dateFormat?: string;
	localScopeId: string;
	showScopeBadge: boolean;
}

function DocumentFolder({
	folder,
	records,
	open,
	onToggle,
	indexSearch,
	dateFormat,
	localScopeId,
	showScopeBadge,
}: DocumentFolderProps) {
	const { t } = useI18n();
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
					<span className="truncate">{folder || t("docs.topLevel")}</span>
					<span className="font-mono text-[11.5px] font-medium text-ink-3">{records.length}</span>
				</button>
			</h3>
			<ul id={listId} hidden={!open}>
				{records.map((doc) => (
					<li key={`${doc.projectScope?.id ?? ""}:${doc.path || doc.id}`}>
						<DocumentRow
							doc={doc}
							indexSearch={indexSearch}
							dateFormat={dateFormat}
							localScopeId={localScopeId}
							showScopeBadge={showScopeBadge}
						/>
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
	const { apiClient, canWrite, projectId } = useBrowserAccess();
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
	const projectScopes = useMemo(() => {
		const byId = new Map<string, string>();
		for (const doc of [...docs, ...(archivedDocs ?? [])]) {
			if (!doc.projectScope) continue;
			const label =
				doc.projectScope.id === "."
					? t("workspace.rootScope")
					: (doc.projectScope.projectName || doc.projectScope.treePath || doc.projectScope.id);
			if (!byId.has(doc.projectScope.id)) byId.set(doc.projectScope.id, label);
		}
		return [...byId.entries()]
			.map(([id, label]) => ({ id, label }))
			.sort((left, right) => {
				if (left.id === ".") return -1;
				if (right.id === ".") return 1;
				return left.label.localeCompare(right.label);
			});
	}, [archivedDocs, docs, t]);

	const projectFilter = projectScopes.find((scope) => scope.id === params.get("project"))?.id ?? "";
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
	const groups = useMemo(() => groupByFolder(visible), [visible]);
	const [collapsed, setCollapsed] = useState(() => new Set<string>());
	const localScopeId = projectId ?? ".";
	const showScopeBadge = projectScopes.length > 0 && !projectFilter;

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

	function toggleFolder(folder: string) {
		setCollapsed((current) => {
			const next = new Set(current);
			if (next.has(folder)) next.delete(folder);
			else next.add(folder);
			return next;
		});
	}

	const isFiltered = Boolean(selectedLabels.length > 0 || query || projectFilter);
	const showLabelFilter = availableLabels.length > 0 || selectedLabels.length > 0;
	const filterControls =
		canWrite || showLabelFilter || projectScopes.length > 1 ? (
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
				{projectScopes.length > 1 && (
					<select
						aria-label={t("workspace.scopeFilter")}
						value={projectFilter}
						onChange={(event) => changeFilter("project", event.target.value)}
						className="h-[30px] rounded-control border border-line bg-surface px-2.5 text-[13px] font-medium text-ink focus-ring"
					>
						<option value="">{t("workspace.allProjects")}</option>
						{projectScopes.map((scope) => (
							<option key={scope.id} value={scope.id}>
								{scope.label}
							</option>
						))}
					</select>
				)}
			</div>
		) : undefined;

	return (
		<section className="flex min-h-0 flex-col md:h-full">
			<RecordIndexHeader
				title={localizedAppPage(APP_PAGES.documents, t).label}
				count={
					effectiveLoading || effectiveError
						? "-"
						: isFiltered
							? t("common.countOfTotal", { visible: visible.length, total: sourceDocs.length })
							: sourceDocs.length
				}
				filter={filterControls}
				search={{ label: t("docs.searchDocs"), value: search, onChange: (value) => changeFilter("search", value) }}
				create={canWrite ? { to: "/documentation/new", label: t("docs.newDoc") } : undefined}
			/>
			<div className="@container min-h-0 flex-1 overflow-auto">
				{effectiveError ? (
					<div role="alert" className="panel-gutter py-10 text-center text-sm text-ink-2">
						<p>
							{t("docs.unableToLoad")} {effectiveError.message}
						</p>
						<button
							type="button"
							onClick={() => {
								if (showingArchived && archivedDocs === undefined) setArchivedReload((value) => value + 1);
								else onRetry();
							}}
							className="mt-3 rounded-control border border-line px-3 py-1.5 text-ink hover:bg-hover focus-ring"
						>
							{t("common.retry")}
						</button>
					</div>
				) : effectiveLoading ? (
					<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
						{t("docs.loadingDocs")}
					</p>
				) : groups.length === 0 ? (
					<p className="panel-gutter py-10 text-center text-sm text-ink-2">
						{sourceDocs.length ? t("docs.noDocsMatch") : showingArchived ? t("docs.noArchivedDocs") : t("docs.noDocsYet")}
					</p>
				) : (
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
						{groups.map(([folder, records]) => (
							<DocumentFolder
								key={folder}
								folder={folder}
								records={records}
								open={!collapsed.has(folder)}
								onToggle={() => toggleFolder(folder)}
								indexSearch={location.search}
								dateFormat={dateFormat}
								localScopeId={localScopeId}
								showScopeBadge={showScopeBadge}
							/>
						))}
					</>
				)}
			</div>
		</section>
	);
}
