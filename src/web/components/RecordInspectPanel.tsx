import { readTaskRouteState } from "../lib/task-links";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision, Document } from "../../types";
import { decisionIdKey } from "../../utils/decision-id";
import { documentIdKey } from "../../utils/document-id";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useRecordLinkIndices } from "../contexts/TaskIdIndexContext";
import { useTheme } from "../contexts/ThemeContext";
import type { TranslationKey } from "../i18n";
import {
	buildCloseOverlayPanelNavigation,
	buildPopPanelNavigation,
	readActivePanelRecord,
	readPanelNavigationState,
	resolveRecordFromIndices,
} from "../lib/record-panel";
import { collectReadingSections } from "../utils/reading-markdown";
import MermaidMarkdown from "./MermaidMarkdown";
import { getEditorToolbarLabels } from "./markdown-editor/labels";
import { Button, ButtonLink, CloseIcon, ExpandIcon, IconButton } from "./ui";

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
					<Button variant="quiet" size="sm" onClick={onBack}>
						<span aria-hidden="true">&larr;</span>
						<span>{backLabel}</span>
					</Button>
				)}
				<span className="font-mono text-xs font-semibold text-ink-2">{recordId}</span>
				<div className="ml-auto flex shrink-0 items-center gap-1.5">
					{expandHref && (
						<ButtonLink to={expandHref} variant="quiet" size="sm" leadingIcon={<ExpandIcon />}>
							<span>{expandLabel}</span>
						</ButtonLink>
					)}
					<IconButton label={closeLabel} onClick={onClose}>
						<CloseIcon />
					</IconButton>
				</div>
			</div>
		</header>
	);
}

export interface RecordInspectPanelProps {
	docs?: readonly Document[];
	decisions?: readonly Decision[];
}

export default function RecordInspectPanel({
	docs = [],
	decisions = [],
}: RecordInspectPanelProps) {
	const addressBarLocation = useAddressBarLocation();
	const navigate = useNavigate();
	const { theme } = useTheme();
	const { t, locale } = useI18n();
	const { apiClient, projectId, workspaceRecords } = useBrowserAccess();
	const indices = useRecordLinkIndices();

	const panel = readActivePanelRecord(addressBarLocation);
	const active = panel?.kind === "task" ? null : panel;
	const isOverlay = Boolean(active?.overlay);
	const panelNav = readPanelNavigationState(addressBarLocation.state);
	const previousItem = panelNav.panelStack?.at(-1);

	const [loadedDoc, setLoadedDoc] = useState<Document | null>(null);
	const [loadedDecision, setLoadedDecision] = useState<Decision | null>(null);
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

	useEffect(() => {
		if (!active || !active.overlay) return;
		let cancelled = false;
		setError("");
		setLoadedDoc(null);
		setLoadedDecision(null);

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
		}

		return () => {
			cancelled = true;
		};
	}, [active?.id, active?.kind, active?.overlay, apiClient, fallbackDecision, fallbackDoc]);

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
	const toolbarLabels = getEditorToolbarLabels(locale);

	function handleClose() {
		if (readTaskRouteState(addressBarLocation.state).returnToTask) return navigate(-1);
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
