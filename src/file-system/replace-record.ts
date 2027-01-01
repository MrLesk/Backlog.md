import { rename } from "node:fs/promises";
import { toNamespacedPath } from "node:path";

const REPLACE_TIMEOUT_MS = 500;

/** Publish without deleting the old name or changing the bytes held by a reader. */
export async function replaceRecordFile(
	temp: string,
	destination: string,
	verifyRetry?: () => Promise<void>,
	attempt = tryReplace,
): Promise<void> {
	const deadline = verifyRetry ? performance.now() + REPLACE_TIMEOUT_MS : Number.POSITIVE_INFINITY;
	const refusal = await attempt(temp, destination, deadline);
	if (!refusal) return;
	if (!verifyRetry) throw refusal;

	// A reader that denies delete sharing can block both Windows rename operations.
	// Keep the first error if it never closes, and never publish after a slow check.
	for (let delay = 10; performance.now() + delay < deadline; delay = Math.min(delay * 2, 50)) {
		await Bun.sleep(delay);
		if (performance.now() >= deadline) break;
		await verifyRetry();
		if (performance.now() >= deadline) break;
		if (!(await attempt(temp, destination, deadline))) return;
	}
	throw refusal;
}

/** Return the original rename error only when both Windows operations refused replacement. */
async function tryReplace(
	temp: string,
	destination: string,
	deadline: number,
): Promise<NodeJS.ErrnoException | undefined> {
	try {
		await rename(temp, destination);
	} catch (error) {
		const refusal = error as NodeJS.ErrnoException;
		const { code } = refusal;
		if (process.platform !== "win32" || (code !== "EPERM" && code !== "EACCES")) throw error;
		// Windows normally refuses to replace an open destination. FileRenameInfoEx
		// lets existing readers finish on their original handle in a single rename.
		if (!(await replaceOpenFile(temp, destination, deadline))) return refusal;
	}
}

async function replaceOpenFile(temp: string, destination: string, deadline: number): Promise<boolean> {
	const { dlopen } = await import("bun:ffi");
	const kernel = dlopen("kernel32.dll", {
		CreateFileW: { args: ["ptr", "u32", "u32", "ptr", "u32", "u32", "ptr"], returns: "u64" },
		SetFileInformationByHandle: { args: ["u64", "u32", "ptr", "u32"], returns: "i32" },
		CloseHandle: { args: ["u64"], returns: "i32" },
	});
	const { CreateFileW, SetFileInformationByHandle, CloseHandle } = kernel.symbols;
	try {
		// Open just the temporary file with DELETE access, share all, OPEN_EXISTING.
		const name = Buffer.from(`${toNamespacedPath(temp)}\0`, "utf16le");
		const handle = CreateFileW(name, 0x10000, 7, null, 3, 0, null);
		if (handle === 0xffffffffffffffffn) return false;
		try {
			// FILE_RENAME_INFO on both Windows targets has a null, aligned 64-bit
			// RootDirectory followed by a byte count and the absolute UTF-16 name.
			const path = Buffer.from(toNamespacedPath(destination), "utf16le");
			const info = Buffer.alloc(24 + path.length);
			info.writeUInt32LE(0x1 | 0x2, 0); // REPLACE_IF_EXISTS | POSIX_SEMANTICS
			info.writeUInt32LE(path.length, 16);
			path.copy(info, 20);
			const fileRenameInfoEx = 22;
			if (performance.now() >= deadline) return false;
			return SetFileInformationByHandle(handle, fileRenameInfoEx, info, info.length) !== 0;
		} finally {
			CloseHandle(handle);
		}
	} finally {
		kernel.close();
	}
}
