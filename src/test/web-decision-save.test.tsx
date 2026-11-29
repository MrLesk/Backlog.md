import { afterEach, beforeEach, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Decision } from "../types/index.ts";
import DecisionDetail from "../web/components/DecisionDetail.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { setNativeInputValue } from "./react-dom-input.ts";

const originalFetch = globalThis.fetch;
const globals = ["window", "document", "navigator", "localStorage", "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;
afterEach(() => {
	act(() => root?.unmount());
	dom?.window.close();
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

beforeEach(() => {
	dom = new JSDOM("<div id='root'></div>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLInputElement = dom.window.HTMLInputElement;
	globalThis.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
	globalThis.requestAnimationFrame = (callback) => window.setTimeout(callback, 0);
	globalThis.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
	window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
	const prototype = dom.window.HTMLElement.prototype as unknown as { attachEvent: () => void; detachEvent: () => void };
	prototype.attachEvent = () => {};
	prototype.detachEvent = () => {};
});

const record: Decision = {
	id: "decision-1", title: "Database", date: "2026-01-01", status: "accepted",
	context: "Old context", decision: "Keep this choice", consequences: "",
	rawContent: "## Context\n\nOld context\n\n## Revisit trigger\nReview next year.\n\n## Decision\nKeep this choice",
};

async function openEditor(path: string, refusal?: number, reload?: Promise<void>) {
	let savedRecord = record;
	const writes: RequestInit[] = [];
	globalThis.fetch = (async (input, init) => {
		if (String(input).endsWith("/decision-statuses")) return Response.json(["proposed", "accepted", "reviewing"]);
		if (init?.method === "PUT" || init?.method === "POST") {
			writes.push(init);
			if (refusal) return Response.json({ error: "Server refused this write." }, { status: refusal });
			const patch = JSON.parse(String(init.body));
			savedRecord = { ...record, ...patch, rawContent: record.rawContent.replace("Old context", patch.context ?? "Old context") };
			return Response.json(init.method === "POST" ? savedRecord : { success: true });
		}
		if (writes.length && reload) await reload;
		return Response.json(savedRecord);
	}) as typeof fetch;
	const container = document.getElementById("root")!;
	root = createRoot(container);
	await act(async () => {
		root?.render(<ThemeProvider><MemoryRouter initialEntries={[path]}><Routes>
			<Route path="/decisions/:id/:title?" element={<DecisionDetail decisions={[]} onRefreshData={async () => {}} />} />
		</Routes></MemoryRouter></ThemeProvider>);
	});
	return { container, writes };
}

function button(name: string) {
	const result = Array.from(document.querySelectorAll("button")).find(item => item.textContent?.trim() === name);
	if (!result) throw new Error("Missing button: " + name);
	return result;
}

function field(name: string) {
	const result = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
	if (!result) throw new Error("Missing field: " + name);
	return result;
}

it("saves changed decision fields only, then reads the complete saved Markdown", async () => {
	const { container, writes } = await openEditor("/decisions/1/database");
	await act(async () => button("Edit").click());
	const status = document.querySelector("select")!;
	expect(Array.from(status.options).map(option => option.value)).toEqual(["proposed", "accepted", "reviewing"]);
	expect(field("context").value).toBe("Old context");
	await act(async () => {
		setNativeInputValue(field("context"), "New context");
		status.value = "reviewing";
		status.dispatchEvent(new window.Event("change", { bubbles: true }));
	});
	await act(async () => button("Save").click());
	expect(writes).toHaveLength(1);
	expect(writes[0]?.method).toBe("PUT");
	expect(new Headers(writes[0]?.headers).get("Content-Type")).toBe("application/json");
	expect(JSON.parse(String(writes[0]?.body))).toEqual({ context: "New context", status: "reviewing" });
	expect(container.textContent).toContain("New context");
	expect(container.textContent).toContain("Review next year.");
	expect(container.querySelector("textarea")).toBeNull();
});

it("waits for the saved decision before offering another edit", async () => {
	let release!: () => void;
	const reload = new Promise<void>(resolve => { release = resolve; });
	const { container } = await openEditor("/decisions/1/database?edit=true", undefined, reload);
	await act(async () => setNativeInputValue(field("context"), "Already saved context"));
	await act(async () => button("Save").click());
	expect(Array.from(container.querySelectorAll("button")).some(item => item.textContent === "Edit")).toBe(false);
	await act(async () => release());
	await act(async () => button("Edit").click());
	expect(field("context").value).toBe("Already saved context");
});

it("sends nothing when an edit is reverted or canceled", async () => {
	const { writes } = await openEditor("/decisions/1/database?edit=true");
	expect(button("Save").disabled).toBe(true);
	await act(async () => setNativeInputValue(field("decision"), "Replace it"));
	await act(async () => setNativeInputValue(field("decision"), "Keep this choice"));
	expect(button("Save").disabled).toBe(true);
	await act(async () => button("Cancel").click());
	expect(writes).toHaveLength(0);
});

it.each([400, 404, 409, 500])("keeps the edit and reports a %i refusal", async status => {
	const { container, writes } = await openEditor("/decisions/1/database?edit=true", status);
	await act(async () => setNativeInputValue(field("consequences"), "Keep my input"));
	await act(async () => button("Save").click());
	expect(writes).toHaveLength(1);
	expect(container.querySelector('[role="alert"]')?.textContent).toContain("Server refused this write.");
	expect(field("consequences").value).toBe("Keep my input");
});

it("sends a new decision's entered fields together and keeps them when creation fails", async () => {
	const { container, writes } = await openEditor("/decisions/new", 400);
	await act(async () => setNativeInputValue(field("title"), "New decision"));
	await act(async () => setNativeInputValue(field("alternatives"), "Try both."));
	await act(async () => button("Save").click());
	expect(writes[0]?.method).toBe("POST");
	expect(JSON.parse(String(writes[0]?.body))).toEqual({ title: "New decision", alternatives: "Try both." });
	expect(container.querySelector('[role="alert"]')?.textContent).toContain("Server refused this write.");
	expect(field("title").value).toBe("New decision");
});
