import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { GROMA_PLUGIN_PREFIX, GromaPluginHost } from "../server/groma-plugin.ts";
import { createTestDirOutsideRepository, safeCleanup, waitUntil } from "./test-utils.ts";

const pluginUrl = `http://localhost:6420${GROMA_PLUGIN_PREFIX}`;
const viewerOrigin = "http://127.0.0.1:4123";

function createProxy() {
	const host = new GromaPluginHost(
		".",
		() => null,
		() => [],
	);
	const startup = host as unknown as { ensureGromaStarted(): Promise<string> };
	const start = spyOn(startup, "ensureGromaStarted").mockResolvedValue(viewerOrigin);
	const upstream = spyOn(globalThis, "fetch").mockResolvedValue(new Response("map"));
	return { host, start, upstream };
}

describe("embedded Groma requests", () => {
	afterEach(() => {
		mock.restore();
	});

	it("checks the active Groma web options again after an upgrade and keeps themes optional", async () => {
		const root = await createTestDirOutsideRepository("groma-options");
		const originalBin = process.env.GROMA_BIN;
		const host = new GromaPluginHost(
			root,
			() => null,
			() => [],
		);
		try {
			process.env.GROMA_BIN = "none";
			expect(await host.getStatus()).toMatchObject({ cliInstalled: false, needsUpgrade: false });

			const cli = join(root, "groma.js");
			process.env.GROMA_BIN = `bun ${cli}`;
			await Bun.write(cli, 'console.log("  --theme-file <path>\\n  --no-scan-cache");');
			expect(await host.getStatus()).toMatchObject({ cliInstalled: true, needsUpgrade: true });
			const response = await host.proxyRequest(new Request(`${pluginUrl}/`));
			expect(response.status).toBe(503);
			expect(await response.text()).toContain("--no-scan");

			await Bun.write(cli, 'console.log("  --no-scan  Open without scanning");');
			expect(await host.getStatus()).toMatchObject({ cliInstalled: true, needsUpgrade: false });
		} finally {
			if (originalBin === undefined) delete process.env.GROMA_BIN;
			else process.env.GROMA_BIN = originalBin;
			await safeCleanup(root);
		}
	});

	it.each(["discovery", "startup"])("stops the viewer and removes its themes during Groma %s", async (phase) => {
		const root = await createTestDirOutsideRepository("groma-stop");
		const originalBin = process.env.GROMA_BIN;
		const host = new GromaPluginHost(
			root,
			() => 6420,
			() => [],
		);
		try {
			const cli = join(root, "groma.js");
			const started = join(root, "started");
			await Bun.write(
				cli,
				`if (process.argv.includes("--help")) {
	console.log("--no-scan --theme-file");
} else {
	await Bun.write("started", process.argv[process.argv.indexOf("--theme-file") + 1]);
	process.stdin.resume();
}`,
			);
			process.env.GROMA_BIN = `bun ${cli}`;
			expect(await host.getStatus()).toMatchObject({ cliInstalled: true, needsUpgrade: false });
			const request = host.proxyRequest(new Request(`${pluginUrl}/`));
			let themeDirectory: string | undefined;
			if (phase === "startup") {
				await waitUntil(() => Bun.file(started).size > 0, "Groma to receive its theme files");
				const theme = await Bun.file(started).text();
				expect(existsSync(theme)).toBe(true);
				themeDirectory = dirname(theme);
			}
			await host.stop();
			expect((await request).status).toBe(503);
			if (themeDirectory) expect(existsSync(themeDirectory)).toBe(false);
			else expect(existsSync(started)).toBe(false);
		} finally {
			await host.stop();
			if (originalBin === undefined) delete process.env.GROMA_BIN;
			else process.env.GROMA_BIN = originalBin;
			await safeCleanup(root);
		}
	});

	it.each([
		{ options: "--no-scan --host", startedWith: ["web", "--port", "0", "--no-scan", "--host", "127.0.0.1"] },
		{ options: "--no-scan", startedWith: ["web", "--port", "0", "--no-scan"] },
	])("keeps the viewer on this computer when Groma can set its host: %j", async ({ options, startedWith }) => {
		const root = await createTestDirOutsideRepository("groma-host");
		const originalBin = process.env.GROMA_BIN;
		const host = new GromaPluginHost(
			root,
			() => null,
			() => [],
		);
		try {
			const cli = join(root, "groma.js");
			const started = join(root, "started");
			await Bun.write(
				cli,
				`if (process.argv.includes("--help")) {
	console.log("${options}");
} else {
	await Bun.write("started", JSON.stringify(process.argv.slice(2)));
	process.stdin.resume();
}`,
			);
			process.env.GROMA_BIN = `bun ${cli}`;
			const request = host.proxyRequest(new Request(`${pluginUrl}/`));
			await waitUntil(() => Bun.file(started).size > 0, "Groma to receive its options");
			expect(await Bun.file(started).json()).toEqual(startedWith);
			await host.stop();
			await request;
		} finally {
			await host.stop();
			if (originalBin === undefined) delete process.env.GROMA_BIN;
			else process.env.GROMA_BIN = originalBin;
			await safeCleanup(root);
		}
	});

	it.each(["//other.invalid/", "/\\other.invalid/"])(
		"rejects ambiguous paths before contacting the viewer (%s)",
		async (path) => {
			const { host, start, upstream } = createProxy();
			const response = await host.proxyRequest(new Request(pluginUrl + path));

			expect(response.status).toBe(400);
			expect(start).not.toHaveBeenCalled();
			expect(upstream).not.toHaveBeenCalled();
		},
	);

	it.each([
		["/projects/storefront/events", "*/*"],
		["/startup-events", "text/event-stream"],
	])("keeps both sides of %s open while idle until the browser disconnects", async (path, accept) => {
		const { host, upstream } = createProxy();
		const disableTimeout = mock(() => {});
		const browser = new AbortController();
		const request = new Request(pluginUrl + path, { headers: { Accept: accept }, signal: browser.signal });
		await host.proxyRequest(request, disableTimeout);

		expect(disableTimeout).toHaveBeenCalledWith(request);
		const options = upstream.mock.calls[0]?.[1];
		expect(options).toHaveProperty("timeout", false);
		expect(options?.signal?.aborted).toBe(false);
		browser.abort();
		expect(options?.signal?.aborted).toBe(true);
	});

	it("keeps the active viewer origin and preserves the project path and query", async () => {
		const { host, upstream } = createProxy();
		const path = "/projects/storefront/?embed=backlog&component=shop%3A%3Acart";
		const response = await host.proxyRequest(new Request(pluginUrl + path));

		const [url, options] = upstream.mock.calls[0] ?? [];
		expect(String(url)).toBe(viewerOrigin + path);
		expect(options?.redirect).toBe("manual");
		expect(options).not.toHaveProperty("timeout", false);
		expect(await response.text()).toBe("map");
	});
});
