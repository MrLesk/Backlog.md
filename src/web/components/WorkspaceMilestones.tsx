import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { BrokenMilestoneLinkRow, MilestoneRow } from "../../core/milestone-progress";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useMilestoneActions } from "../hooks/useMilestoneActions";
import { ApiClient } from "../lib/api";
import { useWorkspaceMilestones } from "../lib/use-workspace-milestones";
import { workspacePageAddress } from "../lib/workspace";
import { type MilestoneName, milestoneNamer, projectField } from "../lib/workspace-milestones";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { ArchivedMilestoneRow, FoldedGroup, MilestoneActionsMenu, MilestoneDueDate } from "./MilestoneGroups";
import MilestoneProgress from "./MilestoneProgress";
import { NewButton, PageHeader } from "./PageHeader";
import { ProjectName } from "./ProjectMark";
import { Button } from "./ui";

interface WorkspaceMilestonesProps {
	/** The projects of the open workspace, and the workspace itself. */
	projects: WorkspaceProjectView[];
	/** The nested workspace that is open. Missing for the workspace root. */
	scopeId?: string;
}

/**
 * The page All milestones: the rows of `backlog milestone list` for the open workspace, with the linked milestones below
 * each one. Only the milestones of the open workspace itself can be changed here, the others in their own project.
 */
export default function WorkspaceMilestones({ projects, scopeId }: WorkspaceMilestonesProps) {
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const { rows, archivedRows = [], projectPaths, error, reload } = useWorkspaceMilestones(projects, scopeId, { withArchived: true });
	const [isCompletedOpen, setIsCompletedOpen] = useState(false);
	const [isArchivedOpen, setIsArchivedOpen] = useState(false);

	const nameOf = useMemo(() => milestoneNamer(projects, scopeId), [projects, scopeId]);
	const isOwn = (row: { treePath: string; id: string }) => {
		const name = nameOf(row);
		return name !== undefined && name.project === undefined;
	};
	const workspaceId = scopeId ?? ".";
	const apiClient = useMemo(() => new ApiClient({ projectId: workspaceId }), [workspaceId]);
	const actions = useMilestoneActions({
		apiClient,
		milestones: (rows ?? []).filter(isOwn),
		// The server announces changes in the project folders, but not in their archives. So without this, a milestone that
		// is deleted from the archive would stay on the page.
		onChanged: async () => reload(),
	});
	const dateFormat = projects.find((project) => project.id === workspaceId)?.overview?.dateFormat;

	const renderMilestone = (row: MilestoneRow, isLinked: boolean) => (
		<li key={rowKey(row)} className="border-t border-line-soft first:border-t-0">
			<MilestoneLine
				row={row}
				name={nameOf(row)}
				isLinked={isLinked}
				tasksPage={workspacePageAddress("/tasks", scopeId)}
				dateFormat={dateFormat}
				menu={
					isOwn(row) && (
						<MilestoneActionsMenu
							milestone={row}
							actions={actions}
							onEdit={() => actions.openEdit(row, projectField(projects, scopeId, projectPaths, row.linkedMilestones))}
						/>
					)
				}
			/>
			{row.linkedMilestones.length > 0 && (
				<ul role="list" className="border-t border-line-soft pl-[22px]">
					{row.linkedMilestones.map((link) =>
						"error" in link ? <BrokenLinkLine key={rowKey(link)} link={link} /> : renderMilestone(link, true),
					)}
				</ul>
			)}
		</li>
	);

	const renderList = () => {
		if (error) {
			return (
				<div role="alert" className="panel-gutter py-6 text-sm">
					<p>{error.message}</p>
					<Button variant="secondary" className="mt-3" onClick={reload}>
						{t("common.retry")}
					</Button>
				</div>
			);
		}
		if (!rows) {
			return (
				<p role="status" className="panel-gutter py-6 text-sm">
					{t("overview.loadingWorkspaceRecords")}
				</p>
			);
		}
		if (rows.length === 0 && archivedRows.length === 0) {
			return <p className="panel-gutter py-10 text-center text-sm text-ink-2">{t("milestones.noMilestones")}</p>;
		}
		const active = rows.filter((row) => !row.isCompleted);
		const completed = rows.filter((row) => row.isCompleted);
		return (
			<>
				<ul role="list">{active.map((row) => renderMilestone(row, false))}</ul>
				{completed.length > 0 && (
					<FoldedGroup
						name={t("milestones.completedMilestones")}
						count={completed.length}
						isOpen={isCompletedOpen}
						onToggle={() => setIsCompletedOpen((isOpen) => !isOpen)}
					>
						<ul role="list">{completed.map((row) => renderMilestone(row, false))}</ul>
					</FoldedGroup>
				)}
				{archivedRows.length > 0 && (
					<FoldedGroup
						name={t("milestones.archivedMilestones")}
						count={archivedRows.length}
						isOpen={isArchivedOpen}
						onToggle={() => setIsArchivedOpen((isOpen) => !isOpen)}
					>
						<ul role="list">
							{archivedRows.map((row) => (
								<ArchivedMilestoneRow
									key={rowKey(row)}
									milestone={row}
									project={projectOfRow(row, nameOf(row))}
									actions={isOwn(row) ? actions : undefined}
									dateFormat={dateFormat}
								/>
							))}
						</ul>
					</FoldedGroup>
				)}
			</>
		);
	};

	return (
		<div className="flex min-h-full flex-col">
			<PageHeader title={t("nav.allMilestones")} count={error ? undefined : rows?.length}>
				{canWrite && (!scopeId || projectPaths) && (
					<div className="flex justify-end">
						<NewButton
							label={t("milestones.newMilestone")}
							onClick={() => actions.openNew(projectField(projects, scopeId, projectPaths))}
						/>
					</div>
				)}
			</PageHeader>
			{actions.notices}
			{renderList()}
			{actions.dialogs}
		</div>
	);
}

type RowProject = Pick<MilestoneRow, "subproject" | "projectName">;

const rowKey = ({ treePath, id }: { treePath: string; id: string }) => `${treePath}::${id}`;

/** The project to name in a row. A project that the page cannot show has the name that the list gives it. */
function projectOfRow({ subproject, projectName }: RowProject, name?: MilestoneName): MilestoneName["project"] {
	return name ? name.project : { id: subproject, name: projectName };
}

interface MilestoneLineProps {
	row: MilestoneRow;
	name?: MilestoneName;
	/** Below another milestone, which is linked to this one. */
	isLinked: boolean;
	/** The address of All tasks. */
	tasksPage: string;
	dateFormat?: string;
	menu: ReactNode;
}

/**
 * One milestone: its title, which opens its tasks, then its done and total tasks, its progress, its due date and its
 * menu. From md up these have fixed widths, so that they line up in all rows. Below md they take a line of their own.
 */
function MilestoneLine({ row, name, isLinked, tasksPage, dateFormat, menu }: MilestoneLineProps) {
	const { t } = useI18n();
	const project = projectOfRow(row, name);
	const titleClass = `min-w-0 text-sm text-ink wrap-anywhere md:truncate ${isLinked ? "font-medium" : "font-semibold"}`;
	return (
		<div
			className={`flex min-h-[34px] flex-wrap items-center gap-x-3 panel-gutter md:flex-nowrap ${isLinked ? "" : "bg-surface-2"}`}
		>
			<div className="flex min-h-[34px] min-w-0 flex-1 items-center gap-2 py-1.5">
				{name ? (
					<Link
						to={`${tasksPage}?${new URLSearchParams({ milestone: name.reference })}`}
						title={row.title}
						className={`${titleClass} rounded-[4px] hover:underline focus-ring`}
					>
						{row.title}
					</Link>
				) : (
					<span className={titleClass}>{row.title}</span>
				)}
				{project && <ProjectName project={project} className="shrink-0" />}
				{row.archived && (
					<span className="shrink-0 rounded-chip bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
						{t("common.archived")}
					</span>
				)}
			</div>
			<div className="w-6 shrink-0 md:order-last">{menu}</div>
			<div className="flex w-full items-center gap-3 pb-2 md:w-auto md:shrink-0 md:pb-0">
				<span className="w-12 font-mono text-[11.5px] font-medium text-ink-2 md:w-14 md:text-right">
					{row.doneCount}/{row.total}
				</span>
				<MilestoneProgress progress={row.progress} />
				<span className="flex md:w-32">
					<MilestoneDueDate dueDate={row.dueDate} dateFormat={dateFormat} />
				</span>
			</div>
		</div>
	);
}

/** A link that cannot be followed: the ID it names, its project and the reason. */
function BrokenLinkLine({ link }: { link: BrokenMilestoneLinkRow }) {
	return (
		<li className="flex min-h-[34px] flex-wrap items-center gap-x-2 border-t border-line-soft panel-gutter py-1.5 first:border-t-0">
			<span className="font-mono text-xs text-ink-3">{link.id}</span>
			<ProjectName project={{ id: link.subproject, name: link.projectName }} className="shrink-0" />
			<span className="text-xs text-blocked wrap-anywhere">{link.error}</span>
		</li>
	);
}
