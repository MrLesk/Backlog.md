import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { join } from "node:path";
import { GROMA_PLUGIN_PREFIX, GromaPluginHost } from "../server/groma-plugin.ts";
import { createTestDirOutsideRepository, safeCleanup } from "./test-utils.ts";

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

	it("keeps the active viewer origin and preserves the project path and query", async () => {
		const { host, upstream } = createProxy();
		const path = "/projects/storefront/?embed=backlog&component=shop%3A%3Acart";
		const response = await host.proxyRequest(new Request(pluginUrl + path));

		const [url, options] = upstream.mock.calls[0] ?? [];
		expect(String(url)).toBe(viewerOrigin + path);
		expect(options?.redirect).toBe("manual");
		expect(await response.text()).toBe("map");
	});
});
