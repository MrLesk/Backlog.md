import { afterEach, describe, expect, it, type Mock, mock, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { Decision, Document, SearchResult, Task } from "../types/index.ts";
import SideNavigation from "../web/components/SideNavigation";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext";
import { ThemeProvider } from "../web/contexts/ThemeContext";
import { WorkspaceProvider } from "../web/contexts/WorkspaceContext";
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
const guide: Document = { id: "doc-1", title: "Login guide", createdDate: today, rawContent: "" };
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
	WebSocket: globalThis.WebSocket,
};

/** A connection that never opens: a workspace's sidebar listens to each project's changes, and these tests make none. */
class QuietSocket {
	onopen = null;
	onmessage = null;
	onclose = null;
	close() {}
}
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

interface RenderOptions {
	/** The router's base, as a project page of a workspace has it: /projects/<key>. */
	basename?: string;
	/** The page's path under the base. */
	path?: string;
	/** Answers the requests it knows, at once or later; every other request gets an empty answer. */
	answer?: (url: URL) => Response | Promise<Response> | undefined;
}

const render = async (
	sidebar: ReactNode = <SideNavigation statuses={STATUSES} />,
	{ basename = "", path = "/tasks", answer }: RenderOptions = {},
) => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: `http://localhost${basename}${path}`,
	});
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
	// The sidebar's foot asks for the version, and in a workspace its list asks each project for its counts.
	globalThis.fetch = mock(
		async (input: RequestInfo | URL) =>
			(await answer?.(new URL(String(input), "http://localhost"))) ?? Response.json({}),
	) as unknown as typeof fetch;
	globalThis.WebSocket = QuietSocket as unknown as typeof WebSocket;
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	root = createRoot(document.getElementById("root") as HTMLElement);
	await act(async () => {
		root?.render(
			<ThemeProvider>
				<MemoryRouter basename={basename || undefined} initialEntries={[basename + path]}>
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
		const onCloseDrawer = mock(() => {});
		await render(<SideNavigation statuses={STATUSES} onCloseDrawer={onCloseDrawer} />);

		await openSearch();
		expect(onCloseDrawer).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(field());
		await press(field(), "Escape");

		// The shortcut opens search too.
		await press(document.body, "k", { ctrlKey: true });
		expect(onCloseDrawer).toHaveBeenCalledTimes(2);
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
		// The status "In Progress", not finished yet.
		await typeQuery("redirect status:inprog");
		expect(options()).toEqual([]);
		expect(statusLine()).toBe("No matching results");
		const requests = (globalThis.fetch as unknown as Mock<typeof fetch>).mock.calls.map(([url]) => String(url));
		expect(requests.some((url) => url.includes("/api/search"))).toBe(false);
	});
});

describe("search dialog in a workspace", () => {
	const exportTask = task("ORCH-1", "Export invoices as CSV", "In Progress");
	const numbering: Document = { ...guide, id: "doc-2", title: "Invoice numbering rules" };
	const invoicePage = task("PEAR-1", "Invoice page", "Doing");
	const inAccount: Decision = { ...oauth, id: "decision-1", title: "Show invoices in the account", status: "accepted" };
	// The workspace file as the server describes it: Ledger's folder is missing, so the browser cannot open Ledger.
	const PROJECTS = [
		{ id: "orchard", path: "/orchard", name: "Orchard" },
		{ id: "pear", path: "/pear", name: "Pear Store" },
		{ id: "ledger", path: "/ledger", name: "Ledger", error: "Project directory is missing" },
		{ id: "fig", path: "/fig", name: "Fig" },
	];
	// What each project's own search finds. Pear Store's task is the best match of all, and Fig's search fails.
	const SEARCHES: Record<string, SearchResult[]> = {
		orchard: [
			{ type: "task", task: exportTask, score: 0.3 },
			{ type: "document", document: numbering, score: 0.4 },
		],
		pear: [
			{ type: "task", task: invoicePage, score: 0.1 },
			{ type: "decision", decision: inAccount, score: 0.2 },
		],
	};
	const PROJECT_STATUSES: Record<string, string[]> = {
		orchard: STATUSES,
		pear: ["Queued", "Doing", "Shipped"],
		fig: STATUSES,
	};

	// Each project's routes: its search, which fails for Fig, its statuses, and the counts or records the sidebar reads.
	const PROJECT_ROUTES: Record<string, (projectId: string) => Response> = {
		search: (projectId) =>
			projectId === "fig"
				? Response.json({ error: "Search failed" }, { status: 500 })
				: Response.json(SEARCHES[projectId] ?? []),
		statuses: (projectId) => Response.json(PROJECT_STATUSES[projectId]),
		overview: () =>
			Response.json({
				config: { projectName: "", statuses: STATUSES },
				tasks: [],
				openTasks: 0,
				statusCounts: [],
				branch: null,
				decisions: [],
				drafts: [],
			}),
	};
	/** Answers a request to a project's route, /projects/<key>/api/<route>. */
	const answerProjects = (url: URL) => {
		const [, , projectId = "", , route = ""] = url.pathname.split("/");
		return PROJECT_ROUTES[route]?.(projectId);
	};

	/** The sidebar of a workspace on a project's Tasks page, or on the Overview when no project is open. */
	const renderWorkspace = (openProject?: string, answer: RenderOptions["answer"] = answerProjects) =>
		render(
			<WorkspaceProvider projects={PROJECTS} selectedId={openProject}>
				<SideNavigation statuses={STATUSES} />
			</WorkspaceProvider>,
			openProject ? { basename: `/projects/${openProject}`, answer } : { path: "/", answer },
		);

	const requestsTo = (route: string) =>
		(globalThis.fetch as unknown as Mock<typeof fetch>).mock.calls
			.map(([url]) => String(url))
			.filter((url) => url.includes(`/api/${route}`))
			.sort();
	// The name of each group of the list: a project and a kind, or the caption of the matching projects.
	const groupNames = () =>
		Array.from(
			dialog()?.querySelectorAll("[role='listbox'] > [role='group']") ?? [],
			(group) =>
				group.getAttribute("aria-label") ??
				document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent,
		);
	const WORKSPACE_IDS = ["ORCH-1", "ORCH-9", "doc-2", "PEAR-1", "decision-1"];
	const workspaceIdOf = (option: Element | null | undefined) =>
		WORKSPACE_IDS.find((id) => option?.textContent?.includes(id));
	const optionWithId = (id: string) => options().find((option) => workspaceIdOf(option) === id);
	// The entries of "Not searched", each a button that opens the whole reason below it.
	const notSearched = () =>
		Array.from(
			Array.from(dialog()?.querySelectorAll("section") ?? [])
				.find((section) => section.querySelector("h3")?.textContent === "Not searched")
				?.querySelectorAll<HTMLButtonElement>("li > button") ?? [],
		);
	const reasonOf = (entry: HTMLButtonElement) => document.getElementById(entry.getAttribute("aria-controls") ?? "");

	/**
	 * The pages that clicked links load as pages of their own: the browser loads a link's page when the app leaves the
	 * click to it, and the app opens its own links in place. The app's handlers run where React listens for the dialog,
	 * on the body, which the dialog's frame lets no click leave. So the check joins the body's listeners while the click
	 * is on its way down, runs after the app's, and then holds the click back, because JSDOM loads no other page.
	 */
	const recordPageLoads = () => {
		const loads: string[] = [];
		const onClick = (event: MouseEvent) => {
			const link = (event.target as Element | null)?.closest?.("a");
			if (!link) return;
			const afterTheApp = () => {
				if (!event.defaultPrevented) loads.push(new URL(link.href).pathname);
				event.preventDefault();
			};
			document.body.addEventListener("click", afterTheApp, { once: true });
		};
		document.addEventListener("click", onClick, true);
		return loads;
	};

	it("selects the workspace task first and opens root records on the workspace pages", async () => {
		const rootTask = task("ORB-1", "Check billing", "In Progress");
		const results: SearchResult[] = [
			{ type: "task", task: rootTask, score: 0.1 },
			{ type: "document", document: numbering, score: 0.3 },
			{ type: "decision", decision: inAccount, score: 0.4 },
		];
		await render(
			<WorkspaceProvider projects={PROJECTS} rootName="Orbit">
				<SideNavigation statuses={STATUSES} />
			</WorkspaceProvider>,
			{ path: "/", answer: url => {
				if (url.pathname === "/projects/@root/api/search") return Response.json(results);
				if (url.pathname === "/projects/@root/api/statuses") return Response.json(STATUSES);
				return answerProjects(url);
			}},
		);
		const pageLoads = recordPageLoads();
		await openSearch();
		await typeQuery("ORB-1");
		expect(chosen()?.textContent).toContain("ORB-1");
		expect(options().slice(1, 3).map(link => link.getAttribute("href"))).toEqual([
			"/workspace/documentation/2/invoice-numbering-rules",
			"/workspace/decisions/1/show-invoices-in-the-account",
		]);
		await press(field(), "Enter");
		expect(pageLoads).toEqual(["/projects/@root/board/ORB-1/check-billing"]);
	});

	it("searches every project the browser can open at once, each with its own search, and lists them together", async () => {
		// Orchard answers last.
		const orchardAnswer = Promise.withResolvers<Response>();
		await renderWorkspace("orchard", (url) =>
			url.pathname === "/projects/orchard/api/search" ? orchardAnswer.promise : answerProjects(url),
		);
		await openSearch();
		await typeQuery("invoice");

		// One request to each project's own search, all sent before any answer, and none for Ledger.
		expect(requestsTo("search")).toEqual([
			"/projects/fig/api/search?query=invoice&limit=15",
			"/projects/orchard/api/search?query=invoice&limit=15",
			"/projects/pear/api/search?query=invoice&limit=15",
		]);
		// Nothing is listed until every project has answered.
		expect(statusLine()).toBe("Searching…");
		expect(options().map((option) => option.textContent)).toEqual([]);

		await act(async () => orchardAnswer.resolve(Response.json(SEARCHES.orchard)));
		expect(statusLine()).toBe("");
		// The open project first, then the others in the order of the workspace file.
		expect(groupNames()).toEqual(["Orchard Tasks", "Orchard Docs", "Pear Store Tasks", "Pear Store Decisions"]);
		expect(options().map(workspaceIdOf)).toEqual(["ORCH-1", "doc-2", "PEAR-1", "decision-1"]);
	});

	it("drops the answers for older text, and reads each project's statuses once while it is open", async () => {
		const olderAnswer = Promise.withResolvers<Response>();
		await renderWorkspace("orchard", (url) =>
			url.pathname === "/projects/orchard/api/search" && url.searchParams.get("query") === "inv"
				? olderAnswer.promise
				: answerProjects(url),
		);
		await openSearch();
		await typeQuery("inv");
		await typeQuery("invoice");
		expect(options().map(workspaceIdOf)).toEqual(["ORCH-1", "doc-2", "PEAR-1", "decision-1"]);

		// Orchard's answer for "inv" lands after "invoice" was searched, and is dropped.
		const older: SearchResult[] = [{ type: "task", task: task("ORCH-9", "Old answer", "To Do"), score: 0.01 }];
		await act(async () => olderAnswer.resolve(Response.json(older)));
		expect(options().map(workspaceIdOf)).not.toContain("ORCH-9");
		expect(requestsTo("statuses")).toEqual([
			"/projects/fig/api/statuses",
			"/projects/orchard/api/statuses",
			"/projects/pear/api/statuses",
		]);
	});

	it("reads a project's statuses again with the next search when reading them failed", async () => {
		// Pear Store's first statuses read fails; the later ones answer.
		let pearStatusReads = 0;
		await renderWorkspace("orchard", (url) =>
			url.pathname === "/projects/pear/api/statuses" && ++pearStatusReads === 1
				? new Response("Unavailable", { status: 503 })
				: answerProjects(url),
		);
		await openSearch();
		await typeQuery("inv");
		expect(options().map(workspaceIdOf)).toEqual(["ORCH-1", "doc-2"]);

		await typeQuery("invoice");
		expect(options().map(workspaceIdOf)).toEqual(["ORCH-1", "doc-2", "PEAR-1", "decision-1"]);
		expect(pearStatusReads).toBe(2);
	});

	it("chooses the open project's best match first, though another project's search scores better", async () => {
		// Orchard comes first in the workspace file, and its search finds a closer match than Pear Store's.
		const closer: SearchResult[] = [{ type: "task", task: exportTask, score: 0.01 }];
		await renderWorkspace("pear", (url) =>
			url.pathname === "/projects/orchard/api/search" ? Response.json(closer) : answerProjects(url),
		);
		await openSearch();
		await typeQuery("invoice");

		expect(groupNames()).toEqual(["Pear Store Tasks", "Pear Store Decisions", "Orchard Tasks"]);
		expect(workspaceIdOf(chosen())).toBe("PEAR-1");
	});

	it("opens a result of another project as a page of that project, and one of the open project in the app", async () => {
		await renderWorkspace("orchard");
		const pageLoads = recordPageLoads();
		await openSearch();
		await typeQuery("invoice");

		// The open project's best match is chosen first, though Pear Store's task scores better. Chosen with the arrow
		// keys, Pear Store's task loads its page there.
		expect(workspaceIdOf(chosen())).toBe("ORCH-1");
		await press(field(), "ArrowDown");
		await press(field(), "ArrowDown");
		expect(workspaceIdOf(chosen())).toBe("PEAR-1");
		await press(field(), "Enter");
		expect(dialog()).toBeNull();
		expect(pageLoads).toEqual(["/projects/pear/tasks/PEAR-1/invoice-page"]);
		expect(address()).toBe("/tasks");

		// A result of the open project opens in the app, as its row in the Tasks list does.
		await openSearch();
		await waitForSearch();
		await press(field(), "Enter");
		expect(address()).toBe("/tasks?task=ORCH-1");
		expect(pageLoads).toHaveLength(1);

		// A decision of another project is a page of that project.
		await openSearch();
		await waitForSearch();
		expect(optionWithId("decision-1")?.getAttribute("href")).toBe("/projects/pear/decisions/1/show-invoices-in-the-account");
	});

	it("names each project that was not searched after the results, with its reason cut to a line that opens whole", async () => {
		await renderWorkspace("orchard");
		await openSearch();
		await typeQuery("invoice");

		// The others' results stay listed.
		expect(options().map(workspaceIdOf)).toEqual(["ORCH-1", "doc-2", "PEAR-1", "decision-1"]);
		expect(notSearched().map((entry) => entry.textContent)).toEqual([
			"LedgerProject directory is missing",
			"FigSearch failed",
		]);
		const fig = notSearched()[1] as HTMLButtonElement;
		expect(fig.getAttribute("aria-expanded")).toBe("false");
		expect(reasonOf(fig)?.hidden).toBe(true);
		await act(async () => fig.click());
		expect(fig.getAttribute("aria-expanded")).toBe("true");
		expect(reasonOf(fig)?.hidden).toBe(false);
		expect(reasonOf(fig)?.textContent).toBe("Search failed");
	});

	it("says the search failed when no project could be searched", async () => {
		spyOn(console, "error").mockImplementation(() => {});
		await renderWorkspace("orchard", (url) =>
			url.pathname.endsWith("/api/search") ? new Response("Unavailable", { status: 503 }) : answerProjects(url),
		);
		await openSearch();
		await typeQuery("invoice");

		expect(statusLine()).toBe("Search failed");
		expect(notSearched().map((entry) => entry.textContent?.split(":")[0])).toEqual([
			"OrchardHTTP 503",
			"Pear StoreHTTP 503",
			"LedgerProject directory is missing",
			"FigHTTP 503",
		]);
	});

	it("chooses another project whose name matches first, and Enter opens it at once while the search runs", async () => {
		await renderWorkspace("orchard");
		const pageLoads = recordPageLoads();
		await openSearch();
		// The open project is not offered: opening it would only load this page again.
		await type("orch");
		expect(options().map((option) => option.textContent)).toEqual([]);

		await type("pear");
		expect(statusLine()).toBe("Searching…");
		expect(chosen()?.textContent).toBe("Pear Store");
		await press(field(), "Enter");
		expect(dialog()).toBeNull();
		expect(pageLoads).toEqual(["/projects/pear/tasks"]);
	});

	it("opens the same dialog from the workspace view, where a project is found by its name", async () => {
		await renderWorkspace();
		// The sidebar has the search button of a project, and no field that filters the projects.
		expect(sidebarSearch()).toBeTruthy();
		expect(document.querySelector("#root input")).toBeNull();

		await press(document.body, "k", { ctrlKey: true });
		await typeQuery("orch");
		expect(chosen()?.textContent).toBe("Orchard");
		expect(chosen()?.getAttribute("href")).toBe("/projects/orchard/board");
		// No project is open: after the matching projects come the projects in the order of the workspace file, and each
		// result loads its page.
		expect(groupNames()).toEqual(["Projects", "Orchard Tasks", "Orchard Docs", "Pear Store Tasks", "Pear Store Decisions"]);
		expect(optionWithId("ORCH-1")?.getAttribute("href")).toBe("/projects/orchard/board/ORCH-1/export-invoices-as-csv");
	});
});
