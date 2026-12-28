import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";

function stateDirectory(): string {
	const state = process.env.XDG_STATE_HOME || (process.platform === "win32" && process.env.LOCALAPPDATA);
	return join(state && isAbsolute(state) ? state : join(homedir(), ".local", "state"), "backlog.md");
}

export function readPreference(name: string): string | undefined {
	try {
		return readFileSync(join(stateDirectory(), name), "utf8");
	} catch {
		return undefined;
	}
}

export function savePreference(name: string, value: string): void {
	try {
		const directory = stateDirectory();
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		const file = join(directory, name);
		const temporary = `${file}.${process.pid}`;
		writeFileSync(temporary, value, { mode: 0o600 });
		renameSync(temporary, file);
	} catch {
		// A read-only home directory must not prevent opening a project.
	}
}

export function rememberOpenedRoot(root: string): void {
	savePreference("last-opened", root);
}

export async function lastOpenedRoot(): Promise<string | undefined> {
	const root = readPreference("last-opened");
	try {
		if (!root || !isAbsolute(root) || !resolveBacklogDirectory(root).configPath) return;
		// A deleted project must not reopen an enclosing project instead.
		if ((await findBacklogContext(root))?.root === root) return root;
	} catch {
		// The folder or its configuration may no longer be readable.
	}
}
