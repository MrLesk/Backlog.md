import type { ReactNode } from "react";
import type { WorkspaceOverviewTask } from "../../core/workspace";
import { APP_PAGES } from "../lib/app-pages";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "../lib/task-view";
import { projectPageBase } from "../lib/workspace";
import type { ProjectOverview, WorkspaceProjectView } from "../lib/workspace-overview";
import { createRecordUrlPath } from "../utils/urlHelpers";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import TaskLink from "./TaskLink";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import { ProjectMark } from "./WorkspaceNavigation";

function TaskColumn({
	heading,
	tasks,
	project,
	workflow,
}: {
	heading: string;
	tasks: WorkspaceOverviewTask[];
	project: WorkspaceProjectView;
	workflow: string[];
}) {
	return (
		<div className="overview-task-column min-w-0 py-2.5">
			<h3 className="section-caption px-3.5 pb-1.5">{heading}</h3>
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
								Blocked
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
					{heading === "In progress" ? "Nothing in progress" : "No tasks up next"}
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
	const overview = project.overview;
	const name = project.name ?? project.id;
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
							href={projectPageBase(project.id) + TASK_LAYOUT_PATHS[readRememberedTaskLayout()]}
						>
							{title}
						</a>
					)}
				</h3>
				{overview && (
					<span className="rounded-[5px] border border-line px-[5px] py-[3px] font-mono text-[11px] font-medium leading-none text-ink-2">
						{overview.taskPrefix}
					</span>
				)}
				<span className="overview-project-path min-w-0 truncate font-mono text-xs text-ink-3" title={project.path}>
					{project.path}
				</span>
				{overview?.branch && (
					<span className="inline-flex min-w-0 items-center gap-1 font-mono text-xs text-ink-2">
						<svg
							viewBox="0 0 16 16"
							aria-label="Branch"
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
						heading="In progress"
						tasks={overview.inProgress}
						project={project}
						workflow={overview.workflow}
					/>
					<TaskColumn heading="Up next" tasks={overview.upNext} project={project} workflow={overview.workflow} />
				</div>
			) : (
				<p className="border-t border-line-soft px-3.5 py-2 text-ink-2" role={project.error ? "alert" : "status"}>
					{project.error ?? "Loading…"}
				</p>
			)}
		</article>
	);
}

/**
 * The cells of a row under Waiting for you, the same for every kind of record; the link around them decides what the
 * row opens. On a wide card a long title is cut, and the count of further records after it stays in view.
 */
function WaitingCells({
	mark,
	id,
	title,
	more,
	project,
	dateLabel,
	date,
	action,
}: {
	mark: ReactNode;
	id: string;
	title: string;
	/** How many more records of the same kind the row stands for, if any. */
	more?: number;
	project: WorkspaceProjectView;
	/** The word before the date that says what it marks, such as "asked". */
	dateLabel: string;
	/** A stored date, shown in the compact form of a list and in the project's date format. */
	date: string;
	action: string;
}) {
	return (
		<>
			{mark}
			<span className="overview-id truncate font-mono text-xs font-medium text-ink-3">{id}</span>
			<span className="overview-title font-medium" title={title}>
				<span className="overview-title-text">{title}</span>
				{more ? (
					<>
						{/* The gap spaces the two parts on a wide card; the space does on a narrow card, where they wrap as one
						    text, and it keeps them apart in the text a screen reader reads. */}
						{" "}
						<span className="overview-more font-normal text-ink-2">and {more} more</span>
					</>
				) : null}
			</span>
			<span className="overview-attribution flex min-w-0 items-center gap-1.5 text-ink-2">
				<ProjectMark id={project.id} />
				<span className="truncate">{project.name ?? project.id}</span>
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

/**
 * One project's rows under Waiting for you: its open questions first, because they block work in progress, then its
 * proposed decisions, then its drafts.
 */
function waitingRows(project: WorkspaceProjectView) {
	const overview = project.overview;
	if (!overview) return [];
	const base = projectPageBase(project.id);
	const rows = overview.questionEntries.map(({ task, question, more }) => (
		// Opens the task in the Overview's side panel, as an Up next entry does, with this question in view.
		<TaskLink
			key={`${project.id}/${task.id}`}
			task={task}
			overviewProject={project.id}
			questionIndex={question.index}
			className="overview-waiting focus-ring"
		>
			<WaitingCells
				mark={
					<span aria-label="Open question" role="img" className="flex text-you">
						<OpenQuestionsIcon className="size-3.5" />
					</span>
				}
				id={task.id}
				title={question.body}
				more={more}
				project={project}
				dateLabel="asked"
				date={question.createdDate}
				action="Answer"
			/>
		</TaskLink>
	));
	for (const decision of overview.proposed) {
		const href = base + createRecordUrlPath(APP_PAGES.decisions.path, decision);
		rows.push(
			<a key={href} className="overview-waiting focus-ring" href={href}>
				<WaitingCells
					mark={<span aria-label="Proposed decision" role="img" className="overview-decision" />}
					id={decision.id}
					title={decision.title}
					project={project}
					dateLabel="proposed"
					date={decision.date}
					action="Review"
				/>
			</a>,
		);
	}
	if (overview.drafts) {
		const { count, oldest } = overview.drafts;
		const href = base + APP_PAGES.drafts.path;
		rows.push(
			<a key={href} className="overview-waiting focus-ring" href={href}>
				<WaitingCells
					mark={
						<span
							aria-label="Drafts"
							role="img"
							className="size-3.5 rounded-circle border-[1.5px] border-dashed border-ink-3"
						/>
					}
					id={count + (count === 1 ? " draft" : " drafts")}
					title={oldest.title}
					more={count - 1}
					project={project}
					dateLabel="oldest"
					date={oldest.createdDate}
					action="Open"
				/>
			</a>,
		);
	}
	return rows;
}

export default function WorkspaceOverview({ projects }: { projects: WorkspaceProjectView[] }) {
	const waiting = projects.flatMap(waitingRows);
	const loading = projects.some((project) => !project.overview && !project.error);
	return (
		<div className="overview-content">
			<section className="flex flex-col gap-2">
				<h2 className="section-caption flex gap-2 text-you">
					Waiting for you <span>{waiting.length}</span>
				</h2>
				{waiting.length ? (
					<div className="overview-card">{waiting}</div>
				) : (
					<p className="text-ink-3">{loading ? "Loading…" : "No open questions, proposed decisions or drafts"}</p>
				)}
			</section>
			<section className="flex flex-col gap-2">
				<h2 className="section-caption">Projects</h2>
				{projects.map((project) => (
					<ProjectCard key={project.id} project={project} />
				))}
				{!projects.length && <p className="text-ink-3">No projects in this workspace</p>}
			</section>
		</div>
	);
}
