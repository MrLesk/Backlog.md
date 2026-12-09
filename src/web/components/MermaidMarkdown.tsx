import type { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import { type ComponentProps, type MouseEvent, useEffect, useMemo, useRef } from "react";
import { Link, useHref, useNavigate } from "react-router-dom";
import MarkdownPreview from "@uiw/react-markdown-preview";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useRecordLinkIndices, useTaskIdIndex } from "../contexts/TaskIdIndexContext";
import { pageLabelOf } from "../lib/app-pages";
import {
	buildOpenPanelNavigation,
	type PanelRecordKind,
	readActivePanelRecord,
} from "../lib/record-panel";
import { taskRouteOf } from "../lib/task-links";
import { projectPageBase } from "../lib/workspace";
import { renderMermaidIn } from "../utils/mermaid";
import { createTaskIdLinkPlugin, resolveTaskReference } from "../utils/task-id-links";
import { literalHtml, markReadingHeadings } from "../utils/reading-markdown";
import TaskLink from "./TaskLink";

interface Props {
	source: string;
	theme?: "light" | "dark";
	omitLeadingTitle?: string;
	sectionHeadings?: ReadonlyMap<number, string>;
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

function liveLinkUrl(url: string, key: string, projectId?: string, workspaceRecords = false): string {
	const base = projectId ? projectPageBase(projectId) : workspaceRecords ? "/workspace" : "";
	const asset = /^(?:\.?\/)?(assets\/.*)$/.exec(url);
	if (asset) return `${base}/${asset[1]}`;
	if (base && key === "href" && pageLabelOf(url.split(/[?#]/, 1)[0] ?? "")) return base + url;
	if (key !== "href" || !url.startsWith("#") || typeof window === "undefined") {
		return url;
	}

	return `${window.location.pathname}${window.location.search}${url}`;
}

function publishedLinkUrl(url: string, key: string): string {
	const asset = /^(?:\.?\/)?(assets\/.*)$/.exec(url);
	if (asset) return `./${asset[1]}`;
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

function isPlainLeftClick(event: MouseEvent): boolean {
	return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function enclosingPanelScrollTop(target: EventTarget | null): number {
	const element = target instanceof Element ? target : null;
	const scrollBody = element?.closest<HTMLElement>("[data-panel-scroll-body]");
	return scrollBody?.scrollTop ?? 0;
}

/**
 * A link in Markdown. Recognized task, document, and decision IDs open in the right slide-over panel
 * with a Back navigation stack on plain click, while keeping real hrefs so Cmd/Ctrl+Click opens a new tab.
 */
function MarkdownLink({
	node: _node,
	"data-task-id": taskId,
	"data-record-path": recordPath,
	"data-record-kind": recordKind,
	"data-record-id": recordId,
	...props
}: ComponentProps<"a"> & {
	node?: unknown;
	"data-task-id"?: string;
	"data-record-path"?: string;
	"data-record-kind"?: PanelRecordKind;
	"data-record-id"?: string;
}) {
	const index = useTaskIdIndex();
	const { projectId, workspaceRecords } = useBrowserAccess();
	const addressBarLocation = useAddressBarLocation();
	const navigate = useNavigate();
	const routerRoot = useHref("/");
	const task = taskId ? resolveTaskReference(index, taskId) : undefined;
	if (task) {
		const { href: _href, onClick, ...linkProps } = props;
		return (
			<TaskLink
				{...linkProps}
				task={task}
				onClick={(event) => {
					onClick?.(event);
					if (event.defaultPrevented || !isPlainLeftClick(event)) return;
					const hasPanel = Boolean(readActivePanelRecord(addressBarLocation));
					const onTaskPage = taskRouteOf(addressBarLocation)?.presentation === "page";
					if (hasPanel || onTaskPage) {
						event.preventDefault();
						const scrollTop = enclosingPanelScrollTop(event.currentTarget);
						const nav = buildOpenPanelNavigation(addressBarLocation, { kind: "task", id: task.id }, scrollTop);
						navigate(nav.to, { state: nav.state, replace: nav.replace });
					}
				}}
			/>
		);
	}
	if (recordPath) {
		if (routerRoot === "/" && (projectId || workspaceRecords)) {
			return <a {...props} />;
		}
		const { href: _href, onClick, ...linkProps } = props;
		return (
			<Link
				to={recordPath}
				{...linkProps}
				onClick={(event) => {
					onClick?.(event);
					if (event.defaultPrevented || !isPlainLeftClick(event)) return;
					if (recordKind && recordId) {
						event.preventDefault();
						const scrollTop = enclosingPanelScrollTop(event.currentTarget);
						const nav = buildOpenPanelNavigation(addressBarLocation, { kind: recordKind, id: recordId }, scrollTop);
						navigate(nav.to, { state: nav.state, replace: nav.replace });
					}
				}}
			/>
		);
	}
	return <a {...props} />;
}

function MarkdownHeading({ node: _node, "data-record-title": repeatedTitle, ...props }: ComponentProps<"h1"> & {
	node?: unknown;
	"data-record-title"?: string;
}) {
	if (repeatedTitle) return <span id={props.id} className="absolute scroll-mt-28" aria-hidden="true" />;
	return <h1 {...props} />;
}

const MARKDOWN_COMPONENTS = { a: MarkdownLink, h1: MarkdownHeading };

export default function MermaidMarkdown({ source, theme = "light", omitLeadingTitle, sectionHeadings }: Props) {
	const ref = useRef<HTMLDivElement | null>(null);
	const { canWrite, projectId, workspaceRecords } = useBrowserAccess();
	const recordLinkIndices = useRecordLinkIndices();
	const remarkPlugins = useMemo(() => {
		const links = createTaskIdLinkPlugin(recordLinkIndices);
		return [
			treatHtmlAsText,
			...(sectionHeadings ? [markReadingHeadings(sectionHeadings)] : []),
			...(omitLeadingTitle ? [omitRepeatedHeading(omitLeadingTitle)] : []),
			links,
		];
	}, [omitLeadingTitle, recordLinkIndices, sectionHeadings]);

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
			<MarkdownPreview
				key={source}
				source={source}
				urlTransform={canWrite ? (url, key) => liveLinkUrl(url, key, projectId, workspaceRecords) : publishedLinkUrl}
				remarkPlugins={remarkPlugins}
				components={MARKDOWN_COMPONENTS}
			/>
		</div>
	);
}
