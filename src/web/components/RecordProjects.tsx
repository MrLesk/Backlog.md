import { type MouseEvent, type ReactNode, type Ref, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { splitProjectReference } from "../../utils/record-reference";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useOverviewTaskProject, useWorkspace } from "../contexts/WorkspaceContext";
import type { ProjectRecordScope } from "../lib/api";
import { buildOpenPanelNavigation, type PanelRecordKind } from "../lib/record-panel";
import { projectPageBase, recordPageBase } from "../lib/workspace";
import { createRecordUrlPath, type RecordListPath } from "../utils/urlHelpers";
import { ProjectMark } from "./ProjectMark";

type ScopedRecord = { projectScope?: ProjectRecordScope };

function projectName(project: ProjectRecordScope) {
	return project.projectName || project.treePath || project.id;
}

/** The index arrives in project tree order. Keep that order even when dates or filters reorder the rows. */
export function useRecordProjects(
	active: readonly ScopedRecord[],
	archived: readonly ScopedRecord[] | undefined,
	selected: string | null,
) {
	const projects = useMemo(() => {
		const byId = new Map<string, ProjectRecordScope>();
		for (const { projectScope } of [...active, ...(archived ?? [])]) {
			if (projectScope) byId.set(projectScope.id, projectScope);
		}
		const own = byId.get(".");
		if (!own) return [...byId.values()];
		byId.delete(".");
		return [own, ...byId.values()];
	}, [active, archived]);
	const projectFilter = projects.find((project) => project.id === selected)?.id ?? "";
	return { projects, projectFilter };
}

export function RecordProjectFilter({
	projects,
	value,
	onChange,
}: {
	projects: ProjectRecordScope[];
	value: string;
	onChange: (value: string) => void;
}) {
	const { t } = useI18n();
	if (projects.length < 2) return null;
	return (
		<select
			aria-label={t("workspace.scopeFilter")}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			className="h-8 max-w-full rounded-control border border-line bg-surface px-2.5 text-[13px] font-medium text-ink focus-ring"
		>
			<option value="">{t("workspace.allProjects")}</option>
			{projects.map((project) => (
				<option key={project.id} value={project.id}>{projectName(project)}</option>
			))}
		</select>
	);
}

/** A local project index has no projectScope. A workspace index uses "." for the current root, including a nested one. */
export function RecordProjects<T extends ScopedRecord>({
	projects,
	records,
	table = false,
	children,
}: {
	projects: ProjectRecordScope[];
	records: T[];
	table?: boolean;
	children: (records: T[], project?: ProjectRecordScope) => ReactNode;
}) {
	const { projectId } = useBrowserAccess();
	if (!projects.length) return children(records);
	const groups = new Map<string, T[]>();
	for (const record of records) {
		const id = record.projectScope?.id ?? ".";
		const group = groups.get(id);
		if (group) group.push(record);
		else groups.set(id, [record]);
	}
	return projects.map((project) => {
		const group = groups.get(project.id);
		if (!group) return null;
		const id = project.id === "." ? projectId : project.id;
		const heading = (
			<h2 className="flex min-h-9 items-center gap-2 border-t border-line-soft bg-surface-2 panel-gutter py-1.5 text-[13px] font-semibold">
				{id && <ProjectMark id={id} />}
				<span className="min-w-0 wrap-anywhere">{projectName(project)}</span>
				<span className="font-mono text-[11.5px] font-medium text-ink-3">{group.length}</span>
			</h2>
		);
		return (
			<div key={project.id} role={table ? "rowgroup" : undefined}>
				{table ? <div role="row"><div role="rowheader">{heading}</div></div> : heading}
				{children(group, project)}
			</div>
		);
	});
}

/**
 * Where a link in a record index leads, for its rows and its New button: a page of "." or of a local project opens in
 * the current router (`to`). A child project has its own router, so its page must be opened by its full path (`href`).
 */
export function indexLinkTarget(projectId: string | undefined, path: string): { to: string } | { href: string } {
	return projectId && projectId !== "." ? { href: projectPageBase(projectId) + path } : { to: path };
}

export function RecordIndexLink({
	project,
	path,
	indexSearch,
	...props
}: {
	project?: ProjectRecordScope;
	path: string;
	indexSearch?: string;
	className: string;
	"aria-label"?: string;
	children: ReactNode;
}) {
	const target = indexLinkTarget(project?.id, path);
	if ("href" in target) return <a href={target.href} {...props} />;
	return <Link to={target.to} state={{ indexSearch }} {...props} />;
}

/** A reference stored in Markdown names an absolute workspace owner, unlike the relative "." of an index row. */
export function RecordLink({
	base,
	record,
	suffix = "",
	indexSearch,
	isBacklink = false,
	...props
}: {
	base: RecordListPath;
	record: { id: string; title: string; selector?: string };
	suffix?: string;
	indexSearch?: string;
	/** The server computes backlinks. The project of a backlink is the ID of a readable project, not a stored name. */
	isBacklink?: boolean;
	ref?: Ref<HTMLAnchorElement>;
	className: string;
	children: ReactNode;
}) {
	const overviewProject = useOverviewTaskProject();
	const openPanel = useRecordPanelLink();
	const workspace = useWorkspace();
	const { project, id } = splitProjectReference(record.id || record.selector || "");
	const canOpen = !project || (workspace && (isBacklink || workspace.canOpenLinkedProject(project)));
	if (!canOpen) return <span className={props.className}>{props.children}</span>;
	const path = record.id
		? createRecordUrlPath(base, { id, title: record.title })
		: `/documentation/file?${new URLSearchParams({ path: id })}`;
	const owner = project ?? overviewProject;
	if (owner) return <a href={recordPageBase(owner) + path + suffix} {...props} />;
	return (
		<Link
			to={path + suffix}
			state={{ indexSearch }}
			{...props}
			onClick={(event) => {
				if (record.id && event.currentTarget.closest("[data-panel-scroll-body]")) {
					openPanel(event, base === "/decisions" ? "decision" : "doc", id);
				}
			}}
		/>
	);
}

/** The full-page href remains available for new tabs. A plain click pushes the current record and scroll position. */
export function useRecordPanelLink() {
	const location = useAddressBarLocation();
	const navigate = useNavigate();
	return (event: MouseEvent<HTMLAnchorElement>, kind: PanelRecordKind, id: string) => {
		const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (event.defaultPrevented || event.button !== 0 || modified) return;
		event.preventDefault();
		const body = event.currentTarget.closest<HTMLElement>("[data-panel-scroll-body]");
		const nav = buildOpenPanelNavigation(location, { kind, id }, body?.scrollTop);
		navigate(nav.to, { state: nav.state, replace: nav.replace });
	};
}
