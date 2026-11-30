import * as clack from "@clack/prompts";
import type { Document } from "../types/index.ts";
import { scrollableViewer } from "./tui.ts";

type DocumentText = Pick<Document, "title" | "rawContent">;

/** Read and edit a Markdown file's title and body. Its owner saves only the fields the reader changed. */
export async function viewMarkdownDocument(
	document: DocumentText,
	saveChanges: (changes: { title?: string; content?: string }) => Promise<DocumentText>,
): Promise<void> {
	let current = document;
	while ((await scrollableViewer(`${current.title}\n\n${current.rawContent}`, true)) === "edit") {
		const title = await clack.text({
			message: "Document title",
			initialValue: current.title,
			validate: (value) => (value?.trim() ? undefined : "A title is required."),
		});
		if (clack.isCancel(title)) continue;
		const body = await clack.multiline({
			message: "Document body",
			initialValue: current.rawContent,
			showSubmit: true,
		});
		if (clack.isCancel(body)) continue;
		const changes = {
			...(title !== current.title && { title }),
			...(body !== current.rawContent && { content: body }),
		};
		if (changes.title !== undefined || changes.content !== undefined) current = await saveChanges(changes);
	}
}
