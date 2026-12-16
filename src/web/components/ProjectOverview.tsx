import { type MouseEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { computeProjectOverview, countWaiting, type ProjectOverview as ProjectOverviewModel } from "../../core/overview";
import type { Decision } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "../lib/task-view";
import { createRecordUrlPath } from "../utils/urlHelpers";
import CleanupModal from "./CleanupModal";
import DecisionReviewDrawer from "./DecisionReviewDrawer";
import EmptyProjectBanner from "./EmptyProjectBanner";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import {
	BranchIndicator,
	CompletedTaskRow,
	DraftsToggleBar,
	OverviewTaskColumn,
	StatusCounts,
	useOverviewDraftsCollapsed,
	WaitingCells,
} from "./OverviewPrimitives";
import { NewButton, PageHeader } from "./PageHeader";
import { SuccessToast } from "./SuccessToast";
import TaskLink from "./TaskLink";
import { ArchiveBoxIcon, Button, Collapsible } from "./ui";

const OVERVIEW_UP_NEXT_LIMIT = 5;
const OVERVIEW_COMPLETED_LIMIT = 5;
const OVERVIEW_DRAFTS_PREVIEW_LIMIT = 5;

interface ProjectOverviewProps {
	refreshVersion: number;
	dateFormat?: string;
	onNewTask: () => void;
	onRefreshData: () => Promise<void>;
}

function ProjectWaitingSection({
	overview,
	loading,
	dateFormat,
	onReviewDecision,
}: {
	overview: ProjectOverviewModel | null;
	loading: boolean;
	dateFormat?: string;
	onReviewDecision: (decision: Decision) => void;
}) {
	const { t } = useI18n();
	const [draftsCollapsed, toggleDraftsCollapsed] = useOverviewDraftsCollapsed();

	const questionRows = (overview?.questionEntries ?? []).map(({ task, question, more }) => (
		<TaskLink
			key={task.id}
			task={task}
			questionIndex={question.index}
			className="overview-waiting focus-ring"
		>
			<WaitingCells
				mark={
					<span aria-label={t("overview.openQuestion")} role="img" className="flex text-you">
						<OpenQuestionsIcon className="size-3.5" />
					</span>
				}
				id={task.id}
				title={question.body}
				more={more}
				attribution={task.title}
				dateLabel={t("overview.asked")}
				date={question.createdDate}
				dateFormat={dateFormat}
				action={t("overview.answer")}
			/>
		</TaskLink>
	));

	const decisionRows = (overview?.proposed ?? []).map((decision) => {
		const path = createRecordUrlPath(APP_PAGES.decisions.path, decision);
		const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
			event.preventDefault();
			onReviewDecision(decision);
		};
		return (
			<Link
				key={decision.id}
				to={path}
				onClick={handleClick}
				className="overview-waiting overview-waiting--single focus-ring"
			>
				<WaitingCells
					mark={<span aria-label={t("overview.proposedDecision")} role="img" className="overview-decision" />}
					id={decision.id}
					title={decision.title}
					dateLabel={t("overview.proposed")}
					date={decision.date}
					dateFormat={dateFormat}
					action={t("overview.review")}
				/>
			</Link>
		);
	});

	const draftItems = overview?.drafts?.items ?? [];
	const draftCount = overview?.drafts?.count ?? 0;
	const visibleDrafts = draftItems.slice(0, OVERVIEW_DRAFTS_PREVIEW_LIMIT);
	const extraDrafts = draftCount > visibleDrafts.length ? draftCount - visibleDrafts.length : 0;
	const createdLabel = t("common.created").toLowerCase();

	const draftRows = visibleDrafts.map((draft, index) => (
		<TaskLink
			key={draft.id}
			task={draft}
			className="overview-waiting overview-waiting--single focus-ring"
		>
			<WaitingCells
				mark={
					<span
						aria-label={t("nav.drafts")}
						role="img"
						className="size-3.5 rounded-circle border-[1.5px] border-dashed border-ink-3"
					/>
				}
				id={draft.id}
				title={draft.title}
				more={index === visibleDrafts.length - 1 && extraDrafts > 0 ? extraDrafts : undefined}
				dateLabel={createdLabel}
				date={draft.createdDate}
				dateFormat={dateFormat}
				action={t("overview.open")}
			/>
		</TaskLink>
	));

	const waitingCount = countWaiting(questionRows.length, decisionRows.length, draftCount);

	return (
		<section className="flex flex-col gap-2">
			<h2 className="section-caption flex gap-2 text-you">
				{t("overview.waitingForYou")} <span>{waitingCount}</span>
			</h2>
			{waitingCount > 0 ? (
				<div className="overview-card">
					{questionRows}
					{decisionRows}
					{draftCount > 0 && (
						<>
							<DraftsToggleBar
								count={draftCount}
								collapsed={draftsCollapsed}
								onToggle={toggleDraftsCollapsed}
							/>
							<Collapsible open={!draftsCollapsed}>{draftRows}</Collapsible>
						</>
					)}
				</div>
			) : (
				<p className="text-ink-3">{loading ? t("common.loadingEllipsis") : t("overview.noWaitingItems")}</p>
			)}
		</section>
	);
}

function ProjectRecentlyCompletedSection({
	overview,
	tasksPath,
	dateFormat,
}: {
	overview: ProjectOverviewModel;
	tasksPath: string;
	dateFormat?: string;
}) {
	const { t } = useI18n();
	const terminalStatus = overview.workflow.at(-1);
	const recentlyCompleted = overview.recentlyCompleted ?? [];
	const boardDoneCount = overview.boardDoneCount ?? 0;
	const extraCompleted =
		boardDoneCount > recentlyCompleted.length ? boardDoneCount - recentlyCompleted.length : 0;

	return (
		<section className="flex flex-col gap-2">
			<div className="flex items-center justify-between">
				<h2 className="section-caption">{t("overview.recentlyCompleted")}</h2>
				{extraCompleted > 0 && terminalStatus && (
					<Link
						to={`${tasksPath}?status=${encodeURIComponent(terminalStatus)}`}
						className="font-mono text-[11px] font-medium text-ink-3 hover:text-ink hover:underline focus-ring"
					>
						{t("overview.plusMore", { count: extraCompleted })}
					</Link>
				)}
			</div>
			{recentlyCompleted.length > 0 ? (
				<div className="overview-card py-1.5">
					{recentlyCompleted.map((task) => (
						<CompletedTaskRow
							key={task.id}
							task={task}
							workflow={overview.workflow}
							dateFormat={dateFormat}
						/>
					))}
				</div>
			) : (
				<p className="text-ink-3">{t("overview.noRecentlyCompleted")}</p>
			)}
		</section>
	);
}

function ProjectOverviewHeader({
	overview,
	canWrite,
	onOpenCleanup,
	onNewTask,
}: {
	overview: ProjectOverviewModel | null;
	canWrite: boolean;
	onOpenCleanup: () => void;
	onNewTask: () => void;
}) {
	const { t } = useI18n();
	const canCleanup = (overview?.boardDoneCount ?? 0) > 0;
	return (
		<PageHeader title={localizedAppPage(APP_PAGES.overview, t).label}>
			<div className="flex flex-wrap items-center gap-3">
				<div className="flex min-w-0 flex-wrap items-center gap-3">
					{overview?.branch && <BranchIndicator branch={overview.branch} />}
					{overview && <StatusCounts overview={overview} />}
				</div>
				{canWrite && (
					<div className="ml-auto flex items-center gap-2">
						{canCleanup && (
							<Button variant="secondary" leadingIcon={<ArchiveBoxIcon />} onClick={onOpenCleanup}>
								{t("cleanup.buttonLabel")}
							</Button>
						)}
						<NewButton label={t("tasks.newTask")} onClick={onNewTask} />
					</div>
				)}
			</div>
		</PageHeader>
	);
}

export default function ProjectOverview({
	refreshVersion,
	dateFormat,
	onNewTask,
	onRefreshData,
}: ProjectOverviewProps) {
	const { apiClient, canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const [overview, setOverview] = useState<ProjectOverviewModel | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<Error | null>(null);
	const [localRevision, setLocalRevision] = useState(0);
	const [reviewDecision, setReviewDecision] = useState<Decision | null>(null);
	const [isCleanupOpen, setIsCleanupOpen] = useState(false);
	const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshVersion and localRevision trigger live overview reloads
	useEffect(() => {
		let active = true;
		setLoading((prev) => prev || overview === null);
		apiClient
			.fetchProjectOverview()
			.then((data) => {
				if (!active) return;
				setOverview(
					computeProjectOverview(data, {
						upNextLimit: OVERVIEW_UP_NEXT_LIMIT,
						recentlyCompletedLimit: OVERVIEW_COMPLETED_LIMIT,
					}),
				);
				setError(null);
				setLoading(false);
			})
			.catch((reason) => {
				if (!active) return;
				setError(reason instanceof Error ? reason : new Error(String(reason)));
				setLoading(false);
			});
		return () => {
			active = false;
		};
	}, [apiClient, refreshVersion, localRevision]);

	const tasksPath = TASK_LAYOUT_PATHS[readRememberedTaskLayout()];
	const effectiveDateFormat = dateFormat ?? overview?.dateFormat;
	const isEmptyProject =
		!loading &&
		overview !== null &&
		(overview.openTasks ?? 0) === 0 &&
		(overview.boardDoneCount ?? 0) === 0 &&
		(overview.drafts?.count ?? 0) === 0;

	return (
		<div className="flex min-h-full flex-col">
			<ProjectOverviewHeader
				overview={overview}
				canWrite={canWrite}
				onOpenCleanup={() => setIsCleanupOpen(true)}
				onNewTask={onNewTask}
			/>

			{error && !overview ? (
				<div className="panel-gutter py-6">
					<div className="rounded-control border border-line bg-blocked-bg px-6 py-10 text-center" role="alert">
						<p className="font-medium text-blocked">{t("overview.failedToLoad")}</p>
						<p className="mt-1 text-sm text-blocked">{error.message}</p>
						<Button
							variant="destructive"
							className="mt-4"
							onClick={() => {
								setLocalRevision((n) => n + 1);
								void onRefreshData();
							}}
						>
							{t("common.retry")}
						</Button>
					</div>
				</div>
			) : (
				<div className="overview-content">
					{isEmptyProject && <EmptyProjectBanner onCreateTask={canWrite ? onNewTask : undefined} />}

					<ProjectWaitingSection
						overview={overview}
						loading={loading}
						dateFormat={effectiveDateFormat}
						onReviewDecision={setReviewDecision}
					/>

					{overview && (
						<div className="overview-card">
							<div className="overview-columns">
								<OverviewTaskColumn
									heading={t("overview.inProgress")}
									emptyLabel={t("overview.nothingInProgress")}
									tasks={overview.inProgress}
									workflow={overview.workflow}
								/>
								<OverviewTaskColumn
									heading={t("overview.upNext")}
									emptyLabel={t("overview.noTasksUpNext")}
									tasks={overview.upNext}
									totalCount={overview.upNextTotal}
									moreTo={`${tasksPath}?ready=true`}
									workflow={overview.workflow}
								/>
							</div>
						</div>
					)}

					{overview && (
						<ProjectRecentlyCompletedSection
							overview={overview}
							tasksPath={tasksPath}
							dateFormat={effectiveDateFormat}
						/>
					)}
				</div>
			)}

			<DecisionReviewDrawer
				decision={reviewDecision}
				dateFormat={effectiveDateFormat}
				onClose={() => setReviewDecision(null)}
				onResolved={() => {
					setReviewDecision(null);
					setLocalRevision((n) => n + 1);
					void onRefreshData();
				}}
			/>

			{canWrite && (
				<CleanupModal
					isOpen={isCleanupOpen}
					onClose={() => setIsCleanupOpen(false)}
					onSuccess={(message) => {
						setIsCleanupOpen(false);
						setCleanupMessage(message);
						setLocalRevision((n) => n + 1);
						void onRefreshData();
					}}
					dateFormat={effectiveDateFormat}
				/>
			)}

			{cleanupMessage && (
				<SuccessToast
					message={cleanupMessage}
					onDismiss={() => setCleanupMessage(null)}
					icon={
						<svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
					}
				/>
			)}
		</div>
	);
}
