import { useLayoutEffect, useRef } from "react";
import type { Decision } from "../../types";
import { BrowserAccessProvider, useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { usePageOwner } from "../contexts/ProjectContext";
import { APP_PAGES } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { createRecordUrlPath } from "../utils/urlHelpers";
import { DecisionContent, useDecisionContent } from "./DecisionContent";
import { DecisionReviewActions, useDecisionReview } from "./DecisionReview";
import { DecisionStatusBadge } from "./DecisionStatus";
import { ProjectMark } from "./ProjectMark";
import StoredDate from "./StoredDate";
import { ButtonAnchor, ButtonLink, CloseIcon, ExpandIcon, IconButton, useLatestDefined, usePresence } from "./ui";
import { DrawerSurface } from "./ui/Drawer";

interface DecisionReviewDrawerProps {
	decision: Decision | null;
	project?: WorkspaceProjectView;
	dateFormat?: string;
	onClose: () => void;
	onResolved: () => void;
}

/** An overview row can belong to a different project from the surrounding page. Scope reads and writes together. */
export default function DecisionReviewDrawer(props: DecisionReviewDrawerProps) {
	const presence = usePresence(props.decision !== null, 250);
	const shown = useLatestDefined(props.decision ? { decision: props.decision, project: props.project } : null);
	const { canWrite } = useBrowserAccess();
	if (!presence.isPresent || !shown) return null;
	const { project, decision } = shown;
	const panel = <ReviewPanel key={decision.id} {...props} {...shown} presence={presence} />;
	if (!project || !canWrite) return panel;
	const shared = project.id === ".";
	return (
		<BrowserAccessProvider key={project.id} projectId={shared ? undefined : project.id} workspaceRecords={shared}>
			{panel}
		</BrowserAccessProvider>
	);
}

function ReviewPanel({ presence, decision, project, dateFormat, onClose, onResolved }: DecisionReviewDrawerProps & { presence: ReturnType<typeof usePresence>; decision: Decision }) {
	const open = presence.state === "open";
	const { projectId } = useBrowserAccess();
	const { t } = useI18n();
	const owner = usePageOwner();
	const panel = useRef<HTMLElement>(null);
	const content = useDecisionContent(decision);
	const review = useDecisionReview(decision, onResolved);
	const saving = Boolean(review.pending);
	const error = review.failure?.message ?? review.loadError;
	const name = project?.name ?? project?.projectName ?? project?.id ?? (typeof owner === "object" ? owner?.name : undefined);
	const path = createRecordUrlPath(APP_PAGES.decisions.path, decision);
	const base = project && (project.id === "." ? "/workspace" : projectPageBase(project.id));
	const fullPage = base ? (
		<ButtonAnchor href={base + path} variant="quiet" size="sm" leadingIcon={<ExpandIcon />}>
			{t("decisions.fullPage")}
		</ButtonAnchor>
	) : (
		<ButtonLink to={path} variant="quiet" size="sm" leadingIcon={<ExpandIcon />}>
			{t("decisions.fullPage")}
		</ButtonLink>
	);

	useLayoutEffect(() => {
		if (!open) return;
		const previous = document.activeElement;
		panel.current?.focus({ preventScroll: true });
		return () => {
			if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
		};
	}, [open]);

	return (
		<DrawerSurface presence={presence} onClose={onClose} closeDisabled={saving} panelRef={panel} label={`${decision.id}: ${decision.title}`}>
			<header className="flex min-h-13 shrink-0 items-center gap-3 border-b border-line-soft px-4 py-2 sm:px-6">
				<div className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
					{name && (
						<>
							{project?.id !== "." && <ProjectMark id={projectId} />}
							<span className="truncate font-medium">{name}</span>
							<span className="text-ink-3">/</span>
						</>
					)}
					<span className="shrink-0 font-mono">{decision.id}</span>
				</div>
				<div className="ml-auto flex shrink-0 items-center gap-1">
					{fullPage}
					<IconButton label={t("decisions.closeReview")} onClick={onClose} disabled={saving}>
						<CloseIcon />
					</IconButton>
				</div>
			</header>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
				<h1 className="mb-5 text-[21px] leading-snug font-semibold tracking-tight wrap-anywhere text-ink">{decision.title}</h1>
				<div key={decision.id} className="ui-panel-swap"><DecisionContent content={content} /></div>
			</div>
			<footer className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line-soft px-4 py-3.5 sm:px-6">
				{error && <p role="alert" className="basis-full text-sm text-blocked">{error}</p>}
				<DecisionStatusBadge status={decision.status} />
				<StoredDate className="text-xs text-ink-3" value={decision.date} dateFormat={dateFormat ?? project?.overview?.dateFormat} compact />
				<DecisionReviewActions review={review} />
			</footer>
		</DrawerSurface>
	);
}
