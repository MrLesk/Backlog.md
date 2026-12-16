import { markdownview } from "neo-neo-bblessed";
import { directoryHasGroma, readGromaElements } from "../../core/groma-references.ts";
import { isUrlReference } from "../../core/task-references.ts";
import type { FileSystem } from "../../file-system/operations.ts";
import type { Task } from "../../types/index.ts";
import { addScrollKeys, type MarkdownViewInterface, type ScreenInterface } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";

function localReferences(task: Task): string[] {
	return (task.references ?? []).filter((reference) => !isUrlReference(reference));
}

export function canReadTaskArchitecture(files: FileSystem, task: Task): boolean {
	return Boolean(task.modifiedFiles?.length || localReferences(task).length) && directoryHasGroma(files.rootDir);
}

async function architectureMarkdown(files: FileSystem, task: Task): Promise<string> {
	const references = localReferences(task);
	const elements = await readGromaElements(files, references, [...references, ...(task.modifiedFiles ?? [])]);
	if (!elements.length) return "No saved architecture matches this task.";

	// Put explicit links before the elements found through files.
	const ids = new Set(references);
	elements.sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)) || a.title.localeCompare(b.title));
	return elements
		.map((element) => {
			const heading = [element.kind, element.status, `\`${element.id}\``].filter(Boolean).join(" · ");
			const paths = element.files.map((path) => `\`${path}\``).join(", ");
			const overview = element.body.split(/^## Relationships\s*$/m, 1)[0]?.trim();
			return [`## ${element.title}`, heading, paths, element.description, overview].filter(Boolean).join("\n\n");
		})
		.join("\n\n");
}

export function openTaskArchitecture(screen: ScreenInterface, files: FileSystem, task: Task): Promise<void> {
	return new Promise((resolve) => {
		const previous = screen.focused;
		let closed = false;
		const { popup, close } = createPopupChrome({
			screen,
			title: `${task.id} · Architecture`,
			helpText: " [↑↓/PgUp/PgDn]Scroll",
			width: "78%",
			height: "76%",
			onDismiss: finish,
		});
		const reader = markdownview({
			parent: popup,
			top: 0,
			left: 1,
			right: 1,
			bottom: 1,
			markdown: "Reading architecture…",
			style: { bg: "default", fg: "default" },
		}) as MarkdownViewInterface;
		addScrollKeys(reader, screen);

		function finish() {
			if (closed) return;
			closed = true;
			close();
			previous?.focus();
			screen.render();
			resolve();
		}
		reader.key(["escape", "q", "C-c"], finish);
		reader.focus();
		screen.render();

		void architectureMarkdown(files, task)
			.catch(() => "Could not read the saved architecture.")
			.then((markdown) => {
				if (closed) return;
				reader.setMarkdown(markdown);
				screen.render();
			});
	});
}
