import { watch } from "node:fs";
import { join } from "node:path";
import type { FileSystem } from "../file-system/operations.ts";
import type { GitBranchTip, GitOperations } from "./operations.ts";
import { captureRecordTips } from "./record-reader.ts";

/** An idle session only needs to know when to ask Git for another snapshot.
 * Filesystem notifications are hints. Git remains the only reader of refs.
 * Explicit queries and mutations always bypass this short-lived observation. */
export class BranchWatch {
	private signals = new AbortController();
	private dirty = true;
	private checkAfter = 0;
	private settings = "";
	private last: GitBranchTip[] = [];

	close() {
		this.signals.abort();
	}

	async observe(git: GitOperations, fs: FileSystem, days: number, folders: string[]): Promise<GitBranchTip[]> {
		const settings = JSON.stringify([fs.rootDir, folders, days, git.includeRemoteBranches]);
		if (!this.dirty && this.settings === settings && Date.now() < this.checkAfter) return this.last;
		if (this.signals.signal.aborted) return this.last;

		// Subscribe before discovery. Leave the old subscriptions in place
		// during a refresh so events racing with the scan trigger another pass.
		const next = new AbortController();
		this.dirty = false;
		const invalidate = () => {
			// Closing a watcher can itself emit an abort error.
			if (!next.signal.aborted) this.dirty = true;
		};
		const listen = (path: string, recursive: boolean) => {
			try {
				watch(path, { recursive, persistent: false, signal: next.signal }, (_event, name) => {
					if (recursive || !name || ["HEAD", "packed-refs", "refs", "worktrees", "reftable"].includes(name))
						invalidate();
				}).on("error", invalidate);
			} catch {
				// Optional directories can be absent, and some platforms cannot
				// watch recursively. The periodic scan below also rebinds them.
			}
		};
		try {
			if (await git.isRepository()) {
				const common = (await git.readGit(["rev-parse", "--path-format=absolute", "--git-common-dir"])).trimEnd();
				listen(common, false);
				for (const folder of ["refs", "worktrees", "reftable"]) listen(join(common, folder), true);
			}
			const tips = await captureRecordTips(git, fs, days, folders);
			for (const tip of tips) {
				if (!tip.worktree) continue;
				listen(join(tip.worktree, fs.backlogDirName), true);
				if (!this.last.some((previous) => previous.worktree === tip.worktree)) invalidate();
			}
			if (this.signals.signal.aborted) {
				next.abort();
				return tips;
			}
			this.signals.abort();
			this.signals = next;
			this.last = tips;
			this.settings = settings;
			this.checkAfter = Date.now() + 15_000;
			return tips;
		} catch (error) {
			next.abort();
			this.dirty = true;
			throw error;
		}
	}
}
