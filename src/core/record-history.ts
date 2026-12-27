import type { RecordCommit, RecordFile } from "../git/record-reader.ts";

// A checkout may use CRLF for a blob stored with LF. Compare their text
// for history, but keep the exact file bytes for save checks.
export function normalizeLineEndings(text: string): string {
	return text.replaceAll("\r\n", "\n");
}

/** Walk only versions of the requested identity. The graph and blob reads are shared across all tips. */
export function recordHistory<T extends { fileRevision?: string }, V extends object>(
	steps: RecordCommit[],
	parse: (file: RecordFile) => T | undefined,
	key: (item: T) => string,
	version: (item: T, parents: V[], time: number, origin?: string) => V,
) {
	const index = (files: RecordFile[]) => {
		const byId = new Map<string, T>();
		for (const file of files) {
			const item = parse(file);
			if (item) byId.set(key(item), item);
		}
		return byId;
	};
	// Squash merges share file bytes but not commit ancestry. Connect two
	// revisions only where the same ID exists on both sides of a change.
	// An independent creation of that number has no such link.
	const links = new Map<string, string>();
	function origin(item: T): string | undefined {
		if (!item.fileRevision) return;
		let root = item.fileRevision;
		let next = links.get(root);
		while (next) {
			root = next;
			next = links.get(root);
		}
		if (root !== item.fileRevision) links.set(item.fileRevision, root);
		return root;
	}
	function edge(parent: RecordCommit["parents"][number]) {
		const before = index(parent.before);
		const after = index(parent.after);
		for (const [id, current] of after) {
			const previous = before.get(id);
			if (!previous) continue;
			const from = origin(previous);
			const to = origin(current);
			if (from && to && from !== to) links.set(to, from);
		}
		return { id: parent.id, before, after };
	}
	const commits = new Map(steps.map((step) => [step.id, { time: step.time, parents: step.parents.map(edge) }]));
	const memo = new Map<string, V>();
	// Skip unchanged commits and evaluate changed parents first. An iterative
	// walk also handles thousands of consecutive edits to one record.
	function changed(commit: string, id: string) {
		let cursor = commit;
		while (cursor) {
			const step = commits.get(cursor);
			const first = step?.parents[0];
			if (!step || !first) return;
			const item = first.after.get(id);
			if (item) return { key: `${cursor}/${id}`, step, item };
			if (first.before.has(id)) return;
			cursor = first.id;
		}
	}
	function lookup(commit: string, id: string): V | undefined {
		const tip = changed(commit, id);
		if (!tip) return;
		const pending = [tip];
		while (pending.length) {
			const node = pending.at(-1);
			if (!node) break;
			if (memo.has(node.key)) {
				pending.pop();
				continue;
			}
			const parents: V[] = [];
			let ready = true;
			for (const parent of node.step.parents) {
				const previous = parent.before.get(id) ?? (!parent.after.has(id) ? node.item : undefined);
				if (!previous) continue;
				const prior = changed(parent.id, id);
				const cached = prior && memo.get(prior.key);
				if (prior && !cached) {
					pending.push(prior);
					ready = false;
					break;
				}
				parents.push(cached ?? version(previous, [], 0, origin(previous)));
			}
			if (!ready) continue;
			memo.set(node.key, version(node.item, parents, node.step.time, origin(node.item)));
			pending.pop();
		}
		return memo.get(tip.key);
	}
	return lookup;
}
