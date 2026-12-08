import type { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import { type ComponentProps, type MouseEvent, useEffect, useMemo, useRef } from "react";
import MDEditor from "@uiw/react-md-editor";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTaskIdIndex } from "../contexts/TaskIdIndexContext";
import { pageLabelOf } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import { markTaskListSourceOffsets, toggleTaskListItem } from "../utils/markdown-task-list";
import { renderMermaidIn } from "../utils/mermaid";
import { createTaskIdLinkPlugin, resolveTaskReference } from "../utils/task-id-links";
import { literalHtml, markReadingHeadings } from "../utils/reading-markdown";
import TaskLink from "./TaskLink";

interface Props {
	source: string;
	theme?: "light" | "dark";
	omitLeadingTitle?: string;
	sectionHeadings?: ReadonlyMap<number, string>;
	/**
	 * Called with the new source when a task-list checkbox is clicked. Without it the checkboxes are disabled, which
	 * is right wherever the Markdown cannot be saved.
	 */
	onSourceChange?: (source: string) => void;
}

/**
 * Remark plugin that switches HTML syntax off in the Markdown parser, so tag-like text such
 * as `<repo>` is always plain text and the preview shows it as written, in prose and in code alike.
 *
 * This is also what keeps HTML in Markdown files inert. The preview library turns any HTML
 * the parser reports into real elements, and its `skipHtml` option does not switch that step
 * off, so `<script>`, `<img onerror=...>` and type strings such as `Result<List<MenuItem>>`
 * must never be reported as HTML. Autolinks (`<https://example.com>`, `<user@example.com>`)
 * are separate Markdown syntax and still link.
 * Mermaid diagrams are drawn from code blocks afterwards; `renderMermaidIn` keeps HTML out of those.
 */
function treatHtmlAsText(this: { data(): object }): void {
	// The processor's shared settings, where the Markdown parser looks up its extensions.
	const settings: { micromarkExtensions?: unknown[] } = this.data();
	settings.micromarkExtensions ??= [];
	// "htmlFlow" is block-level HTML and "htmlText" is inline HTML in micromark, the parser behind remark.
	settings.micromarkExtensions.push(literalHtml);
}

// The record title is already above the document. Keep the source intact for editing.
function omitRepeatedHeading(title: string) {
	return () => (tree: ReturnType<typeof fromMarkdown>) => {
		const first = tree.children[0];
		if (first?.type === "heading" && first.depth === 1 && markdownText(first).trim() === title.trim()) {
			// The preview's later plugins still need the heading to assign unique anchor IDs.
			first.data = { ...first.data, hProperties: { ...first.data?.hProperties, "data-record-title": "true" } };
		}
	};
}

function liveLinkUrl(url: string, key: string, projectId?: string): string {
	if (projectId) {
		const asset = /^(?:\.?\/)?(assets\/.*)$/.exec(url);
		if (asset) return `${projectPageBase(projectId)}/${asset[1]}`;
		if (key === "href" && pageLabelOf(url.split(/[?#]/, 1)[0] ?? "")) return projectPageBase(projectId) + url;
	}
	if (key !== "href" || !url.startsWith("#") || typeof window === "undefined") {
		return url;
	}

	return `${window.location.pathname}${window.location.search}${url}`;
}

function publishedLinkUrl(url: string, key: string): string {
	if (url.startsWith("/assets/")) return `.${url}`;
	if (key === "href" && /^\/(?:tasks|board|documentation|decisions|milestones|statistics)(?:[/?#]|$)/.test(url)) {
		return `#${url}`;
	}
	return url;
}

// The URL fragment holds the published route. A Markdown heading still scrolls within that route.
function openPublishedHeading(event: MouseEvent<HTMLDivElement>) {
	const href = (event.target as Element).closest("a[href]")?.getAttribute("href");
	if (!href?.startsWith("#") || href.startsWith("#/")) return;
	event.preventDefault();
	document.getElementById(href.slice(1))?.scrollIntoView();
}

/**
 * A link in Markdown. A task ID the text names (see createTaskIdLinkPlugin) becomes a TaskLink, so it opens the task
 * like every other task link and closing the task returns here; any other link stays as written.
 */
function MarkdownLink({ node: _node, ...props }: ComponentProps<"a"> & { node?: unknown; "data-task-id"?: string }) {
	const index = useTaskIdIndex();
	const taskId = props["data-task-id"];
	const task = taskId ? resolveTaskReference(index, taskId) : undefined;
	if (!task) return <a {...props} />;
	const { href: _href, ...linkProps } = props;
	return <TaskLink {...linkProps} task={task} />;
}

function MarkdownHeading({ node: _node, "data-record-title": repeatedTitle, ...props }: ComponentProps<"h1"> & {
	node?: unknown;
	"data-record-title"?: string;
}) {
	if (repeatedTitle) return <span id={props.id} className="absolute scroll-mt-28" aria-hidden="true" />;
	return <h1 {...props} />;
}

const REHYPE_PLUGINS = [markTaskListSourceOffsets];

export default function MermaidMarkdown({
	source,
	theme = "light",
	omitLeadingTitle,
	sectionHeadings,
	onSourceChange,
}: Props) {
	const ref = useRef<HTMLDivElement | null>(null);
	const { canWrite, projectId } = useBrowserAccess();
	const taskIdIndex = useTaskIdIndex();
	const remarkPlugins = useMemo(() => {
		const links = createTaskIdLinkPlugin(taskIdIndex);
		return [
			treatHtmlAsText,
			...(sectionHeadings ? [markReadingHeadings(sectionHeadings)] : []),
			...(omitLeadingTitle ? [omitRepeatedHeading(omitLeadingTitle)] : []),
			links,
		];
	}, [omitLeadingTitle, sectionHeadings, taskIdIndex]);
	// Read at click time, so the checkbox component below stays the same while the source changes.
	const latest = useRef({ source, onSourceChange });
	latest.current = { source, onSourceChange };
	const canToggle = onSourceChange !== undefined;
	const components = useMemo(() => {
		/** A task-list checkbox: clickable when the source can change, and a click checks or unchecks only its item. */
		function TaskListCheckbox({
			node: _node,
			...props
		}: ComponentProps<"input"> & { node?: unknown; "data-source-offset"?: number }) {
			const offset = props["data-source-offset"];
			if (!canToggle || offset === undefined) return <input {...props} />;
			return (
				<input
					{...props}
					disabled={false}
					onChange={(event) => {
						const { source: current, onSourceChange: save } = latest.current;
						const next = toggleTaskListItem(current, Number(offset), event.target.checked);
						if (next !== null) save?.(next);
					}}
				/>
			);
		}
		return { a: MarkdownLink, h1: MarkdownHeading, input: TaskListCheckbox };
	}, [canToggle]);

	useEffect(() => {
		if (!ref.current) return;

		// Render mermaid diagrams after the markdown has been rendered
		// Use requestAnimationFrame to ensure MDEditor has finished rendering
		const frameId = requestAnimationFrame(() => {
			if (ref.current) {
				void renderMermaidIn(ref.current, theme);
			}
		});

		return () => cancelAnimationFrame(frameId);
	}, [source, theme, omitLeadingTitle]);

	return (
		<div key={theme} ref={ref} className="wmde-markdown" onClick={canWrite ? undefined : openPublishedHeading}>
			<MDEditor.Markdown
				key={source}
				source={source}
				urlTransform={canWrite ? (url, key) => liveLinkUrl(url, key, projectId) : publishedLinkUrl}
				remarkPlugins={remarkPlugins}
				rehypePlugins={REHYPE_PLUGINS}
				components={components}
			/>
		</div>
	);
}
