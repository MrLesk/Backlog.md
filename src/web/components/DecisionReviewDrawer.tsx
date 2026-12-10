import { useMemo, useRef, useState } from "react";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { usePageOwner } from "../contexts/ProjectContext";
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
import { Button, ButtonAnchor, ButtonLink, CloseIcon, IconButton } from "./ui";

interface DecisionReviewDrawerProps {
	decision: Decision;
	project?: WorkspaceProjectView;
	dateFormat?: string;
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
				<Button variant="secondary" size="sm" disabled={saving} onClick={onReject}>
					{t("decisions.reject")}
				</Button>
				<Button variant="primary" size="sm" disabled={saving} onClick={onAccept}>
					{saving ? t("common.saving") : t("decisions.accept")}
				</Button>
			</div>
		</div>
	);
}

function DecisionDrawerMeta({
	decision,
	ownerId,
	ownerName,
	showMark,
	fullPageHref,
	fullPagePath,
	onClose,
}: {
	decision: Decision;
	ownerId?: string;
	ownerName?: string;
	showMark: boolean;
	fullPageHref?: string;
	fullPagePath: string;
	onClose: () => void;
}) {
	const { t } = useI18n();
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<div className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
				{showMark && <ProjectMark id={ownerId} />}
				{ownerName && (
					<>
						<span className="truncate font-medium">{ownerName}</span>
						<span className="text-ink-3">/</span>
					</>
				)}
				<span className="font-mono text-ink-3">{decision.id}</span>
				<DecisionStatusBadge status={decision.status} />
			</div>
			<div className="flex items-center gap-1.5">
				{fullPageHref ? (
					<ButtonAnchor href={fullPageHref} variant="quiet" size="sm">
						{t("decisions.fullPage")}
					</ButtonAnchor>
				) : (
					<ButtonLink to={fullPagePath} variant="quiet" size="sm">
						{t("decisions.fullPage")}
					</ButtonLink>
				)}
				<IconButton label={t("decisions.closeReview")} onClick={onClose}>
					<CloseIcon />
				</IconButton>
			</div>
		</div>
	);
}

function resolveDecisionClient(project: WorkspaceProjectView | undefined, fallback: ApiClient): ApiClient {
	if (!project) return fallback;
	if (project.id === ".") return new ApiClient({ workspaceRecords: true });
	return new ApiClient({ projectId: project.id });
}

export default function DecisionReviewDrawer({
	decision,
	project,
	dateFormat,
	onClose,
	onResolved,
}: DecisionReviewDrawerProps) {
	const { apiClient, projectId } = useBrowserAccess();
	const pageOwner = usePageOwner();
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

	const recordPath = createRecordUrlPath(APP_PAGES.decisions.path, decision);
	const fullPageHref = project
		? `${project.id === "." ? "/workspace" : projectPageBase(project.id)}${recordPath}`
		: undefined;
	const ownerId = project ? (project.id === "." ? undefined : project.id) : projectId;
	const ownerName = project
		? (project.name ?? project.id)
		: typeof pageOwner === "object" && pageOwner
			? pageOwner.name
			: undefined;
	const showMark = project ? project.id !== "." : Boolean(ownerName);

	async function updateStatus(nextStatus: "Accepted" | "Rejected") {
		if (inFlight.current) return;
		inFlight.current = true;
		setSaving(true);
		setError(null);
		try {
			const client = resolveDecisionClient(project, apiClient);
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
					<DecisionDrawerMeta
						decision={decision}
						ownerId={ownerId}
						ownerName={ownerName}
						showMark={showMark}
						fullPageHref={fullPageHref}
						fullPagePath={recordPath}
						onClose={onClose}
					/>
					<h2 className="text-lg font-semibold leading-snug text-ink">{decision.title}</h2>
					<DecisionApprovalBar
						date={decision.date}
						dateFormat={dateFormat ?? project?.overview?.dateFormat}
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
