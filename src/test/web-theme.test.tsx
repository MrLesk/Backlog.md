import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider, useTheme } from "../web/contexts/ThemeContext.tsx";

const GLOBALS = ["window", "document", "localStorage", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"] as const;

let dom: JSDOM | undefined;
let root: Root | undefined;
let savedGlobals: Array<[string, PropertyDescriptor | undefined]> = [];

function Harness() {
	const { theme, toggleTheme } = useTheme();
	return (
		<button type="button" data-theme={theme} onClick={toggleTheme}>
			{theme}
		</button>
	);
}

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
	savedGlobals = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
	Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
	Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
	Object.defineProperty(globalThis, "localStorage", { value: dom.window.localStorage, configurable: true, writable: true });
	Object.defineProperty(globalThis, "getComputedStyle", { value: dom.window.getComputedStyle.bind(dom.window), configurable: true, writable: true });
	const raf = (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number;
	const caf = (id: number) => clearTimeout(id);
	Object.defineProperty(dom.window, "requestAnimationFrame", { value: raf, configurable: true, writable: true });
	Object.defineProperty(dom.window, "cancelAnimationFrame", { value: caf, configurable: true, writable: true });
	Object.defineProperty(globalThis, "requestAnimationFrame", { value: raf, configurable: true, writable: true });
	Object.defineProperty(globalThis, "cancelAnimationFrame", { value: caf, configurable: true, writable: true });
	(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
	await act(async () => {
		root?.unmount();
	});
	root = undefined;
	dom?.window.close();
	dom = undefined;
	for (const [name, descriptor] of savedGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else delete (globalThis as Record<string, unknown>)[name];
	}
});

describe("ThemeProvider system sync and paper-wash transitions", () => {
	it("follows live OS color-scheme changes until the user explicitly toggles", async () => {
		let darkMatches = false;
		const listeners = new Set<(event: MediaQueryListEvent) => void>();
		Object.defineProperty(window, "matchMedia", {
			configurable: true,
			value: (query: string) => ({
				matches: query === "(prefers-color-scheme: dark)" ? darkMatches : false,
				media: query,
				addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) => listeners.add(fn),
				removeEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) => listeners.delete(fn),
			}),
		});

		root = createRoot(document.getElementById("root")!);
		await act(async () => {
			root!.render(
				<ThemeProvider>
					<Harness />
				</ThemeProvider>,
			);
		});

		expect(localStorage.getItem("backlog-theme")).toBeNull();
		expect(document.documentElement.classList.contains("dark")).toBe(false);

		darkMatches = true;
		await act(async () => {
			for (const listener of listeners) listener({ matches: true } as MediaQueryListEvent);
		});
		expect(document.documentElement.classList.contains("dark")).toBe(true);
		expect(localStorage.getItem("backlog-theme")).toBeNull();

		await act(async () => {
			document.querySelector("button")!.click();
		});
		expect(localStorage.getItem("backlog-theme")).toBe("light");
		expect(document.documentElement.classList.contains("dark")).toBe(false);

		await act(async () => {
			for (const listener of listeners) listener({ matches: true } as MediaQueryListEvent);
		});
		expect(document.documentElement.classList.contains("dark")).toBe(false);
	});

	it("runs the paper-wash veil and recovers cleanly on rapid double toggles", async () => {
		Object.defineProperty(window, "matchMedia", {
			configurable: true,
			value: (query: string) => ({
				matches: false,
				media: query,
				addEventListener: () => {},
				removeEventListener: () => {},
			}),
		});

		const pending: Array<{ resolve: () => void; cancelled: boolean }> = [];
		const mockAnimate = () => {
			let resolve = () => {};
			const finished = new Promise<void>((res) => {
				resolve = res;
			});
			const entry = { resolve, cancelled: false };
			pending.push(entry);
			return {
				finished,
				cancel: () => {
					entry.cancelled = true;
				},
			};
		};
		Object.defineProperty(dom!.window.HTMLElement.prototype, "animate", {
			configurable: true,
			value: mockAnimate,
		});

		root = createRoot(document.getElementById("root")!);
		await act(async () => {
			root!.render(
				<ThemeProvider>
					<Harness />
				</ThemeProvider>,
			);
		});

		// First toggle starts wash-in toward dark.
		await act(async () => {
			document.querySelector("button")!.click();
		});
		expect(document.getElementById("theme-fade")).toBeTruthy();
		expect(localStorage.getItem("backlog-theme")).toBe("dark");

		// Rapid second click cancels first veil and toggles back to light.
		await act(async () => {
			document.querySelector("button")!.click();
		});
		expect(pending[0]?.cancelled).toBe(true);
		expect(localStorage.getItem("backlog-theme")).toBe("light");

		// Finish wash-in and wash-out for the second click.
		await act(async () => {
			pending[1]?.resolve();
			await new Promise((r) => setTimeout(r, 10));
		});
		await act(async () => {
			pending[2]?.resolve();
			await new Promise((r) => setTimeout(r, 10));
		});
		expect(document.getElementById("theme-fade")).toBeNull();
		expect(document.documentElement.classList.contains("dark")).toBe(false);
	});
});
