import { join } from "node:path";
import blessed, { box, list, markdownview } from "neo-neo-bblessed";
import { resolveDocumentCapabilities } from "../../core/record-lifecycle.ts";
import { documentBodyForDisplay } from "../../markdown/document-title.ts";
import type { Document } from "../../types/index.ts";
import { copyToClipboard } from "../../utils/clipboard.ts";
import { documentNotFoundMessage } from "../../utils/document-id.ts";
import { ActionBar, createInlineActionStrip, type InlineActionPill } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openMultiSelectFilterPopup, textChoices } from "../components/filter-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { formatDeletionNotice } from "../task-lifecycle.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import { addScrollKeys, type BoxInterface, type ListInterface, type MarkdownViewInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

function docSelector(doc: Document): string {
	return doc.kind === "file" ? doc.path : doc.id;
}

function docMatchesSearch(doc: Document, needle: string): boolean {
	const text = [docSelector(doc), doc.title, doc.path ?? "", ...(doc.labels ?? []), doc.rawContent ?? ""].join(" ");
	return text.toLowerCase().includes(needle);
}

function formatDocMarkdown(doc: Document): string {
	const idTag = doc.kind === "file" ? `File: \`${doc.path}\`` : `**${doc.id}**`;
	const meta = [
		idTag,
		...(doc.path && doc.kind !== "file" ? [`Path: \`${doc.path}\``] : []),
		...(doc.labels?.length ? [`Labels: ${doc.labels.join(", ")}`] : []),
		...(doc.archived ? ["State: Archived"] : []),
	];
	const body = documentBodyForDisplay(doc).trimEnd() || "*Empty document.*";
	return `# ${doc.title}\n\n${meta.join(" · ")}\n\n---\n\n${body}`;
}

export async function mountDocsTab(
	ctx: ShellTabContext,
	options: { initialDocId?: string } = {},
): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;
	let showArchived = false;
	let searchQuery = "";
	let labelFilter: string[] = [];
	let preferredSelector = options.initialDocId;

	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "40%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Docs ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: "40%",
		width: "60%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Document Reader ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const filterStrip = createInlineActionStrip({
		parent: leftPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const docList = list({
		parent: leftPane,
		top: 1,
		left: 1,
		width: "100%-4",
		height: "100%-3",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const actionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const reader = markdownview({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		markdown: "",
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", fg: "default", scrollbar: { bg: theme.borderMuted } },
	}) as MarkdownViewInterface;
	addScrollKeys(reader, ctx.screen);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${h}`;
			rightPane.height = `100%-${h}`;
		},
	});
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[V]", theme.accentText)}Active/Arch | ${tuiFg("[/]", theme.accentText)}Search | ${tuiFg("[L]", theme.accentText)}Labels | ${tuiFg("[N]", theme.accentText)}New Doc | ${tuiFg("[E]", theme.accentText)}Edit | ${tuiFg("[A/R/X]", theme.accentText)}Lifecycle | ${tuiFg("[Y]", theme.accentText)}Yank | ${formatShellKeyHints(theme)}`,
	);

	let visibleDocs: Document[] = [];
	let allAvailableLabels: string[] = [];

	const currentDoc = (): Document | undefined => visibleDocs[docList.selected ?? 0];

	const syncReader = () => {
		filterStrip.update([
			{
				id: "active",
				label: "Active",
				active: !showArchived,
				onPress: () => {
					showArchived = false;
					void reload();
				},
			},
			{
				id: "archived",
				label: "Archived",
				active: showArchived,
				onPress: () => {
					showArchived = true;
					void reload();
				},
			},
			{
				id: "search",
				shortcut: "/",
				label: searchQuery || "Search",
				tone: searchQuery ? "waiting" : "accent",
				onPress: () => void handleSearch(),
			},
			{
				id: "labels",
				shortcut: "L",
				label: labelFilter.length > 0 ? `Labels (${labelFilter.length})` : "Labels",
				tone: labelFilter.length > 0 ? "waiting" : "accent",
				onPress: () => void handleLabels(),
			},
		]);

		const selected = currentDoc();
		if (!selected) {
			actionStrip.update([{ id: "new", shortcut: "N", label: "New Doc", onPress: () => void handleCreate() }]);
			reader.setMarkdown(
				"*No documents match the current filter. Press **[N]** or click **[N]New Doc** to create one.*",
			);
			ctx.screen.render();
			return;
		}

		const caps = resolveDocumentCapabilities(selected);
		const pills: InlineActionPill[] = [{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreate() }];
		if (caps.canEdit)
			pills.push({ id: "edit", shortcut: "E", label: "Edit", active: true, onPress: () => void handleEdit() });
		if (caps.canAdopt)
			pills.push({ id: "adopt", shortcut: "P", label: "Adopt", tone: "success", onPress: () => void handleAdopt() });
		if (caps.canArchive) {
			pills.push({
				id: "archive",
				shortcut: "A",
				label: "Archive",
				tone: "waiting",
				onPress: () => void handleArchive(),
			});
		}
		if (caps.canRestore) {
			pills.push({
				id: "restore",
				shortcut: "R",
				label: "Restore",
				tone: "success",
				onPress: () => void handleRestore(),
			});
		}
		if (caps.canDelete) {
			pills.push({ id: "delete", shortcut: "X", label: "Delete", tone: "danger", onPress: () => void handleDelete() });
		}
		pills.push({ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() });
		actionStrip.update(pills);

		reader.setMarkdown(formatDocMarkdown(selected));
		reader.setScrollPerc?.(0);
		ctx.screen.render();
	};

	let generation = 0;
	const reload = async () => {
		const version = ++generation;
		const rawDocs = showArchived ? await ctx.core.listArchivedDocuments() : await ctx.core.listDocuments();
		if (version !== generation) return;
		const labelSet = new Set<string>();
		for (const d of rawDocs) {
			for (const l of d.labels ?? []) labelSet.add(l);
		}
		allAvailableLabels = [...labelSet].sort((a, b) => a.localeCompare(b));

		const needle = searchQuery.trim().toLowerCase();
		visibleDocs = rawDocs.filter((doc) => {
			if (needle && !docMatchesSearch(doc, needle)) return false;
			if (labelFilter.length > 0) {
				const docLabels = new Set((doc.labels ?? []).map((l) => l.toLowerCase()));
				if (!labelFilter.every((wanted) => docLabels.has(wanted.toLowerCase()))) return false;
			}
			return true;
		});

		leftPane.setLabel?.(` ${showArchived ? "Archived Docs" : "Docs"} (${visibleDocs.length}) `);
		if (visibleDocs.length === 0) {
			docList.setItems([` ${tuiFg("No matching documents.", theme.muted)}`]);
		} else {
			docList.setItems(
				visibleDocs.map((d) => {
					const sel = blessed.helpers.escape(docSelector(d));
					const title = blessed.helpers.escape(d.title);
					const labels = d.labels?.length
						? ` ${tuiFg(`[${blessed.helpers.escape(d.labels.join(", "))}]`, theme.waiting)}`
						: "";
					return ` ${tuiFg(sel, theme.accentText)} · {bold}${title}{/bold}${labels}`;
				}),
			);
			const idx = preferredSelector
				? visibleDocs.findIndex((d) => docSelector(d).toLowerCase() === preferredSelector?.toLowerCase())
				: 0;
			preferredSelector = undefined;
			docList.select(Math.max(0, idx));
		}
		syncReader();
	};

	const runModal = async (fn: () => Promise<void>) => {
		if (modalOpen) return;
		modalOpen = true;
		try {
			await fn();
		} catch (error) {
			actionBar.showNotice(` ${tuiFg(error instanceof Error ? error.message : String(error), theme.danger)}`);
		} finally {
			modalOpen = false;
			docList.focus();
			ctx.screen.render();
		}
	};

	const handleSearch = () =>
		runModal(async () => {
			const next = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Search Documents",
				label: "Filter by ID, path, title, label, or body (blank to clear):",
				initialValue: searchQuery,
				allowEmpty: true,
				confirmLabel: "Apply",
			});
			if (next === null) return;
			searchQuery = next;
			await reload();
		});

	const handleLabels = () =>
		runModal(async () => {
			if (allAvailableLabels.length === 0) {
				actionBar.showNotice(` ${tuiFg("No labels found on documents.", theme.muted)}`);
				return;
			}
			const chosen = await openMultiSelectFilterPopup({
				screen: ctx.screen,
				title: "Filter Docs by Label",
				choices: textChoices(allAvailableLabels),
				selectedValues: labelFilter,
			});
			if (chosen === null) return;
			labelFilter = chosen;
			await reload();
		});

	const handleCreate = () =>
		runModal(async () => {
			const title = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Create Document",
				label: "Document title:",
				placeholder: "Architecture Guide",
				confirmLabel: "Create",
			});
			if (!title) return;
			const created = await ctx.core.createDocumentFromInput({
				title,
				content: `# ${title}\n\n`,
			});
			showArchived = false;
			preferredSelector = created.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Created ${created.id}. Press [E] to edit in your editor.`, theme.success)}`);
		});

	const handleEdit = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (!selected || selected.recordSource || selected.archived) return;
			const filePath =
				selected.kind === "file"
					? join(ctx.core.filesystem.docsDir, selected.path)
					: ctx.core.filesystem.contentRecordFilePath("document", selected);
			const ok = await ctx.core.openEditor(filePath, ctx.screen);
			preferredSelector = docSelector(selected);
			await reload();
			actionBar.showNotice(
				ok
					? ` ${tuiFg(`Saved ${docSelector(selected)}.`, theme.success)}`
					: ` ${tuiFg("Editor exited with an error.", theme.danger)}`,
			);
		});

	const handleAdopt = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (selected?.kind !== "file" || selected.recordSource) return;
			const adopted = await ctx.core.adoptDocument(selected.path);
			preferredSelector = adopted.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Adopted ${selected.path} as ${adopted.id}.`, theme.success)}`);
		});

	const handleArchive = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (!selected || selected.recordSource || selected.kind === "file" || selected.archived) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Archive Document",
				message: `Archive "${selected.id} - ${selected.title}"?`,
			});
			if (!ok) return;
			await ctx.core.archiveContentRecord("document", selected.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Archived ${selected.id}.`, theme.success)}`);
		});

	const handleRestore = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (!selected || selected.recordSource || selected.kind === "file" || !selected.archived) return;
			await ctx.core.restoreContentRecord("document", selected.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Restored ${selected.id}.`, theme.success)}`);
		});

	const handleDelete = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (!selected || selected.recordSource || selected.kind === "file" || !selected.archived) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Delete Archived Document",
				message: `Permanently delete "${selected.id}"?`,
			});
			if (!ok) return;
			const deletion = await ctx.core.deleteContentRecord("document", selected.id);
			ctx.onDataChanged?.();
			await reload();
			if (!deletion) {
				actionBar.showNotice(` ${tuiFg(documentNotFoundMessage(selected.id), theme.danger)}`);
				return;
			}
			actionBar.showNotice(` ${tuiFg(formatDeletionNotice(deletion.id, deletion), theme.success)}`);
		});

	const handleYank = async () => {
		const selected = currentDoc();
		if (!selected) return;
		const id = docSelector(selected);
		const copied = await copyToClipboard(id, ctx.screen);
		actionBar.showNotice(
			copied
				? ` ${tuiFg(`Copied ${id} to clipboard`, theme.success)}`
				: ` ${tuiFg("Failed to copy to clipboard", theme.danger)}`,
		);
	};

	docList.on("select item", syncReader);
	docList.key(["right", "l", "enter"], () => reader.focus());
	reader.key(["left", "h", "escape"], () => docList.focus());

	keys.bind(["v", "V"], () => {
		if (modalOpen) return;
		showArchived = !showArchived;
		void reload();
	});
	keys.bind(["/"], () => void handleSearch());
	keys.bind(["l", "L"], () => void handleLabels());
	keys.bind(["n", "N"], () => void handleCreate());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["p", "P"], () => void handleAdopt());
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => void handleDelete());
	keys.bind(["y", "Y"], () => void handleYank());

	const store = await ctx.core.getContentStore();
	const unsubscribe = store.subscribe(
		(event) => {
			if (event.type === "decisions") return;
			const selected = currentDoc();
			if (selected) preferredSelector ??= docSelector(selected);
			void reload().catch((error) => actionBar.showNotice(error instanceof Error ? error.message : String(error)));
		},
		{ emitCurrent: false },
	);
	await reload();
	docList.focus();

	return {
		isModalActive: () => modalOpen,
		focus: () => docList.focus(),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			unsubscribe();
			generation++;
			keys.unbindAll();
			actionBar.destroy();
			filterStrip.destroy();
			actionStrip.destroy();
			reader.destroy();
			docList.destroy();
			leftPane.destroy();
			rightPane.destroy();
		},
	};
}
