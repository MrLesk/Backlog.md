import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import { computeProjectOverview } from "../../core/overview";
import type { WorkspaceOverviewTask, WorkspaceProjectData } from "../../core/workspace";
import type { Decision } from "../../types";
import {
	countLeafReposInSubtree,
	directChildrenOfScope,
	isLeafOrRecordProject,
	relativeLineageLabel,
} from "../../utils/subproject-tree";
import { type TranslateFn, type TranslatePluralFn, useI18n } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { APP_PAGES } from "../lib/app-pages";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "../lib/task-view";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { createRecordUrlPath } from "../utils/urlHelpers";
import DecisionReviewDrawer from "./DecisionReviewDrawer";
import DomainRollupCard from "./DomainRollupCard";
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
import { ProjectMark, TaskPrefix } from "./ProjectMark";
import TaskLink from "./TaskLink";

function ProjectCard({ project }: { project: WorkspaceProjectView }) {
	const { t } = useI18n();
	const overview = project.overview;
	const name = project.name ?? project.id;
	const projectBase = projectPageBase(project.id);
	const tasksHref = projectBase + TASK_LAYOUT_PATHS[readRememberedTaskLayout()];
	const displayPath = project.relativePath ?? project.path;
	const title = (
		<>
			<ProjectMark id={project.id} />
			<span>{name}</span>
		</>
	);
	return (
		<article aria-label={name} className="overview-card">
			<header className="overview-project-header flex min-h-11 flex-wrap items-center gap-2.5 py-2 pl-3.5 pr-2.5">
				<h3 className="min-w-0 break-words text-[14.5px] font-semibold">
					{project.error ? (
						<span className="flex items-center gap-1.5">{title}</span>
					) : (
						<a
							className="flex items-center gap-1.5 rounded-control hover:underline focus-ring"
							href={projectBase}
						>
							{title}
						</a>
					)}
				</h3>
				{overview && <TaskPrefix prefix={overview.taskPrefix} />}
				<span className="overview-project-path min-w-0 truncate font-mono text-xs text-ink-3" title={project.path}>
					{displayPath}
				</span>
				{overview?.branch && <BranchIndicator branch={overview.branch} />}
				{overview && <StatusCounts overview={overview} />}
			</header>
			{overview ? (
				<div className="overview-columns">
					<OverviewTaskColumn
						heading={t("overview.inProgress")}
						emptyLabel={t("overview.nothingInProgress")}
						tasks={overview.inProgress}
						overviewProject={project.id}
						workflow={overview.workflow}
					/>
					<OverviewTaskColumn
						heading={t("overview.upNext")}
						emptyLabel={t("overview.noTasksUpNext")}
						tasks={overview.upNext}
						totalCount={overview.upNextTotal}
						moreHref={`${tasksHref}?ready=true`}
						overviewProject={project.id}
						workflow={overview.workflow}
					/>
				</div>
			) : (
				<p className="border-t border-line-soft px-3.5 py-2 text-ink-2" role={project.error ? "alert" : "status"}>
					{project.error ?? t("common.loadingEllipsis")}
				</p>
			)}
		</article>
	);
}

interface CategorizedWaitingRows {
	questions: ReactNode[];
	decisions: ReactNode[];
	drafts: ReactNode[];
}

function buildWaitingRowsForProject(
	project: WorkspaceProjectView,
	attribution: string,
	onReviewDecision: (decision: Decision, owner: WorkspaceProjectView) => void,
	t: TranslateFn,
	tPlural: TranslatePluralFn,
): CategorizedWaitingRows {
	const overview = project.overview;
	if (!overview) return { questions: [], decisions: [], drafts: [] };
	const isRoot = project.id === ".";
	const base = isRoot ? "/workspace" : projectPageBase(project.id);
	const showProjectMark = !isRoot;

	const questions = overview.questionEntries.map(({ task, question, more }) => (
		<TaskLink
			key={`${project.id}/${task.id}`}
			task={task}
			overviewProject={project.id}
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
				attribution={attribution}
				projectId={project.id}
				showProjectMark={showProjectMark}
				dateLabel={t("overview.asked")}
				date={question.createdDate}
				dateFormat={overview.dateFormat}
				action={t("overview.answer")}
			/>
		</TaskLink>
	));

	const decisions = overview.proposed.map((decision) => {
		const href = base + createRecordUrlPath(APP_PAGES.decisions.path, decision);
		const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
			event.preventDefault();
			onReviewDecision(decision, project);
		};
		return (
			<a key={href} className="overview-waiting focus-ring" href={href} onClick={handleClick}>
				<WaitingCells
					mark={<span aria-label={t("overview.proposedDecision")} role="img" className="overview-decision" />}
					id={decision.id}
					title={decision.title}
					attribution={attribution}
					projectId={project.id}
					showProjectMark={showProjectMark}
					dateLabel={t("overview.proposed")}
					date={decision.date}
					dateFormat={overview.dateFormat}
					action={t("overview.review")}
				/>
			</a>
		);
	});

	const drafts: ReactNode[] = [];
	if (overview.drafts && !isRoot) {
		const { count, oldest } = overview.drafts;
		const href = base + APP_PAGES.drafts.path;
		drafts.push(
			<a key={href} className="overview-waiting focus-ring" href={href}>
				<WaitingCells
					mark={
						<span
							aria-label={t("nav.drafts")}
							role="img"
							className="size-3.5 rounded-circle border-[1.5px] border-dashed border-ink-3"
						/>
					}
					id={tPlural(count, "overview.draftOne", "overview.draftOther")}
					title={oldest.title}
					more={count - 1}
					attribution={attribution}
					projectId={project.id}
					showProjectMark={showProjectMark}
					dateLabel={t("overview.oldest")}
					date={oldest.createdDate}
					dateFormat={overview.dateFormat}
					action={t("overview.open")}
				/>
			</a>,
		);
	}

	return { questions, decisions, drafts };
}

async function fetchRootSuperprojectView(): Promise<WorkspaceProjectView | null> {
	const response = await fetch("/workspace/api/overview?records=true");
	if (!response.ok) return null;
	const data = (await response.json()) as WorkspaceProjectData;
	const overview = computeProjectOverview(data);
	return {
		id: ".",
		path: ".",
		relativePath: ".",
		name: data.config.projectName || "Superproject",
		openTasks: overview.openTasks,
		overview,
	};
}

function collectWorkspaceRecentlyCompleted(
	sources: WorkspaceProjectView[],
	scopeId: string | undefined,
	byId: Map<string, WorkspaceProjectView>,
): Array<{ task: WorkspaceOverviewTask; project: WorkspaceProjectView; attribution: string }> {
	return sources
		.flatMap((project) => {
			const completed = project.overview?.recentlyCompleted ?? [];
			if (!completed.length) return [];
			const attribution = relativeLineageLabel(project, scopeId, byId);
			return completed.map((task) => ({ task, project, attribution }));
		})
		.toSorted((a, b) =>
			(b.task.updatedDate ?? b.task.createdDate).localeCompare(a.task.updatedDate ?? a.task.createdDate) ||
			a.project.id.localeCompare(b.project.id) ||
			b.task.id.localeCompare(a.task.id),
		)
		.slice(0, 5);
}

export default function WorkspaceOverview({
	projects,
	scopeEntry,
	scopeId,
}: {
	projects: WorkspaceProjectView[];
	scopeEntry?: WorkspaceProjectView;
	scopeId?: string;
}) {
	const workspace = useWorkspace();
	const { t, tPlural } = useI18n();
	const [rootView, setRootView] = useState<WorkspaceProjectView | null>(null);
	const [reviewTarget, setReviewTarget] = useState<{ decision: Decision; project: WorkspaceProjectView } | null>(null);
	const [rootRevision, setRootRevision] = useState(0);
	const [draftsCollapsed, toggleDraftsCollapsed] = useOverviewDraftsCollapsed();

	useEffect(() => {
		if (!workspace || scopeId) {
			setRootView(null);
			return;
		}
		let active = true;
		fetchRootSuperprojectView()
			.then((view) => {
				if (active) setRootView(view);
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [workspace, scopeId, rootRevision]);

	const treeSource = workspace?.projects ?? projects;
	const byId = new Map(treeSource.map((item) => [item.id, item]));
	const ownScopeSource = scopeId ? scopeEntry : rootView;
	const allTriageSources = [...(ownScopeSource ? [ownScopeSource] : []), ...projects];
	const categorized = allTriageSources.map((source) =>
		buildWaitingRowsForProject(
			source,
			relativeLineageLabel(source, scopeId, byId),
			(decision, project) => setReviewTarget({ decision, project }),
			t,
			tPlural,
		),
	);
	const blockerRows = [
		...categorized.flatMap((item) => item.questions),
		...categorized.flatMap((item) => item.decisions),
	];
	const draftRows = categorized.flatMap((item) => item.drafts);
	const totalDraftCount = allTriageSources.reduce(
		(sum, source) => sum + (source.id === "." ? 0 : (source.overview?.drafts?.count ?? 0)),
		0,
	);
	const waitingCount = blockerRows.length + draftRows.length;

	const visibleProjects = projects.filter(isLeafOrRecordProject);
	const directChildren = directChildrenOfScope(treeSource, scopeId);
	const defaultExpanded = countLeafReposInSubtree(treeSource, scopeId) <= 6;
	const showScopeOwnCard = Boolean(
		scopeEntry?.hasOwnRecords &&
			scopeEntry.overview &&
			(scopeEntry.overview.inProgress.length > 0 || scopeEntry.overview.upNext.length > 0),
	);
	const loading = visibleProjects.some((project) => !project.overview && !project.error);
	const recentlyCompleted = collectWorkspaceRecentlyCompleted(allTriageSources, scopeId, byId);

	return (
		<div className="overview-content">
			<section className="flex flex-col gap-2">
				<h2 className="section-caption flex gap-2 text-you">
					{t("overview.waitingForYou")} <span>{waitingCount}</span>
				</h2>
				{waitingCount > 0 ? (
					<div className="overview-card">
						{blockerRows}
						{draftRows.length > 0 && (
							<>
								<DraftsToggleBar
									count={totalDraftCount}
									collapsed={draftsCollapsed}
									onToggle={toggleDraftsCollapsed}
								/>
								{!draftsCollapsed && draftRows}
							</>
						)}
					</div>
				) : (
					<p className="text-ink-3">{loading ? t("common.loadingEllipsis") : t("overview.noWaitingItems")}</p>
				)}
			</section>

			<section className="flex flex-col gap-2.5">
				<h2 className="section-caption">{t("overview.projects")}</h2>
				{showScopeOwnCard && scopeEntry && <ProjectCard key={scopeEntry.id} project={scopeEntry} />}
				{directChildren.map((child) =>
					child.isSuperproject && (child.children?.length ?? 0) > 0 ? (
						<DomainRollupCard
							key={child.id}
							domain={child}
							allProjects={treeSource}
							defaultExpanded={defaultExpanded}
							renderProjectCard={(item) => <ProjectCard key={item.id} project={item} />}
						/>
					) : (
						<ProjectCard key={child.id} project={child} />
					),
				)}
				{!directChildren.length && !showScopeOwnCard && <p className="text-ink-3">{t("overview.noProjects")}</p>}
			</section>

			{recentlyCompleted.length > 0 && (
				<section className="flex flex-col gap-2">
					<h2 className="section-caption">{t("overview.recentlyCompleted")}</h2>
					<div className="overview-card py-1.5">
						{recentlyCompleted.map(({ task, project, attribution }) => (
							<CompletedTaskRow
								key={`${project.id}/${task.id}`}
								task={task}
								workflow={project.overview?.workflow ?? ["To Do", "In Progress", "Done"]}
								dateFormat={project.overview?.dateFormat}
								overviewProject={project.id}
								attribution={attribution}
								projectId={project.id}
							/>
						))}
					</div>
				</section>
			)}

			{reviewTarget && (
				<DecisionReviewDrawer
					decision={reviewTarget.decision}
					project={reviewTarget.project}
					onClose={() => setReviewTarget(null)}
					onResolved={() => {
						setReviewTarget(null);
						setRootRevision((n) => n + 1);
						workspace?.refreshAll();
					}}
				/>
			)}
		</div>
	);
}
