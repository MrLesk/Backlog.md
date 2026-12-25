import { countWaiting } from "../../core/overview.ts";
import { type ReactNode, useState } from "react";
import {
	countLeafReposInSubtree,
	directChildrenOfScope,
	subtreeProjectsOfScope,
} from "../../utils/subproject-tree";
import { useI18n } from "../contexts/I18nContext";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { OpenQuestionsIcon } from "./OpenQuestionsMark";
import { ProjectMark } from "./ProjectMark";

interface SubtreeRollupStats {
	repoCount: number;
	waitingCount: number;
	todoCount: number;
	inProgressCount: number;
	doneCount: number;
}

function computeSubtreeRollupStats(
	allProjects: readonly WorkspaceProjectView[],
	domainId: string,
): SubtreeRollupStats {
	const subtree = subtreeProjectsOfScope(allProjects, domainId);
	let waitingCount = 0;
	let todoCount = 0;
	let inProgressCount = 0;
	let doneCount = 0;

	for (const project of subtree) {
		const overview = project.overview;
		if (!overview) continue;
		waitingCount +=
			countWaiting(overview.questionEntries.length, overview.proposed.length, overview.drafts?.count ?? 0);

		if (project.isSuperproject && !project.hasOwnRecords) continue;
		const first = overview.workflow[0];
		const final = overview.workflow.at(-1);
		for (const [status, count] of overview.statusCounts) {
			if (status === final) doneCount += count;
			else if (status === first) todoCount += count;
			else inProgressCount += count;
		}
	}

	return {
		repoCount: countLeafReposInSubtree(allProjects, domainId),
		waitingCount,
		todoCount,
		inProgressCount,
		doneCount,
	};
}

function RollupStatusCounts({ stats }: { stats: SubtreeRollupStats }) {
	const { t } = useI18n();
	const total = stats.todoCount + stats.inProgressCount + stats.doneCount;
	const segments: Array<{ key: string; count: number; className: string }> = [
		{ key: "done", count: stats.doneCount, className: "bg-ink" },
		{ key: "active", count: stats.inProgressCount, className: "bg-accent-strong" },
		{ key: "todo", count: stats.todoCount, className: "bg-ink-3 opacity-45" },
	];

	return (
		<div className="overview-counts">
			<span>
				{`${stats.inProgressCount} ${t("overview.inProgress").toLowerCase()} · ${stats.todoCount} ${t("overview.upNext").toLowerCase()} · ${stats.doneCount} ${t("superproject.stageCompleted").toLowerCase()}`}
			</span>
			{total > 0 && (
				<span aria-hidden="true" className="flex h-1.5 w-[132px] shrink-0 gap-0.5 overflow-hidden rounded-[3px]">
					{segments
						.filter((segment) => segment.count > 0)
						.map((segment) => (
							<i
								key={segment.key}
								className={segment.className}
								style={{ flexGrow: segment.count, minWidth: 3 }}
							/>
						))}
				</span>
			)}
		</div>
	);
}

export default function DomainRollupCard({
	domain,
	allProjects,
	defaultExpanded,
	renderProjectCard,
}: {
	domain: WorkspaceProjectView;
	allProjects: readonly WorkspaceProjectView[];
	defaultExpanded: boolean;
	renderProjectCard: (project: WorkspaceProjectView) => ReactNode;
}) {
	const { t, tPlural } = useI18n();
	const [expanded, setExpanded] = useState(defaultExpanded);
	const name = domain.name ?? domain.id;
	const displayPath = domain.relativePath ?? domain.path;
	const stats = computeSubtreeRollupStats(allProjects, domain.id);
	const directChildren = directChildrenOfScope(allProjects, domain.id);
	const showOwnTaskCard = Boolean(
		domain.hasOwnRecords &&
			domain.overview &&
			(domain.overview.inProgress.length > 0 || domain.overview.upNext.length > 0),
	);

	return (
		<article aria-label={name} className="overview-card bg-surface/40">
			<header className="overview-project-header flex min-h-11 flex-wrap items-center gap-2.5 py-2 pl-2.5 pr-2.5">
				<button
					type="button"
					aria-label={name}
					aria-expanded={expanded}
					onClick={() => setExpanded((prev) => !prev)}
					className="flex size-6 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-hover hover:text-ink focus-ring"
				>
					<svg
						aria-hidden="true"
						viewBox="0 0 12 12"
						className={`size-3 transition-transform ${expanded ? "" : "-rotate-90"}`}
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
					>
						<path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
					</svg>
				</button>
				<h3 className="min-w-0 break-words text-[14.5px] font-semibold">
					<a
						href={projectPageBase(domain.id)}
						className="flex items-center gap-1.5 rounded-control hover:underline focus-ring"
					>
						<ProjectMark id={domain.id} />
						<span>{name}</span>
					</a>
				</h3>
				<span className="rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink-2">
					{tPlural(stats.repoCount, "overview.projectOne", "overview.projectOther")}
				</span>
				<span className="overview-project-path min-w-0 truncate font-mono text-xs text-ink-3" title={domain.path}>
					{displayPath}
				</span>
				{stats.waitingCount > 0 && (
					<span className="inline-flex items-center gap-1 rounded-chip bg-you/12 px-2 py-0.5 text-[11.5px] font-medium text-you">
						<OpenQuestionsIcon className="size-3" />
						{t("tasks.waitingChip", { count: stats.waitingCount })}
					</span>
				)}
				<RollupStatusCounts stats={stats} />
			</header>
			{expanded && (directChildren.length > 0 || showOwnTaskCard) && (
				<div className="flex flex-col gap-2.5 border-t border-line-soft bg-canvas/35 p-3">
					{showOwnTaskCard && renderProjectCard(domain)}
					{directChildren.map((child) =>
						child.isSuperproject && (child.children?.length ?? 0) > 0 ? (
							<DomainRollupCard
								key={child.id}
								domain={child}
								allProjects={allProjects}
								defaultExpanded={defaultExpanded}
								renderProjectCard={renderProjectCard}
							/>
						) : (
							renderProjectCard(child)
						),
					)}
				</div>
			)}
		</article>
	);
}
