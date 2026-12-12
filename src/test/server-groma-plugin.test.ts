import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { GROMA_PLUGIN_PREFIX, GromaPluginHost } from "../server/groma-plugin.ts";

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
