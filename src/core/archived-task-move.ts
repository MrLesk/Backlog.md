import { copyFile, lstat, open, readlink, realpath, symlink, unlink } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { installFileNoReplace } from "./duplicate-task-repair.ts";

/**
 * `link` answers with one of these when the filesystem has no hard links or the folders are on two
 * filesystems. EPERM is in the list because that is how FAT and some network filesystems say "no
 * hard links"; when it is a real permission problem, the copy fails for the same reason.
 */
const HARD_LINK_UNAVAILABLE = new Set(["EXDEV", "EPERM", "ENOTSUP", "EOPNOTSUPP"]);

/** The file operations a move is made of. A test passes its own to stand in for one that fails. */
export interface MoveFileOperations {
	link: (sourcePath: string, targetPath: string) => Promise<void>;
	copyFile: (sourcePath: string, targetPath: string) => Promise<void>;
	unlink: (path: string) => Promise<void>;
}

/**
 * Move one record file to another folder without ever replacing a file that is already there. It
 * fails with EEXIST when the target name is taken. Tasks and documents move between their own
 * folder and the archive through this function.
 *
 * Demotion is not a move: it rewrites the task into a new draft file.
 *
 * Title changes use `writeRecordFile` in `src/file-system/operations.ts`. It handles names that
 * differ only in letter case on a case-insensitive file system. This function would refuse the
 * new spelling as already taken.
 *
 * The record is one file before the move and one file after it, also when the move fails: the
 * target is created first, under a name that was free, and the source is removed last. If anything
 * fails in between, the target is removed again and the source is still the record. Two files for
 * one record would make every read of its ID ambiguous, so if the target cannot be removed either,
 * the error names it as the file to delete by hand.
 *
 * A regular file is hard-linked under its new name. Where a hard link is not possible, the name is
 * claimed with an empty file first and the content is copied into it. A symbolic link is recreated
 * rather than followed, so the record stays a link to the same file; a relative link is rewritten,
 * because the path it stores is resolved from the directory the link itself lives in.
 */
export async function moveWithoutReplacing(
	sourcePath: string,
	targetPath: string,
	operations: Partial<MoveFileOperations> = {},
): Promise<void> {
	const files: MoveFileOperations = { link: installFileNoReplace, copyFile, unlink, ...operations };
	const source = await lstat(sourcePath);
	let contentMissing = false;

	// Each of these creates the target or fails with EEXIST because the name is taken.
	if (source.isSymbolicLink()) {
		const linkTarget = await readlink(sourcePath);
		const sourceDirectory = await realpath(dirname(sourcePath));
		const targetDirectory = await realpath(dirname(targetPath));
		await symlink(
			isAbsolute(linkTarget) ? linkTarget : relative(targetDirectory, resolve(sourceDirectory, linkTarget)),
			targetPath,
		);
	} else {
		try {
			await files.link(sourcePath, targetPath);
		} catch (error) {
			if (!HARD_LINK_UNAVAILABLE.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
			// Writable even for a read-only source, so the copy can fill it; copyFile then gives it the source's mode.
			await (await open(targetPath, "wx", (source.mode & 0o777) | 0o200)).close();
			contentMissing = true;
		}
	}

	// The target exists and this call created it, so the name is this call's own to remove.
	try {
		if (contentMissing) await files.copyFile(sourcePath, targetPath);
		await files.unlink(sourcePath);
	} catch (error) {
		// The failure above is the one to report. If the target cannot be removed either, two files
		// are left for one record, so the report also names the target as the file to delete.
		try {
			await files.unlink(targetPath);
		} catch {
			const reason = error instanceof Error ? error.message : String(error);
			throw new Error(
				`${reason}\nThe second file this move created at ${targetPath} could not be removed. Delete that file by hand.`,
				{ cause: error },
			);
		}
		throw error;
	}
}
