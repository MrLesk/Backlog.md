import { existsSync, readFileSync } from "node:fs";
import { realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { DEFAULT_WORKSPACE_FILE } from "./workspace.ts";

/** Workspace agent setup writes only the selected filename, alongside the manifest. Member projects have no locator. */
const WORKSPACE_LOCATOR = ".backlog-workspace";

export function workspaceFileAt(directory: string): string | null {
	const standard = join(directory, DEFAULT_WORKSPACE_FILE);
	const locator = join(directory, WORKSPACE_LOCATOR);
	if (!existsSync(locator)) return existsSync(standard) ? standard : null;
	const name = readFileSync(locator, "utf8").replace(/\r?\n$/, "");
	if (!name || name === "." || name === ".." || basename(name) !== name) {
		throw new Error(`Invalid ${locator}: expected a workspace filename in this folder.`);
	}
	if (name !== DEFAULT_WORKSPACE_FILE && existsSync(standard)) {
		throw new Error(
			`Both ${standard} and ${locator} select a workspace. Keep one default or use --workspace-file <path>.`,
		);
	}
	return join(directory, name);
}

/** Refuse to redirect startup instructions that already belong to a different workspace in the same folder. */
export async function rememberWorkspaceFile(file: string): Promise<void> {
	const directory = dirname(file);
	const existing = workspaceFileAt(directory);
	if (!existing) {
		try {
			await writeFile(join(directory, WORKSPACE_LOCATOR), `${basename(file)}\n`, { flag: "wx" });
			return;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		}
	}
	const selected = existing ?? workspaceFileAt(directory);
	if (!selected || (await realpath(selected)) !== (await realpath(file))) {
		throw new Error(
			`This folder already opens ${selected}. Use a separate workspace folder to install startup instructions for ${file}.`,
		);
	}
}
