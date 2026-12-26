import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, lstatSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { join, normalize, relative, resolve } from "node:path";
import type { FileSystem } from "../file-system/operations.ts";
import { type GitCheckout, readStableDirectories, stableCheckoutVersion } from "../file-system/stable-read.ts";
import type { GitBranchTip, GitDiskChange, GitOperations } from "./operations.ts";

/** Project-relative paths. Only a worktree can supply a file outside an immutable tree. */
export interface RecordFile {
	path: string;
	key: string;
	mtime?: number;
	content?: string;
}

export interface RecordDelta {
	tip: GitBranchTip;
	base?: string;
	before: Map<string, RecordFile>;
	files: Map<string, RecordFile>;
	/** Includes intermediate and uncommitted deletions, even after an add and remove. */
	touched: Set<string>;
}

export interface RecordCommit {
	id: string;
	time: number;
	parents: Array<{ id: string; before: RecordFile[]; after: RecordFile[] }>;
}

/** Candidate paths come from one inventory and the changed files in history.
 * A path only counts after checking that it still exists in the selected source. */
export class RecordLocations {
	private readonly paths = new Map<string, Set<string>>();

	add(id: string, path: string): void {
		const paths = this.paths.get(id) ?? new Set<string>();
		paths.add(path);
		this.paths.set(id, paths);
	}

	pathsFor(id: string): Iterable<string> {
		return this.paths.get(id) ?? [];
	}
}

interface Commit {
	id: string;
	tree: string;
	time: number;
	parents: string[];
	boundary: boolean;
}

interface TreeChange {
	path: string;
	before?: string;
	after?: string;
}

function sourceKey(mode: string, oid: string, tree: string, path: string): string | undefined {
	if (mode === "120000") return `${tree}:./${path}`;
	if (mode.startsWith("100")) return oid;
	return undefined;
}

function readTreePairs(raw: string, covers: (path: string) => boolean): Map<string, TreeChange[]> {
	// Each pair starts with "old-tree new-tree\n". Only change headers and
	// paths are NUL-delimited, so several empty pairs can precede one change.
	const pairs = new Map<string, TreeChange[]>();
	let pair = "";
	let changes: TreeChange[] = [];
	const records = raw.split("\0");
	for (let i = 0; i < records.length; i += 2) {
		const lines = (records[i] ?? "").split("\n");
		const header = lines.pop();
		for (const line of lines) {
			pair = line;
			changes = [];
			pairs.set(pair, changes);
		}
		const path = records[i + 1];
		if (!header || !path?.toLowerCase().endsWith(".md") || !covers(path)) continue;
		const [from, to, oldId, newId] = header.slice(1).split(" ");
		const [oldTree, newTree] = pair.split(" ");
		if (!from || !to || !oldId || !newId || !oldTree || !newTree) throw new Error("Invalid Git tree difference.");
		changes.push({ path, before: sourceKey(from, oldId, oldTree, path), after: sourceKey(to, newId, newTree, path) });
	}
	return pairs;
}

/** The directory changed after discovery. A new read must start from new paths. */
export class WorktreeChangedError extends Error {
	constructor(path: string) {
		super(`${path} moved in another checkout. Read the updated records and try again.`);
	}
}

/**
 * Another worktree of this repository could not be read, usually because a Git command is changing it. A worktree can
 * also stay broken, for example after the main folder moved, so the message also says how to check and repair it.
 */
export class WorktreeUnreadableError extends Error {
	constructor(worktreePath: string, cause: unknown) {
		super(
			`Cannot read the Git worktree at ${normalize(worktreePath)}. Another Git command may be adding, removing or committing in it. Try again when that command has finished. If no Git command is running, check the worktree with git worktree list, or run git worktree repair.`,
			{ cause },
		);
	}
}

async function liveChanges(
	git: GitOperations,
	worktree: string,
	commit: string,
	folders: string[],
): Promise<GitDiskChange[]> {
	const [tracked, untracked] = await Promise.all([
		commit
			? git.readGit(
					["diff", "--name-only", "--no-renames", "--no-ext-diff", "--relative", "-z", commit, "--", ...folders],
					undefined,
					worktree,
				)
			: "",
		git.readGit(
			["ls-files", "-z", "--others", ...(!commit ? ["--cached"] : []), "--", ...folders],
			undefined,
			worktree,
		),
	]);
	const markdown = (tracked + untracked).split("\0").filter((path) => /\.md$/i.test(path));
	const paths = [...new Set(markdown)].sort();
	const changes: GitDiskChange[] = [];
	for (let i = 0; i < paths.length; i += 32) {
		const batch = await Promise.all(
			paths.slice(i, i + 32).map(async (path) => {
				try {
					const info = await stat(join(worktree, path), { bigint: true });
					return {
						path,
						mtime: Number(info.mtimeNs) / 1e6,
						version: `${info.ino}/${info.size}/${info.mtimeNs}/${info.ctimeNs}`,
					};
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
					return { path, mtime: 0, version: "deleted" };
				}
			}),
		);
		changes.push(...batch);
	}
	return changes;
}

/**
 * Whether Git may skip a folder of the project. Git does not follow a link, and it normally does not look into a folder
 * with its own `.git` entry: another repository, a submodule or a worktree. It does not report the files in there, so it
 * looks as if nothing changed. Every part of the path counts: for `backlog/tasks`, the link can also be `backlog`. The
 * project root itself is not checked, because a normal project has its `.git` there.
 */
function gitMaySkipFolder(projectRoot: string, folder: string): boolean {
	let path = projectRoot;
	for (const name of folder.split("/")) {
		path = join(path, name);
		const entry = lstatSync(path, { throwIfNoEntry: false });
		if (!entry) return false;
		if (entry.isSymbolicLink() || existsSync(join(path, ".git"))) return true;
	}
	return false;
}

/**
 * The record files in a checkout that are new, changed or removed since `commit`. The caller has already reserved every
 * ID in that commit, so the other files do not have to be opened.
 *
 * Null means that Git cannot tell, not that nothing changed. The caller then has to read all files itself.
 */
export async function changedWorktreeFiles(git: GitOperations, fs: FileSystem, commit: string, folders: string[]) {
	const checkout = await fs.getGitCheckout();
	if (!checkout || folders.some((folder) => gitMaySkipFolder(fs.rootDir, folder))) return null;
	return readStableDirectories(
		fs.backlogDir,
		folders.map((folder) => join(fs.rootDir, folder)),
		async () => {
			const files: RecordFile[] = [];
			const removed: string[] = [];
			for (const { path, version } of await liveChanges(git, fs.rootDir, commit, folders)) {
				if (version === "deleted") removed.push(path);
				else files.push({ path, key: path, content: await readFile(join(fs.rootDir, path), "utf8") });
			}
			return { files, removed };
		},
		[checkout],
	);
}

type Inventory = {
	checkoutVersion: string;
	tips: GitBranchTip[];
	worktrees: Awaited<ReturnType<GitOperations["listWorktrees"]>>;
};

interface RepositoryReads {
	inventories: Map<string, { value: Promise<Inventory>; read: () => Promise<Inventory> }>;
	roots: Map<GitOperations, Promise<string | null>>;
	history: Map<string, Promise<string>>;
}

const request = new AsyncLocalStorage<RepositoryReads>();

/** One read-only query may span many projects in the same repository.
 * Pin refs until every project finishes, then check them together. Sibling
 * disk files still get checked at each project, and no cache outlives the read. */
export async function withRepositoryReads<T>(read: () => Promise<T>): Promise<T> {
	if (request.getStore()) return read();
	for (let attempt = 0; attempt < 3; attempt++) {
		const batch: RepositoryReads = { inventories: new Map(), roots: new Map(), history: new Map() };
		const result = await request.run(batch, read);
		let stable = true;
		for (const entry of batch.inventories.values()) {
			const initial = await entry.value.catch(() => null);
			if (initial && JSON.stringify(initial) !== JSON.stringify(await entry.read())) {
				stable = false;
				break;
			}
		}
		if (stable) return result;
	}
	throw new Error("Branch refs changed repeatedly while reading the workspace. Try again.");
}

async function repositoryRoot(git: GitOperations) {
	const roots = request.getStore()?.roots;
	const pending = roots?.get(git) ?? git.getRepositoryRoot();
	roots?.set(git, pending);
	return pending;
}

async function inventory(
	git: GitOperations,
	root: string | null,
	days: number,
	includeRemote: boolean,
	checkout: GitCheckout | null,
): Promise<Inventory> {
	const batch = request.getStore();
	const read = async () => {
		const checkoutVersion = await stableCheckoutVersion(checkout);
		const [tips, worktrees] = await Promise.all([git.listRecentBranchTips(days, includeRemote), git.listWorktrees()]);
		return { tips, worktrees, checkoutVersion };
	};
	if (!batch || !root) return read();
	const key = JSON.stringify([root, days, includeRemote]);
	let entry = batch.inventories.get(key);
	if (!entry) {
		entry = { read, value: read() };
		batch.inventories.set(key, entry);
	}
	const snapshot = await entry.value;
	return { ...snapshot, tips: [...snapshot.tips] };
}

/**
 * Enumerate refs once. A linked checkout contributes just its own dirty files.
 *
 * Several reads share `git`, and each one sets the settings that it needs. So `includeRemote` takes the setting at the
 * start, before another read can change it. A caller that waits between its calls passes the value of its own settings.
 */
export async function captureRecordTips(
	git: GitOperations,
	filesystem: Pick<FileSystem, "rootDir" | "backlogDirName" | "getGitCheckout">,
	days: number,
	folders: string[],
	includeRemote = git.includeRemoteBranches,
): Promise<GitBranchTip[]> {
	const root = await repositoryRoot(git);
	const { tips, worktrees, checkoutVersion } = await inventory(
		git,
		root,
		days,
		includeRemote,
		root ? await filesystem.getGitCheckout() : null,
	);
	if (!root) return tips;
	const prefix = relative(root, await realpath(filesystem.rootDir));
	for (const worktree of worktrees) {
		const current = resolve(root) === resolve(worktree.path);
		const ref = worktree.branch ? `refs/heads/${worktree.branch}` : undefined;
		const index = tips.findIndex((tip) => ref !== undefined && tip.ref === ref);
		const branch = tips[index];
		if (current && branch) {
			tips[index] = { ...branch, checkoutVersion };
			continue;
		}
		const project = join(worktree.path, prefix);
		const tip: GitBranchTip = {
			...branch,
			commit: worktree.commit,
			current,
			checkoutVersion: current ? checkoutVersion : undefined,
			ref,
			name: worktree.branch ?? `worktree:${worktree.path}`,
		};
		if (!current) {
			if (
				!(await stat(project).then(
					(info) => info.isDirectory(),
					(error) => {
						if (error.code === "ENOENT") return false;
						throw error;
					},
				))
			) {
				if (index >= 0) tips.splice(index, 1);
				continue;
			}
			tip.worktree = project;
			try {
				const checkout = await filesystem.getGitCheckout(project);
				// Git lists the files here, and only the files of this worktree, so no other checkout can change them. Only
				// `folders` are watched. A document that moves out of a subfolder at this moment can be missing until the next read.
				tip.changes = await readStableDirectories(
					join(project, filesystem.backlogDirName),
					folders.map((folder) => join(project, folder)),
					() => liveChanges(git, project, tip.commit, folders),
					checkout ? [checkout] : [],
				);
			} catch (error) {
				if (error instanceof WorktreeChangedError) throw error;
				throw new WorktreeUnreadableError(worktree.path, error);
			}
		}
		if (index >= 0) tips[index] = tip;
		else tips.push(tip);
	}
	return tips;
}

/** Whether the other worktrees only saved or created records between two calls of `captureRecordTips`. A read in between
 * is then still good: it has the old or the new text of a saved record, and a new record can wait for the next read.
 * After a commit, a switch, a move or a removal the read must start again. */
export function onlySavesBetween(before: readonly GitBranchTip[], after: readonly GitBranchTip[]): boolean {
	const withoutSaves = (tips: readonly GitBranchTip[]) =>
		JSON.stringify(
			tips.map((tip) => ({ ...tip, changes: tip.changes?.filter(({ version }) => version === "deleted") })),
		);
	if (withoutSaves(before) !== withoutSaves(after)) return false;
	const changedPaths = (tip?: GitBranchTip) => new Set(tip?.changes?.map(({ path }) => path));
	return before.every((tip, index) => changedPaths(tip).isSubsetOf(changedPaths(after[index])));
}

async function walk(git: GitOperations, positive: string[], exclude?: string): Promise<Map<string, Commit>> {
	const graph = new Map<string, Commit>();
	if (!positive.length) return graph;
	const refs = [...positive, ...(exclude ? [`^${exclude}`] : [])];
	const shared = request.getStore()?.history;
	const key = shared ? JSON.stringify([await repositoryRoot(git), refs]) : "";
	const read =
		shared?.get(key) ??
		git.readGit(["log", "--topo-order", "--boundary", "--format=%m%H %T %ct %P", "--stdin"], `${refs.join("\n")}\n`);
	shared?.set(key, read);
	const output = await read;
	for (const line of output.trim().split("\n")) {
		const [mark, tree, seconds, ...parents] = line.trimEnd().split(" ");
		if (!mark || !tree || !seconds) continue;
		const id = mark.slice(1);
		graph.set(id, { id, tree, time: Number(seconds) * 1000, parents, boundary: mark.startsWith("-") });
	}
	return graph;
}

/** Boundaries belong to individual tips. Only a merge with multiple boundaries needs a separate merge-base query. */
async function comparisonBases(git: GitOperations, graph: Map<string, Commit>, head: string, commits: string[]) {
	const roots = new Map<string, Set<string>>();
	for (const commit of [...graph.values()].reverse()) {
		const bases = new Set<string>();
		if (commit.boundary) {
			bases.add(commit.id);
		} else {
			for (const parent of commit.parents) {
				for (const base of roots.get(parent) ?? []) bases.add(base);
			}
		}
		roots.set(commit.id, bases);
	}
	const bases = new Map<string, string>();
	const boundaries = new Set<string>();
	for (const id of commits) {
		let candidates = [...(roots.get(id) ?? [])];
		if (candidates.length > 1) {
			const common = await git.readGit(["merge-base", "--all", head, id]);
			candidates = common.trim().split("\n").sort();
		}
		// Opposite merges can have several best common ancestors. Use one
		// consistently for tree differences and date edits through all of them.
		if (candidates[0]) bases.set(id, candidates[0]);
		for (const candidate of candidates) boundaries.add(candidate);
	}
	return { bases, boundaries };
}

interface Comparison {
	commit: string;
	base?: string;
	pair: string;
}
interface History {
	graph: Map<string, Commit>;
	steps: RecordCommit[];
	headPaths: string[];
	links: string[];
	comparisons: Map<string, Comparison>;
	differences: Map<string, TreeChange[]>;
	head: string;
}

/** Immutable data is cached only for the current set of commits. Disk bytes are never reused for a save. */
export class GitRecordReader {
	private reportedIncomplete = false;
	private snapshot?: { key: string; history: History };
	private blobs = new Map<string, string>();

	/**
	 * `covers` limits every read to the files it accepts. A reader keeps one limit for its whole life, because its
	 * cache does not know which files a read left out. Use a separate reader for each limit.
	 */
	constructor(
		private readonly git: GitOperations,
		private readonly covers: (path: string) => boolean = () => true,
	) {}

	clear(): void {
		this.snapshot = undefined;
		this.blobs.clear();
	}

	private async listTree(tree: string, folders: string[]) {
		return [...(await this.git.listTreeBlobs(tree, folders))].filter(([path]) => this.covers(path));
	}

	private async readPairs(pairs: Set<string>, folders: string[]): Promise<Map<string, TreeChange[]>> {
		if (!pairs.size) return new Map();
		return readTreePairs(
			await this.git.readGit(
				["diff-tree", "--stdin", "-r", "--raw", "--no-abbrev", "--no-renames", "--relative", "-z", "--", ...folders],
				`${[...pairs].join("\n")}\n`,
			),
			this.covers,
		);
	}

	private async history(tips: readonly GitBranchTip[], folders: string[]): Promise<History> {
		const head = tips.find((tip) => tip.current)?.commit ?? "";
		const commits = [...new Set(tips.map((tip) => tip.commit).filter((id) => id && id !== head))].sort();
		// Even an already merged branch can supply a new, uncommitted edit.
		// Its checkout is the base against which to date changes on HEAD.
		const dirty = tips
			.filter((tip) => tip.commit && tip.changes?.length)
			.map((tip) => tip.commit)
			.sort();
		const key = JSON.stringify([folders, head, commits, dirty]);
		if (this.snapshot?.key === key) return this.snapshot.history;
		const graph = await walk(this.git, commits, head);
		const { bases, boundaries } = await comparisonBases(this.git, graph, head, commits);
		const comparisons = new Map<string, Comparison>();
		const pairs = new Set<string>();
		let emptyTree: string | undefined;
		for (const id of commits) {
			const commit = graph.get(id);
			if (!commit || commit.boundary) continue; // An ancestor has no independent changes.
			const base = bases.get(id);
			const baseTree = base && graph.get(base)?.tree;
			if (!baseTree) emptyTree ??= (await this.git.readGit(["hash-object", "-t", "tree", "--stdin"], "")).trim();
			const pair = `${baseTree || emptyTree} ${commit.tree}`;
			comparisons.set(id, { commit: id, base, pair });
			pairs.add(pair);
		}
		// Record real edits on both sides. A commit which reverted the last change
		// can have the same final tree as its base. Its parent difference still matters.
		const ancestors = dirty.filter((id) => !graph.has(id) || graph.get(id)?.boundary);
		const roots = [...new Set([...boundaries, ...ancestors])];
		if (head && roots.length && !roots.every((base) => base === head)) {
			const root = await this.git.commonAncestor(roots);
			for (const [id, commit] of await walk(this.git, [head], root)) graph.set(id, commit);
		}
		const edges = new Map<string, Array<{ id: string; pair: string }>>();
		for (const commit of graph.values()) {
			if (commit.boundary) continue;
			const parents = [];
			for (const id of commit.parents) {
				const parent = graph.get(id);
				if (!parent) continue;
				const pair = `${parent.tree} ${commit.tree}`;
				parents.push({ id, pair });
				if (parent.tree !== commit.tree) pairs.add(pair);
			}
			if (parents.length) edges.set(commit.id, parents);
		}
		const differences = await this.readPairs(pairs, folders);
		const steps: RecordCommit[] = [];
		for (const [id, parents] of edges) {
			steps.push({
				id,
				time: graph.get(id)?.time ?? 0,
				parents: parents.map(({ id, pair }) => {
					const before: RecordFile[] = [];
					const after: RecordFile[] = [];
					for (const change of differences.get(pair) ?? []) {
						if (change.before) before.push({ path: change.path, key: change.before });
						if (change.after) after.push({ path: change.path, key: change.after });
					}
					return { id, before, after };
				}),
			});
		}
		// A symlink's own blob can stay unchanged when its target changes
		// outside the requested directories. Resolve it in each captured tree.
		const headPaths: string[] = [];
		const links: string[] = [];
		if (head && (commits.length || dirty.length)) {
			for (const [path, blob] of await this.listTree(head, folders)) {
				headPaths.push(path);
				if (blob.isSymlink) links.push(path);
			}
		}
		const history = { graph, comparisons, differences, head, steps, links, headPaths };
		this.snapshot = { key, history };
		return history;
	}

	/** Several reads can share this reader. While one of them waits for Git, another one can remove entries from the
	 * cache or clear it. So every read works with its own copy of the cache. */
	private async hydrate(files: RecordFile[]): Promise<void> {
		const contents = new Map(this.blobs);
		const keys = [...new Set(files.map((file) => file.key).filter((key) => !contents.has(key)))];
		for (let i = 0; i < keys.length; i += 1024) {
			for (const [key, content] of await this.git.readBlobs(keys.slice(i, i + 1024))) {
				contents.set(key, content);
				this.blobs.set(key, content);
			}
		}
		for (const file of files) file.content = contents.get(file.key);
	}

	/** A difference alone cannot tell a rename from a second copy, or tell
	 * whether a dependency was finished on that branch. Look up just those
	 * other paths in one batch, never once per branch or task. */
	async includeInherited(
		deltas: RecordDelta[],
		locations: RecordLocations,
		identity: (file: RecordFile) => string | undefined,
		references?: (file: RecordFile) => string[],
	): Promise<Map<RecordDelta, RecordFile[]>> {
		const lookups: { delta: RecordDelta; file: RecordFile; id: string; sameId: boolean }[] = [];
		for (const delta of deltas) {
			if (!delta.tip.commit) continue;
			const claims = new Set<string>();
			const required = new Set<string>();
			for (const file of delta.files.values()) {
				const id = identity(file);
				if (!id) continue;
				claims.add(id);
				required.add(id);
				for (const ref of references?.(file) ?? []) required.add(ref);
			}
			for (const id of required) {
				for (const path of locations.pathsFor(id)) {
					// The delta already accounts for replacements, deletions and disk edits.
					if (delta.files.has(path) || delta.touched.has(path)) continue;
					const file = { path, key: `${delta.tip.commit}:./${path}` };
					lookups.push({ delta, file, id, sameId: claims.has(id) });
				}
			}
		}
		await this.hydrate(lookups.map(({ file }) => file));
		const related = new Map<RecordDelta, RecordFile[]>();
		for (const { delta, file, id, sameId } of lookups) {
			if (file.content === undefined || identity(file) !== id) continue;
			if (sameId) {
				// Both filenames exist in this source. Preserve both claims for the identity check.
				delta.before.set(file.path, file);
				delta.files.set(file.path, file);
			} else {
				const list = related.get(delta) ?? [];
				list.push(file);
				related.set(delta, list);
			}
		}
		return related;
	}

	/** A link belongs to the revision containing it. Load just that tree. */
	async atCommit(commit: string, folders: string[]): Promise<RecordFile[]> {
		const files: RecordFile[] = [];
		for (const [path, blob] of await this.listTree(commit, folders)) {
			if (!/\.md$/i.test(path)) continue;
			files.push({ path, key: blob.isSymlink ? `${commit}:./${path}` : blob.id });
		}
		await this.hydrate(files);
		return files;
	}

	/**
	 * Allocation needs the union of files at retained tips, including inherited
	 * files which intentionally contribute nothing to a display comparison.
	 * Start with one tree and add every distinct version introduced by the others.
	 */
	async occupiedFiles(tips: readonly GitBranchTip[], folders: string[]) {
		const trees = new Set(tips.map((tip) => tip.tree).filter((value): value is string => Boolean(value)));
		const [first] = trees;
		if (!first) return { base: [], others: [], hasLinks: false };
		const objects: RecordFile[] = [];
		const baseLinks: string[] = [];
		for (const [path, blob] of await this.listTree(first, folders)) {
			if (!/\.md$/i.test(path)) continue;
			if (blob.isSymlink) baseLinks.push(path);
			objects.push({ path, key: blob.isSymlink ? `${first}:./${path}` : blob.id });
		}
		const baseCount = objects.length;
		trees.delete(first);
		const pairs = new Set([...trees].map((tree) => `${first} ${tree}`));
		for (const [pair, changes] of await this.readPairs(pairs, folders)) {
			const seen = new Set<string>();
			for (const { path, after } of changes) {
				if (after) objects.push({ path, key: after });
				seen.add(path);
			}
			// Only links in the common tree can be inherited. Their targets
			// can change even when the link itself has identical bytes.
			for (const path of baseLinks) {
				if (!seen.has(path)) objects.push({ path, key: `${pair.split(" ")[1]}:./${path}` });
			}
		}
		await this.hydrate(objects);
		return {
			base: objects.slice(0, baseCount),
			others: objects.slice(baseCount),
			hasLinks: objects.some((file) => file.key.includes(":")),
		};
	}

	async read(
		tips: readonly GitBranchTip[],
		folders: string[],
	): Promise<{ deltas: RecordDelta[]; steps: RecordCommit[]; head: string; headPaths: string[]; complete: boolean }> {
		const { graph, comparisons, differences, steps, head, links, headPaths } = await this.history(tips, folders);
		const results: RecordDelta[] = [];
		const objects: RecordFile[] = [];
		const byCommit = new Map(steps.map((step) => [step.id, step]));
		for (const step of steps)
			for (const parent of step.parents) {
				for (const file of parent.before) objects.push(file);
				for (const file of parent.after) objects.push(file);
			}
		for (const tip of tips) {
			if (tip.current) continue;
			const comparison = comparisons.get(tip.commit);
			if (!comparison && !tip.changes?.length) continue;
			const before = new Map<string, RecordFile>();
			const files = new Map<string, RecordFile>();
			const changes = comparison ? differences.get(comparison.pair) : [];
			for (const { path, before: old, after } of changes ?? []) {
				if (old) before.set(path, { path, key: old });
				if (after) files.set(path, { path, key: after });
			}
			for (const path of links) {
				if (before.has(path) || files.has(path)) continue;
				before.set(path, { path, key: `${head}:./${path}` });
				files.set(path, { path, key: `${tip.commit}:./${path}` });
			}
			// A net-zero edit is visible only in the first-parent changes. Include
			// the last version of those paths, never a path that was later deleted.
			const touched = new Set((changes ?? []).map((change) => change.path));
			if (comparison?.base) {
				let cursor: string | undefined = tip.commit;
				while (cursor && cursor !== comparison.base) {
					const parent: RecordCommit["parents"][number] | undefined = byCommit.get(cursor)?.parents[0];
					if (!parent) break;
					for (const file of parent.after) {
						if (touched.has(file.path)) continue;
						files.set(file.path, file);
						before.set(file.path, file);
						touched.add(file.path);
					}
					for (const file of parent.before) touched.add(file.path);
					cursor = parent.id;
				}
			}
			for (const { path, mtime, version } of tip.changes ?? []) {
				if (!folders.some((folder) => path.startsWith(`${folder}/`)) || !this.covers(path)) continue;
				touched.add(path);
				if (!files.has(path) && tip.commit && !before.has(path)) {
					before.set(path, { path, key: `${tip.commit}:./${path}` });
				}
				if (version === "deleted") {
					files.delete(path);
					continue;
				}
				if (!tip.worktree) throw new Error("Missing checkout for a local file.");
				files.set(path, {
					path,
					key: `${tip.worktree}/${path}/${version}`,
					mtime,
					content: await readFile(join(tip.worktree, path), "utf8").catch((error) => {
						if (error.code === "ENOENT") throw new WorktreeChangedError(path);
						throw error;
					}),
				});
			}
			for (const file of before.values()) objects.push(file);
			for (const file of files.values()) if (file.mtime === undefined) objects.push(file);
			results.push({
				tip: { ...tip, timestamp: graph.get(tip.commit)?.time ?? tip.timestamp },
				base: comparison?.base,
				touched,
				before,
				files,
			});
		}
		await this.hydrate(objects);
		const keep = new Set(objects.map((object) => object.key));
		for (const key of this.blobs.keys()) if (!keep.has(key)) this.blobs.delete(key);
		// An object name identifies required bytes. A tree:path lookup, in
		// contrast, can legitimately miss an untracked addition or dangling link.
		const complete = !objects.some((file) => file.content === undefined && !file.key.includes(":"));
		if (!complete && !this.reportedIncomplete)
			console.error(
				"Branch results are incomplete. Some Git objects are missing. Fetch the missing history to check all records.",
			);
		this.reportedIncomplete = !complete;
		return { deltas: results, steps, head, headPaths, complete };
	}
}
