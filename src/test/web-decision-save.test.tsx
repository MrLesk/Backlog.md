import { afterEach, beforeEach, expect, it, mock } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Decision } from "../types/index.ts";
import DecisionDetail from "../web/components/DecisionDetail.tsx";
import DecisionReader from "../web/components/DecisionReader.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { setNativeInputValue } from "./react-dom-input.ts";

const originalFetch = globalThis.fetch;
const globals = ["window", "document", "navigator", "localStorage", "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;
/** The elements scrolled into view: JSDOM lays out no page and has no scrollIntoView of its own. */
let scrolledIntoView: Element[] = [];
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
	const prototype = dom.window.HTMLElement.prototype as unknown as {
		attachEvent: () => void;
		detachEvent: () => void;
		scrollIntoView: (this: Element) => void;
	};
	prototype.attachEvent = () => {};
	prototype.detachEvent = () => {};
	scrolledIntoView = [];
	prototype.scrollIntoView = function () {
		scrolledIntoView.push(this);
	};
});

const record: Decision = {
	id: "decision-1", title: "Database", date: "2026-01-01", status: "accepted",
	context: "Old context", decision: "Keep this choice", consequences: "",
	rawContent: "## Context\n\nOld context\n\n## Revisit trigger\nReview next year.\n\n## Decision\nKeep this choice",
};
const proposed: Decision = { ...record, status: "proposed" };
const standardStatuses = ["proposed", "accepted", "rejected", "superseded"];
const decisionPath = "/decisions/1/database";

interface DecisionServer {
	/** The decision the server stores. Every write it accepts changes it. */
	stored?: Decision;
	statuses?: string[];
	/** The server refuses writes with this HTTP status while it is set. */
	refusal?: number;
	/** Writes are answered once this settles. */
	writesWait?: Promise<void>;
	/** Reads after a write are answered once this settles. */
	reload?: Promise<void>;
	/** A static export: the page reads the stored decision and cannot write. */
	readOnly?: boolean;
}

async function openDecision(path: string, options: DecisionServer = {}) {
	const server = { refusal: options.refusal };
	let saved = options.stored ?? record;
	const writes: RequestInit[] = [];
	globalThis.fetch = (async (input, init) => {
		if (String(input).endsWith("/decision-statuses")) return Response.json(options.statuses ?? ["proposed", "accepted", "reviewing"]);
		if (init?.method === "PUT" || init?.method === "POST") {
			writes.push(init);
			await options.writesWait;
			if (server.refusal) return Response.json({ error: "Server refused this write." }, { status: server.refusal });
			const patch = JSON.parse(String(init.body));
			saved = { ...saved, ...patch, rawContent: saved.rawContent.replace("Old context", patch.context ?? "Old context") };
			return Response.json(init.method === "POST" ? saved : { success: true });
		}
		if (writes.length && options.reload) await options.reload;
		return Response.json(saved);
	}) as typeof fetch;
	const onRefreshData = mock(async () => {});
	const page = <ThemeProvider><MemoryRouter initialEntries={[path]}><Routes>
		<Route path="/decisions/:id/:title?" element={<DecisionDetail decisions={[]} onRefreshData={onRefreshData} />} />
	</Routes></MemoryRouter></ThemeProvider>;
	const exported = { version: "1.0.0", config: { projectName: "Export", statuses: ["To Do"], labels: [], dateFormat: "yyyy-mm-dd" }, decisions: [saved] };
	const container = document.getElementById("root")!;
	root = createRoot(container);
	await act(async () => {
		root?.render(options.readOnly ? <BrowserAccessProvider snapshot={exported}>{page}</BrowserAccessProvider> : page);
	});
	return { container, writes, server, onRefreshData };
}

function button(name: string) {
	const result = Array.from(document.querySelectorAll("button")).find(item => item.textContent?.trim() === name);
	if (!result) throw new Error("Missing button: " + name);
	return result;
}

function buttonNames() {
	return Array.from(document.querySelectorAll("button"), item => item.textContent?.trim());
}

/** The title field, by its accessible name: the label around it reads Title. */
function titleField() {
	const label = Array.from(document.querySelectorAll("label")).find(item => item.textContent === "Title");
	const result = label?.control;
	if (!(result instanceof HTMLInputElement)) throw new Error("Missing title field");
	return result;
}

/** The Markdown editor of a section, by its accessible name, such as "Context". */
function sectionField(name: string) {
	const result = document.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${name}"]`);
	if (!result) throw new Error("Missing section field: " + name);
	return result;
}

function press(target: Element, init: KeyboardEventInit) {
	target.dispatchEvent(new window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
}

function statusControl() {
	const result = document.querySelector<HTMLSelectElement>('select[aria-label="Decision status"]');
	if (!result) throw new Error("Missing Status control");
	return result;
}

function choose(select: HTMLSelectElement, value: string) {
	select.value = value;
	select.dispatchEvent(new window.Event("change", { bubbles: true }));
}

function properties() {
	const result = document.querySelector('section[aria-label="Properties"]');
	if (!result) throw new Error("Missing Properties");
	return result;
}

function bodies(writes: RequestInit[]) {
	return writes.map(write => JSON.parse(String(write.body)));
}

it("saves changed decision fields only, then reads the complete saved Markdown", async () => {
	const { container, writes } = await openDecision(decisionPath);
	await act(async () => button("Edit").click());
	// The status is chosen in Properties, with the labels of the reading page.
	expect(properties().contains(statusControl())).toBe(true);
	expect(Array.from(statusControl().options, option => [option.value, option.text])).toEqual([
		["proposed", "Proposed"],
		["accepted", "Accepted"],
		["reviewing", "reviewing"],
	]);
	expect(sectionField("Context").value).toBe("Old context");
	await act(async () => {
		setNativeInputValue(sectionField("Context"), "New context");
		choose(statusControl(), "reviewing");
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
	const { container } = await openDecision("/decisions/1/database?edit=true", { reload });
	await act(async () => setNativeInputValue(sectionField("Context"), "Already saved context"));
	await act(async () => button("Save").click());
	expect(Array.from(container.querySelectorAll("button")).some(item => item.textContent === "Edit")).toBe(false);
	await act(async () => release());
	await act(async () => button("Edit").click());
	expect(sectionField("Context").value).toBe("Already saved context");
});

it("sends nothing when an edit is reverted or canceled", async () => {
	const { writes } = await openDecision("/decisions/1/database?edit=true");
	expect(button("Save").disabled).toBe(true);
	await act(async () => setNativeInputValue(sectionField("Decision"), "Replace it"));
	await act(async () => setNativeInputValue(sectionField("Decision"), "Keep this choice"));
	expect(button("Save").disabled).toBe(true);
	// While editing, the Status control changes the edit, not the stored decision.
	await act(async () => choose(statusControl(), "reviewing"));
	expect(button("Save").disabled).toBe(false);
	await act(async () => button("Cancel").click());
	expect(writes).toHaveLength(0);
});

it("treats the stored status in another letter case as unchanged while editing", async () => {
	await openDecision(`${decisionPath}?edit=true`, { stored: proposed, statuses: ["Proposed", "Accepted"] });
	expect(statusControl().value).toBe("Proposed");
	await act(async () => choose(statusControl(), "Accepted"));
	expect(button("Save").disabled).toBe(false);
	await act(async () => choose(statusControl(), "Proposed"));
	expect(button("Save").disabled).toBe(true);
});

it("saves with Ctrl+S and cancels with Escape typed in a section editor, but not with Escape on the Status control", async () => {
	const { container, writes } = await openDecision(`${decisionPath}?edit=true`);
	await act(async () => setNativeInputValue(sectionField("Context"), "Saved by keyboard"));
	await act(async () => press(sectionField("Context"), { key: "s", code: "KeyS", ctrlKey: true }));
	expect(bodies(writes)).toEqual([{ context: "Saved by keyboard" }]);
	await act(async () => button("Edit").click());
	await act(async () => press(statusControl(), { key: "Escape", code: "Escape" }));
	expect(container.querySelector("textarea")).not.toBeNull();
	await act(async () => setNativeInputValue(sectionField("Context"), "Dropped by Escape"));
	await act(async () => press(sectionField("Context"), { key: "Escape", code: "Escape" }));
	expect(writes).toHaveLength(1);
	expect(container.querySelector("textarea")).toBeNull();
	expect(container.textContent).toContain("Saved by keyboard");
});

it.each([400, 404, 409, 500])("keeps the edit and reports a %i refusal", async status => {
	const { container, writes } = await openDecision("/decisions/1/database?edit=true", { refusal: status });
	await act(async () => setNativeInputValue(sectionField("Consequences"), "Keep my input"));
	await act(async () => button("Save").click());
	expect(writes).toHaveLength(1);
	const alert = container.querySelector('[role="alert"]');
	expect(alert?.textContent).toContain("Server refused this write.");
	// Save is reachable with the message scrolled out of view, so the refusal is brought into view.
	expect(alert !== null && scrolledIntoView.includes(alert)).toBe(true);
	expect(sectionField("Consequences").value).toBe("Keep my input");
});

it("sends a new decision's entered fields together and keeps them when creation fails", async () => {
	const { container, writes } = await openDecision("/decisions/new", { refusal: 400 });
	// Until a status is chosen, Core gives the decision the project's default status.
	const [defaultChoice] = statusControl().options;
	expect([defaultChoice?.value, defaultChoice?.text]).toEqual(["", "Project default"]);
	await act(async () => setNativeInputValue(titleField(), "New decision"));
	await act(async () => setNativeInputValue(sectionField("Alternatives"), "Try both."));
	await act(async () => button("Create").click());
	expect(writes[0]?.method).toBe("POST");
	expect(JSON.parse(String(writes[0]?.body))).toEqual({ title: "New decision", alternatives: "Try both." });
	expect(container.querySelector('[role="alert"]')?.textContent).toContain("Server refused this write.");
	expect(titleField().value).toBe("New decision");
});

it.each([
	["Accept", "accepted"],
	["Reject", "rejected"],
])("%s saves the status once, then shows it without the bar and keeps focus on the Status control", async (name, status) => {
	let answer!: () => void;
	const writesWait = new Promise<void>(resolve => { answer = resolve; });
	const { container, writes, onRefreshData } = await openDecision(decisionPath, { stored: proposed, statuses: standardStatuses, writesWait });
	button(name).focus();
	await act(async () => button(name).click());
	// While the save runs, both buttons and the Status control are marked unavailable but stay focusable, and another
	// activation is ignored.
	for (const pending of [button("Accept"), button("Reject"), statusControl()]) {
		expect(pending.getAttribute("aria-disabled")).toBe("true");
		expect(pending.disabled).toBe(false);
	}
	await act(async () => button("Accept").click());
	await act(async () => answer());
	expect(bodies(writes)).toEqual([{ status }]);
	expect(container.textContent).not.toContain("Proposed, not decided yet");
	expect(statusControl().value).toBe(status);
	expect(document.activeElement).toBe(statusControl());
	expect(onRefreshData).toHaveBeenCalledTimes(1);
});

it("lists the configured statuses by label in the Status control and saves another one, but not the current one", async () => {
	const { container, writes } = await openDecision(decisionPath, { stored: proposed, statuses: standardStatuses });
	expect(Array.from(statusControl().options, option => [option.value, option.text])).toEqual([
		["proposed", "Proposed"],
		["accepted", "Accepted"],
		["rejected", "Rejected"],
		["superseded", "Superseded"],
	]);
	await act(async () => choose(statusControl(), "proposed"));
	expect(writes).toHaveLength(0);
	await act(async () => choose(statusControl(), "superseded"));
	expect(bodies(writes)).toEqual([{ status: "superseded" }]);
	expect(statusControl().value).toBe("superseded");
	expect(container.textContent).not.toContain("Proposed, not decided yet");
});

it("offers Accept and Reject only for statuses the project configures", async () => {
	await openDecision(decisionPath, { stored: proposed, statuses: ["proposed", "accepted", "reviewing"] });
	expect(buttonNames()).toContain("Accept");
	expect(buttonNames()).not.toContain("Reject");
});

it("matches the stored status to the configured statuses without regard to letter case", async () => {
	const { writes } = await openDecision(decisionPath, { stored: proposed, statuses: ["Proposed", "Accepted", "Rejected"] });
	expect(buttonNames()).toEqual(expect.arrayContaining(["Accept", "Reject"]));
	expect(Array.from(statusControl().options, option => option.value)).toEqual(["Proposed", "Accepted", "Rejected"]);
	expect(statusControl().value).toBe("Proposed");
	await act(async () => choose(statusControl(), "Proposed"));
	expect(writes).toHaveLength(0);
	await act(async () => button("Accept").click());
	expect(bodies(writes)).toEqual([{ status: "Accepted" }]);
});

it("keeps a stored status the configuration does not list as the current choice", async () => {
	await openDecision(decisionPath, { stored: { ...record, status: "Needs counsel" }, statuses: standardStatuses });
	expect(statusControl().value).toBe("Needs counsel");
	expect(Array.from(statusControl().options, option => option.value)).toEqual(["Needs counsel", ...standardStatuses]);
});

it("shows a refused status change at the control that made it and keeps the stored status", async () => {
	const { container, writes, server } = await openDecision(decisionPath, { stored: proposed, statuses: standardStatuses, refusal: 409 });
	await act(async () => button("Accept").click());
	let alerts = container.querySelectorAll('[role="alert"]');
	expect(alerts).toHaveLength(1);
	expect(alerts[0]?.textContent).toBe("Server refused this write.");
	expect(alerts[0]?.previousElementSibling?.textContent).toContain("Proposed, not decided yet");
	expect(statusControl().value).toBe("proposed");

	await act(async () => choose(statusControl(), "superseded"));
	alerts = container.querySelectorAll('[role="alert"]');
	expect(alerts).toHaveLength(1);
	expect(properties().contains(alerts[0] ?? null)).toBe(true);
	expect(statusControl().getAttribute("aria-describedby")).toBe(alerts[0]?.id ?? "");
	expect(statusControl().value).toBe("proposed");
	expect(container.textContent).toContain("Proposed, not decided yet");

	server.refusal = undefined;
	await act(async () => button("Reject").click());
	expect(container.querySelector('[role="alert"]')).toBeNull();
	expect(statusControl().value).toBe("rejected");
	expect(writes).toHaveLength(3);
});

it.each([
	["in a read-only browser", { stored: proposed, readOnly: true }],
	["on an archived decision", { stored: { ...proposed, archived: true } }],
])("shows the status as plain text, without Accept, Reject or a Status control, %s", async (_, options) => {
	const { container } = await openDecision(decisionPath, { statuses: standardStatuses, ...options });
	expect(container.textContent).toContain("Proposed, not decided yet");
	expect(properties().textContent).toContain("Proposed");
	expect(container.querySelector("select")).toBeNull();
	expect(buttonNames().filter(name => name === "Accept" || name === "Reject")).toEqual([]);
});

it("drops Accept and Reject when an open decision is archived elsewhere", async () => {
	globalThis.fetch = (async (_input) => Response.json(standardStatuses)) as typeof fetch;
	const reader = (record: Decision, onStatusSaved?: () => void) => <ThemeProvider><MemoryRouter initialEntries={[decisionPath]}>
		<DecisionReader record={record} onStatusSaved={onStatusSaved} />
	</MemoryRouter></ThemeProvider>;
	root = createRoot(document.getElementById("root")!);
	await act(async () => root?.render(reader(proposed, () => {})));
	expect(buttonNames()).toEqual(expect.arrayContaining(["Accept", "Reject"]));
	// The live refresh rereads the archived decision into the same reader, which then gets no onStatusSaved.
	await act(async () => root?.render(reader({ ...proposed, archived: true })));
	expect(buttonNames().filter(name => name === "Accept" || name === "Reject")).toEqual([]);
});
