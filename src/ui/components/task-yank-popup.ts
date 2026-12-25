import { resolve } from "node:path";
import type { Core } from "../../core/backlog.ts";
import type { Task } from "../../types/index.ts";
import { copyToClipboard } from "../../utils/clipboard.ts";
import type { ScreenInterface } from "../tui.ts";
import { openSingleSelectFilterPopup } from "./filter-popup.ts";

/** Lets the user pick a reference to a task, such as the path of its file, and copies it to the clipboard. */
export async function openTaskYankPopup(options: {
	screen: ScreenInterface;
	core: Core;
	task: Task;
	onFeedback: (message: string, success: boolean) => void;
	copy?: typeof copyToClipboard;
}): Promise<void> {
	const { screen, core, task, onFeedback, copy = copyToClipboard } = options;
	const absolutePath = task.filePath ? resolve(core.filesystem.rootDir, task.filePath) : null;
	const repositoryPath = absolutePath && (await core.git.getRepositoryRelativePath(absolutePath));
	const githubUrl = repositoryPath && (await core.git.getGitHubFileUrl(repositoryPath));
	const references = [
		{ key: "Y", label: "Task ID", text: task.id },
		{ key: "R", label: "Repository-relative path", text: repositoryPath },
		{ key: "A", label: "Absolute path", text: absolutePath },
		...(githubUrl ? [{ key: "G", label: "GitHub URL", text: githubUrl }] : []),
	];

	const chosenKey = await openSingleSelectFilterPopup({
		screen,
		title: "Copy Task Reference",
		choices: references.map(({ key, label }) => ({ key, label, value: key })),
		selectedValue: "Y",
	});
	const chosen = references.find(({ key }) => key === chosenKey);
	if (!chosen) return;

	if (!chosen.text) {
		onFeedback(`${chosen.label} is unavailable`, false);
		return;
	}
	const copied = await copy(chosen.text, screen);
	onFeedback(copied ? `${chosen.label} copied to clipboard` : "Failed to copy to clipboard", copied);
}
