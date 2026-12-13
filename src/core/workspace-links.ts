import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, relative, sep } from "node:path";
import { IncompleteMoveError, type RecordMoveLinks } from "../file-system/operations.ts";
import { markdownHeader } from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import { parseTask } from "../markdown/parser.ts";
import type { Decision, Document, ManagedDocument, Task } from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { formatSourceQuestion } from "../utils/decision-source-question.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { parseRecordReference, projectReference, splitProjectReference } from "../utils/record-reference.ts";
import { documentationEntryNamesFile } from "../utils/task-links.ts";
import { extractDraftIdFromFilename } from "../utils/task-path.ts";
import type { Core } from "./backlog.ts";
import { visitRecordMentions } from "./record-links.ts";

interface Move {
	kind: "document" | "decision";
	from: Core;
	to: Core;
	source: ManagedDocument | Decision;
	newId: string;
}

interface Edit {
	core: Core;
	path: string;
	id: string;
	before: string;
	after: string;
	lock: (apply: () => Promise<void>) => Promise<void>;
}

/** On a Git retry the links may already be correct. Only recognize files found in the normal
 * workspace scan. Never use a path supplied by a Markdown file to stage a change. */
function promotionLinks(move: Move, to: string) {
	const pending = new Map(Object.entries(move.source.pendingPromotion?.linkHashes ?? {}));
	const retry = pending.size > 0;
	const hashes: Record<string, string> = {};

	function needsCommit(core: Core, owner: string, path: string, before: string, after: string) {
		if (to !== "." || (!retry && before === after)) return before !== after;
		const name = projectReference(owner, relative(core.fs.rootDir, path).split(sep).join("/"));
		const expected = pending.get(name);
		if (!expected && before === after) return false;
		const hash = createHash("sha256").update(after).digest("hex");
		if (expected && hash !== expected) {
			throw new RecordRefusedError(`A linked file changed after promotion began. Review ${name} before retrying.`);
		}
		pending.delete(name);
		hashes[name] = hash;
		return true;
	}

	function receipt() {
		if (pending.size) {
			throw new RecordRefusedError(
				`Cannot verify the original links. Review these files before retrying: ${[...pending.keys()].join(", ")}.`,
			);
		}
		return Object.keys(hashes).length ? hashes : undefined;
	}

	return { needsCommit, retry, receipt };
}

/** Resolve each link relative to the file that contains it, then express it relative to its new home. */
function moveReferences(move: Move, from: string, to: string) {
	const { source, kind } = move;
	const key = kind === "document" ? documentIdKey : decisionIdKey;
	const sourceKey = key(source.id);
	const projectPath = move.from.fs.contentRecordProjectPath(kind, source);
	const movedId = (owner: string) => projectReference(owner === to ? undefined : to, move.newId);

	function rewriteBody(body: string, owner: string, newOwner = owner) {
		let cursor = 0;
		let result = "";
		visitRecordMentions(body, (token, offset) => {
			const { project = owner, id } = splitProjectReference(token);
			let next = token;
			if (project === from && key(id) === sourceKey) next = movedId(newOwner);
			else if (owner !== newOwner) next = projectReference(project === newOwner ? undefined : project, id);
			if (token === next) return;
			result += body.slice(cursor, offset) + next;
			cursor = offset + token.length;
		});
		return cursor ? result + body.slice(cursor) : body;
	}

	function rewriteEntry(input: string, owner: string, field: "documentation" | "decisions" | "references") {
		if (field === "decisions" && kind !== "decision") return input;
		const { project = owner, id } = splitProjectReference(input.trim().replace(/^#/, ""));
		if (project !== from) return input;
		const relative = id.replace(/^\.\//, "");
		if (documentationEntryNamesFile(relative, projectPath)) return movedId(owner) + relative.slice(projectPath.length);
		if (
			field === "documentation" &&
			kind === "document" &&
			source.path &&
			documentationEntryNamesFile(relative, source.path)
		) {
			return movedId(owner) + relative.slice(source.path.length);
		}
		if (field === "references" && !parseRecordReference(id)) return input;
		const [selector] = id.split("#", 1);
		if (!selector || (field === "documentation" && kind !== "document" && /^\d+$/.test(selector))) return input;
		return key(selector) === sourceKey ? movedId(owner) + id.slice(selector.length) : input;
	}

	function rewriteTaskHeader(header: string, task: Task, owner: string) {
		const updates: Record<string, string[]> = {};
		for (const field of ["documentation", "decisions", "references"] as const) {
			const entries = task[field];
			if (!entries?.length) continue;
			const rewritten = entries.map((entry) => rewriteEntry(entry, owner, field));
			if (rewritten.some((value, i) => value !== entries[i])) updates[field] = rewritten;
		}
		return Object.keys(updates).length ? patchFrontmatter(header, updates) : header;
	}

	return { from, rewriteBody, rewriteTaskHeader, ...promotionLinks(move, to) };
}

type Rewriter = ReturnType<typeof moveReferences>;

async function taskEdit(
	core: Core,
	owner: string,
	file: { path: string; draft: boolean },
	rewrite: Rewriter,
): Promise<Edit | undefined> {
	const { path, draft } = file;
	const before = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(path));
	if (!rewrite.retry && owner !== rewrite.from && !before.includes("::")) return;
	if (!/(?:doc|decision)-\d|(?:documentation|decisions|references):/i.test(before)) return;
	const header = markdownHeader(before);
	const task = parseTask(header);
	const after =
		rewrite.rewriteTaskHeader(header, task, owner) + rewrite.rewriteBody(before.slice(header.length), owner);
	if (!rewrite.needsCommit(core, owner, path, before, after)) return;
	const id = draft ? extractDraftIdFromFilename(basename(path)) : task.id;
	if (!id) throw new RecordRefusedError(`Cannot identify the file with a link at ${path}.`);
	return {
		core,
		path,
		id,
		before,
		after,
		lock: (apply) =>
			draft
				? core.fs.withDraftLock({ filePath: path, canonicalId: id }, apply)
				: core.fs.withTaskLock({ filePath: path, id }, apply),
	};
}

async function projectEdits(core: Core, owner: string, move: Move, rewrite: Rewriter): Promise<Edit[]> {
	const unreadable: string[] = [];
	const [files, documents, active, archived] = await Promise.all([
		core.fs.taskFilesForRecordMove(),
		core.fs.listStoredDocuments(unreadable),
		core.fs.listDecisions(unreadable),
		core.fs.listArchivedDecisions(unreadable),
	]);
	if (unreadable.length) throw new RecordRefusedError(`Cannot check links in ${owner}: ${unreadable.join(", ")}.`);
	const edits: Edit[] = [];
	for (let start = 0; start < files.length; start += 32) {
		const batch = await Promise.all(files.slice(start, start + 32).map((file) => taskEdit(core, owner, file, rewrite)));
		for (const edit of batch) if (edit) edits.push(edit);
	}

	async function check(record: Document | Decision, kind: Move["kind"]) {
		const { id } = record;
		if (
			kind === move.kind &&
			((core === move.from && id === move.source.id) || (core === move.to && id === move.newId))
		)
			return;
		if (!/(?:doc|decision)-\d/i.test(record.rawContent)) return;
		const path = core.fs.contentRecordFilePath(kind, record);
		const before = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(path));
		const header = markdownHeader(before);
		const after = header + rewrite.rewriteBody(before.slice(header.length), owner);
		if (!rewrite.needsCommit(core, owner, path, before, after)) return;
		const file = "kind" in record && record.kind === "file" ? record.path : undefined;
		edits.push({
			core,
			path,
			id,
			before,
			after,
			lock: (apply) => core.fs.withContentRecordLock(kind, id, apply, file),
		});
	}
	for (const doc of documents) if (!doc.excludedFromBacklog) await check(doc, "document");
	for (const decision of [...active, ...archived]) await check(decision, "decision");
	return edits;
}

/** Lock every changed file before publishing edits. A failure restores prior bytes while all locks are still held. */
async function updateLinks(edits: Edit[], removeSource: () => Promise<void>) {
	const ordered = edits.sort((a, b) => a.path.localeCompare(b.path));
	async function apply(index: number): Promise<void> {
		const next = ordered[index];
		if (next) return next.lock(() => apply(index + 1));
		const written: Edit[] = [];
		try {
			for (const edit of ordered) {
				if (edit.before === edit.after) continue;
				await edit.core.fs.writeRecordIfUnchanged(edit.path, edit.before, edit.after, edit.id);
				written.push(edit);
			}
			// A text editor can save over an earlier link while we are still writing later files.
			for (const edit of ordered) {
				if ((await readFile(edit.path, "utf8")) !== edit.after) {
					throw new RecordRefusedError(`The linked file changed during the move: ${edit.path}`);
				}
			}
			await removeSource();
		} catch (error) {
			const unresolved: string[] = [];
			for (const edit of written.reverse()) {
				try {
					await edit.core.fs.writeRecordIfUnchanged(edit.path, edit.after, edit.before, edit.id);
				} catch {
					unresolved.push(edit.path);
				}
			}
			if (unresolved.length) {
				throw new IncompleteMoveError(
					`Backlog kept both copies. Review these links before retrying the move:\n${unresolved.join("\n")}`,
					{ cause: error },
				);
			}
			throw error;
		}
	}
	await apply(0);
}

export async function prepareRecordMove(move: Move, rewriteAssets?: (body: string) => string) {
	const scope = await move.from.recordWorkspace();
	if (!scope) throw new RecordRefusedError("The source no longer belongs to this workspace.");
	const from = scope.current;
	const to = [...scope.roots].find(([, root]) => root === move.to.fs.rootDir)?.[0];
	if (!to) throw new RecordRefusedError("The destination no longer belongs to this workspace.");
	const rewrite = moveReferences(move, from, to);
	const edits: Edit[] = [];
	for (const owner of scope.roots.keys()) {
		const core = owner === to ? move.to : scope.open(owner);
		if (core) edits.push(...(await projectEdits(core, owner, move, rewrite)));
	}
	const source = move.source;
	const question = "sourceQuestion" in source ? source.sourceQuestion : undefined;
	const origin = question?.projectId ?? source.sourceProject ?? from;
	// Promotion records the project's name in source_project. Demotion clears it.
	const defaultOrigin = to === "." ? from : to;
	const links: RecordMoveLinks = {
		linkHashes: rewrite.receipt(),
		sourceQuestion:
			question && formatSourceQuestion({ ...question, projectId: origin === defaultOrigin ? undefined : origin }),
		rewriteBody(body) {
			const rewritten = rewrite.rewriteBody(body, from, to);
			return rewriteAssets ? rewriteAssets(rewritten) : rewritten;
		},
		updateLinks: (remove) => updateLinks(edits, remove),
	};
	function changedPaths(core: Core) {
		return edits.filter((edit) => edit.core === core).map((edit) => edit.path);
	}

	async function commitOtherProjects() {
		for (const core of new Set(edits.map((edit) => edit.core))) {
			if (core === move.from || core === move.to || !(await core.shouldAutoCommit())) continue;
			const paths = changedPaths(core);
			await core.gitOps.addFiles(paths);
			await core.gitOps.commitFiles(
				`backlog: Update references from ${from}::${source.id} to ${to}::${move.newId}`,
				paths,
			);
		}
	}
	return { links, changedPaths, commitOtherProjects };
}
