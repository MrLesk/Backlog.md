import { projectColor } from "../lib/workspace-overview";

/**
 * The color mark before a project's name: in the sidebar, on the Overview and in page headers. `id` is the project's key
 * in the workspace file; a project served without a workspace file has none and takes the first project color.
 */
export function ProjectMark({ id }: { id?: string }) {
	return (
		<span
			aria-hidden="true"
			className="mx-[3.5px] inline-block size-[9px] shrink-0 rounded-[3px]"
			style={{ backgroundColor: projectColor(id) }}
		/>
	);
}

/** A project's mark and name in a short line, on a record that stands between those of other projects. */
export function ProjectName({ project, className = "" }: { project: { id: string; name: string }; className?: string }) {
	return (
		<span
			title={project.name}
			className={`inline-flex max-w-40 items-center gap-1 text-[11.5px] font-medium leading-4 text-ink-2 ${className}`}
		>
			<ProjectMark id={project.id} />
			<span className="truncate">{project.name}</span>
		</span>
	);
}

/**
 * A project's task prefix, as configured, in a small frame and in capitals, as its Overview card and the header of its
 * list pages show it.
 */
export function TaskPrefix({ prefix }: { prefix: string }) {
	return (
		<span className="rounded-[5px] border border-line px-[5px] py-[3px] font-mono text-[11px] font-medium leading-none text-ink-2">
			{prefix.toUpperCase()}
		</span>
	);
}
