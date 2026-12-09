import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision, Document, Task } from "../../types";
import { decisionIdKey } from "../../utils/decision-id";
import { documentIdKey } from "../../utils/document-id";
import { canonicalTaskId } from "../../utils/task-id";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useRecordLinkIndices } from "../contexts/TaskIdIndexContext";
import { useTheme } from "../contexts/ThemeContext";
import type { TranslationKey } from "../i18n";
import {
	type ActivePanelRecord,
	buildCloseOverlayPanelNavigation,
	buildPopPanelNavigation,
	readActivePanelRecord,
	readPanelNavigationState,
	resolveRecordFromIndices,
} from "../lib/record-panel";
import { collectReadingSections } from "../utils/reading-markdown";
import MermaidMarkdown from "./MermaidMarkdown";
import { getEditorToolbarLabels } from "./markdown-editor/labels";
import { QUIET_CONTROL } from "./TaskPageLayout";

function DocumentPanelContent({ doc, theme }: { doc: Document; theme: "light" | "dark" }) {
	const labels = doc.kind !== "file" ? (doc.labels ?? []) : [];
	return (
		<div className="space-y-4">
			<div>
				<h1 className="record-title">{doc.title}</h1>
				<div className="record-meta mt-1.5">
					<span>{doc.kind === "file" ? doc.path : doc.id}</span>
					{labels.map((label) => (
						<span key={label} className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-ink-2">
							{label}
						</span>
					))}
					{(doc.updatedDate || doc.createdDate) && <span>{doc.updatedDate || doc.createdDate}</span>}
				</div>
			</div>
			<div className="record-markdown task-markdown" data-color-mode={theme}>
				{doc.rawContent?.trim() ? (
					<MermaidMarkdown source={doc.rawContent} theme={theme} omitLeadingTitle={doc.title} />
				) : (
					<p className="text-sm text-ink-3">-</p>
				)}
			</div>
		</div>
	);
}

function DecisionPanelContent({ decision, theme }: { decision: Decision; theme: "light" | "dark" }) {
	const { t } = useI18n();
	const compiled = useMemo(
		() =>
			collectReadingSections([
				...DECISION_SECTION_KEYS.map((key) => ({
					title: t(`decisions.section.${key}` as TranslationKey),
					body: decision[key]?.trim() || t("decisions.notRecorded"),
				})),
				{ body: getAdditionalDecisionMarkdown(decision.rawContent) },
			]),
		[decision, t],
	);

	return (
		<div className="space-y-4">
			<div>
				<h1 className="record-title">{decision.title}</h1>
				<div className="record-meta mt-1.5">
					<span>{decision.id}</span>
					{decision.status && (
						<span className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-ink-2">{decision.status}</span>
					)}
					{decision.date && <span>{decision.date}</span>}
				</div>
			</div>
			<div className="record-markdown task-markdown" data-color-mode={theme}>
				<MermaidMarkdown
					source={compiled.source}
					theme={theme}
					sectionHeadings={compiled.headings}
				/>
			</div>
		</div>
	);
}

function TaskSectionBlock({
	title,
	source,
	theme,
}: {
	title: string;
	source?: string;
	theme: "light" | "dark";
}) {
	if (!source?.trim()) return null;
	return (
		<section className="space-y-2">
			<h2 className="section-caption">{title}</h2>
			<div className="record-markdown task-markdown" data-color-mode={theme}>
				<MermaidMarkdown source={source} theme={theme} />
			</div>
		</section>
	);
}

function TaskPanelContent({ task, theme }: { task: Task; theme: "light" | "dark" }) {
	const { t } = useI18n();
	const criteria = task.acceptanceCriteriaItems ?? [];
	return (
		<div className="space-y-5">
			<div>
				<h1 className="record-title">{task.title}</h1>
				<div className="record-meta mt-1.5">
					<span>{task.id}</span>
					<span className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-ink-2">{task.status}</span>
					{task.priority && <span>{task.priority}</span>}
					{task.assignee?.length > 0 && <span>{task.assignee.join(", ")}</span>}
				</div>
			</div>
			<TaskSectionBlock title={t("taskDetails.description")} source={task.description} theme={theme} />
			{criteria.length > 0 && (
				<section className="space-y-2">
					<h2 className="section-caption">{t("taskDetails.acceptanceCriteria")}</h2>
					<ul className="space-y-1.5 text-sm text-ink">
						{criteria.map((item) => (
							<li key={item.index} className="flex items-start gap-2.5">
								<input type="checkbox" checked={item.checked} disabled className="checkbox mt-0.5 shrink-0" />
								<span className={item.checked ? "text-ink-2 line-through" : ""}>{item.text}</span>
							</li>
						))}
					</ul>
				</section>
			)}
			<TaskSectionBlock title={t("taskDetails.implementationPlan")} source={task.implementationPlan} theme={theme} />
			<TaskSectionBlock title={t("taskDetails.implementationNotes")} source={task.implementationNotes} theme={theme} />
			<TaskSectionBlock title={t("taskDetails.finalSummary")} source={task.finalSummary} theme={theme} />
		</div>
	);
}

function InspectPanelHeader({
	recordId,
	backLabel,
	expandHref,
	expandLabel,
	closeLabel,
	onBack,
	onClose,
}: {
	recordId: string;
	backLabel?: string;
	expandHref?: string;
	expandLabel: string;
	closeLabel: string;
	onBack: () => void;
	onClose: () => void;
}) {
	return (
		<header className="shrink-0 border-b border-line-soft px-4 sm:px-6">
			<div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
				{backLabel && (
					<button type="button" onClick={onBack} className={QUIET_CONTROL}>
						<span aria-hidden="true">&larr;</span>
						<span>{backLabel}</span>
					</button>
				)}
				<span className="font-mono text-xs font-semibold text-ink-2">{recordId}</span>
				<div className="ml-auto flex shrink-0 items-center gap-1.5">
					{expandHref && (
						<Link to={expandHref} className={QUIET_CONTROL}>
							<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
								<path d="M9 3h4v4M13 3 8.5 7.5M7 13H3V9m0 4 4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
							</svg>
							<span>{expandLabel}</span>
						</Link>
					)}
					<button
						type="button"
						onClick={onClose}
						aria-label={closeLabel}
						title={closeLabel}
						className="inline-flex size-6 items-center justify-center rounded-[6px] text-ink-2 transition-colors hover:bg-hover hover:text-ink focus-ring"
					>
						<svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
							<path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
						</svg>
					</button>
				</div>
			</div>
		</header>
	);
}

export interface RecordInspectPanelProps {
	tasks?: readonly Task[];
	docs?: readonly Document[];
	decisions?: readonly Decision[];
}

export default function RecordInspectPanel({
	tasks = [],
	docs = [],
	decisions = [],
}: RecordInspectPanelProps) {
	const addressBarLocation = useAddressBarLocation();
	const navigate = useNavigate();
	const { theme } = useTheme();
	const { t, locale } = useI18n();
	const { apiClient, projectId, workspaceRecords } = useBrowserAccess();
	const indices = useRecordLinkIndices();

	const active: ActivePanelRecord | null = readActivePanelRecord(addressBarLocation);
	const isOverlay = Boolean(active?.overlay);
	const panelNav = readPanelNavigationState(addressBarLocation.state);
	const previousItem = panelNav.panelStack?.at(-1);

	const [loadedDoc, setLoadedDoc] = useState<Document | null>(null);
	const [loadedDecision, setLoadedDecision] = useState<Decision | null>(null);
	const [loadedTask, setLoadedTask] = useState<Task | null>(null);
	const [error, setError] = useState("");

	const panelRef = useRef<HTMLElement | null>(null);
	const bodyRef = useRef<HTMLDivElement | null>(null);

	const fallbackDoc = useMemo(() => {
		if (active?.kind !== "doc") return null;
		const key = documentIdKey(active.id);
		return docs.find((item) => item.kind !== "file" && documentIdKey(item.id) === key) ?? null;
	}, [active, docs]);

	const fallbackDecision = useMemo(() => {
		if (active?.kind !== "decision") return null;
		const key = decisionIdKey(active.id);
		return decisions.find((item) => decisionIdKey(item.id) === key) ?? null;
	}, [active, decisions]);

	const fallbackTask = useMemo(() => {
		if (active?.kind !== "task" || !active.overlay) return null;
		const key = canonicalTaskId(active.id);
		return tasks.find((item) => canonicalTaskId(item.id) === key) ?? null;
	}, [active, tasks]);

	useEffect(() => {
		if (!active || !active.overlay) return;
		let cancelled = false;
		setError("");
		setLoadedDoc(null);
		setLoadedDecision(null);
		setLoadedTask(null);

		const onFailure = (hasFallback: boolean) => (err: unknown) => {
			if (!cancelled && !hasFallback) {
				setError(err instanceof Error ? err.message : String(err));
			}
		};

		if (active.kind === "doc") {
			void apiClient
				.fetchDoc(active.id)
				.then((detail) => {
					if (!cancelled) setLoadedDoc(detail);
				})
				.catch(onFailure(Boolean(fallbackDoc)));
		} else if (active.kind === "decision") {
			void apiClient
				.fetchDecision(active.id)
				.then((detail) => {
					if (!cancelled) setLoadedDecision(detail);
				})
				.catch(onFailure(Boolean(fallbackDecision)));
		} else if (active.kind === "task") {
			void apiClient
				.fetchTask(active.id)
				.then((detail) => {
					if (!cancelled) setLoadedTask(detail);
				})
				.catch(onFailure(Boolean(fallbackTask)));
		}

		return () => {
			cancelled = true;
		};
	}, [active?.id, active?.kind, active?.overlay, apiClient, fallbackDecision, fallbackDoc, fallbackTask]);

	useLayoutEffect(() => {
		if (!isOverlay) return;
		panelRef.current?.focus({ preventScroll: true });
		if (bodyRef.current) {
			bodyRef.current.scrollTop = panelNav.restorePanelScrollTop ?? 0;
		}
	}, [active?.id, active?.kind, isOverlay]);

	if (!active || !active.overlay) return null;

	const resolvedLink = resolveRecordFromIndices(active.id, indices, projectId, workspaceRecords);
	const docRecord = loadedDoc ?? fallbackDoc;
	const decisionRecord = loadedDecision ?? fallbackDecision;
	const taskRecord = loadedTask ?? fallbackTask;
	const toolbarLabels = getEditorToolbarLabels(locale);

	function handleClose() {
		const closeNav = buildCloseOverlayPanelNavigation(addressBarLocation);
		navigate(closeNav.to, { state: closeNav.state, replace: true });
	}

	function handleBack() {
		const popNav = buildPopPanelNavigation(addressBarLocation);
		if (popNav) navigate(popNav.to, { state: popNav.state, replace: true });
	}

	const panelBody = error ? (
		<p role="alert" className="rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked">
			{error}
		</p>
	) : active.kind === "doc" && docRecord ? (
		<DocumentPanelContent doc={docRecord} theme={theme} />
	) : active.kind === "decision" && decisionRecord ? (
		<DecisionPanelContent decision={decisionRecord} theme={theme} />
	) : active.kind === "task" && taskRecord ? (
		<TaskPanelContent task={taskRecord} theme={theme} />
	) : (
		<p className="text-sm text-ink-3">{t("common.loading")}</p>
	);

	return (
		<div className="absolute inset-0 z-30 isolate bg-black/[0.04] dark:bg-black/35">
			<button
				type="button"
				tabIndex={-1}
				aria-hidden="true"
				onMouseDown={(event) => event.preventDefault()}
				onClick={handleClose}
				className="absolute inset-0"
			/>
			<article
				ref={panelRef}
				tabIndex={-1}
				aria-label={active.id}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || event.defaultPrevented) return;
					event.preventDefault();
					event.stopPropagation();
					handleClose();
				}}
				className="relative ml-auto flex h-full w-full flex-col bg-surface outline-none sm:w-[clamp(32rem,56%,44rem)] sm:max-w-full sm:rounded-tl-panel sm:border-l sm:border-line sm:shadow-xl"
			>
				<InspectPanelHeader
					recordId={active.id}
					backLabel={previousItem ? toolbarLabels.backTo(previousItem.id) : undefined}
					expandHref={resolvedLink?.href}
					expandLabel={t("taskDetails.expand")}
					closeLabel={t("common.close")}
					onBack={handleBack}
					onClose={handleClose}
				/>
				<div
					ref={bodyRef}
					data-panel-scroll-body="true"
					className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-6 pb-10 sm:px-6"
				>
					{panelBody}
				</div>
			</article>
		</div>
	);
}
