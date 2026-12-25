import { PassThrough, type Readable } from "node:stream";
import * as clack from "@clack/prompts";
import { documentBodyForDisplay } from "../markdown/document-title.ts";
import type { Document, DocumentUpdateInput } from "../types/index.ts";
import { scrollableViewer } from "./tui.ts";

type DocumentText = Pick<Document, "title" | "rawContent">;

type DocumentChanges = Pick<DocumentUpdateInput, "title" | "content" | "clearContent">;
type SaveDocumentText = (changes: DocumentChanges) => Promise<DocumentText>;

/** Edit only the fields that changed, preserving other metadata and concurrent changes to untouched fields. */
async function promptDocumentChanges(current: DocumentText, input: Readable): Promise<DocumentChanges | undefined> {
	const title = await clack.text({
		input,
		message: "Document title",
		initialValue: current.title,
		validate: (value) => (value?.trim() ? undefined : "A title is required."),
	});
	if (clack.isCancel(title)) return;
	const body = await clack.multiline({
		input,
		message: "Document body",
		initialValue: current.rawContent,
		showSubmit: true,
	});
	if (clack.isCancel(body)) return;
	const changes: DocumentChanges = {};
	if (title !== current.title) changes.title = title;
	if (body !== current.rawContent) {
		if (body.trim()) changes.content = body;
		else {
			const clear = await clack.confirm({ input, message: "Erase the entire document body?", initialValue: false });
			if (clear !== true) return;
			changes.clearContent = true;
		}
	}
	return Object.keys(changes).length ? changes : undefined;
}

// The viewer and Clack both decode keypresses. Sharing stdin would handle each key twice.
async function editMarkdownDocument(current: DocumentText): Promise<DocumentChanges | undefined> {
	const wasRaw = process.stdin.isRaw;
	const input = process.stdin.pipe(new PassThrough());
	try {
		process.stdin.setRawMode(true);
		return await promptDocumentChanges(current, input);
	} finally {
		process.stdin.unpipe(input);
		input.destroy();
		process.stdin.setRawMode(wasRaw);
	}
}

export async function viewMarkdownDocument(document: DocumentText, saveChanges: SaveDocumentText): Promise<void> {
	let current = document;
	while ((await scrollableViewer(`${current.title}\n\n${documentBodyForDisplay(current)}`, true)) === "edit") {
		const changes = await editMarkdownDocument(current);
		if (changes) current = await saveChanges(changes);
	}
}
