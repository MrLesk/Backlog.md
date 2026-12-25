import { rename } from "node:fs/promises";
import { toNamespacedPath } from "node:path";

/** Publish without deleting the old name or changing the bytes held by a reader. */
export async function replaceRecordFile(temp: string, destination: string): Promise<void> {
	try {
		await rename(temp, destination);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (process.platform !== "win32" || (code !== "EPERM" && code !== "EACCES")) throw error;
		// Windows normally refuses to replace an open destination. FileRenameInfoEx
		// lets existing readers finish on their original handle in a single rename.
		if (!(await replaceOpenFile(temp, destination))) throw error;
	}
}

async function replaceOpenFile(temp: string, destination: string): Promise<boolean> {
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
			return SetFileInformationByHandle(handle, fileRenameInfoEx, info, info.length) !== 0;
		} finally {
			CloseHandle(handle);
		}
	} finally {
		kernel.close();
	}
}
