import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import type { FileSystem } from "../file-system/operations.ts";
import type { GitOperations } from "../git/operations.ts";
import { captureRecordTips, GitRecordReader } from "../git/record-reader.ts";
import { parseDocument } from "../markdown/parser.ts";
import { EntityType, type MarkdownDocumentFile } from "../types/index.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { isWithin } from "../utils/path-within.ts";
import { getRevision } from "../utils/revision.ts";
import { recordFolders } from "./record-ids.ts";

export interface AdoptionPlan {
	files: { document: MarkdownDocumentFile; revision: string }[];
	revision: string;
}

/** The review covers exactly the eligible local paths and the bytes at those paths.
 * A symlink can be browsed without authorizing background writes into another folder. */
export async function planDocumentAdoption(fs: FileSystem): Promise<AdoptionPlan> {
	const files: AdoptionPlan["files"] = [];
	const digest = createHash("sha256").update(fs.backlogDir);
	const docs = await fs.listDocuments();
	if (!docs.length) return { files, revision: digest.digest("hex").slice(0, 24) };
	const folder = await realpath(fs.docsDir);
	const project = await realpath(fs.rootDir);
	for (const doc of docs.sort((a, b) => (a.path ?? "").localeCompare(b.path ?? ""))) {
		if (doc.kind !== "file") continue;
		const target = await realpath(fs.contentRecordFilePath("document", doc));
		if (!isWithin(folder, target) || !isWithin(project, target)) continue;
		const revision = getRevision(await fs.readDocumentSource(doc));
		digest.update(JSON.stringify([doc.path, revision]));
		files.push({ document: doc, revision });
	}
	return { files, revision: digest.digest("hex").slice(0, 24) };
}

/** Reuse a number only for a file already present without an ID at the common
 * ancestor and still tracked here. Two unrelated notes named README.md do not match. */
export async function existingAdoptions(
	fs: FileSystem,
	git: GitOperations,
	paths: string[],
): Promise<Map<string, string>> {
	const config = await fs.loadConfig();
	const matches = new Map<string, string>();
	if (!paths.length || config?.filesystemOnly || !(await git.isRepository())) return matches;
	git.setConfig(config);
	const folders = recordFolders(EntityType.Document, fs.backlogDirName);
	const tips = await captureRecordTips(git, fs, 0, folders);
	const scoped = config?.checkActiveBranches === false ? tips.filter((tip) => tip.current || tip.worktree) : tips;
	if (scoped.length < 2) return matches;
	const { deltas, head, complete } = await new GitRecordReader(git).read(scoped, folders);
	if (!complete) throw new RecordRefusedError("Cannot verify assigned document IDs while Git objects are missing.");
	if (!head || !deltas.length) return matches;
	const tracked = await git.listTreeBlobs(head, folders);
	const candidates = new Map(paths.map((path) => [`${folders[0]}/${path}`, path]));
	const claims = new Map<string, Set<string>>();
	for (const delta of deltas) {
		for (const file of delta.files.values()) {
			const path = candidates.get(file.path);
			const before = delta.before.get(file.path);
			if (!path || !tracked.has(file.path) || !file.content || !before?.content) continue;
			if (parseDocument(before.content, path).kind !== "file") continue;
			const after = parseDocument(file.content, path);
			const key = documentIdKey(after.id);
			if (!key || after.kind === "file") continue;
			if (matches.has(path) && documentIdKey(matches.get(path) ?? "") !== key) {
				throw new RecordRefusedError(
					`Several branches assigned different IDs to ${path}. Review the files before adoption.`,
				);
			}
			const owners = claims.get(key) ?? new Set<string>();
			owners.add(path);
			if (owners.size > 1)
				throw new RecordRefusedError(`${key} belongs to more than one document. Review the files before adoption.`);
			claims.set(key, owners);
			matches.set(path, after.id);
		}
	}
	return matches;
}
