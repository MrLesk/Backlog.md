import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { JSDOM } from "jsdom";
import type { MermaidConfig } from "mermaid";
import { renderMermaidIn } from "../web/utils/mermaid";

// The color tokens of the web UI as the stylesheet defines them: light in its @theme block, dark under .dark.
const stylesheet = readFileSync(join(import.meta.dir, "../web/styles/source.css"), "utf8");
const lightTokens = stylesheet.match(/@theme static \{([^}]*)\}/)?.[1] ?? "";
const darkTokens = stylesheet.match(/^\.dark \{([^}]*)\}/m)?.[1] ?? "";

function colorValues(tokens: string): Set<string> {
	return new Set(Array.from(tokens.matchAll(/--color-[\w-]+:\s*([^;]+);/g), ([, value]) => (value ?? "").trim()));
}

/** What renderMermaidIn hands to Mermaid's initialize, as far as these tests read it. */
type Initialization = { theme: string; themeVariables: Record<string, string> };

let dom: JSDOM;

function createContainerWithMermaid(code = "graph TD\nA --> B") {
	const container = dom.window.document.createElement("div");
	const pre = dom.window.document.createElement("pre");
	const codeEl = dom.window.document.createElement("code");
	codeEl.className = "language-mermaid";
	codeEl.textContent = code;
	pre.appendChild(codeEl);
	container.appendChild(pre);
	dom.window.document.body.appendChild(container);
	return { container, codeEl };
}

/** Puts the stylesheet's color tokens on the test page as the app has them: light on :root, dark under .dark. */
function addColorTokens() {
	const style = dom.window.document.createElement("style");
	style.textContent = `:root {${lightTokens}} .dark {${darkTokens}}`;
	dom.window.document.head.append(style);
}

describe("renderMermaidIn", () => {
	beforeEach(async () => {
		const { JSDOM } = await import("jsdom");
		dom = new JSDOM("<!doctype html><html><body></body></html>");
		// attach globals
		// biome-ignore lint/suspicious/noExplicitAny: Testing environment setup
		globalThis.window = dom.window as any;
		// biome-ignore lint/suspicious/noExplicitAny: Testing environment setup
		globalThis.document = dom.window.document as any;
		// remove any mock if present
		// biome-ignore lint/suspicious/noExplicitAny: Mock cleanup
		delete (globalThis as any).__MERMAID_MOCK__;
	});

	afterEach(() => {
		// cleanup
		// biome-ignore lint/suspicious/noExplicitAny: Mock cleanup
		delete (globalThis as any).__MERMAID_MOCK__;
		// biome-ignore lint/suspicious/noExplicitAny: Testing environment cleanup
		delete (globalThis as any).window;
		// biome-ignore lint/suspicious/noExplicitAny: Testing environment cleanup
		delete (globalThis as any).document;
		dom.window.close();
	});

	it("draws in the stylesheet's colors of the theme on the page, again after switching from light to dark", async () => {
		addColorTokens();
		const initialized: Initialization[] = [];
		// biome-ignore lint/suspicious/noExplicitAny: Mock needed for testing
		(globalThis as any).__MERMAID_MOCK__ = {
			default: {
				// biome-ignore lint/suspicious/noExplicitAny: Mock signature flexibility
				run: async ({ nodes }: any) => {
					const el = nodes?.[0] || dom.window.document.querySelector(".mermaid");
					if (el) {
						el.innerHTML = "<svg><text>mock-run</text></svg>";
					}
				},
				initialize: (config: Initialization) => initialized.push(config),
			},
		};

		const { container } = createContainerWithMermaid();
		await renderMermaidIn(container as HTMLElement);

		const mermaidDiv = container.querySelector(".mermaid");
		expect(mermaidDiv).toBeTruthy();
		expect(mermaidDiv?.innerHTML).toContain("mock-run");

		// The theme toggle puts the dark class on <html> before the diagrams are drawn again.
		dom.window.document.documentElement.classList.add("dark");
		const next = createContainerWithMermaid();
		await renderMermaidIn(next.container as HTMLElement, "dark");
		expect(next.container.querySelector(".mermaid svg")).toBeTruthy();

		expect(initialized).toHaveLength(2);
		const [light, dark] = initialized as [Initialization, Initialization];
		expect([light.theme, dark.theme]).toEqual(["default", "dark"]);
		// Every color handed to Mermaid is a token value of the theme on the page.
		const lightColors = colorValues(lightTokens);
		const darkColors = colorValues(darkTokens);
		expect(Object.values(light.themeVariables).filter((color) => !lightColors.has(color))).toEqual([]);
		expect(Object.values(dark.themeVariables).filter((color) => !darkColors.has(color))).toEqual([]);
		expect(dark.themeVariables).not.toEqual(light.themeVariables);
	});

	it("keeps those colors when the real Mermaid applies them over its stock theme, in light and dark", async () => {
		// Mermaid's own core, which runs without a browser. Mermaid parses some of the colors to derive others and throws
		// on a notation it cannot read, such as oklch(); the diagrams would then stay code, and the colors below differ.
		const { default: mermaid } = await import("mermaid");
		addColorTokens();
		const handed: Record<string, string>[] = [];
		const applied: Record<string, string>[] = [];
		// biome-ignore lint/suspicious/noExplicitAny: Mock needed for testing
		(globalThis as any).__MERMAID_MOCK__ = {
			default: {
				run: async () => {},
				initialize: (config: MermaidConfig) => {
					handed.push(config.themeVariables);
					mermaid.initialize(config);
					applied.push(mermaid.mermaidAPI.getConfig().themeVariables);
				},
			},
		};

		await renderMermaidIn(createContainerWithMermaid().container as HTMLElement);
		dom.window.document.documentElement.classList.add("dark");
		await renderMermaidIn(createContainerWithMermaid().container as HTMLElement, "dark");

		expect(applied).toHaveLength(2);
		const [handedLight, handedDark] = handed as [Record<string, string>, Record<string, string>];
		const [appliedLight, appliedDark] = applied as [Record<string, string>, Record<string, string>];
		expect(appliedLight).toMatchObject(handedLight);
		expect(appliedDark).toMatchObject(handedDark);
	});

	it("falls back to render API when run is not available", async () => {
		// biome-ignore lint/suspicious/noExplicitAny: Mock needed for testing
		(globalThis as any).__MERMAID_MOCK__ = {
			default: {
				render: async (_id: string, _txt: string) => ({
					svg: "<svg>rendered</svg>",
				}),
				initialize: () => {},
			},
		};

		const { container } = createContainerWithMermaid();
		await renderMermaidIn(container as HTMLElement);

		const mermaidDiv = container.querySelector(".mermaid");
		expect(mermaidDiv).toBeTruthy();
		expect(mermaidDiv?.innerHTML).toContain("rendered");
	});

	it("hands tag-like text to mermaid as text instead of HTML", async () => {
		let received = "";
		// biome-ignore lint/suspicious/noExplicitAny: Mock needed for testing
		(globalThis as any).__MERMAID_MOCK__ = {
			default: {
				// biome-ignore lint/suspicious/noExplicitAny: Mock signature flexibility
				run: async ({ nodes }: any) => {
					received = nodes[0].textContent;
				},
				initialize: () => {},
			},
		};

		const { container } = createContainerWithMermaid('graph TD\nA["<img src=x onerror=alert(1)> view <id>"] --> B');
		await renderMermaidIn(container as HTMLElement);

		expect(received).toBe('graph TD\nA["&lt;img src=x onerror=alert(1)> view &lt;id>"] --> B');
	});

	it("does not throw when mermaid is missing", async () => {
		const { container } = createContainerWithMermaid();
		await expect(renderMermaidIn(container as HTMLElement)).resolves.toBeUndefined();
		const mermaidDiv = container.querySelector(".mermaid");
		expect(mermaidDiv).toBeTruthy();
	});
});
