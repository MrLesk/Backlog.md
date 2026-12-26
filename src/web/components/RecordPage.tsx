import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import type { RecordBacklinks } from "../../types";
import { splitProjectReference } from "../../utils/record-reference";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { recordTaskHref } from "../lib/task-links";
import { RecordLink } from "./RecordProjects";
import Modal from "./Modal";
import { Breadcrumb, PageHeader } from "./PageHeader";
import TaskLink from "./TaskLink";
import {
	Button,
	ButtonAnchor,
	ButtonLink,
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseIcon,
	IconButton,
	IconButtonLink,
	PlusIcon,
	SearchGlyphIcon,
	SegmentedControl,
} from "./ui";

interface FilterOption {
	value: string;
	label: string;
}

export function RecordFilterTabs({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: FilterOption[];
	value: string;
	onChange: (value: string) => void;
}) {
	return <SegmentedControl label={label} options={options} value={value} onChange={onChange} />;
}

interface RecordIndexHeaderProps {
	title: string;
	count: string | number;
	/** Tabs that narrow the list, such as active vs archived records. */
	filter?: ReactNode;
	search: { label: string; value: string; onChange: (value: string) => void };
	/** New: a link to the page that creates a record (`href` when it is in another project's pages), or a button that opens the dialog that creates one. */
	create?: { label: string; to: string } | { label: string; href: string } | { label: string; onClick: () => void };
}

/** The header of a record index: PageHeader with the index's toolbar, its filter, its search field and New. */
export function RecordIndexHeader({ title, count, filter, search, create }: RecordIndexHeaderProps) {
	return (
		<PageHeader title={title} count={count}>
			<div className="flex flex-wrap items-center gap-2">
				{filter}
				<label className="flex h-8 min-w-32 flex-1 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-accent-strong sm:ml-auto sm:max-w-60">
					<SearchGlyphIcon />
					<input
						type="search"
						aria-label={search.label}
						placeholder={search.label}
						value={search.value}
						onChange={(event) => search.onChange(event.target.value)}
						className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
					/>
				</label>
				{create &&
					("to" in create ? (
						<ButtonLink to={create.to} variant="primary" leadingIcon={<PlusIcon />}>
							{create.label}
						</ButtonLink>
					) : "href" in create ? (
						<ButtonAnchor href={create.href} variant="primary" leadingIcon={<PlusIcon />}>
							{create.label}
						</ButtonAnchor>
					) : (
						<Button variant="primary" leadingIcon={<PlusIcon />} onClick={create.onClick}>
							{create.label}
						</Button>
					))}
			</div>
		</PageHeader>
	);
}

interface RecordReaderProps {
	index: { path: string; label: string };
	id: string;
	closeLabel: string;
	actions?: ReactNode;
	children: ReactNode;
	properties?: ReactNode;
	/** Rebuild the outline when the displayed Markdown changes. Omitted in edit mode. */
	outlineKey?: string;
	/** A decision outlines only its four named sections; documents outline all headings. */
	outlineTitles?: readonly string[];
}

/** Page layout shared by documents and decisions. Outline buttons target the actual Markdown headings,
 * so repeated titles work and jumping to a heading also works in a hash-routed export. */
export function RecordReader({
	index,
	id,
	closeLabel,
	actions,
	children,
	properties,
	outlineKey,
	outlineTitles,
}: RecordReaderProps) {
	const { t } = useI18n();
	const location = useLocation();
	const indexSearch = typeof location.state?.indexSearch === "string" ? location.state.indexSearch : "";
	const indexAddress = { pathname: index.path, search: indexSearch };
	const page = useRef<HTMLElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const scrollBody = useRef<HTMLDivElement>(null);
	const [headings, setHeadings] = useState<HTMLElement[]>([]);
	const detailsId = useId();
	const hasDetails = Boolean(headings.length || properties);
	const [collapsed, setCollapsed] = useState(() => globalThis.localStorage?.getItem("recordAsideCollapsed") === "true");

	function toggleDetails() {
		setCollapsed(!collapsed);
		globalThis.localStorage?.setItem("recordAsideCollapsed", String(!collapsed));
	}

	useEffect(() => {
		const reader = page.current;
		if (reader && !reader.contains(reader.ownerDocument.activeElement)) {
			reader.focus({ preventScroll: true });
		}
		if (scrollBody.current) scrollBody.current.scrollTop = 0;
	}, [id]);
	useLayoutEffect(() => {
		const body = content.current;
		if (!body || outlineKey === undefined) {
			setHeadings([]);
			return;
		}
		const readHeadings = () => {
			const prose = body.querySelector("[data-record-prose]");
			const entries = Array.from(prose?.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6") ?? []);
			const visible = outlineTitles
				? outlineTitles.flatMap(
						(title) => entries.find((heading) => heading.getAttribute("data-record-section") === title) ?? [],
					)
				: entries;
			setHeadings(visible);
		};
		readHeadings();
		// The preview replaces its rendered Markdown when its theme or leading heading changes.
		// Keep jumps attached to the visible elements, including repeated headings, in live and static readers.
		const observer = new window.MutationObserver(readHeadings);
		observer.observe(body, { childList: true, characterData: true, subtree: true });
		return () => observer.disconnect();
	}, [id, outlineKey, outlineTitles]);
	const firstLevel = headings.length ? Math.min(...headings.map((heading) => Number(heading.tagName.slice(1)))) : 1;

	return (
		<article
			ref={page}
			tabIndex={-1}
			aria-label={id}
			className="@container flex h-full min-h-0 flex-col text-ink outline-none"
		>
			<header className="z-10 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-surface panel-gutter py-2">
				<Breadcrumb page={{ label: index.label, to: indexAddress }} recordId={id} />
				<div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
					{actions}
					{hasDetails && (
						<IconButton
							label={t(collapsed ? "common.expandDetails" : "common.collapseDetails")}
							aria-controls={detailsId}
							aria-expanded={!collapsed}
							onClick={toggleDetails}
						>
							{collapsed ? <ChevronLeftIcon /> : <ChevronRightIcon />}
						</IconButton>
					)}
					<IconButtonLink to={indexAddress} label={closeLabel}>
						<CloseIcon />
					</IconButtonLink>
				</div>
			</header>
			<div ref={scrollBody} className="min-h-0 flex-1 overflow-y-auto">
				<div className="flex flex-col gap-8 px-4 pt-7 pb-12 @md:px-8 @3xl:flex-row @3xl:items-start @3xl:gap-10">
					<div ref={content} className={`flex min-w-0 flex-col gap-3.5 @3xl:flex-1 ${hasDetails && !collapsed ? "@3xl:max-w-[720px]" : ""}`}>
						{children}
					</div>
					{/* The sidebar keeps its width beside the text, so statuses such as the German "Vorgeschlagen" stay on one line. */}
					{hasDetails && (
						<aside id={detailsId} hidden={collapsed} className="flex min-w-0 flex-col gap-[18px] @3xl:sticky @3xl:top-7 @3xl:w-[280px] @3xl:shrink-0">
							{headings.length > 0 && (
								<nav aria-label={t("common.onThisPage")} className="flex flex-col items-start gap-2.5">
									<h3 className="section-caption">{t("common.onThisPage")}</h3>
									{headings.map((heading, index) => (
										<button
											key={index}
											type="button"
											className="text-left text-[12.5px] leading-snug text-ink-2 hover:text-ink hover:underline focus-ring"
											style={{ paddingInlineStart: 12 * (Number(heading.tagName.slice(1)) - firstLevel) }}
											onClick={() => {
												heading.tabIndex = -1;
												heading.focus({ preventScroll: true });
												const body = scrollBody.current;
												if (body) {
													// Scroll the record only. scrollIntoView() can also move the outer app header.
													body.scrollTop += heading.getBoundingClientRect().top - body.getBoundingClientRect().top - 16;
												}
											}}
										>
											{heading.textContent}
										</button>
									))}
								</nav>
							)}
							{properties}
						</aside>
					)}
				</div>
			</div>
		</article>
	);
}

export function RecordProperties({ children }: { children: ReactNode }) {
	const { t } = useI18n();
	return (
		<section
			aria-label={t("common.properties")}
			className="flex min-w-0 flex-col gap-2.5 rounded-[10px] border border-line px-4 py-3.5"
		>
			<h3 className="section-caption">{t("common.properties")}</h3>
			<dl className="grid grid-cols-[minmax(4rem,5.75rem)_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 text-[12.5px] [&_dt]:flex [&_dt]:min-h-[26px] [&_dt]:items-center [&_dt]:text-ink-3 [&_dd]:flex [&_dd]:min-h-[26px] [&_dd]:min-w-0 [&_dd]:flex-wrap [&_dd]:items-center [&_dd]:gap-1 [&_dd]:text-ink-2">
				{children}
			</dl>
		</section>
	);
}

const BACKLINK = "flex min-w-0 items-baseline gap-1.5 rounded text-ink-2 hover:text-ink hover:underline focus-ring";

function BacklinkLabel({ id, title }: { id: string; title: string }) {
	return (
		<>
			<span className="shrink-0 font-mono text-xs text-ink-3">{id}</span>
			<span className="min-w-0 truncate">{title}</span>
		</>
	);
}

export function RecordBacklinksSection({ referencedBy }: { referencedBy?: RecordBacklinks }) {
	const { t } = useI18n();
	const { sections, canWrite, workspaceRecords, projectId } = useBrowserAccess();
	if (!referencedBy) return null;
	const { tasks, documents, decisions } = referencedBy;
	if (tasks.length === 0 && documents.length === 0 && decisions.length === 0) return null;

	return (
		<section
			aria-label={t("common.referencedBy")}
			className="flex min-w-0 flex-col gap-2.5 rounded-[10px] border border-line px-4 py-3.5"
		>
			<h3 className="section-caption">{t("common.referencedBy")}</h3>
			<ul className="flex flex-col gap-1.5 text-[12.5px]">
				{tasks.map((task) => {
					const { project, id } = splitProjectReference(task.id);
					const owner = project ?? (workspaceRecords ? projectId ?? "." : undefined);
					const label = <BacklinkLabel id={task.id} title={task.title} />;
					return (
						<li key={task.id} className="min-w-0">
							{owner && canWrite ? (
								<a href={recordTaskHref({ id, title: task.title }, owner, projectId)} className={BACKLINK}>
									{label}
								</a>
							) : sections.tasks && !project ? (
								<TaskLink task={task} className={BACKLINK}>{label}</TaskLink>
							) : <span className="flex items-baseline gap-1.5">{label}</span>}
						</li>
					);
				})}
				{documents.map((doc) => (
					<li key={`doc:${doc.id || doc.selector}`} className="min-w-0">
						<RecordLink base="/documentation" record={doc} isBacklink className={BACKLINK}>
							<BacklinkLabel id={doc.id || doc.selector} title={doc.title} />
						</RecordLink>
					</li>
				))}
				{decisions.map((decision) => (
					<li key={decision.id} className="min-w-0">
						<RecordLink base="/decisions" record={decision} isBacklink className={BACKLINK}>
							<BacklinkLabel id={decision.id} title={decision.title} />
						</RecordLink>
					</li>
				))}
			</ul>
		</section>
	);
}

/** The title of a document or decision being edited: a field in the title's place, in the title's type (record-title). */
export function RecordTitleField({
	autoFocus,
	value,
	placeholder,
	onChange,
}: {
	autoFocus: boolean;
	value: string;
	placeholder: string;
	onChange: (value: string) => void;
}) {
	const { t } = useI18n();
	return (
		<label className="grid gap-2">
			<span className="section-caption">{t("common.title")}</span>
			<input
				type="text"
				autoFocus={autoFocus}
				required
				className="w-full rounded-control border border-line bg-surface px-2.5 py-1.5 text-ink placeholder:text-ink-3 focus-ring record-title"
				placeholder={placeholder}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
		</label>
	);
}

export function DemoteToProjectModal({
	isOpen,
	title,
	projects,
	defaultProjectId,
	busy,
	error,
	onClose,
	onConfirm,
}: {
	isOpen: boolean;
	title: string;
	projects: ReadonlyArray<{ id: string; label: string }>;
	defaultProjectId?: string;
	busy: boolean;
	error?: string;
	onClose: () => void;
	onConfirm: (projectId: string) => void;
}) {
	const { t } = useI18n();
	const [selected, setSelected] = useState(
		() => projects.find((item) => item.id === defaultProjectId)?.id ?? projects[0]?.id ?? "",
	);

	useEffect(() => {
		if (!isOpen) return;
		setSelected(projects.find((item) => item.id === defaultProjectId)?.id ?? projects[0]?.id ?? "");
	}, [defaultProjectId, isOpen, projects]);

	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={title}
			maxWidthClass="max-w-md"
			actions={
				<>
					<Button variant="secondary" disabled={busy} onClick={onClose}>
						{t("common.cancel")}
					</Button>
					<Button variant="primary" loading={busy} disabled={!selected} onClick={() => onConfirm(selected)}>
						{t("common.continue")}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				{error && (
					<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-2.5 text-xs text-blocked">
						{error}
					</p>
				)}
				<label className="grid gap-1.5 text-sm">
					<span className="section-caption">{t("workspace.chooseTargetProject")}</span>
					<select
						value={selected}
						disabled={busy}
						onChange={(event) => setSelected(event.target.value)}
						className="h-8 w-full rounded-control border border-line bg-surface px-2.5 text-[13px] text-ink focus-ring"
					>
						{projects.map((project) => (
							<option key={project.id} value={project.id}>
								{project.label}
							</option>
						))}
					</select>
				</label>
			</div>
		</Modal>
	);
}
