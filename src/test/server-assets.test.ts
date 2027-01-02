import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rename, symlink } from "node:fs/promises";
import { join } from "node:path";
import { FileSystem } from "../file-system/operations.ts";
import { BacklogServer } from "../server/index.ts";
import { createUniqueTestDir, retry, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
let assetsDir: string;
let server: BacklogServer | null = null;
let serverPort = 0;

async function fetchWithTimeout(path: string, timeoutMs = 1000): Promise<Response> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(`http://127.0.0.1:${serverPort}${path}`, { signal: controller.signal });
	} finally {
		clearTimeout(timeout);
	}
}

describe("BacklogServer asset serving", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("server-assets");
		const filesystem = new FileSystem(TEST_DIR);
		await filesystem.ensureBacklogStructure();

		// ensure config so server starts cleanly
		await filesystem.saveConfig({
			projectName: "Server Assets",
			statuses: ["To Do", "In Progress", "Done"],
			labels: [],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
		});

		// create backlog/assets and nested dirs
		assetsDir = join(filesystem.backlogDir, "assets");
		await mkdir(join(assetsDir, "images"), { recursive: true });
		await mkdir(join(assetsDir, "docs"), { recursive: true });

		// write a small test asset and a text file
		await Bun.write(join(assetsDir, "images", "test.png"), "PNGTEST");
		await Bun.write(join(assetsDir, "docs", "readme.txt"), "Hello assets\n");

		server = new BacklogServer(TEST_DIR);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).not.toBeNull();
		serverPort = port ?? 0;

		// wait for server to be reachable
		await retry(
			async () => {
				const res = await fetchWithTimeout("/api/status", 500);
				if (!res.ok) throw new Error("server not ready");
				return true;
			},
			10,
			50,
		);
	});

	afterEach(async () => {
		if (server) {
			await server.stop();
			server = null;
		}
		await safeCleanup(TEST_DIR);
	});

	it("serves existing image assets with appropriate Content-Type and body", async () => {
		const res = await fetchWithTimeout("/assets/images/test.png");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("image/png");
		expect(res.headers.get("cache-control")).toBeNull();
		const body = await res.text();
		expect(body).toBe("PNGTEST");
	});

	it("serves text files with text/plain Content-Type", async () => {
		const res = await fetchWithTimeout("/assets/docs/readme.txt");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("text/plain");
		const body = await res.text();
		expect(body).toBe("Hello assets\n");
	});

	it("returns 404 for missing files", async () => {
		const res = await fetchWithTimeout("/assets/images/missing.png");
		expect(res.status).toBe(404);
	});

	it("refuses a linked directory outside assets, including a linked assets root", async () => {
		const other = join(TEST_DIR, "other");
		await Bun.write(join(other, "note.txt"), "Other files");
		await symlink(other, join(assetsDir, "linked"), "junction");
		expect((await fetchWithTimeout("/assets/linked/note.txt")).status).toBe(404);

		await rename(assetsDir, join(TEST_DIR, "original"));
		await symlink(other, assetsDir, "junction");
		expect((await fetchWithTimeout("/assets/note.txt")).status).toBe(404);
	});

	it.skipIf(process.platform === "win32")("serves only file links that resolve inside assets", async () => {
		await Bun.write(join(TEST_DIR, "note.txt"), "Other files");
		await symlink(join(TEST_DIR, "note.txt"), join(assetsDir, "outside.txt"));
		await symlink("missing.txt", join(assetsDir, "broken.txt"));
		await symlink("loop.txt", join(assetsDir, "loop.txt"));

		for (const name of ["outside.txt", "broken.txt", "loop.txt"]) {
			expect((await fetchWithTimeout(`/assets/${name}`)).status).toBe(404);
		}

		const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
		await Bun.write(join(assetsDir, "images", "drawing"), svg);
		await symlink("images/drawing", join(assetsDir, "diagram.svg"));
		const response = await fetchWithTimeout("/assets/diagram.svg");
		expect(response.headers.get("content-type")).toBe("image/svg+xml");
		expect(response.headers.get("content-security-policy")).toBe("sandbox");
		expect(response.headers.get("x-content-type-options")).toBe("nosniff");
		expect(await response.text()).toBe(svg);
	});

	it("rejects path traversal attempts with 404", async () => {
		// attempt to escape assets via ..
		const res = await fetchWithTimeout("/assets/../config.yml");
		expect(res.status).toBe(404);

		// encoded traversal
		const res2 = await fetchWithTimeout("/assets/%2e%2e/config.yml");
		expect(res2.status).toBe(404);
	});
});
