import { afterEach, beforeEach, expect, it, jest } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { BacklogConfig } from "../types/index.ts";
import Settings from "../web/components/Settings.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { setNativeInputValue } from "./react-dom-input.ts";

const originalFetch = globalThis.fetch;
const globals = ["window", "document", "navigator", "Element", "HTMLElement", "Event", "IS_REACT_ACT_ENVIRONMENT"];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;

beforeEach(() => {
	dom = new JSDOM("<div id='root'></div>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.Event = dom.window.Event;
	// See react-dom-input.ts: typing into a field needs these no-ops.
	const prototype = dom.window.HTMLElement.prototype as unknown as { attachEvent: () => void; detachEvent: () => void };
	prototype.attachEvent = () => {};
	prototype.detachEvent = () => {};
});

afterEach(() => {
	jest.useRealTimers();
	act(() => root?.unmount());
	dom?.window.close();
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

const config: BacklogConfig = {
	projectName: "Settings test",
	statuses: ["To Do", "Done"],
	labels: [],
	dateFormat: "YYYY-MM-DD",
	definitionOfDone: ["Old item"],
	defaultEditor: "vim",
};

/** Answers the page's requests with `config` and returns the body of every save it receives. */
function serveConfig(): Record<string, unknown>[] {
	const writes: Record<string, unknown>[] = [];
	globalThis.fetch = (async (input, init) => {
		const path = String(input);
		if (path.endsWith("/statuses")) return Response.json(config.statuses);
		if (init?.method === "PUT") {
			const body = JSON.parse(String(init.body)) as Record<string, unknown>;
			writes.push(body);
			return Response.json({ ...config, ...body });
		}
		return Response.json(config);
	}) as typeof fetch;
	return writes;
}

/** Renders the Settings page, as a published site shows it when `readOnly` is set. */
async function renderSettings({ readOnly = false } = {}) {
	const container = document.getElementById("root")!;
	root = createRoot(container);
	const page = readOnly ? (
		<BrowserAccessProvider snapshot={{ version: "1.0.0", config }}>
			<Settings />
		</BrowserAccessProvider>
	) : (
		<Settings />
	);
	await act(async () => root?.render(page));
	return container;
}

function button(name: string) {
	const result = Array.from(document.querySelectorAll("button")).find((item) => item.textContent?.trim() === name);
	if (!result) throw new Error(`Missing button: ${name}`);
	return result;
}

it("offers no editor command field and saves an empty checklist after its last item is removed", async () => {
	const writes = serveConfig();
	const container = await renderSettings();
	expect(container.querySelector("#defaultEditor")).toBeNull();
	await act(async () => button("Remove").click());
	// A successful save starts a 3 second timer that hides its message. Fake timers let the test
	// finish that timer without waiting for it.
	jest.useFakeTimers();
	await act(async () => button("Save").click());
	expect(writes).toHaveLength(1);
	expect(writes[0]?.definitionOfDone).toEqual([]);
	await act(async () => jest.runAllTimers());
});

it("keeps Save disabled while the only change is an empty Definition of Done item", async () => {
	serveConfig();
	const container = await renderSettings();
	await act(async () => button("Add item").click());
	// Save leaves out empty items, so saving now would rewrite the config with the values it already holds.
	expect(button("Save").disabled).toBe(true);
	const added = container.querySelectorAll<HTMLInputElement>('input[placeholder="Checklist item"]')[1];
	if (!added) throw new Error("Missing the added Definition of Done item");
	await act(async () => setNativeInputValue(added, "New item"));
	expect(button("Save").disabled).toBe(false);
});

it("shows a published site's settings as text, without controls that cannot save", async () => {
	const container = await renderSettings({ readOnly: true });
	expect(container.textContent).toContain("Settings test");
	expect(container.textContent).toContain("Old item");
	expect(container.querySelectorAll("input, select, textarea, button")).toHaveLength(0);
});
