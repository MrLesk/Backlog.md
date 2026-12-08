import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import type { WorkspaceOverviewTask } from "../../core/workspace";
import { type Decision, EntityType } from "../../types";
import { getPrefixForType } from "../../utils/prefix-config";
import { newestOpenQuestion } from "../../utils/task-questions";
import { sortTasks } from "../../utils/task-sorting";
import {
	countLeafReposInSubtree,
	directChildrenOfScope,
	isLeafOrRecordProject,
	relativeLineageLabel,
} from "../../utils/subproject-tree";
import { createStatusResolver } from "../../utils/terminal-status";
import { type TranslateFn, type TranslatePluralFn, useI18n } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { APP_PAGES } from "../lib/app-pages";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "../lib/task-view";
import { projectPageBase } from "../lib/workspace";
import type { ProjectOverview, WorkspaceProjectView } from "../lib/workspace-overview";
import { createRecordUrlPath } from "../utils/urlHelpers";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import DecisionReviewDrawer from "./DecisionReviewDrawer";
import DomainRollupCard from "./DomainRollupCard";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import { ProjectMark, TaskPrefix } from "./ProjectMark";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLink from "./TaskLink";

function TaskColumn({
	heading,
	emptyLabel,
	tasks,
	totalCount,
	moreHref,
	project,
	workflow,
}: {
	heading: string;
	emptyLabel: string;
	tasks: WorkspaceOverviewTask[];
	totalCount?: number;
	moreHref?: string;
	project: WorkspaceProjectView;
	workflow: string[];
}) {
	const { t } = useI18n();
	const extra = totalCount !== undefined && totalCount > tasks.length ? totalCount - tasks.length : 0;
	return (
		<div className="overview-task-column min-w-0 py-2.5">
			<div className="flex items-center justify-between px-3.5 pb-1.5">
				<h3 className="section-caption">{heading}</h3>
				{extra > 0 && moreHref && (
					<a href={moreHref} className="font-mono text-[11px] font-medium text-ink-3 hover:text-ink hover:underline">
						{t("overview.plusMore", { count: extra })}
					</a>
				)}
			</div>
			{tasks.map((task) => (
				<TaskLink
					task={task}
					overviewProject={project.id}
					key={task.id}
					className="overview-task focus-ring"
				>
					<StatusMark status={task.status} statuses={workflow} />
					<span className="truncate font-mono text-xs font-medium text-ink-3">{task.id}</span>
					<span className="truncate" title={task.title}>
						{task.title}
					</span>
					<span className="flex min-w-0 items-center gap-2.5">
						<AcceptanceCriteriaProgress task={task} density="list" />
						{task.isBlocked && (
							<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 text-[11.5px] font-medium text-blocked">
								{t("overview.blocked")}
							</span>
						)}
						{task.assignee.length > 0 && (
							<span className="max-w-24 truncate font-mono text-xs text-ink-2" title={task.assignee.join(", ")}>
								{task.assignee.join(", ")}
							</span>
						)}
					</span>
				</TaskLink>
			))}
			{!tasks.length && (
				<p className="px-3.5 py-1.5 text-ink-3">
					{emptyLabel}
				</p>
			)}
		</div>
	);
}

function StatusCounts({ overview }: { overview: ProjectOverview }) {
	const counts = [...overview.statusCounts];
	const first = overview.workflow[0];
	const final = overview.workflow.at(-1);
	const caption = [
		...counts.filter(([status]) => status !== first && status !== final),
		...counts.filter(([status]) => status === first || status === final),
	];
	return (
		<div className="overview-counts">
			<span>{caption.map(([status, count]) => count + " " + status.toLowerCase()).join(" · ")}</span>
			<span aria-hidden="true" className="flex h-1.5 w-[132px] shrink-0 gap-0.5 overflow-hidden rounded-[3px]">
				{counts
					.toReversed()
					.filter(([, count]) => count > 0)
					.map(([status, count]) => (
						<i
							key={status}
							className={
								status === final
									? "bg-ink"
									: status === overview.workflow[0]
										? "bg-ink-3 opacity-45"
										: "bg-accent-strong"
							}
							style={{ flexGrow: count, minWidth: 3 }}
						/>
					))}
			</span>
		</div>
	);
}

function ProjectCard({ project }: { project: WorkspaceProjectView }) {
	const { t } = useI18n();
	const overview = project.overview;
	const name = project.name ?? project.id;
	const projectHref = projectPageBase(project.id) + TASK_LAYOUT_PATHS[readRememberedTaskLayout()];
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
							href={projectHref}
						>
							{title}
						</a>
					)}
				</h3>
				{overview && <TaskPrefix prefix={overview.taskPrefix} />}
				<span className="overview-project-path min-w-0 truncate font-mono text-xs text-ink-3" title={project.path}>
					{displayPath}
				</span>
				{overview?.branch && (
					<span className="inline-flex min-w-0 items-center gap-1 font-mono text-xs text-ink-2">
						<svg
							viewBox="0 0 16 16"
							aria-label={t("common.branch")}
							role="img"
							className="size-3.5 shrink-0 fill-none stroke-current"
							strokeWidth="1.5"
						>
							<circle cx="4.5" cy="4" r="1.5" />
							<circle cx="4.5" cy="12" r="1.5" />
							<circle cx="11.5" cy="5.5" r="1.5" />
							<path d="M4.5 5.5v5M11.5 7c0 2.5-3 2-5.5 3.2" />
						</svg>
						<span className="truncate">{overview.branch}</span>
					</span>
				)}
				{overview && <StatusCounts overview={overview} />}
			</header>
			{overview ? (
				<div className="overview-columns">
					<TaskColumn
						heading={t("overview.inProgress")}
						emptyLabel={t("overview.nothingInProgress")}
						tasks={overview.inProgress}
						project={project}
						workflow={overview.workflow}
					/>
					<TaskColumn
						heading={t("overview.upNext")}
						emptyLabel={t("overview.noTasksUpNext")}
						tasks={overview.upNext}
						totalCount={overview.upNextTotal}
						moreHref={`${projectHref}?ready=true`}
						project={project}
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

function WaitingCells({
	mark,
	id,
	title,
	more,
	project,
	attribution,
	dateLabel,
	date,
	action,
}: {
	mark: ReactNode;
	id: string;
	title: string;
	more?: number;
	project: WorkspaceProjectView;
	attribution: string;
	dateLabel: string;
	date: string;
	action: string;
}) {
	const { t } = useI18n();
	return (
		<>
			{mark}
			<span className="overview-id truncate font-mono text-xs font-medium text-ink-3">{id}</span>
			<span className="overview-title font-medium" title={title}>
				<span className="overview-title-text">{title}</span>
				{more ? (
					<>
						{" "}
						<span className="overview-more font-normal text-ink-2">{t("overview.andMore", { count: more })}</span>
					</>
				) : null}
			</span>
			<span className="overview-attribution flex min-w-0 items-center gap-1.5 text-ink-2" title={attribution}>
				{project.id !== "." && <ProjectMark id={project.id} />}
				<span className="truncate">{attribution}</span>
			</span>
			<span className="overview-date font-mono text-xs text-ink-3">
				{dateLabel} <StoredDate value={date} dateFormat={project.overview?.dateFormat} compact />
			</span>
			<span className="overview-action justify-self-end rounded-control border border-line px-2 py-1 text-xs font-medium">
				{action}
			</span>
		</>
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
				project={project}
				attribution={attribution}
				dateLabel={t("overview.asked")}
				date={question.createdDate}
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
					project={project}
					attribution={attribution}
					dateLabel={t("overview.proposed")}
					date={decision.date}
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
					project={project}
					attribution={attribution}
					dateLabel={t("overview.oldest")}
					date={oldest.createdDate}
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
	const { config, tasks, openTasks, statusCounts, branch, decisions, drafts } = (await response.json()) as {
		config: Parameters<typeof getPrefixForType>[1] & {
			projectName?: string;
			statuses: string[];
			dateFormat: string;
			priorities?: string[];
		};
		tasks: WorkspaceOverviewTask[];
		openTasks: number;
		statusCounts: Array<[string, number]>;
		branch: string | null;
		decisions: Decision[];
		drafts: Array<WorkspaceOverviewTask>;
	};
	const intermediate = config.statuses.slice(1, -1);
	const resolveStatus = createStatusResolver(config.statuses);
	const ordered = sortTasks(tasks, undefined, config.priorities);
	const ready = ordered.filter((task) => task.isReady);
	const oldest = drafts.toSorted(
		(a, b) => a.createdDate.localeCompare(b.createdDate) || a.id.localeCompare(b.id),
	)[0];
	return {
		id: ".",
		path: ".",
		relativePath: ".",
		name: config.projectName || "Superproject",
		openTasks,
		overview: {
			branch,
			taskPrefix: getPrefixForType(EntityType.Task, config),
			dateFormat: config.dateFormat,
			workflow: config.statuses,
			statusCounts: new Map(statusCounts),
			inProgress: ordered.filter((task) => intermediate.includes(resolveStatus(task.status))),
			upNext: ready.slice(0, 3),
			upNextTotal: ready.length,
			questionEntries: ordered.flatMap((task) => {
				const open = newestOpenQuestion(task);
				return open ? [{ task, ...open }] : [];
			}),
			proposed: decisions.filter(
				(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
			),
			drafts: oldest ? { count: drafts.length, oldest } : null,
		},
	};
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
	// Sort globally by urgency: open questions blocking execution first, then proposed decisions, then drafts.
	const waiting = [
		...categorized.flatMap((item) => item.questions),
		...categorized.flatMap((item) => item.decisions),
		...categorized.flatMap((item) => item.drafts),
	];

	const visibleProjects = projects.filter(isLeafOrRecordProject);
	const directChildren = directChildrenOfScope(treeSource, scopeId);
	const defaultExpanded = countLeafReposInSubtree(treeSource, scopeId) <= 6;
	const showScopeOwnCard = Boolean(
		scopeEntry?.hasOwnRecords &&
			scopeEntry.overview &&
			(scopeEntry.overview.inProgress.length > 0 || scopeEntry.overview.upNext.length > 0),
	);
	const loading = visibleProjects.some((project) => !project.overview && !project.error);

	return (
		<div className="overview-content">
			<section className="flex flex-col gap-2">
				<h2 className="section-caption flex gap-2 text-you">
					{t("overview.waitingForYou")} <span>{waiting.length}</span>
				</h2>
				{waiting.length ? (
					<div className="overview-card">{waiting}</div>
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
