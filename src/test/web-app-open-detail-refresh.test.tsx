import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Core } from "../core/backlog.ts";
import { BacklogServer } from "../server/index.ts";
import { type TaskDetail, toTaskDetail } from "../core/task-detail.ts";
import type { BacklogConfig, SearchResult, Task } from "../types/index.ts";
import App from "../web/App.tsx";
import WorkspacePage from "../web/components/WorkspacePage";
import { WorkspaceProvider } from "../web/contexts/WorkspaceContext";
import { apiClient } from "../web/lib/api.ts";
import { setNativeInputValue } from "./react-dom-input.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const statuses = ["To Do", "In Progress", "Done"];

let activeRoot: Root | null = null;
let activeDom: JSDOM | null = null;
const restore: Array<() => void> = [];

function makeTask(id: string, status: string, dependencies: string[] = []): Task {
	return {
		id,
		title: `Task ${id}`,
		status,
		dependencies,
		assignee: [],
		labels: [],
		createdDate: new Date().toISOString().slice(0, 10),
		rawContent: "",
	};
}

/** The one message the app listens to for "the records on disk changed". */
type FakeSocket = { onmessage: ((event: { data: string }) => void) | null; onclose: (() => void) | null; close(): void };

/**
 * Everything this file plants on the global object, restored afterwards. Bun runs test files in one
 * runtime, so a stub left behind here (a fake WebSocket above all) would break the suites that open
 * real sockets.
 */
function assignGlobals(values: Record<string, unknown>) {
	const globals = globalThis as unknown as Record<string, unknown>;
	const previous = Object.fromEntries(Object.keys(values).map((key) => [key, globals[key]]));
	Object.assign(globals, values);
	restore.push(() => Object.assign(globals, previous));
}

function setupDom(url: string): { container: HTMLElement; sockets: FakeSocket[] } {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url });
	const jsdomWindow = activeDom.window;
	assignGlobals({
		IS_REACT_ACT_ENVIRONMENT: true,
		window: jsdomWindow,
		document: jsdomWindow.document,
		navigator: jsdomWindow.navigator,
		localStorage: jsdomWindow.localStorage,
		Element: jsdomWindow.Element,
		HTMLElement: jsdomWindow.HTMLElement,
		HTMLInputElement: jsdomWindow.HTMLInputElement,
		HTMLTextAreaElement: jsdomWindow.HTMLTextAreaElement,
		HTMLSelectElement: jsdomWindow.HTMLSelectElement,
		// The app and its component libraries construct and dispatch DOM events, which jsdom only
		// accepts from its own constructors.
		Event: jsdomWindow.Event,
		CustomEvent: jsdomWindow.CustomEvent,
		MouseEvent: jsdomWindow.MouseEvent,
		KeyboardEvent: jsdomWindow.KeyboardEvent,
		Node: jsdomWindow.Node,
		MutationObserver: jsdomWindow.MutationObserver,
		getComputedStyle: jsdomWindow.getComputedStyle.bind(jsdomWindow),
		requestAnimationFrame: (callback: FrameRequestCallback) => jsdomWindow.setTimeout(callback, 0),
		cancelAnimationFrame: (handle: number) => jsdomWindow.clearTimeout(handle),
	});
	window.matchMedia = () =>
		({
			matches: false,
			media: "",
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList;
	const htmlElementPrototype = window.HTMLElement.prototype as unknown as {
		attachEvent?: () => void;
		detachEvent?: () => void;
	};
	htmlElementPrototype.attachEvent ??= () => {};
	htmlElementPrototype.detachEvent ??= () => {};

	const sockets: FakeSocket[] = [];
	class SocketStub implements FakeSocket {
		onmessage: ((event: { data: string }) => void) | null = null;
		onclose: (() => void) | null = null;
		onopen: (() => void) | null = null;
		onerror: ((error: unknown) => void) | null = null;
		readyState = 1;
		static readonly OPEN = 1;
		static readonly CONNECTING = 0;
		constructor() {
			sockets.push(this);
		}
		close() {
			this.readyState = 3;
		}
		send() {}
	}
	assignGlobals({ WebSocket: SocketStub });
	const windowGlobals = window as unknown as Record<string, unknown>;
	windowGlobals.WebSocket = SocketStub;

	return { container: document.getElementById("root") as HTMLElement, sockets };
}

function stubApi(handlers: {
	search: () => SearchResult[];
	fetchTask: (id: string) => Promise<TaskDetail>;
	/** The drafts page reads this endpoint directly rather than through the API client. */
	drafts?: () => Task[];
}) {
	if (handlers.drafts) {
		const drafts = handlers.drafts;
		assignGlobals({
			fetch: async (input: RequestInfo | URL) =>
				String(input).includes("/api/drafts")
					? new Response(JSON.stringify(drafts()), { headers: { "content-type": "application/json" } })
					: new Response("{}", { headers: { "content-type": "application/json" } }),
		});
	}
	const originals = {
		checkStatus: apiClient.checkStatus.bind(apiClient),
		fetchStatuses: apiClient.fetchStatuses.bind(apiClient),
		fetchConfig: apiClient.fetchConfig.bind(apiClient),
		fetchMilestones: apiClient.fetchMilestones.bind(apiClient),
		fetchArchivedMilestones: apiClient.fetchArchivedMilestones.bind(apiClient),
		search: apiClient.search.bind(apiClient),
		fetchDuplicateTaskRepairPlan: apiClient.fetchDuplicateTaskRepairPlan.bind(apiClient),
		fetchTask: apiClient.fetchTask.bind(apiClient),
	};
	restore.push(() => Object.assign(apiClient, originals));

	apiClient.checkStatus = async () => ({ initialized: true, projectName: "Readiness" }) as never;
	apiClient.fetchStatuses = async () => statuses;
	apiClient.fetchConfig = async () => ({ projectName: "Readiness", statuses }) as BacklogConfig;
	apiClient.fetchMilestones = async () => [];
	apiClient.fetchArchivedMilestones = async () => [];
	apiClient.search = async () => handlers.search();
	apiClient.fetchDuplicateTaskRepairPlan = async () => ({ groups: [] }) as never;
	apiClient.fetchTask = async (id: string) => handlers.fetchTask(id);
}

const settle = async (rounds = 6) => {
	for (let round = 0; round < rounds; round += 1) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 5));
		});
	}
};

const waitFor = async (describe: string, predicate: () => boolean) => {
	for (let attempt = 0; attempt < 40; attempt += 1) {
		if (predicate()) return;
		await settle(1);
	}
	throw new Error(`Timed out waiting for ${describe}`);
};

const waitForText = async (container: HTMLElement, text: string) =>
	await waitFor(JSON.stringify(text), () => Boolean(container.textContent?.includes(text)));

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	while (restore.length > 0) restore.pop()?.();
	activeDom?.window.close();
	activeDom = null;
});

describe("tasks opened from the workspace Overview", () => {
	let directory: string;
	let projects: { id: string; path: string }[];
	let cores: Core[];
	let server: BacklogServer;
	let origin: string;
	let detailReads: string[];
	let writes: string[];

	beforeEach(async () => {
		directory = await createTestDirOutsideRepository("overview-task-panel");
		projects = ["First", "Second"].map((id) => ({ id, path: join(directory, id) }));
		cores = projects.map(({ path }) => new Core(path));
		server = new BacklogServer({ file: join(directory, "backlog-workspace.yml"), projects });
		for (const [index, project] of projects.entries()) {
			await mkdir(project.path);
			await initializeFilesystemTestProject(cores[index]!, project.id);
			await cores[index]!.createTaskFromInput({ title: project.id + " title" });
		}
		await server.start(0, false);
		origin = "http://127.0.0.1:" + server.getPort();
		detailReads = [];
		writes = [];
		const transport = globalThis.fetch;
		assignGlobals({ fetch: (input: RequestInfo | URL, init?: RequestInit) => {
			const url = new URL(String(input), origin);
			if (url.pathname.endsWith("/task/TASK-1")) detailReads.push(url.pathname);
			if (init?.method && init.method !== "GET") writes.push(init.method + " " + url.pathname);
			return transport(url, init);
		} });
	});

	afterEach(async () => {
		await act(async () => activeRoot?.unmount());
		activeRoot = null;
		await server.stop();
		for (const core of cores) {
			core.disposeSearchService();
			core.disposeContentStore();
		}
		await safeCleanup(directory);
	});

	async function openOverview(address: string) {
		const { container } = setupDom(address);
		document.title = "Backlog.md - Task Management";
		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<StrictMode><WorkspaceProvider projects={projects}><WorkspacePage /></WorkspaceProvider></StrictMode>);
		});
		return container;
	}
	const click = async (element: HTMLElement) => act(async () => element.click());
	const taskOf = (view: HTMLElement) => view.querySelector<HTMLElement>('article[aria-label^="TASK-1:"]');
	const action = (view: HTMLElement, label: string) => Array.from(taskOf(view)?.querySelectorAll("button") ?? [])
		.find((button) => button.textContent?.trim() === label)!;

	it("edits only the selected project's TASK-1 after sharing and expanding an Overview panel", async () => {
		let view = await openOverview(origin + "/");
		const overviewLink = () => view.querySelector<HTMLAnchorElement>('article[aria-label="Second"] a[href*="TASK-1"]');
		await waitFor("the second project's Overview task", () => !!overviewLink());
		expect(detailReads).toEqual([]);
		expect(writes).toEqual([]);
		const fullPagePath = "/projects/Second/board/TASK-1/second-title";
		expect(overviewLink()?.getAttribute("href")).toBe(fullPagePath);
		await click(overviewLink()!);
		const task = () => taskOf(view);
		await waitFor("Second's task detail", () => task()?.getAttribute("aria-label") === "TASK-1: Second title");
		const openSecond = "POST /projects/Second/api/open";
		expect(writes).toEqual([openSecond]);
		expect(document.title).toBe("Second - Task Management");
		// Over the Overview the breadcrumb leads from the task's project, whose name opens the project's own pages.
		const breadcrumb = task()?.querySelector("nav[aria-label='Breadcrumb']");
		expect(Array.from(breadcrumb?.querySelectorAll("li:not([aria-hidden])") ?? [], (entry) => entry.textContent))
			.toEqual(["Second", "TASK-1"]);
		expect(breadcrumb?.querySelector("a")?.getAttribute("href")).toBe("/projects/Second");
		const shared = new URL(window.location.href);
		expect(shared.pathname).toBe("/");
		expect(shared.searchParams.get("project")).toBe("Second");
		expect(shared.searchParams.get("task")).toBe("TASK-1");

		// A separate browser window opens only the copied address. It has no saved router state.
		await act(async () => activeRoot?.unmount());
		activeRoot = null;
		activeDom?.window.close();
		view = await openOverview(shared.href);
		await waitFor("the shared project's task", () => task()?.getAttribute("aria-label") === "TASK-1: Second title");
		await click(action(view, "Edit"));
		const titleField = () => task()?.querySelector<HTMLInputElement>('input[aria-label="Title"]');
		await act(async () => setNativeInputValue(titleField()!, "Updated in Second"));
		await click(action(view, "Expand"));
		expect(window.location.pathname).toBe(fullPagePath);
		expect(titleField()?.value).toBe("Updated in Second");
		await click(action(view, "Save"));
		await waitFor("Second's saved task", () => !!task()?.querySelector("h1") && !titleField());
		await click(task()!.querySelector<HTMLButtonElement>('[aria-label="Close task"]')!);
		await waitFor("Close returning to the Overview", () => !task() && !!overviewLink());
		expect(window.location.pathname + window.location.search).toBe("/");
		expect(document.title).toBe("Backlog.md - Task Management");
		expect(new Set(detailReads)).toEqual(new Set(["/projects/Second/api/task/TASK-1"]));
		expect(writes).toEqual([openSecond, openSecond, "PUT /projects/Second/api/tasks/TASK-1"]);
		expect(await Promise.all(cores.map(async (core) => (await core.filesystem.loadTask("TASK-1"))?.title)))
			.toEqual(["First title", "Updated in Second"]);
	});

	it("shows the dependency cleanup result on Overview after demoting its task", async () => {
		await cores[1]!.createTaskFromInput({ title: "Dependent", dependencies: ["TASK-1"] });
		const view = await openOverview(origin + "/?project=Second&task=TASK-1");
		await waitFor("Second's task", () => taskOf(view)?.getAttribute("aria-label") === "TASK-1: Second title");
		window.confirm = () => true;
		await click(taskOf(view)!.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!);
		await click(action(view, "Demote to draft"));
		await waitFor("demotion returning to Overview", () => !taskOf(view) && window.location.search === "");
		expect(view.textContent).toContain("Removed references to TASK-1 from TASK-2");
	});

	it("keeps the other project's editor when an earlier archive response arrives", async () => {
		const archived = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const transport = globalThis.fetch;
		assignGlobals({ fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
			const response = await transport(input, init);
			if (!String(input).endsWith("/projects/First/api/tasks/TASK-1/archive")) return response;
			expect(response.ok).toBe(true);
			const held = new Response(await response.text(), { headers: response.headers });
			archived.resolve();
			await release.promise;
			return held;
		} });
		const view = await openOverview(origin + "/");
		const row = (project: string) => view.querySelector<HTMLAnchorElement>(`article[aria-label="${project}"] a[href*="TASK-1"]`);
		await waitFor("both Overview tasks", () => !!row("First") && !!row("Second"));
		await click(row("First")!);
		await waitFor("First's task", () => taskOf(view)?.getAttribute("aria-label") === "TASK-1: First title");
		window.confirm = () => true;
		await click(taskOf(view)!.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!);
		await click(action(view, "Archive"));
		try {
			await act(async () => { await archived.promise; });
			await act(async () => window.history.back());
			await waitFor("Back returning to Overview", () => !taskOf(view));
			await click(row("Second")!);
			await waitFor("Second's task", () => taskOf(view)?.getAttribute("aria-label") === "TASK-1: Second title");
			await click(action(view, "Edit"));
			const title = () => taskOf(view)?.querySelector<HTMLInputElement>('input[aria-label="Title"]');
			await act(async () => setNativeInputValue(title()!, "Unsaved work in Second"));

			await act(async () => release.resolve());
			await settle(2);
			expect(new URLSearchParams(window.location.search).get("project")).toBe("Second");
			expect(title()?.value).toBe("Unsaved work in Second");
		} finally {
			release.resolve();
		}
	});
});

/**
 * The browser only ever receives the active task corpus. Readiness is derived from more than that:
 * the completed records, the configured terminal status, and the identities the store knows are
 * contested. A refresh that shows no visible change can still follow one of those moving, so the
 * open task's detail is read again whenever the data refreshes, and only the newest read may land.
 */
describe("open task detail across refreshes", () => {
	it("retires reads before an own write but still notices a fresh restore to the same file revision", async () => {
		const opened = { ...makeTask("TASK-2", "To Do"), revision: "opened" };
		const first = { ...opened, priority: "high", revision: "first-save" };
		const second = { ...opened, priority: "low", revision: "second-save" };
		let current: Task = opened;
		let holdReads = false;
		const pending: Array<(detail: TaskDetail) => void> = [];
		const detailFor = (task: Task) => toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses });
		const { container, sockets } = setupDom("http://localhost/tasks/TASK-2");
		stubApi({
			search: () => [{ type: "task", score: null, task: current }],
			fetchTask: async () => holdReads
				? await new Promise<TaskDetail>((resolve) => pending.push(resolve)) : detailFor(current),
		});
		let holdSearch = false;
		let releaseSearch!: () => void;
		const searchGate = new Promise<void>((resolve) => { releaseSearch = resolve; });
		apiClient.search = async () => {
			if (holdSearch) await searchGate;
			return [{ type: "task", score: null, task: current }];
		};
		const originalUpdate = apiClient.updateTask;
		restore.push(() => { apiClient.updateTask = originalUpdate; });
		const revisions: Array<string | undefined> = [];
		apiClient.updateTask = async (_id, updates) => {
			revisions.push(updates.expectedRevision);
			current = revisions.length === 1 ? first : second;
			return current;
		};
		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
		});
		await waitForText(container, "Task TASK-2");
		const button = (text: string) => Array.from(container.querySelectorAll("button"))
			.find((candidate) => candidate.textContent?.trim() === text)!;
		await act(async () => { button("Edit").click(); });
		const priority = Array.from(container.querySelectorAll("select"))
			.find((select) => select.textContent?.includes("No Priority"))!;
		const changePriority = async (value: string) => {
			await act(async () => {
				priority.value = value;
				priority.dispatchEvent(new window.Event("change", { bubbles: true }));
			});
		};
		holdReads = true;
		await changePriority("high");
		await waitFor("the first own detail refresh", () => pending.length > 0);
		const firstRefresh = pending[0]!;
		holdSearch = true;
		await changePriority("low");
		await settle(2);
		await act(async () => { firstRefresh(detailFor(first)); });
		await settle(2);
		expect(revisions).toEqual(["opened", "first-save"]);
		expect(priority.value).toBe("low");
		expect(button("Save").disabled).toBe(false);
		expect(container.textContent).not.toContain("A newer version of this task is available");

		// A later read after Git restores the earlier bytes is a real incoming change.
		current = first;
		holdReads = false;
		holdSearch = false;
		await act(async () => {
			releaseSearch();
			for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
		});
		await waitForText(container, "A newer version of this task is available");
		expect(button("Save").disabled).toBe(true);
		expect(priority.value).toBe("low");
	});

	it("re-reads the detail on a refresh that changed nothing the browser can see", async () => {
		const dependent = makeTask("TASK-2", "To Do", ["TASK-9"]);
		// TASK-9 is a completed record: it never appears in the corpus the browser is sent.
		let completedDependency: Task | null = null;
		let detailReads = 0;

		const { container, sockets } = setupDom("http://localhost/tasks/TASK-2");
		stubApi({
			search: () => [{ type: "task", score: null, task: dependent }],
			fetchTask: async () => {
				detailReads += 1;
				return toTaskDetail(dependent, {
					tasks: [dependent],
					archivedTasks: completedDependency ? [completedDependency] : [],
					statuses,
				});
			},
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		await waitForText(container, "Unknown dependency TASK-9");
		const readsAfterOpen = detailReads;

		// Someone files the dependency as completed work. Nothing in the browser's corpus moves.
		completedDependency = makeTask("TASK-9", "Done");
		await act(async () => {
			for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
			await Promise.resolve();
		});

		await waitForText(container, "Ready to start");
		expect(detailReads).toBeGreaterThan(readsAfterOpen);
		expect(container.textContent).not.toContain("Unknown dependency TASK-9");
	});

	it("ignores a detail read that a newer one has already overtaken", async () => {
		const dependent = makeTask("TASK-2", "To Do", ["TASK-9"]);
		const blockedDetail = toTaskDetail(dependent, { tasks: [dependent], archivedTasks: [], statuses });
		const readyDetail = toTaskDetail(dependent, {
			tasks: [dependent],
			archivedTasks: [makeTask("TASK-9", "Done")],
			statuses,
		});

		// Every read after the page is open is held open until the test releases it, so the two
		// refreshes below can be answered out of order.
		const pending: Array<(detail: TaskDetail) => void> = [];
		let opened = false;
		const { container, sockets } = setupDom("http://localhost/tasks/TASK-2");
		stubApi({
			search: () => [{ type: "task", score: null, task: dependent }],
			fetchTask: async () => {
				if (!opened) {
					opened = true;
					return blockedDetail;
				}
				return await new Promise<TaskDetail>((resolve) => pending.push(resolve));
			},
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		await waitForText(container, "Unknown dependency TASK-9");

		const refresh = async () => {
			await act(async () => {
				for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
				await Promise.resolve();
			});
			await settle(2);
		};
		await refresh();
		await refresh();
		expect(pending.length).toBeGreaterThanOrEqual(2);

		// The newest read answers first with the dependency completed, then an older one answers with
		// the state it was asked about. The stale answer must not land on top of the fresh one.
		const newest = pending[pending.length - 1];
		const oldest = pending[0];
		expect(newest).not.toBe(oldest);
		await act(async () => {
			newest?.(readyDetail);
			await Promise.resolve();
		});
		await waitForText(container, "Ready to start");
		await act(async () => {
			oldest?.(blockedDetail);
			await Promise.resolve();
		});
		await settle(3);

		expect(container.textContent).toContain("Ready to start");
		expect(container.textContent).not.toContain("Unknown dependency TASK-9");
	});

	it("reads the detail of a draft opened from the drafts page", async () => {
		const blocker = makeTask("TASK-1", "In Progress");
		const draft: Task = { ...makeTask("DRAFT-1", "Draft", ["TASK-1"]), title: "Draft with dependency" };
		const requestedIds: string[] = [];

		const { container } = setupDom("http://localhost/drafts");
		stubApi({
			search: () => [{ type: "task", score: null, task: blocker }],
			drafts: () => [draft],
			fetchTask: async (id) => {
				requestedIds.push(id);
				return toTaskDetail(draft, { tasks: [blocker, draft], archivedTasks: [], statuses });
			},
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		await waitForText(container, "Draft with dependency");

		// Each draft on the Drafts page is a link to its task route.
		const row = Array.from(container.querySelectorAll("main a")).find((element) =>
			element.textContent?.includes("Draft with dependency"),
		);
		expect(row).toBeTruthy();
		await act(async () => {
			row?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
			await Promise.resolve();
		});

		// Drafts are not part of the task corpus the page syncs against, so without a detail read
		// there is no verdict to render at all.
		await waitForText(container, "Blocked by TASK-1");
		expect(requestedIds).toContain("DRAFT-1");
	});

	it("drops a detail read left in flight when the task page is closed and reopened", async () => {
		const dependent = makeTask("TASK-2", "To Do", ["TASK-9"]);
		const blockedDetail = toTaskDetail(dependent, { tasks: [dependent], archivedTasks: [], statuses });
		const readyDetail = toTaskDetail(dependent, {
			tasks: [dependent],
			archivedTasks: [makeTask("TASK-9", "Done")],
			statuses,
		});

		const pending: Array<(detail: TaskDetail) => void> = [];
		let opened = false;
		const { container, sockets } = setupDom("http://localhost/tasks/TASK-2");
		stubApi({
			search: () => [{ type: "task", score: null, task: dependent }],
			fetchTask: async () => {
				if (!opened) {
					opened = true;
					return blockedDetail;
				}
				return await new Promise<TaskDetail>((resolve) => pending.push(resolve));
			},
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		await waitForText(container, "Unknown dependency TASK-9");

		// A refresh leaves a read in flight, and the reader closes the page before it answers.
		await act(async () => {
			for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
			await Promise.resolve();
		});
		await settle(2);
		const staleRead = pending[pending.length - 1];
		expect(staleRead).toBeTruthy();

		const close = container.querySelector("button[aria-label='Close task']");
		expect(close).toBeTruthy();
		await act(async () => {
			close?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			await Promise.resolve();
		});
		await settle(2);

		// Reopening from the list goes through the task route, which is the read whose answer counts.
		const reopen = container.querySelector("a[aria-label^='Open TASK-2']");
		expect(reopen).toBeTruthy();
		await act(async () => {
			reopen?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
			await Promise.resolve();
		});
		await settle(2);
		const routedRead = pending[pending.length - 1];
		expect(routedRead).not.toBe(staleRead);

		await act(async () => {
			routedRead?.(readyDetail);
			await Promise.resolve();
		});
		await waitForText(container, "Ready to start");

		// The read from before the page closed answers last, and must not land on the reopened one.
		await act(async () => {
			staleRead?.(blockedDetail);
			await Promise.resolve();
		});
		await settle(3);
		expect(container.textContent).toContain("Ready to start");
		expect(container.textContent).not.toContain("Unknown dependency TASK-9");
	});

	it("keeps the routed task on screen when an older task's refresh read answers late", async () => {
		const alpha = { ...makeTask("TASK-1", "To Do", ["TASK-9"]), title: "Alpha task" };
		const beta = { ...makeTask("TASK-2", "To Do"), title: "Beta task" };
		const detailFor = (task: Task) => toTaskDetail(task, { tasks: [alpha, beta], archivedTasks: [], statuses });

		// Only the read that opens the page answers immediately; every later read is held open so
		// the test decides the order they come back in.
		const pending = new Map<string, Array<(detail: TaskDetail) => void>>();
		let openingRead = true;
		const { container, sockets } = setupDom("http://localhost/tasks/TASK-1");
		stubApi({
			search: () => [
				{ type: "task", score: null, task: alpha },
				{ type: "task", score: null, task: beta },
			],
			fetchTask: async (id) => {
				if (openingRead) {
					openingRead = false;
					return detailFor(alpha);
				}
				return await new Promise<TaskDetail>((resolve) => {
					const queue = pending.get(id) ?? [];
					queue.push(resolve);
					pending.set(id, queue);
				});
			},
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		const pageText = () => container.querySelector("article")?.textContent ?? "";
		await waitForText(container, "Alpha task");
		expect(pageText()).toContain("Alpha task");

		// The reader navigates to another task, leaving that route's read in flight...
		const openBeta = container.querySelector("a[aria-label^='Open TASK-2']");
		expect(openBeta).toBeTruthy();
		await act(async () => {
			openBeta?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
			await Promise.resolve();
		});
		await settle(2);
		expect(pending.get(beta.id)?.length).toBeGreaterThan(0);

		// ...and a refresh arrives while it is, which starts a read of the task still on screen.
		await act(async () => {
			for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
			await Promise.resolve();
		});
		await settle(2);
		expect(pending.get(alpha.id)?.length).toBeGreaterThan(0);

		// Answer the reads of the task the route now names.
		const answer = async (id: string, task: Task) => {
			await act(async () => {
				for (const resolve of pending.get(id) ?? []) resolve(detailFor(task));
				await Promise.resolve();
			});
			await settle(2);
		};
		await answer(beta.id, beta);
		await waitFor("the page to show the routed task", () => pageText().includes("Beta task"));

		// The reads of the task left behind answer last. The URL says TASK-2, so the page has to.
		await answer(alpha.id, alpha);
		expect(pageText()).toContain("Beta task");
		expect(pageText()).not.toContain("Alpha task");
	});

	it("re-reads an open draft when the data refreshes", async () => {
		const blocker = makeTask("TASK-1", "In Progress");
		const draft: Task = { ...makeTask("DRAFT-1", "Draft", ["TASK-1"]), title: "Draft with dependency" };
		let blockerCompleted = false;

		const { container, sockets } = setupDom("http://localhost/drafts");
		stubApi({
			search: () => [{ type: "task", score: null, task: blocker }],
			drafts: () => [draft],
			fetchTask: async () =>
				toTaskDetail(draft, {
					tasks: blockerCompleted ? [draft] : [blocker, draft],
					archivedTasks: blockerCompleted ? [makeTask("TASK-1", "Done")] : [],
					statuses,
				}),
		});

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<App />);
			await Promise.resolve();
		});
		await waitForText(container, "Draft with dependency");
		const row = Array.from(container.querySelectorAll("main a")).find((element) =>
			element.textContent?.includes("Draft with dependency"),
		);
		await act(async () => {
			row?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
			await Promise.resolve();
		});
		await waitForText(container, "Blocked by TASK-1");

		// The blocker is completed elsewhere. A draft is not in the task corpus the page syncs
		// against, so nothing about the refresh names it: the read has to follow the refresh itself.
		blockerCompleted = true;
		await act(async () => {
			for (const socket of sockets) socket.onmessage?.({ data: "tasks-updated" });
			await Promise.resolve();
		});
		await waitFor("the draft’s dependency to show Completed", () =>
			container.querySelector('section[aria-label="Depends on (1)"]')?.textContent?.includes("Completed") === true,
		);
		expect(container.textContent).not.toContain("Ready to start");
		expect(container.textContent).not.toContain("Blocked by TASK-1");
	});
});
