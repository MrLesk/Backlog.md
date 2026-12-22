import { relative, resolve } from "node:path";
import type { Task } from "../../types/index.ts";
import { copyToClipboard } from "../../utils/clipboard.ts";
import type { ScreenInterface } from "../tui.ts";
import { openSingleSelectFilterPopup } from "./filter-popup.ts";

/** Lets the user pick a reference to a task, such as the path of its file, and copies it to the clipboard. */
export async function openTaskYankPopup(options: {
	screen: ScreenInterface;
	task: Task;
	projectRoot: string;
	repositoryRoot: string | null;
	/** The menu offers a GitHub URL only when there is one. */
	githubUrl?: string | null;
	onFeedback: (message: string, success: boolean) => void;
	copy?: typeof copyToClipboard;
}): Promise<void> {
	const { screen, task, projectRoot, repositoryRoot, githubUrl, onFeedback, copy = copyToClipboard } = options;
	const absolutePath = task.filePath ? resolve(projectRoot, task.filePath) : null;
	const relativePath = absolutePath && repositoryRoot ? relative(repositoryRoot, absolutePath) : null;
	const references = [
		{ key: "Y", label: "Task ID", text: task.id },
		{ key: "R", label: "Repository-relative path", text: relativePath },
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
