import { useMemo, useRef, useState } from "react";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import type { TranslationKey } from "../i18n";
import { ApiClient } from "../lib/api";
import { APP_PAGES } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { collectReadingSections } from "../utils/reading-markdown";
import { createRecordUrlPath } from "../utils/urlHelpers";
import { DecisionStatusBadge } from "./DecisionStatus";
import MermaidMarkdown from "./MermaidMarkdown";
import { ProjectMark } from "./ProjectMark";
import StoredDate from "./StoredDate";
import { PRIMARY_BUTTON, QUIET_CONTROL, SECONDARY_BUTTON } from "./TaskPageLayout";

interface DecisionReviewDrawerProps {
	decision: Decision;
	project: WorkspaceProjectView;
	onClose: () => void;
	onResolved: () => void;
}

function DecisionApprovalBar({
	date,
	dateFormat,
	saving,
	onReject,
	onAccept,
}: {
	date: string;
	dateFormat?: string;
	saving: boolean;
	onReject: () => void;
	onAccept: () => void;
}) {
	const { t } = useI18n();
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-hover/40 px-3 py-2">
			<span className="font-mono text-xs text-ink-2">
				{t("decisions.proposedPrefix")} <StoredDate value={date} dateFormat={dateFormat} compact />
			</span>
			<div className="flex items-center gap-2">
				<button type="button" disabled={saving} onClick={onReject} className={SECONDARY_BUTTON}>
					{t("decisions.reject")}
				</button>
				<button type="button" disabled={saving} onClick={onAccept} className={PRIMARY_BUTTON}>
					{saving ? t("common.saving") : t("decisions.accept")}
				</button>
			</div>
		</div>
	);
}

function DecisionDrawerMeta({
	decision,
	project,
	fullPageHref,
	onClose,
}: {
	decision: Decision;
	project: WorkspaceProjectView;
	fullPageHref: string;
	onClose: () => void;
}) {
	const { t } = useI18n();
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<div className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
				{project.id !== "." && <ProjectMark id={project.id} />}
				<span className="truncate font-medium">{project.name ?? project.id}</span>
				<span className="text-ink-3">/</span>
				<span className="font-mono text-ink-3">{decision.id}</span>
				<DecisionStatusBadge status={decision.status} />
			</div>
			<div className="flex items-center gap-1.5">
				<a href={fullPageHref} className={QUIET_CONTROL}>
					{t("decisions.fullPage")}
				</a>
				<button
					type="button"
					onClick={onClose}
					aria-label={t("decisions.closeReview")}
					className="inline-flex size-7 items-center justify-center rounded-control text-ink-2 hover:bg-hover hover:text-ink focus-ring"
				>
					<svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
						<path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
					</svg>
				</button>
			</div>
		</div>
	);
}

export default function DecisionReviewDrawer({
	decision,
	project,
	onClose,
	onResolved,
}: DecisionReviewDrawerProps) {
	const { theme } = useTheme();
	const { t } = useI18n();
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const inFlight = useRef(false);

	const markdown = useMemo(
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

	const base = project.id === "." ? "/workspace" : projectPageBase(project.id);
	const fullPageHref = `${base}${createRecordUrlPath(APP_PAGES.decisions.path, decision)}`;

	async function updateStatus(nextStatus: "Accepted" | "Rejected") {
		if (inFlight.current) return;
		inFlight.current = true;
		setSaving(true);
		setError(null);
		try {
			const client =
				project.id === "." ? new ApiClient({ workspaceRecords: true }) : new ApiClient({ projectId: project.id });
			const statuses = await client.getDecisionStatuses().catch(() => ["Proposed", "Accepted", "Rejected"]);
			const match = statuses.find((item: string) => item.toLowerCase() === nextStatus.toLowerCase()) ?? nextStatus;
			await client.updateDecision(decision.id, { status: match });
			onResolved();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			inFlight.current = false;
			setSaving(false);
		}
	}

	return (
		<div className="fixed inset-0 z-30 flex justify-end bg-black/[0.06] dark:bg-black/40" onClick={onClose}>
			<aside
				aria-label={`${decision.id}: ${decision.title}`}
				onClick={(event) => event.stopPropagation()}
				className="flex h-full w-full max-w-[640px] flex-col border-l border-line bg-surface shadow-2xl"
			>
				<header className="flex flex-col gap-3 border-b border-line-soft px-5 py-3.5">
					<DecisionDrawerMeta decision={decision} project={project} fullPageHref={fullPageHref} onClose={onClose} />
					<h2 className="text-lg font-semibold leading-snug text-ink">{decision.title}</h2>
					<DecisionApprovalBar
						date={decision.date}
						dateFormat={project.overview?.dateFormat}
						saving={saving}
						onReject={() => void updateStatus("Rejected")}
						onAccept={() => void updateStatus("Accepted")}
					/>
					{error && <p role="alert" className="text-xs text-blocked">{error}</p>}
				</header>
				<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
					<MermaidMarkdown source={markdown.source} theme={theme} />
				</div>
			</aside>
		</div>
	);
}
