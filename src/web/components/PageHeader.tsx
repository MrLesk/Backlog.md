import type { ReactNode, Ref } from "react";
import { Link, type To } from "react-router-dom";
import { useI18n } from "../contexts/I18nContext";
import { type PageProject, usePageOwner } from "../contexts/ProjectContext";
import { ProjectMark, TaskPrefix } from "./ProjectMark";

interface PageHeaderProps {
	title: string;
	/** How many records the page shows, such as 12, or "3 of 12" while filters narrow them. */
	count?: string | number;
	/** Optional completion progress bar (done out of total). */
	progress?: { done: number; total: number };
	/** The page's toolbar, below the title. */
	children?: ReactNode;
}

export function PageHeader({ title, count, progress, children }: PageHeaderProps) {
	const { t } = useI18n();
	const percent =
		progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
	return (
		<header className="flex shrink-0 flex-col gap-2.5 border-b border-line-soft panel-gutter pt-3.5 pb-3">
			<OwnerLine />
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
				<div className="flex items-baseline gap-2.5">
					<h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink">{title}</h1>
					{count !== undefined && <span className="font-mono text-[13px] font-medium text-ink-3">{count}</span>}
				</div>
				{progress && progress.total > 0 && percent !== null && (
					<div
						className="ml-auto flex items-center gap-2 font-mono text-xs text-ink-2"
						aria-label={t("common.percentCompleted", { percent, done: progress.done, total: progress.total })}
					>
						<span className="flex h-1.5 w-24 overflow-hidden rounded-[3px] bg-line">
							<i
								className="bg-accent-strong transition-all duration-300"
								style={{ width: `${percent}%` }}
							/>
						</span>
						<span className="font-medium text-ink">{percent}%</span>
						<span className="text-ink-3">
							{t("common.countOfTotal", { visible: progress.done, total: progress.total })}
						</span>
					</div>
				)}
			</div>
			{children}
		</header>
	);
}

interface NewButtonProps {
	label: string;
	onClick: () => void;
	/** Lets the page move keyboard focus to the button, as the Drafts page does when its last draft is promoted. */
	ref?: Ref<HTMLButtonElement>;
}

/** The ink button with a plus that adds a task or a draft from a list page's toolbar: New task, New draft. */
export function NewButton({ label, onClick, ref }: NewButtonProps) {
	return (
		<button
			ref={ref}
			type="button"
			onClick={onClick}
			className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-ink px-3 text-sm font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring"
		>
			<svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden="true">
				<path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
			</svg>
			{label}
		</button>
	);
}

/**
 * The line above a page's title: the project's mark, name and task prefix, or Workspace, without a mark because a mark
 * means a project. The Overview belongs to nothing and has no line. While a project's name loads the line stays empty at
 * its full height, so the title does not move when the name arrives.
 */
function OwnerLine() {
	const owner = usePageOwner();
	const { t } = useI18n();
	if (owner === null) return null;
	return (
		<p className="flex min-h-[22px] min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink-2">
			{owner === "workspace" && t("common.workspace")}
			{typeof owner === "object" && (
				<>
					<ProjectMark id={owner.id} />
					<span className="truncate">{owner.name}</span>
					{owner.taskPrefix && <TaskPrefix prefix={owner.taskPrefix} />}
				</>
			)}
		</p>
	);
}

const CRUMB_LINK = "rounded-[4px] transition-colors duration-200 hover:text-ink focus-ring";

interface BreadcrumbProps {
	/**
	 * The page that lists the record, such as Tasks or Docs; none for a task over the Overview, which is not a page of
	 * the project.
	 */
	page?: { label: string; to: To };
	recordId: string;
	/** The file open in a task's viewer: its name ends the trail, and the record ID leads back to the task's text. */
	file?: { name: string; backToRecord: { to: To; state?: unknown; replace?: boolean } };
}

/**
 * The breadcrumb at the head of a task, document or decision page: what the page belongs to, the page that lists the
 * record, and the record. While a project's name loads it shows no entry, then the whole trail at once, so no entry
 * moves when the name arrives.
 *
 * Width rule, to keep when entries change: the breadcrumb takes at least 12rem of the head's row, room for the
 * project's mark, the separators and a task ID, and the head's buttons wrap below it when less is left, so their place
 * never depends on the names in the trail. Inside the breadcrumb the project's name takes only the room the other
 * entries leave, so it truncates first, down to its mark. Then the page's own entry, a record ID or a file's name, wraps
 * onto more lines, as a long file path does on a phone. The page's label and a task ID that leads back from a file keep
 * their full width, so no link becomes too narrow to see.
 */
export function Breadcrumb({ page, recordId, file }: BreadcrumbProps) {
	const owner = usePageOwner();
	const { t } = useI18n();
	return (
		<nav aria-label={t("common.breadcrumb")} className="min-w-0 flex-[1_1_12rem]">
			{owner !== "loading" && (
				<ol className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink-2">
					{owner !== null && (
						<>
							<OwnerCrumb owner={owner} />
							<CrumbSeparator />
						</>
					)}
					{page && (
						<>
							<li className="shrink-0 whitespace-nowrap">
								<Link to={page.to} className={CRUMB_LINK}>
									{page.label}
								</Link>
							</li>
							<CrumbSeparator />
						</>
					)}
					{file ? (
						<>
							<li className="shrink-0 whitespace-nowrap">
								<Link
									to={file.backToRecord.to}
									state={file.backToRecord.state}
									replace={file.backToRecord.replace}
									className={`font-mono text-xs ${CRUMB_LINK}`}
								>
									{recordId}
								</Link>
							</li>
							<CrumbSeparator />
							<li aria-current="page" className="min-w-0 font-mono text-xs text-ink wrap-anywhere">
								{file.name}
							</li>
						</>
					) : (
						<li aria-current="page" className="min-w-0 font-mono text-xs text-ink wrap-anywhere">
							{recordId}
						</li>
					)}
				</ol>
			)}
		</nav>
	);
}

/** The first entry: the project, which leads to its start page, or the workspace, which leads to the Overview. */
function OwnerCrumb({ owner }: { owner: PageProject | "workspace" }) {
	const { t } = useI18n();
	if (owner === "workspace") {
		return (
			<li className="shrink-0">
				{/* The Overview is outside the router of the workspace's records, so this is a plain link. */}
				<a href="/" className={CRUMB_LINK}>
					{t("common.workspace")}
				</a>
			</li>
		);
	}
	return (
		// Starts from no width and grows into the room left by the other entries, up to its full name, so it is the first
		// entry to give way; its mark always stays.
		<li className="flex min-w-4 max-w-max flex-1">
			<Link
				to={owner.startPage.to}
				reloadDocument={owner.startPage.reloadDocument}
				className={`flex min-w-0 items-center gap-1.5 ${CRUMB_LINK}`}
			>
				<ProjectMark id={owner.id} />
				<span className="truncate">{owner.name}</span>
			</Link>
		</li>
	);
}

function CrumbSeparator() {
	return (
		<li aria-hidden="true" className="flex shrink-0 text-ink-3">
			<svg viewBox="0 0 16 16" className="size-3.5">
				<path
					d="m6 4 4 4-4 4"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		</li>
	);
}
