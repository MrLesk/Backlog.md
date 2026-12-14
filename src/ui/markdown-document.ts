import * as clack from "@clack/prompts";
import { documentBodyForDisplay } from "../markdown/document-title.ts";
import type { Document } from "../types/index.ts";
import { scrollableViewer } from "./tui.ts";

type DocumentText = Pick<Document, "title" | "rawContent">;

type SaveDocumentText = (changes: { title?: string; content?: string }) => Promise<DocumentText>;

/** Edit only the fields that changed, preserving other metadata and concurrent changes to untouched fields. */
async function editMarkdownDocument(current: DocumentText, saveChanges: SaveDocumentText): Promise<DocumentText> {
	const title = await clack.text({
		message: "Document title",
		initialValue: current.title,
		validate: (value) => (value?.trim() ? undefined : "A title is required."),
	});
	if (clack.isCancel(title)) return current;
	const body = await clack.multiline({
		message: "Document body",
		initialValue: current.rawContent,
		showSubmit: true,
	});
	if (clack.isCancel(body)) return current;
	const changes = {
		...(title !== current.title && { title }),
		...(body !== current.rawContent && { content: body }),
	};
	return changes.title !== undefined || changes.content !== undefined ? saveChanges(changes) : current;
}

export async function viewMarkdownDocument(document: DocumentText, saveChanges: SaveDocumentText): Promise<void> {
	let current = document;
	while ((await scrollableViewer(`${current.title}\n\n${documentBodyForDisplay(current)}`, true)) === "edit") {
		current = await editMarkdownDocument(current, saveChanges);
	}
}
