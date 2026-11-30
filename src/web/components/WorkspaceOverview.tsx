import type { AnchorHTMLAttributes } from "react";
import { useLinkClickHandler } from "react-router-dom";
import type { Task } from "../../types";
import { APP_PAGES } from "../lib/app-pages";
import { taskLinkTarget } from "../lib/task-links";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "../lib/task-view";
import { projectPageBase } from "../lib/workspace";
import type { ProjectOverview, WorkspaceProjectView } from "../lib/workspace-overview";
import { createRecordUrlPath } from "../utils/urlHelpers";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import StatusMark from "./StatusMark";
import { ProjectMark } from "./WorkspaceNavigation";

/** A normal click carries the Overview origin into the project's router. New tabs use the plain project URL. */
function WorkspaceTaskLink({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
	const follow = useLinkClickHandler<HTMLAnchorElement>(href, { state: { fromOverview: true } });
	return (
		<a
			{...props}
			href={href}
			onClick={(event) => {
				follow(event);
				// The workspace and selected project have separate routers. Mount the project at the new history entry.
				if (event.defaultPrevented) window.location.reload();
			}}
		/>
	);
}

function TaskColumn({
	heading,
	tasks,
	project,
	workflow,
}: {
	heading: string;
	tasks: Task[];
	project: WorkspaceProjectView;
	workflow: string[];
}) {
	return (
		<div className="overview-task-column min-w-0 py-2.5">
			<h3 className="section-caption px-3.5 pb-1.5">{heading}</h3>
			{tasks.map((task) => (
				<WorkspaceTaskLink
					key={task.id}
					className="overview-task focus-ring"
					href={projectPageBase(project.id) + taskLinkTarget(task, { pathname: "/", search: "" }).to}
				>
					<StatusMark status={task.status} statuses={workflow} />
					<span className="truncate font-mono text-xs font-medium text-ink-3">{task.id}</span>
					<span className="truncate" title={task.title}>
						{task.title}
					</span>
					<span className="flex min-w-0 items-center gap-2.5">
						<AcceptanceCriteriaProgress task={task} density="list" />
						{project.overview?.blockedTaskIds.has(task.id) && (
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
				</WorkspaceTaskLink>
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

function waitingRows(project: WorkspaceProjectView) {
	const overview = project.overview;
	if (!overview) return [];
	const base = projectPageBase(project.id);
	const rows = overview.proposed.map((decision) => ({
		project,
		id: decision.id,
		title: decision.title,
		date: "proposed " + decision.date.slice(0, 10),
		href: base + createRecordUrlPath(APP_PAGES.decisions.path, decision),
		decision: true,
	}));
	if (overview.drafts) {
		const { count, oldest } = overview.drafts;
		rows.push({
			project,
			id: count + (count === 1 ? " draft" : " drafts"),
			title: oldest.title + (count > 1 ? ", and " + (count - 1) + " more" : ""),
			date: "oldest " + oldest.createdDate.slice(0, 10),
			href: base + APP_PAGES.drafts.path,
			decision: false,
		});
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
					<div className="overview-card">
						{waiting.map((row) => (
							<a key={row.href} className="overview-waiting focus-ring" href={row.href}>
								<span
									aria-label={row.decision ? "Proposed decision" : "Drafts"}
									role="img"
									className={
										row.decision
											? "overview-decision"
											: "size-3.5 rounded-circle border-[1.5px] border-dashed border-ink-3"
									}
								/>
								<span className="overview-id truncate font-mono text-xs font-medium text-ink-3">{row.id}</span>
								<span className="overview-title truncate font-medium" title={row.title}>
									{row.title}
								</span>
								<span className="overview-attribution flex min-w-0 items-center gap-1.5 text-ink-2">
									<ProjectMark id={row.project.id} />
									<span className="truncate">{row.project.name ?? row.project.id}</span>
								</span>
								<span className="overview-date font-mono text-xs text-ink-3">{row.date}</span>
								<span className="overview-action justify-self-end rounded-control border border-line px-2 py-1 text-xs font-medium">
									{row.decision ? "Review" : "Open"}
								</span>
							</a>
						))}
					</div>
				) : (
					<p className="text-ink-3">{loading ? "Loading…" : "No proposed decisions or drafts"}</p>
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
