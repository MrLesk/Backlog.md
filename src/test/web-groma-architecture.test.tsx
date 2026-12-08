import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import ArchitecturePage from "../web/components/ArchitecturePage.tsx";
import SideNavigation from "../web/components/SideNavigation.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import type { GromaStatusResponse } from "../web/lib/api.ts";

const originalFetch = globalThis.fetch;
const globals = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"Node",
	"Element",
	"HTMLElement",
	"HTMLIFrameElement",
	"Event",
	"CustomEvent",
	"IS_REACT_ACT_ENVIRONMENT",
];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Node = dom.window.Node;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLIFrameElement = dom.window.HTMLIFrameElement;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	dom.window.matchMedia = ((query: string) => ({
		matches: query.includes("dark"),
		media: query,
		onchange: null,
		addListener: () => {},
		removeListener: () => {},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => false,
	})) as unknown as typeof window.matchMedia;
});

afterEach(() => {
	act(() => {
		root?.unmount();
	});
	root = undefined;
	dom?.window.close();
	dom = undefined;
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else delete (globalThis as Record<string, unknown>)[name];
	}
});

function renderWithProviders(ui: ReactNode, initialTheme: "light" | "dark" = "dark") {
	localStorage.setItem("backlog-theme", initialTheme);
	const container = document.getElementById("root")!;
	root = createRoot(container);
	return act(async () => {
		root!.render(
			<MemoryRouter initialEntries={["/architecture"]}>
				<I18nProvider>
					<ThemeProvider>
						<BrowserAccessProvider>{ui}</BrowserAccessProvider>
					</ThemeProvider>
				</I18nProvider>
			</MemoryRouter>,
		);
	});
}

describe("Architecture navigation and Groma onboarding states", () => {
	it("always shows Architecture in SideNavigation on live sessions", async () => {
		globalThis.fetch = (async () => new Response(JSON.stringify({ version: "2.0.0" }))) as unknown as typeof fetch;
		await renderWithProviders(<SideNavigation hasArchitecture={false} />);
		const links = [...document.querySelectorAll("a")].map((link) => link.textContent?.trim());
		expect(links).toContain("Architecture");
	});

	it("shows the global install card when groma CLI is missing and runs global install on click", async () => {
		let currentStatus: GromaStatusResponse = {
			cliInstalled: false,
			architectureInitialized: false,
			running: false,
			canInstall: true,
			installer: {
				detectedSource: "bun",
				manager: "bun",
				command: "bun add -g groma.md",
			},
			releasesUrl: "https://github.com/MrLesk/groma.md/releases/latest",
		};
		let installCalled = false;

		globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url.startsWith("/api/groma/install") && init?.method === "POST") {
				installCalled = true;
				currentStatus = { ...currentStatus, cliInstalled: true };
				return new Response(
					JSON.stringify({
						success: true,
						command: "bun add -g groma.md",
						output: "installed groma.md",
						status: currentStatus,
					}),
				);
			}
			return new Response(JSON.stringify(currentStatus));
		}) as unknown as typeof fetch;

		await renderWithProviders(<ArchitecturePage />, "dark");

		expect(document.querySelector("iframe")).toBeNull();
		expect(document.body.textContent).toContain("bun add -g groma.md");

		const installButton = [...document.querySelectorAll("button")].find((btn) =>
			btn.textContent?.includes("Install Groma"),
		);
		expect(installButton).toBeDefined();

		await act(async () => {
			installButton!.click();
		});
		expect(installCalled).toBe(true);
		// After CLI installation on an uninitialized repo, user sees the Set up architecture map CTA without eager iframe spawn.
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.body.textContent).toContain("Set up architecture map");

		const setupButton = [...document.querySelectorAll("button")].find((btn) =>
			btn.textContent?.includes("Set up architecture map"),
		);
		expect(setupButton).toBeDefined();

		await act(async () => {
			setupButton!.click();
		});
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=backlog&theme=backlog-dark");
	});

	it("opens initialized repositories directly with backlog-light when Backlog is in light mode", async () => {
		const readyStatus: GromaStatusResponse = {
			cliInstalled: true,
			architectureInitialized: true,
			running: true,
			canInstall: true,
			installer: {
				detectedSource: "npm",
				manager: "npm",
				command: "npm install -g groma.md",
			},
			releasesUrl: "https://github.com/MrLesk/groma.md/releases/latest",
		};
		globalThis.fetch = (async () => new Response(JSON.stringify(readyStatus))) as unknown as typeof fetch;

		await renderWithProviders(<ArchitecturePage />, "light");
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=backlog&theme=backlog-light");
	});
});
