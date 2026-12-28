import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";

function stateDirectory(): string {
	const state = process.env.XDG_STATE_HOME || (process.platform === "win32" && process.env.LOCALAPPDATA);
	return join(state && isAbsolute(state) ? state : join(homedir(), ".local", "state"), "backlog.md");
}

export function rememberOpenedRoot(root: string): void {
	try {
		const directory = stateDirectory();
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		const file = join(directory, "last-opened");
		const temporary = `${file}.${process.pid}`;
		writeFileSync(temporary, root, { mode: 0o600 });
		renameSync(temporary, file);
	} catch {
		// A read-only home directory must not prevent opening a project.
	}
}

export async function lastOpenedRoot(): Promise<string | undefined> {
	try {
		const root = readFileSync(join(stateDirectory(), "last-opened"), "utf8");
		if (!isAbsolute(root) || !resolveBacklogDirectory(root).configPath) return;
		// A deleted project must not reopen an enclosing project instead.
		if ((await findBacklogContext(root))?.root === root) return root;
	} catch {
		// The folder or its configuration may no longer be readable.
	}
}
