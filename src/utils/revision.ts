import { RecordRefusedError } from "./entity-id.ts";

/**
 * A short fingerprint of a text: the same text always has the same revision, and a changed text has another one.
 * People and agents copy revisions from one command to the next, so they have only 12 characters. Every revision that
 * is compared with another one must come from this function.
 */
export function getRevision(text: string): string {
	// The browser bundle contains this file through task-detail.ts, but only the server and the CLI call this function.
	// An import of `node:crypto` would add 500 KB to the bundle.
	return new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 12);
}

/** The record changed after the caller read it. Saving the caller's edit could remove the newer text. */
export class RecordChangedError extends RecordRefusedError {
	/** `record` is the record as the message names it, for example "Task TASK-7". */
	constructor(record: string) {
		super(`${record} has changed since it was read. Nothing was saved. Read it again before you repeat the edit.`);
		this.name = "RecordChangedError";
	}
}

/**
 * Refuses an edit when the caller read an older version. Without an `expected` revision, there is nothing to check.
 * Read the current version and call this under the lock of the record, before the first change.
 */
export function assertRevision(record: string, current: string | undefined, expected: string | undefined): void {
	if (expected !== undefined && expected !== current) throw new RecordChangedError(record);
}
