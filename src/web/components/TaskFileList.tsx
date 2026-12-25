import type { ComponentType, FormEvent } from "react";
import { Link, type LinkProps } from "react-router-dom";
import type { TaskReference } from "../../core/task-references.ts";
import type { LinkedDocumentSummary } from "../../types";
import { documentReferenceKey, parseRecordReference } from "../../utils/record-reference";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useOverviewTaskProject, useWorkspace } from "../contexts/WorkspaceContext";
import { architectureLink, flowLink } from "../lib/groma-links.ts";
import { taskFileLinkTarget } from "../lib/task-links.ts";
import { EditorFailureNotice, EditorIcon, useOpenInEditor } from "./OpenInEditor";
import { RecordLink } from "./RecordProjects";
import { TaskSection } from "./TaskPageLayout";
import { TaskEntryForm } from "./TaskSections";
import { ArchitectureIcon } from "./ui/icons";

interface TaskFileListProps {
	/** The panel's caption: "References", "Modified files" or "Documentation". */
	title: string;
	/** The entries in the order the task lists them, each with what it names. */
	items: TaskReference[];
	documents?: LinkedDocumentSummary[];
	/** What the panel says while the list is empty. */
	emptyText: string;
	/** The singular name of an entry, for the remove buttons: "reference", "modified file". */
	entryName: string;
	/** Removes the entry at an index; absent while the task cannot be changed. */
	onRemove?: (index: number) => void;
	/** Adds an entry; absent while entries cannot be added. */
	onAdd?: (value: string) => void;
	addPlaceholder?: string;
	/** A finished task can list hundreds of files, so its list scrolls inside the panel. */
	scrolls?: boolean;
	/**
	 * Present while the task is being read on a live server. Each path is then a link that shows the file in the
	 * viewer in place of the task text, the row of `viewedFile` (the file the viewer shows) is marked, and each path
	 * has an Open in editor button. Each architecture element and flow links to the map. Without it, paths, elements
	 * and flows are plain text: while editing or creating a task and in a static export, which has no server to read
	 * files from.
	 */
	fileViewer?: { viewedFile: string | null };
}

function linkedRecord(item: string, documents: LinkedDocumentSummary[] = []) {
	const parsed = parseRecordReference(item);
	if (!parsed) return;
	const { reference, kind, fragment: suffix } = parsed;
	if (kind === "decision") {
		return { base: "/decisions" as const, record: { id: reference, title: "" }, suffix };
	}
	const key = documentReferenceKey(reference);
	const record = documents.find((doc) => documentReferenceKey(doc.id) === key);
	return { base: "/documentation" as const, record: record ?? { id: reference, title: "" }, suffix };
}

/**
 * Each entry is displayed by its kind. A record, a URL and, on a live read, a file or an architecture element or flow
 * are links; text never is. Only files can open in an editor.
 */
export default function TaskFileList({
	title,
	items,
	documents,
	emptyText,
	entryName,
	onRemove,
	onAdd,
	addPlaceholder,
	scrolls = false,
	fileViewer,
}: TaskFileListProps) {
	const { apiClient, sections } = useBrowserAccess();
	const { t } = useI18n();
	const editor = useOpenInEditor();

	const addEntry = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const input = event.currentTarget.elements.namedItem("entry") as HTMLInputElement;
		const value = input.value.trim();
		// Only a new entry is a change.
		if (value && !items.some((item) => item.value === value)) {
			onAdd?.(value);
			input.value = "";
		}
	};

	return (
		<TaskSection title={title} detail={items.length > 0 && <span className="section-caption">{items.length}</span>}>
			{items.length > 0 ? (
				<ul role="list" className={`-mx-1.5 flex flex-col gap-px ${scrolls ? "max-h-64 overflow-y-auto overscroll-contain" : ""}`}>
					{items.map((entry, index) => {
						const item = entry.value;
						const record = entry.kind === "record" ? linkedRecord(item, documents) : undefined;
						const file = fileViewer !== undefined && entry.kind === "path";
						const onMap = fileViewer !== undefined && (entry.kind === "element" || entry.kind === "flow");
						const isViewed = file && fileViewer.viewedFile === item;
						return (
							<li
								key={`${index}-${item}`}
								className={`group flex min-h-[30px] items-center gap-0.5 rounded-[7px] pr-0.5 pl-1.5 ${isViewed ? "bg-surface-2 ring-1 ring-line ring-inset" : "hover:bg-hover"}`}
							>
								{record && (record.base === "/documentation" ? sections.docs : sections.decisions) ? (
									<RecordLink
										{...record}
										className="flex min-w-0 flex-1 items-baseline gap-1.5 rounded px-1 py-[5px] text-[12px] text-ink-2 hover:text-ink hover:underline focus-ring"
									>
										<span className="font-mono text-[11.5px] wrap-anywhere">{item}</span>
										{record.record.title && <span className="truncate">{record.record.title}</span>}
									</RecordLink>
								) : file || onMap ? (
									<ReferenceLink entry={entry} isViewed={isViewed} />
								) : (
									<EntryText entry={entry} />
								)}
								{file && (
									<button
										type="button"
										onClick={() => void editor.open(() => apiClient.openProjectFileInEditor(item))}
										disabled={editor.pending}
										aria-label={t("taskDetails.openItemInEditor", { item })}
										title={t("taskDetails.openInEditor")}
										className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 transition-colors duration-200 hover:bg-surface-2 hover:text-ink focus-ring disabled:opacity-50"
									>
										<EditorIcon />
									</button>
								)}
								{onRemove && (
									<button
										type="button"
										onClick={() => onRemove(index)}
										aria-label={t("taskDetails.removeEntryItem", { entry: entryName, item })}
										title={t("taskDetails.removeEntry", { entry: entryName })}
										className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:bg-surface-2 hover:text-blocked focus-visible:opacity-100 focus-ring"
									>
										<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
											<path d="m4.5 4.5 7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
										</svg>
									</button>
								)}
							</li>
						);
					})}
				</ul>
			) : emptyText ? (
				<p className="text-xs text-ink-3">{emptyText}</p>
			) : null}
			{editor.failure && <EditorFailureNotice failure={editor.failure} onDismiss={editor.dismiss} />}
			{onAdd && <TaskEntryForm name="entry" entry={entryName} placeholder={addPlaceholder} onSubmit={addEntry} />}
		</TaskSection>
	);
}

/** A file opens in the viewer; an architecture element or flow opens on the map. */
function ReferenceLink({ entry, isViewed }: { entry: TaskReference; isViewed: boolean }) {
	const location = useAddressBarLocation();
	const project = useOverviewTaskProject();
	const scopeId = useWorkspace()?.scopeId;
	const { t } = useI18n();
	let target: Pick<LinkProps, "to" | "state" | "reloadDocument">;
	if (entry.kind === "element") target = { to: architectureLink(entry.element, project, scopeId) };
	else if (entry.kind === "flow") target = flowLink(entry.value, project, scopeId);
	else target = taskFileLinkTarget(entry.value, location);
	const Icon = ENTRY_ICONS[entry.kind] ?? FileIcon;
	return (
		<Link
			{...target}
			title={entry.kind === "path" ? undefined : t("nav.architectureMap")}
			aria-current={isViewed ? "true" : undefined}
			className={`flex min-w-0 flex-1 items-center gap-[7px] rounded-[4px] py-[5px] font-mono text-[11.5px] leading-[1.35] wrap-anywhere transition-colors duration-200 hover:text-ink focus-ring ${isViewed ? "text-ink" : "text-ink-2"}`}
		>
			<span className="flex shrink-0 text-ink-3">
				<Icon />
			</span>
			<span className="min-w-0">{entry.value}</span>
		</Link>
	);
}

const ENTRY_ICONS: Partial<Record<TaskReference["kind"], ComponentType>> = {
	url: LinkIcon,
	path: FileIcon,
	element: ArchitectureIcon,
	flow: ArchitectureIcon,
};

/** An entry that does not open in place: a URL, which opens in a new tab, or a value shown as text. */
function EntryText({ entry }: { entry: TaskReference }) {
	const Icon = ENTRY_ICONS[entry.kind];
	return (
		<span className="flex min-w-0 flex-1 items-center gap-[7px] py-[5px] font-mono text-[11.5px] leading-[1.35] text-ink-2 wrap-anywhere">
			{Icon && (
				<span className="flex shrink-0 text-ink-3">
					<Icon />
				</span>
			)}
			{entry.kind === "url" ? (
				<a href={entry.value} target="_blank" rel="noopener noreferrer" className="min-w-0 rounded-[4px] text-accent-text hover:underline focus-ring">
					{entry.value}
				</a>
			) : (
				<span className="min-w-0">{entry.value}</span>
			)}
		</span>
	);
}

export function FileIcon() {
	return (
		<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
			<path d="M4 2.5h5l3 3v8H4z M9 2.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
		</svg>
	);
}

function LinkIcon() {
	return (
		<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
			<path
				d="M6.8 9.2a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-.6.6M9.2 6.8a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l.6-.6"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}
