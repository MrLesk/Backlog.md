import { confirm, isCancel, log, multiline, select, text } from "@clack/prompts";
import { Core } from "../core/backlog.ts";
import { selectWorkspaceProject } from "../core/workspace.ts";
import { openWorkspaceRecords, promoteWorkspaceDecision } from "../core/workspace-records.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { formatDecisionPlainText } from "../formatters/decision-plain-text.ts";
import { DECISION_SECTION_KEYS, decisionSectionTitle } from "../markdown/structured-sections.ts";
import type { Decision } from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import { editMarkdownDocument } from "./markdown-document.ts";

/** Offer Back even for an empty list. A row is always the user's explicit choice. */
async function pick<T>(message: string, rows: T[], label: (row: T) => string): Promise<T | undefined> {
	const options = rows.map((row, index) => ({ value: index, label: label(row) }));
	options.push({ value: -1, label: "Back" });
	const index = await select({ message, options });
	return isCancel(index) ? undefined : rows[index];
}

function askTitle(initialValue?: string) {
	return text({ message: "Title", initialValue, validate: (value) => (value?.trim() ? undefined : "Enter a title.") });
}

function askMarkdown(message: string, initialValue?: string) {
	return multiline({ message, initialValue, showSubmit: true });
}

async function createRecord(core: Core, kind: "document" | "decision") {
	const title = await askTitle();
	if (isCancel(title)) return;
	const content = await askMarkdown(kind === "document" ? "Body" : "Decision");
	if (isCancel(content)) return;
	const record =
		kind === "document"
			? await core.createDocumentFromInput({ title, content })
			: await core.createDecisionFromInput({ title, decision: content });
	log.success(`Created workspace ${record.id} — ${record.title}`);
}

async function browseDocument(core: Core) {
	const document = await pick(
		"Workspace documents",
		await core.listDocuments(),
		(doc) => `${documentSelector(doc)} — ${doc.title}`,
	);
	if (!document) return;
	const id = documentSelector(document);
	const record = await core.getDocument(id);
	if (!record) throw new Error(`Document ${id} no longer exists.`);
	log.message(`Workspace / ${id} — ${record.title}\n\n${record.rawContent}`);
	if (record.archived) return;
	const edit = await select({
		message: `Workspace / ${id}`,
		options: [
			{ value: "back", label: "Back" },
			{ value: "edit", label: "Edit document" },
		],
	});
	if (edit === "edit")
		await editMarkdownDocument(record, (changes) => core.updateDocumentFromInput({ id, ...changes }));
}

function decisionLabel(record: Decision) {
	return `${record.id} — ${record.title} (${record.status})`;
}

async function browseDecision(core: Core) {
	const selected = await pick("Workspace decisions", await core.listDecisions(), decisionLabel);
	if (!selected) return;
	const record = await core.getDecisionForView(selected.id);
	if (!record) throw new Error(`Decision ${selected.id} no longer exists.`);
	log.message(formatDecisionPlainText(record));
	if (record.archived) return;
	const action = await select({
		message: `Workspace / ${decisionLabel(record)}`,
		options: [
			{ value: "back" as const, label: "Back" },
			{ value: "title" as const, label: "Edit title" },
			{ value: "status" as const, label: "Change status" },
			...DECISION_SECTION_KEYS.map((key) => ({ value: key, label: `Edit ${decisionSectionTitle(key)}` })),
		],
	});
	if (isCancel(action) || action === "back") return;

	let value: string | symbol;
	if (action === "title") value = await askTitle(record.title);
	else if (action === "status") {
		const statuses = await core.getDecisionStatuses();
		value = await select({
			message: "Status",
			initialValue: record.status,
			options: statuses.map((status) => ({ value: status })),
		});
	} else value = await askMarkdown(decisionSectionTitle(action), record[action]);
	if (typeof value !== "string") return;
	await core.updateDecisionFromInput(record.id, { [action]: value });
	log.success(`Saved workspace decision ${record.id}`);
}

async function moveProjectDecision(workspaceFile: string) {
	const projects = await readWorkspaceProjects(workspaceFile);
	const source = await pick("Source project", projects, (p) => (p.name ? `${p.name} (${p.id})` : p.id));
	if (!source) return;
	const project = await selectWorkspaceProject(workspaceFile, source.id);
	const core = new Core(project.path);
	const decision = await pick(`Decisions in ${project.id}`, await core.listDecisions(), decisionLabel);
	if (!decision) return;
	const move = await confirm({
		message: `Move ${decision.id} “${decision.title}” from ${project.id} to this workspace?`,
		initialValue: false,
	});
	if (move !== true) return;
	const moved = await promoteWorkspaceDecision(workspaceFile, project.id, decision.id, project.path);
	log.success(`Moved ${project.id}/${decision.id} to workspace ${moved.id} — ${moved.title}`);
}

/** Called only by the explicit workspace command. Standalone project views never load a workspace. */
export async function runWorkspaceRecordBrowser(workspaceFile: string): Promise<void> {
	if (!process.stdin.isTTY || !process.stdout.isTTY)
		throw new Error("Workspace browse requires an interactive terminal.");
	while (true) {
		const action = await select({
			message: `Workspace records · ${workspaceFile}`,
			options: [
				{ value: "documents", label: "Documents" },
				{ value: "decisions", label: "Decisions" },
				{ value: "document", label: "Create a document" },
				{ value: "decision", label: "Create a decision" },
				{ value: "move", label: "Move a project decision to the workspace" },
				{ value: "quit", label: "Quit" },
			],
		});
		if (isCancel(action) || action === "quit") return;
		try {
			if (action === "move") {
				await moveProjectDecision(workspaceFile);
				continue;
			}
			const core = await openWorkspaceRecords(workspaceFile);
			if (action === "documents") await browseDocument(core);
			else if (action === "decisions") await browseDecision(core);
			else if (action === "document" || action === "decision") await createRecord(core, action);
		} catch (error) {
			log.error(error instanceof Error ? error.message : String(error));
		}
	}
}
