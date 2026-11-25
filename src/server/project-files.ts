import { realpath, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { isWithin } from "../utils/path-within.ts";

/**
 * The files of the project that the browser can reach: the file viewer of the task page and its Open in editor
 * action. A task names files by their path from the project root, so any regular file inside the project root can
 * be read, and nothing outside it. Anyone who can reach the browser server can use this, which is why the warning
 * for remote access (REMOTE_ACCESS_WARNING) names it.
 */

/** The largest file the viewer shows. A larger file gets a message with its size instead of its content. */
export const VIEWER_FILE_SIZE_LIMIT = 1024 * 1024;

/** Why a path is refused: the HTTP status of the answer and the message the page shows. */
type ProjectFileRefusal = { ok: false; status: 400 | 403 | 404 | 422; error: string };

type ProjectFile = { ok: true; filePath: string; size: number } | ProjectFileRefusal;

type ProjectFileText = { ok: true; content: string } | ProjectFileRefusal;

/**
 * The file that `path` names, as the path of the file on disk. A relative path is read from the project root and an
 * absolute path is used as written. The path is accepted only when it leads, after symbolic links and ".." are
 * resolved, to a regular file inside the project root: a link that leads out of the project is refused like a path
 * that does. A folder, a device or a named pipe is never opened.
 */
export async function resolveProjectFile(projectRoot: string, path: string): Promise<ProjectFile> {
	if (!path || path.includes("\0")) return { ok: false, status: 400, error: "The file path is empty or not valid." };

	let filePath: string;
	let size: number;
	let isFile: boolean;
	let isFolder: boolean;
	try {
		filePath = await realpath(resolve(projectRoot, path));
		const stats = await stat(filePath);
		size = stats.size;
		isFile = stats.isFile();
		isFolder = stats.isDirectory();
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || code === "ENOTDIR") {
			return { ok: false, status: 404, error: `${path} is not in this checkout.` };
		}
		if (code === "ELOOP") {
			return { ok: false, status: 422, error: `${path} cannot be opened: its symbolic links form a loop.` };
		}
		throw error;
	}

	if (!isWithin(await realpath(projectRoot), filePath)) {
		return { ok: false, status: 403, error: `${path} is outside the project folder.` };
	}
	if (isFolder) return { ok: false, status: 422, error: `${path} is a folder, not a file.` };
	if (!isFile) return { ok: false, status: 422, error: `${path} is not a regular file.` };
	return { ok: true, filePath, size };
}

/**
 * The text of the file that `path` names, for the file viewer. On top of the rules of resolveProjectFile, a file over
 * VIEWER_FILE_SIZE_LIMIT is refused before it is read, and so is a binary file, by Git's test: a NUL byte among its
 * first 8,000 bytes. Text is read as UTF-8.
 */
export async function readProjectFileText(projectRoot: string, path: string): Promise<ProjectFileText> {
	const file = await resolveProjectFile(projectRoot, path);
	if (!file.ok) return file;
	if (file.size > VIEWER_FILE_SIZE_LIMIT) {
		return {
			ok: false,
			status: 422,
			error: `${path} is ${formatMegabytes(file.size)}. The viewer shows files up to ${formatMegabytes(VIEWER_FILE_SIZE_LIMIT)}.`,
		};
	}
	const bytes = await Bun.file(file.filePath).bytes();
	if (bytes.subarray(0, 8000).includes(0)) {
		return { ok: false, status: 422, error: `${path} is a binary file, so the viewer does not show it.` };
	}
	return { ok: true, content: new TextDecoder().decode(bytes) };
}

/** A size in megabytes with one decimal, rounded up, so a file just over the limit never reads as the limit itself. */
function formatMegabytes(bytes: number): string {
	return `${Math.ceil((bytes / (1024 * 1024)) * 10) / 10} MB`;
}
