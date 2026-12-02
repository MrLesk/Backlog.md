import { afterEach, describe, expect, it, type Mock, mock, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { Decision, Document, SearchResult, Task } from "../types/index.ts";
import SideNavigation from "../web/components/SideNavigation";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext";
import { ThemeProvider } from "../web/contexts/ThemeContext";
import { apiClient } from "../web/lib/api";
import { setNativeInputValue } from "./react-dom-input.ts";

const STATUSES = ["To Do", "In Progress", "Done"];
const today = new Date().toISOString().slice(0, 10);
const task = (id: string, title: string, status: string): Task => ({
	id,
	title,
	status,
	assignee: [],
	labels: [],
	dependencies: [],
	createdDate: today,
});
const loginBug = task("BACK-2", "Fix the login redirect", "In Progress");
const loginCopy = task("BACK-5", "Login page copy", "To Do");
const guide: Document = { id: "doc-1", title: "Login guide", type: "guide", createdDate: today, rawContent: "" };
const oauth: Decision = {
	id: "decision-3",
	title: "Use OAuth for login",
	date: today,
	status: "proposed",
	context: "",
	decision: "",
	consequences: "",
	rawContent: "",
};
// The search's own order, best match first, with the kinds mixed. The scores must not show.
const RESULTS: SearchResult[] = [
	{ type: "decision", decision: oauth, score: 0.05 },
	{ type: "task", task: loginBug, score: 0.1 },
	{ type: "document", document: guide, score: 0.2 },
	{ type: "task", task: loginCopy, score: 0.3 },
];

let dom: JSDOM | undefined;
let root: Root | undefined;
const originalGlobals = {
	window: globalThis.window,
	document: globalThis.document,
	navigator: globalThis.navigator,
	Event: globalThis.Event,
	CustomEvent: globalThis.CustomEvent,
	Element: globalThis.Element,
	HTMLElement: globalThis.HTMLElement,
	Node: globalThis.Node,
	fetch: globalThis.fetch,
};
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	dom?.window.close();
	Object.assign(globalThis, originalGlobals);
	if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
	mock.restore();
});

/** The router's address, so a test can see where opening a result went. */
function Address() {
	const location = useLocation();
	return <output aria-label="Address">{location.pathname + location.search}</output>;
}

const render = async (sidebar: ReactNode = <SideNavigation statuses={STATUSES} />) => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document;
	globalThis.navigator = dom.window.navigator;
	// The sidebar's tooltips use the global DOM classes, which must be the window's own.
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.Node = dom.window.Node;
	globalThis.localStorage = dom.window.localStorage;
	// The sidebar's foot asks for the version; every other request would come from search.
	globalThis.fetch = mock(async () => Response.json({})) as unknown as typeof fetch;
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	root = createRoot(document.getElementById("root") as HTMLElement);
	await act(async () => {
		root?.render(
			<ThemeProvider>
				<MemoryRouter initialEntries={["/tasks"]}>
					{sidebar}
					<Address />
				</MemoryRouter>
			</ThemeProvider>,
		);
	});
};

const sidebarSearch = () =>
	Array.from(document.querySelectorAll<HTMLButtonElement>("#root button")).find((button) =>
		button.textContent?.includes("Search or jump to"),
	) as HTMLButtonElement;
// The dialog is rendered into the body, outside the sidebar.
const dialog = () => document.querySelector<HTMLElement>("[role='dialog']");
const field = () => dialog()?.querySelector<HTMLInputElement>("input[role='combobox']") as HTMLInputElement;
const options = () => Array.from(dialog()?.querySelectorAll<HTMLAnchorElement>("[role='option']") ?? []);
const chosen = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "");
const statusLine = () => dialog()?.querySelector("[role='status']")?.textContent;
const address = () => document.querySelector("output[aria-label='Address']")?.textContent ?? "";
// Which result an option is, by the ID it shows.
const RESULT_IDS = ["BACK-2", "BACK-5", "doc-1", "decision-3"];
const resultIdOf = (option: Element | null | undefined) => RESULT_IDS.find((id) => option?.textContent?.includes(id));

const press = async (target: Element, key: string, init: KeyboardEventInit = {}) => {
	await act(async () => {
		target.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
	});
};

/** Opens search with the sidebar's button, as a keyboard press on the focused button does. */
const openSearch = async () => {
	sidebarSearch().focus();
	await act(async () => sidebarSearch().click());
};

const type = async (text: string) => {
	await act(async () => setNativeInputValue(field(), text));
};

/** Waits past the dialog's 200 ms pause for the search to answer. */
const waitForSearch = async () => {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 250));
	});
};

const typeQuery = async (text: string) => {
	await type(text);
	await waitForSearch();
};

describe("search dialog", () => {
	it("opens from the sidebar's search button and from Ctrl or Cmd+K, and Escape gives focus back", async () => {
		await render();
		expect(dialog()).toBeNull();

		await openSearch();
		expect(dialog()?.getAttribute("aria-modal")).toBe("true");
		expect(document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Search");
		expect(document.activeElement).toBe(field());
		await press(field(), "Escape");
		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(sidebarSearch());

		for (const shortcut of [{ ctrlKey: true }, { metaKey: true }]) {
			await press(document.body, "k", shortcut);
			expect(document.activeElement).toBe(field());
			await press(field(), "Escape");
			expect(dialog()).toBeNull();
		}
	});

	it("lists the results by kind, each kind in the search's order, with their marks and IDs and no score", async () => {
		spyOn(apiClient, "search").mockResolvedValue(RESULTS);
		await render();
		await openSearch();
		await typeQuery("login");

		const groups = Array.from(dialog()?.querySelectorAll("[role='listbox'] > [role='group']") ?? []);
		const captionOf = (group: Element) => document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent;
		expect(groups.map(captionOf)).toEqual(["Tasks", "Docs", "Decisions"]);
		expect(groups.map((group) => Array.from(group.querySelectorAll("[role='option']"), resultIdOf))).toEqual([
			["BACK-2", "BACK-5"],
			["doc-1"],
			["decision-3"],
		]);
		const [bug, copy, doc, decision] = options();
		// A task and a decision show their status; the IDs and titles follow the marks.
		const statusOf = (option?: Element) => option?.querySelector("[role='img']")?.getAttribute("aria-label")?.toLowerCase();
		expect(statusOf(bug)).toBe("in progress");
		expect(statusOf(copy)).toBe("to do");
		expect(statusOf(decision)).toContain(oauth.status);
		expect(bug?.textContent).toBe("BACK-2Fix the login redirect");
		expect(doc?.textContent).toBe("doc-1Login guide");
		expect(dialog()?.textContent).not.toContain("%");
		// The results are in the dialog only: the sidebar lists none.
		expect(document.getElementById("root")?.textContent).not.toContain(loginBug.title);
	});

	it("chooses a result with the arrow keys or the pointer and opens it with Enter", async () => {
		spyOn(apiClient, "search").mockResolvedValue(RESULTS);
		await render();
		await openSearch();
		await typeQuery("login");

		// The search's best match is chosen first, though it is listed last, with the decisions.
		expect(resultIdOf(chosen())).toBe("decision-3");
		expect(chosen()?.getAttribute("aria-selected")).toBe("true");
		// The arrow keys move in the order of the list, round its ends; the pointer chooses what it moves over.
		await press(field(), "ArrowDown");
		expect(resultIdOf(chosen())).toBe("BACK-2");
		await press(field(), "ArrowUp");
		expect(resultIdOf(chosen())).toBe("decision-3");
		await act(async () => options()[1]?.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true })));
		expect(resultIdOf(chosen())).toBe("BACK-5");

		// A task opens as the link of its list row does: over the page beneath, named in the address.
		await press(field(), "Enter");
		expect(dialog()).toBeNull();
		expect(address()).toBe("/tasks?task=BACK-5");

		// Search opens again on the last search, its text selected so typing replaces it, and searches it at once.
		await openSearch();
		const { value, selectionStart, selectionEnd } = field();
		expect(value).toBe("login");
		expect([selectionStart, selectionEnd]).toEqual([0, value.length]);
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		const decisionPage = chosen()?.getAttribute("href") ?? "";
		expect(decisionPage).toStartWith("/decisions/");
		// A decision opens on its page.
		await press(field(), "Enter");
		expect(dialog()).toBeNull();
		expect(address()).toBe(decisionPage);
	});

	it("opens the best match of the text being searched when Enter comes before its answer", async () => {
		// "login" finds every result, "login page" one task, anything else nothing.
		const answers: Record<string, SearchResult[]> = {
			login: RESULTS,
			"login page": [{ type: "task", task: loginCopy, score: 0.05 }],
		};
		spyOn(apiClient, "search").mockImplementation(async (request) => answers[request?.query ?? ""] ?? []);
		await render();
		await openSearch();
		await typeQuery("login");

		// The results on screen are those of "login", so Enter waits for the answer for "login page".
		await type("login page");
		expect(statusLine()).toBe("Searching…");
		await press(field(), "Enter");
		expect(dialog()).not.toBeNull();
		expect(address()).toBe("/tasks");
		await waitForSearch();
		expect(dialog()).toBeNull();
		expect(address()).toBe("/tasks?task=BACK-5");

		// A text that finds nothing opens nothing.
		await openSearch();
		await type("zzz");
		await press(field(), "Enter");
		await waitForSearch();
		expect(statusLine()).toBe("No matching results");
		expect(address()).toBe("/tasks?task=BACK-5");
	});

	it("closes on Escape while results are listed, and gives focus back", async () => {
		spyOn(apiClient, "search").mockResolvedValue(RESULTS);
		await render();
		await openSearch();
		await typeQuery("login");
		expect(field().getAttribute("aria-expanded")).toBe("true");

		await press(field(), "Escape");
		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(sidebarSearch());
	});

	it("passes the search text's filters on, and a task filter keeps the search to tasks", async () => {
		const search = spyOn(apiClient, "search").mockResolvedValue([]);
		await render();
		await openSearch();
		await typeQuery('status:"In Progress" login');
		expect(search).toHaveBeenLastCalledWith({ query: "login", status: "In Progress", types: ["task"], limit: 15 });
		await typeQuery("type:decision oauth");
		expect(search).toHaveBeenLastCalledWith({ query: "oauth", types: ["decision"], limit: 15 });
	});

	it("says when it is searching, when nothing matches and when the search failed", async () => {
		const pending = Promise.withResolvers<SearchResult[]>();
		spyOn(apiClient, "search")
			.mockReturnValueOnce(pending.promise)
			.mockRejectedValueOnce(new Error("Server unavailable"));
		spyOn(console, "error").mockImplementation(() => {});
		await render();
		await openSearch();
		expect(statusLine()).toBe("");

		await typeQuery("login");
		expect(statusLine()).toBe("Searching…");
		await act(async () => pending.resolve([]));
		expect(statusLine()).toBe("No matching results");

		await typeQuery("logout");
		expect(statusLine()).toBe("Search failed");
	});

	it("keeps Tab inside the dialog, past the results that the arrow keys choose", async () => {
		spyOn(apiClient, "search").mockResolvedValue(RESULTS);
		await render();
		await openSearch();
		await typeQuery("login");
		const close = dialog()?.querySelector<HTMLButtonElement>("button[aria-label='Close modal']") as HTMLButtonElement;

		await press(field(), "Tab");
		expect(document.activeElement).toBe(close);
		await press(close, "Tab", { shiftKey: true });
		expect(document.activeElement).toBe(field());
	});

	it("closes the navigation drawer when search opens from it", async () => {
		const onOpenDrawer = mock(() => {});
		const onCloseDrawer = mock(() => {});
		await render(<SideNavigation statuses={STATUSES} onOpenDrawer={onOpenDrawer} onCloseDrawer={onCloseDrawer} />);

		await openSearch();
		expect(onCloseDrawer).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(field());
		await press(field(), "Escape");

		// The shortcut opens search too, and never the drawer.
		await press(document.body, "k", { ctrlKey: true });
		expect(onCloseDrawer).toHaveBeenCalledTimes(2);
		expect(onOpenDrawer).not.toHaveBeenCalled();
		expect(dialog()).not.toBeNull();
	});

	it("searches the published records in a read-only browser", async () => {
		await render(
			<BrowserAccessProvider
				snapshot={{
					version: "1.0.0",
					config: { projectName: "Export", statuses: STATUSES, labels: [], dateFormat: "yyyy-mm-dd" },
					tasks: [loginBug, loginCopy],
					docs: [guide],
					decisions: [oauth],
				}}
			>
				<SideNavigation statuses={STATUSES} />
			</BrowserAccessProvider>,
		);
		await openSearch();
		await typeQuery("redirect");

		expect(options().map(resultIdOf)).toEqual(["BACK-2"]);
		const requests = (globalThis.fetch as unknown as Mock<typeof fetch>).mock.calls.map(([url]) => String(url));
		expect(requests.some((url) => url.includes("/api/search"))).toBe(false);
	});
});
