import { afterEach, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import type { MilestoneRow } from "../core/milestone-progress.ts";
import { withReadiness } from "../core/task-detail.ts";
import type { Task, TaskQuestion } from "../types";
import SuperprojectTasksView from "../web/components/SuperprojectTasksView";
import WorkspaceOverview from "../web/components/WorkspaceOverview";
import WorkspacePage from "../web/components/WorkspacePage";
import { WorkspaceProvider } from "../web/contexts/WorkspaceContext";
import { overviewTaskProject } from "../web/lib/task-links";
import { projectIdFromPath } from "../web/lib/workspace";
import { labelWorkspaceProjects, readWorkspaceProject, type WorkspaceProjectView } from "../web/lib/workspace-overview";
import { findCombobox, readComboboxChoices, selectComboboxOption, setNativeInputValue } from "./react-dom-input.ts";
import { waitUntil } from "./test-utils.ts";

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterEach(() => {
	globalThis.fetch = originalFetch;
	if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
});

/** A date-only value `days` calendar days before today in the local time zone, the days the compact date counts. */
function localDaysAgo(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() - days);
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

/** An empty browser page at an address of the workspace, with the globals that WorkspacePage reads. */
function openWorkspacePage(address = "/tasks") {
	const dom = new JSDOM("<div id='app'></div>", { url: `http://localhost${address}` });
	const sockets: Array<{ onmessage?: (message: { data: string }) => void }> = [];
	const previous = {
		window: globalThis.window,
		document: globalThis.document,
		Node: globalThis.Node,
		Element: globalThis.Element,
		WebSocket: globalThis.WebSocket,
		Event: globalThis.Event,
		CustomEvent: globalThis.CustomEvent,
		IS_REACT_ACT_ENVIRONMENT: Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT"),
	};
	Object.assign(globalThis, {
		window: dom.window,
		document: dom.window.document,
		Node: dom.window.Node,
		Element: dom.window.Element,
		Event: dom.window.Event,
		CustomEvent: dom.window.CustomEvent,
		IS_REACT_ACT_ENVIRONMENT: true,
		localStorage: dom.window.localStorage,
		WebSocket: class {
			onmessage?: (message: { data: string }) => void;
			constructor() {
				sockets.push(this);
			}
			close() {}
		},
	});
	const mount = document.getElementById("app")!;
	const root = createRoot(mount);
	return {
		mount,
		root,
		/** Tells the page that the tasks of a project changed, as the server does. */
		announceTasksOf: (projectId: string) => {
			const data = JSON.stringify({ projectId, event: "tasks-updated" });
			for (const socket of sockets) socket.onmessage?.({ data });
		},
		close: () => {
			act(() => root.unmount());
			Object.assign(globalThis, previous);
			dom.window.close();
		},
	};
}

/** A row of `backlog milestone list`. */
const milestoneRow = (treePath: string, id: string, title: string, changes: Partial<MilestoneRow>): MilestoneRow => ({
	...{ treePath, id, title, subproject: treePath, projectName: treePath, archived: false, linkedMilestones: [] },
	...{ tasks: [], total: 0, doneCount: 0, progress: 0, isCompleted: false, ...changes },
});

it("shows working-copy counts and keeps tasks, open questions, proposed decisions and drafts in their own project", async () => {
	globalThis.localStorage = new JSDOM("", { url: "http://localhost" }).window.localStorage;
	const names = ["First", "Second"];
	const questions: Record<string, TaskQuestion[]> = {
		// Out of number order, with Q2 answered: Q3 is the newest open question, the one the task lists first.
		"TASK-1": [
			{ index: 1, body: "Which storage?", createdDate: localDaysAgo(10), answers: [] },
			{ index: 3, body: "Which region?", createdDate: localDaysAgo(3), answers: [] },
			{ index: 2, body: "Which format?", createdDate: localDaysAgo(9), answers: [{ body: "Markdown", createdDate: localDaysAgo(8) }] },
		],
		// Every question has its answer, so nothing waits.
		"TASK-3": [{ index: 1, body: "Who owns it?", createdDate: localDaysAgo(5), answers: [{ body: "We do", createdDate: localDaysAgo(4) }] }],
	};
	// Older than a week, so its row shows the date itself, in the configured dd/mm/yyyy.
	const oldestDraftDate = localDaysAgo(40);
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		const [, , id, , endpoint] = url.pathname.split("/");
		if (!id || !names.includes(id)) throw new Error("Unscoped request: " + url);
		const statuses = id === "First" ? ["To Do", "Building", "Done"] : ["Inbox", "Building", "Review", "Released"];
		const records = [
			{ id: "TASK-1", status: "Building", ordinal: 2 },
			{ id: "TASK-2", status: statuses[0], ordinal: 8 },
			{ id: "TASK-3", status: statuses[0], ordinal: 1 },
			{ id: "TASK-4", status: statuses.at(-1) },
			...(id === "Second" ? [{ id: "TASK-5", status: "review" }] : []),
		].map((task) => ({
			...task,
			isReady: task.id === "TASK-2" || (task.id === "TASK-3" && id === "Second"),
			isBlocked: id === "First" && (task.id === "TASK-1" || task.id === "TASK-3"),
			title: id + " " + task.id,
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-11-01",
			questions: questions[task.id],
		}));
		expect(endpoint).toBe("overview");
		expect(url.searchParams.get("records")).toBe("true");
		return Response.json({
			config: { projectName: id, statuses, dateFormat: "dd/mm/yyyy" },
			tasks: records,
			openTasks: id === "First" ? 3 : 4,
			statusCounts: statuses.map((status) => [
				status,
				records.filter((record) => record.status?.toLowerCase() === status.toLowerCase()).length,
			]),
			branch: "main",
			decisions: ["Proposed", "Accepted"].map((status, index) => ({
				id: "decision-" + (index + 1),
				title: id + " proposal",
				status,
				date: localDaysAgo(1),
			})),
			drafts: [
				{ id: "DRAFT-2", title: "Later", createdDate: localDaysAgo(20) },
				{ id: "DRAFT-1", title: id + " draft", createdDate: oldestDraftDate },
			],
		});
	}) as typeof fetch;
	const views = await Promise.all(names.map((id) => readWorkspaceProject({ id, path: "/" + id }, "overview")));
	expect(views.map((view) => view.openTasks)).toEqual([3, 4]);
	const html = renderToStaticMarkup(
		<MemoryRouter>
			<WorkspaceOverview scopeEntry={{ ...views[0]!, id: "." }} projects={[...views, { id: "missing", path: "/missing", error: "Directory missing" }]} />
		</MemoryRouter>,
	);
	const dom = new JSDOM(html).window.document;
	// The root and two projects each have one task with questions, one proposal and two drafts.
	expect(dom.querySelector("section h2 span")?.textContent).toBe("12");
	expect(dom.querySelector('.overview-waiting[href="/projects/@root/drafts"]')).not.toBeNull();
	for (const name of names) {
		const card = dom.querySelector(`article[aria-label="${name}"]`)!;
		expect(card.querySelector("h3 a")?.getAttribute("href")).toBe(`/projects/${name}`);
		expect(card.textContent?.includes("Blocked")).toBe(name === "First");
		const tasks = [...card.querySelectorAll("a[href*='/TASK-']")].map((link) => link.getAttribute("href"));
		expect(tasks).toEqual(
			(name === "First" ? [1, 2] : [1, 5, 3, 2]).map(
				(number) => `/projects/${name}/board/TASK-${number}/${name.toLowerCase()}-task-${number}`,
			),
		);
		const waiting = [...dom.querySelectorAll(`.overview-waiting[href^="/projects/${name}/"]`)];
		expect(waiting.map((link) => link.getAttribute("href"))).toEqual([
			`/projects/${name}/board/TASK-1/${name.toLowerCase()}-task-1#q3`,
			`/projects/${name}/decisions/1/${name.toLowerCase()}-proposal`,
			`/projects/${name}/drafts`,
		]);
		expect(waiting.map((link) => link.querySelector(".overview-title")?.textContent)).toEqual([
			"Which region? and 1 more",
			name + " proposal",
			name + " draft and 1 more",
		]);
		expect(waiting.map((link) => link.querySelector(".overview-date")?.textContent)).toEqual([
			"asked 3d ago",
			"proposed yesterday",
			"oldest " + oldestDraftDate.split("-").reverse().join("/"),
		]);
		expect(waiting.map((link) => link.querySelector(".overview-attribution")?.textContent)).toEqual([name, name, name]);
	}
	expect(
		[...dom.querySelectorAll(".overview-completed")].map((link) => link.getAttribute("href")),
	).toEqual([
		"/projects/@root/board/TASK-4/first-task-4",
		"/projects/First/board/TASK-4/first-task-4",
		"/projects/Second/board/TASK-4/second-task-4",
	]);
	expect(dom.querySelector('[role="alert"]')?.textContent).toBe("Directory missing");
});

it("keeps root and child links distinct in All Tasks, including independent rows next to Flow paths", async () => {
	const { mount, root, close } = openWorkspacePage();
	let projects = [{ id: "root", path: "./root" }];
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		if (url.pathname === "/api/workspace") return Response.json({ mode: "workspace", rootName: "Platform", projects });
		if (url.pathname === "/workspace/api/milestones") return Response.json([]);
		if (!url.pathname.endsWith("/api/overview")) return Response.json({});
		const name = projectIdFromPath(url.pathname) === "root" ? "Child" : "Platform";
		const statuses = ["To Do", "Done"];
		const tasks = [
			{
				id: "TASK-1", title: name + " launch", dependencies: [],
				acceptanceCriteriaItems: [{ index: 1, text: "Approved", checked: name === "Child" }],
			},
			...(name === "Child" ? [
				{ id: "TASK-2", title: "Build", dependencies: [] },
				{ id: "TASK-3", title: "Ship", dependencies: ["TASK-2"] },
				{ id: "TASK-4", title: "Investigate", dependencies: ["TASK-99"] },
			] : []),
		].map((task) => ({ ...task, status: "To Do", labels: [], assignee: [], createdDate: "2026-12-01" }));
		return Response.json({
			config: { projectName: name, statuses },
			openTasks: tasks.length,
			statusCounts: [["To Do", tasks.length], ["Done", 0]],
			tasks: withReadiness(tasks, { tasks, statuses, archivedTasks: [] }),
			decisions: [],
			drafts: [],
		});
	}) as typeof fetch;
	try {
		await act(async () => {
			root.render(
				<WorkspaceProvider rootName="Platform" projects={[{ id: "root", path: "./root" }]}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		expect(mount.querySelector('nav a[href="/tasks"]')?.textContent).toContain("5");
		const checkOwners = () => {
			const links = [...mount.querySelectorAll<HTMLAnchorElement>('main a[href*="/TASK-1/"]')];
			expect(links).toHaveLength(2);
			for (const [title, owner] of [["Platform launch", "."], ["Child launch", "root"]] as const) {
				const link = links.find((item) => item.textContent?.includes(title))!;
				expect(overviewTaskProject(new URL(link.href))).toBe(owner);
			}
		};
		checkOwners();
		const buttons = () => [...mount.querySelectorAll<HTMLButtonElement>("main button")];
		const click = (name: string) => act(() => buttons().find((button) => button.textContent?.includes(name))!.click());
		await click("Flow");
		checkOwners();
		for (const link of mount.querySelectorAll<HTMLAnchorElement>('main a[href*="/TASK-1/"]')) {
			const child = overviewTaskProject(new URL(link.href)) === "root";
			expect(link.querySelector('[role="progressbar"]')?.textContent).toBe(child ? "1/1" : "0/1");
		}
		expect(mount.querySelector("main")?.textContent).toContain("2 Ready");
		expect(buttons().some((button) => button.textContent?.includes("launch"))).toBe(false);
		await click("Ship");
		await click("Show blocker");
		expect(mount.querySelector('main a[href*="/TASK-2/"]')?.textContent).toContain("Build");
		await click("Investigate");
		expect(mount.querySelector("main")?.textContent).toContain("TASK-99");
		await click("Filter");
		await click("Ready");
		checkOwners();
		expect(mount.querySelector("main")?.textContent).not.toContain("Ship");
		await click("List");
		expect(buttons().find((button) => button.textContent === "Ready")?.getAttribute("aria-pressed")).toBe("true");
		projects = [];
		await act(async () => {
			window.dispatchEvent(new Event("focus"));
		});
		expect(mount.querySelector('nav a[href="/tasks?ready=true"]')?.textContent).toContain("1");
		expect(mount.querySelector("main")?.textContent).not.toContain("Child launch");
		projects = [{ id: "root", path: "./root" }];
		await act(async () => {
			window.dispatchEvent(new Event("focus"));
		});
		checkOwners();
	} finally {
		close();
	}
});

it("moves a card on the shared board only to the columns of its own project", async () => {
	const { mount, root, close } = openWorkspacePage();
	const workflows: Record<string, string[]> = {
		Web: ["To Do", "Review", "Done"],
		Api: ["Inbox", "Building", "Completed"],
	};
	const children = Object.keys(workflows).map((id) => ({ id, path: `./${id}` }));
	const task = { id: "TASK-1", createdDate: localDaysAgo(1), labels: [], assignee: [], dependencies: [] };
	const records: Record<string, Task[]> = {
		Web: [{ ...task, title: "Web card", status: "To Do" }, { ...task, id: "TASK-2", title: "Branch card", status: "To Do", branch: "other" }],
		Api: [{ ...task, title: "Api card", status: "Inbox", acceptanceCriteriaItems: [{ index: 1, text: "Works", checked: false }] }],
	};
	const requests: Array<[string, unknown?]> = [];
	let failure: string | undefined;
	let needsHook = false;
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const { pathname } = new URL(String(input), "http://localhost");
		if (pathname === "/api/workspace") return Response.json({ mode: "workspace", projects: children });
		if (init?.method === "POST") {
			requests.push([pathname]);
			return new Response(null, { status: 204 });
		}
		if (init?.method === "PUT") {
			const body = JSON.parse(String(init.body));
			requests.push([pathname, body]);
			if (failure) return Response.json({ error: failure }, { status: 404 });
			if (needsHook && body.workspaceMove?.confirmedHook !== "current") {
				return Response.json({ code: "STATUS_COMMAND", error: "Run the status command?", revision: "current" }, { status: 409 });
			}
			const task = records[projectIdFromPath(pathname)!]![0]!;
			task.status = body.status;
			return Response.json(task);
		}
		const name = projectIdFromPath(pathname)!;
		const statuses = workflows[name]!;
		const tasks = records[name]!;
		return Response.json({
			config: { projectName: name, statuses },
			openTasks: tasks.length,
			statusCounts: statuses.map((status) => [status, 0]),
			tasks: withReadiness(tasks, { tasks, statuses, archivedTasks: [] }),
			decisions: [],
			drafts: [],
		});
	}) as typeof fetch;

	const columns = () => [...mount.querySelectorAll<HTMLElement>('main [role="group"]')].filter((column) => column.querySelector("h3"));
	const titleOf = (column: HTMLElement) => column.querySelector("h3")!.textContent!;
	const columnOf = (title: string) => titleOf(columns().find((column) => column.contains(cardOf(title)))!);
	const cardOf = (title: string) =>
		[...mount.querySelectorAll<HTMLElement>("main div:has(> div > h4)")].find((card) => card.textContent?.includes(title))!;
	const fire = async (target: HTMLElement, type: string) => {
		const event = new window.Event(type, { bubbles: true, cancelable: true });
		Object.assign(event, { dataTransfer: { setData() {} } });
		await act(async () => { target.dispatchEvent(event); });
		return event.defaultPrevented;
	};
	/** Drags a card over a column and drops it if the column takes it, as a browser does. */
	const drag = async (title: string, columnTitle: string) => {
		requests.length = 0;
		await fire(cardOf(title), "dragstart");
		const dimmed = columns().filter((column) => column.classList.contains("opacity-40")).map(titleOf);
		const target = columns().find((column) => titleOf(column) === columnTitle)!;
		const accepted = await fire(target, "dragover");
		if (accepted) await fire(target, "drop");
		await fire(cardOf(title), "dragend");
		expect(columns().some((column) => column.classList.contains("opacity-40"))).toBe(false);
		return { accepted, dimmed };
	};
	let confirmed = false;
	window.confirm = () => confirmed;

	try {
		await act(async () => {
			root.render(<WorkspaceProvider projects={children}><WorkspacePage /></WorkspaceProvider>);
		});
		await act(async () => [...mount.querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === "Board")!.click());
		expect(columns().map(titleOf)).toEqual(["To Do/Inbox", "Review", "Building", "Done/Completed"]);

		// Both projects have a TASK-1. The joined column gives the task the status of its own project.
		expect(await drag("Web card", "Done/Completed")).toEqual({ accepted: true, dimmed: ["Building"] });
		expect(requests).toEqual([
			["/projects/Web/api/open"],
			["/projects/Web/api/tasks/TASK-1", { status: "Done", workspaceMove: {} }],
		]);
		// The board shows the move without waiting for a file watcher.
		expect(columnOf("Web card")).toBe("Done/Completed");
		expect(columnOf("Api card")).toBe("To Do/Inbox");
		expect(await drag("Api card", "Building")).toEqual({ accepted: true, dimmed: ["Review"] });
		expect(requests[1]).toEqual(["/projects/Api/api/tasks/TASK-1", { status: "Building", workspaceMove: {} }]);

		// A column of another project and the column the card is already in take nothing.
		expect((await drag("Web card", "Building")).accepted).toBe(false);
		expect((await drag("Web card", "Done/Completed")).accepted).toBe(false);
		expect(requests).toEqual([]);
		expect(cardOf("Branch card").getAttribute("draggable")).toBe("false");

		// Unchecked criteria ask before the last status, and declining changes nothing.
		await drag("Api card", "Done/Completed");
		expect(requests).toEqual([]);
		confirmed = true;
		failure = "Task TASK-1 not found.";
		await drag("Api card", "Done/Completed");
		expect(requests[1]).toEqual([
			"/projects/Api/api/tasks/TASK-1",
			{ status: "Completed", force: true, workspaceMove: {} },
		]);
		expect(mount.querySelector('[role="alert"]')?.textContent).toBe("Api TASK-1: Task TASK-1 not found.");

		failure = undefined;
		needsHook = true;
		confirmed = false;
		await drag("Web card", "Review");
		expect(columnOf("Web card")).toBe("Done/Completed");
		confirmed = true;
		await drag("Web card", "Review");
		expect(columnOf("Web card")).toBe("Review");
	} finally {
		close();
	}
});

it("shows the tasks of all projects on one board with merged columns", async () => {
	const { mount, root, close } = openWorkspacePage();
	const workflows: Record<string, string[]> = {
		Platform: ["To Do", "Review", "Done"],
		Api: ["Inbox", "Building", "REVIEW"],
		// Without tasks, its statuses add no columns.
		Empty: ["Idea", "Shipped"],
	};
	const launch = { id: "TASK-1", title: "Launch", createdDate: localDaysAgo(9) };
	const step = { id: "TASK-1.1", title: "Step", parentTaskId: "TASK-1", createdDate: localDaysAgo(8) };
	const records: Record<string, Array<typeof launch & { status: string; dueDate?: string }>> = {
		Platform: [{ ...launch, status: "Review" }, { ...step, status: "To Do" }],
		Api: [
			{ ...launch, status: "Review" },
			{ ...step, status: "Building" },
			{ id: "TASK-2", title: "Later", createdDate: localDaysAgo(2), status: "Review" },
			{ id: "TASK-3", title: "Idea", createdDate: localDaysAgo(2), status: "Inbox", dueDate: "2026-04-04" },
		],
		Empty: [],
	};
	const children = ["Api", "Empty"].map((id) => ({ id, path: "./" + id }));
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		if (url.pathname === "/api/workspace") {
			return Response.json({ mode: "workspace", rootName: "Platform", projects: children });
		}
		// Opening a task only has to change the address here, so its own requests stay unanswered.
		if (!url.pathname.endsWith("/api/overview")) return new Promise<Response>(() => {});
		const id = projectIdFromPath(url.pathname);
		const name = !id || id === "." ? "Platform" : id;
		const tasks = records[name]!.map((task) => ({ ...task, labels: [], assignee: [], dependencies: [] }));
		const statuses = workflows[name]!;
		return Response.json({
			config: { projectName: name, statuses },
			openTasks: tasks.length,
			statusCounts: statuses.map((status) => [status, 0]),
			tasks: withReadiness(tasks, { tasks, statuses, archivedTasks: [] }),
			decisions: [],
			drafts: [],
		});
	}) as typeof fetch;

	/** The cards in a part of the page. The only h4 of a card is its title. */
	const cardsIn = (scope: ParentNode) => [...scope.querySelectorAll<HTMLElement>("div:has(> div > h4)")];
	const projectOf = (card: HTMLElement) => card.querySelector('[title="Platform"], [title="Api"]')?.textContent;
	const idOf = (card: HTMLElement) => card.querySelector("h4 a")?.getAttribute("href")?.match(/TASK-[\d.]+/)?.[0];
	/** Every column as its title and cards, each card as the project it names and its task ID. */
	const readBoard = () =>
		[...mount.querySelectorAll('main [role="group"]')].flatMap((column) => {
			const title = column.querySelector("h3")?.textContent;
			if (!title) return [];
			return [[title, ...cardsIn(column).map((card) => `${projectOf(card)} ${idOf(card)}`)]];
		});
	const click = (element: HTMLElement) => act(async () => element.click());

	try {
		await act(async () => {
			root.render(
				<WorkspaceProvider rootName="Platform" projects={children}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		await click([...mount.querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === "Board")!);
		// Review is a middle status of Platform and the last one of Api. Its finished tasks show the newest first.
		expect(readBoard()).toEqual([
			["To Do/Inbox", "Platform TASK-1.1", "Api TASK-3"],
			["Review", "Platform TASK-1"],
			["Building", "Api TASK-1.1"],
			["REVIEW/Done", "Api TASK-2", "Api TASK-1"],
		]);
		expect(mount.querySelector('main [draggable="true"]')).toBeTruthy();

		await selectComboboxOption(findCombobox(mount, "Sort by"), "due-date");
		expect(readBoard()[0]).toEqual(["To Do/Inbox", "Api TASK-3", "Platform TASK-1.1"]);

		// Opening the subtasks of TASK-1 in one project leaves TASK-1 of the other project closed.
		const launchCard = (project: string) =>
			cardsIn(mount).find((card) => projectOf(card) === project && idOf(card) === "TASK-1")!;
		await click(launchCard("Api").querySelector<HTMLButtonElement>("button[aria-expanded]")!);
		expect(launchCard("Api").querySelector('li a[href*="/TASK-1.1/"]')).not.toBeNull();
		expect(launchCard("Platform").querySelector("li")).toBeNull();
		// The title, the parent link and the subtasks of a card all open the project that the card names.
		for (const card of cardsIn(mount)) {
			for (const link of card.querySelectorAll<HTMLAnchorElement>("a")) {
				expect(overviewTaskProject(new URL(link.href))).toBe(projectOf(card) === "Api" ? "Api" : ".");
			}
		}

		const search = mount.querySelector<HTMLInputElement>('main input[type="search"]')!;
		await act(async () => setNativeInputValue(search, "later"));
		expect(readBoard()).toEqual([["To Do/Inbox"], ["Review"], ["Building"], ["REVIEW/Done", "Api TASK-2"]]);
		await act(async () => setNativeInputValue(search, ""));
		await selectComboboxOption(findCombobox(mount, "Filter by subproject"), "Api");
		expect(readBoard().map(([title]) => title)).toEqual(["Inbox", "Building", "REVIEW"]);

		await click(launchCard("Api"));
		expect(overviewTaskProject(window.location)).toBe("Api");
		expect(new URLSearchParams(window.location.search).get("task")).toBe("TASK-1");
	} finally {
		close();
	}
});

it("filters All tasks by milestone and groups the board in milestone lanes", async () => {
	const { mount, root, announceTasksOf, close } = openWorkspacePage("/tasks?milestone=shop::m-0");
	// Every project has a TASK-1. The page must follow the rows of the core and not the milestone stored in a task.
	const task = (id: string, status: string) => ({ id, status, title: `Task ${id}`, milestone: "Release 1.0" });
	const records: Record<string, ReturnType<typeof task>[]> = {
		".": [task("TASK-1", "To Do"), task("TASK-2", "Done")],
		web: [task("TASK-1", "To Do"), task("TASK-2", "Done")],
		shop: [task("TASK-1", "To Do")],
		pay: [task("TASK-1", "Done"), task("TASK-2", "To Do")],
	};
	const children = [
		{ id: "web", path: "./web", treePath: "web" },
		{ id: "shop", path: "./shop", treePath: "shop", isSuperproject: true, hasOwnRecords: true },
		{ id: "pay", path: "./shop/pay", treePath: "shop/pay", parentId: "shop" },
	];
	const payments = milestoneRow("shop/pay", "m-3", "Payments", { tasks: [{ treePath: "shop/pay", ids: ["TASK-1"] }] });
	let rows = [
		milestoneRow(".", "m-0", "Release 1.0", {
			tasks: [{ treePath: ".", ids: ["TASK-1"] }, { treePath: "shop/pay", ids: ["TASK-1"] }],
			linkedMilestones: [payments],
			progress: 50,
		}),
		milestoneRow("web", "m-0", "Old site", { tasks: [{ treePath: "web", ids: ["TASK-2"] }], progress: 100, isCompleted: true }),
		milestoneRow("shop", "m-0", "Release 1.0", { tasks: [{ treePath: "shop", ids: ["TASK-1"] }] }),
	];
	let milestoneRequests = 0;
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		if (url.pathname === "/api/workspace") {
			return Response.json({ mode: "workspace", rootName: "Platform", projects: children });
		}
		if (url.pathname === "/workspace/api/milestones") {
			milestoneRequests++;
			return Response.json(rows);
		}
		if (!url.pathname.endsWith("/api/overview")) return new Promise<Response>(() => {});
		const id = projectIdFromPath(url.pathname) ?? ".";
		const statuses = ["To Do", "Done"];
		const tasks = records[id]!.map((record) => ({
			...record, labels: [], assignee: [], dependencies: [], createdDate: localDaysAgo(1),
		}));
		return Response.json({
			config: { projectName: id === "." ? "Platform" : id, statuses },
			openTasks: tasks.length,
			statusCounts: statuses.map((status) => [status, 0]),
			tasks: withReadiness(tasks, { tasks, statuses, archivedTasks: [] }),
			decisions: [],
			drafts: [],
		});
	}) as typeof fetch;

	/** The project and ID of each task link in a part of the page. */
	const tasksIn = (scope: ParentNode, links: string) =>
		[...scope.querySelectorAll<HTMLAnchorElement>(links)].map((link) => {
			const address = new URL(link.href);
			return `${overviewTaskProject(address)} ${address.searchParams.get("task") ?? address.pathname.match(/TASK-\d+/)?.[0]}`;
		});
	const listed = () => tasksIn(mount, "main .overview-card a").sort();
	const filter = () => findCombobox(mount, "Filter by milestone");
	const buttonNamed = (text: string) =>
		[...mount.querySelectorAll<HTMLButtonElement>("main button")].find((button) => button.textContent?.startsWith(text))!;
	const click = (element: HTMLElement) => act(async () => element.click());
	/** The page asks for the milestones after it has loaded the projects, so they appear a moment later. */
	const waitFor = (isShown: () => boolean) => act(() => waitUntil(isShown, "the milestones to appear", 2000));
	/** Each lane as its name, whether it is open, and the tasks on its cards. */
	const lanes = () =>
		[...mount.querySelectorAll<HTMLElement>('main [role="group"]:has(> :is(h2, h3) > button[aria-expanded])')].map(
			(lane) => [
				lane.getAttribute("aria-label"),
				lane.querySelector("button")!.getAttribute("aria-expanded"),
				...tasksIn(lane, "h4 a").sort(),
			],
		);

	try {
		await act(async () => {
			root.render(
				<WorkspaceProvider rootName="Platform" projects={children}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		await waitFor(() => listed().length > 0);
		expect(listed()).toEqual(["shop TASK-1"]);
		expect(filter().textContent).toBe("Release 1.0shop");
		// The linked milestone is no choice, and the completed one comes last.
		expect(readComboboxChoices(filter())).toEqual([
			{ value: "", label: "All milestones" },
			{ value: "__none", label: "No milestone" },
			{ value: "m-0", label: "Release 1.0" },
			{ value: "shop::m-0", label: "Release 1.0" },
			{ value: "web::m-0", label: "Old site" },
		]);

		await selectComboboxOption(filter(), "m-0");
		expect(window.location.search).toBe("?milestone=m-0");
		expect(listed()).toEqual([". TASK-1", "pay TASK-1"]);
		// In the project of a task, m-0 is another milestone, so the link to the task's own page leaves it out.
		expect([...mount.querySelectorAll<HTMLAnchorElement>("main .overview-card a")].map((link) => link.search)).toEqual(["", ""]);
		await selectComboboxOption(filter(), "__none");
		expect(listed()).toEqual([". TASK-2", "pay TASK-2", "web TASK-1"]);
		await selectComboboxOption(filter(), "");
		expect(window.location.search).toBe("");

		await click(buttonNamed("Board"));
		await click(buttonNamed("Milestone lanes"));
		expect(lanes()).toEqual([
			["No milestone", "true", ". TASK-2", "pay TASK-2", "web TASK-1"],
			["Release 1.0", "true", ". TASK-1", "pay TASK-1"],
			["Release 1.0, shop", "true", "shop TASK-1"],
			["Completed milestones", "false"],
		]);
		expect(mount.querySelector('main [draggable="true"]')).toBeTruthy();
		// The filter shows the open lane of a completed milestone and hides the lanes without a match.
		await selectComboboxOption(filter(), "web::m-0");
		expect(lanes()).toEqual([["Old site, web", "true", "web TASK-2"]]);

		// Nothing changed, so checking the workspace again must not load the milestones again.
		await act(async () => window.dispatchEvent(new Event("focus")));
		expect(milestoneRequests).toBe(1);
		// A task that moves to another milestone moves on the open page too.
		rows = [milestoneRow("web", "m-0", "Old site", { tasks: [{ treePath: "web", ids: ["TASK-1", "TASK-2"] }], progress: 50 })];
		await act(async () => announceTasksOf("web"));
		await waitFor(() => lanes()[0]!.includes("web TASK-1"));
		expect(milestoneRequests).toBe(2);
		expect(lanes()).toEqual([["Old site, web", "true", "web TASK-1", "web TASK-2"]]);
	} finally {
		close();
	}
});

it("lists all milestones of a workspace, and creates and edits one with its projects", async () => {
	const { mount, root, close } = openWorkspacePage("/milestones");
	const children = [
		{ id: "web", path: "/platform/web", treePath: "web" },
		{ id: "lab", path: "/platform/lab", treePath: "lab", error: "Directory missing" },
	];
	const rows = [
		milestoneRow(".", "m-0", "Release 1.0", {
			...{ dueDate: "2027-01-15", total: 4, doneCount: 1, progress: 25 },
			linkedMilestones: [
				milestoneRow("web", "m-0", "Web launch", { total: 2, doneCount: 1, progress: 50, archived: true }),
				{ subproject: "lab", treePath: "lab", projectName: "lab", id: "m-3", error: "The folder is missing." },
			],
		}),
		milestoneRow("web", "m-1", "Redesign", { total: 1 }),
		milestoneRow(".", "m-1", "Kick-off", { total: 1, doneCount: 1, progress: 100, isCompleted: true }),
	];
	const archivedRows = [milestoneRow(".", "m-2", "Old plan", {}), milestoneRow("web", "m-2", "Old site", {})];
	let isServerFailing = true;
	const saved: Array<{ request: string; body: unknown }> = [];
	globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
		const url = new URL(String(input), "http://localhost");
		if (url.pathname === "/api/workspace") {
			return Response.json({ mode: "workspace", rootName: "Platform", projects: children });
		}
		if (url.pathname === "/workspace/api/milestones") {
			if (isServerFailing) return Response.json({ error: "Cannot read the milestones" }, { status: 400 });
			return Response.json(url.searchParams.get("archived") === "true" ? archivedRows : rows);
		}
		if (url.pathname === "/projects/@root/api/milestones/m-2/delete") {
			archivedRows.shift();
			return Response.json({ success: true, cleanedRecordIds: [], notCleaned: [] });
		}
		if (options?.method) {
			saved.push({ request: `${options.method} ${url.pathname}`, body: JSON.parse(String(options.body)) });
			return Response.json({ success: true });
		}
		const projectName = projectIdFromPath(url.pathname) === "." ? "Platform" : "Web app";
		const records = { tasks: [], decisions: [], drafts: [], statusCounts: [], openTasks: 0 };
		return Response.json({ config: { projectName, statuses: ["To Do", "Done"] }, ...records });
	}) as typeof fetch;

	const main = () => mount.querySelector("main")!;
	const dialog = () => mount.ownerDocument.querySelector<HTMLElement>('[role="dialog"]');
	const waitFor = (isShown: () => boolean) => act(() => waitUntil(isShown, "the page to change", 2000));
	const click = (scope: ParentNode, name: string) => {
		const buttons = [...scope.querySelectorAll<HTMLButtonElement>("button")];
		const button = buttons.find((item) => (item.getAttribute("aria-label") ?? item.textContent)?.startsWith(name))!;
		return act(async () => button.click());
	};
	const all = (selector: string) => [...main().querySelectorAll(selector)];
	/** Each milestone as the text of its line, without the lines below it. */
	const lines = () => all("li").map((item) => (item.querySelector("div") ?? item).textContent);
	const projectBoxes = () =>
		[...dialog()!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((box) => ({
			box,
			label: `${box.checked ? "x" : "-"} ${box.closest("label")!.textContent}`,
		}));

	try {
		await act(async () => {
			root.render(
				<WorkspaceProvider rootName="Platform" projects={children}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		await waitFor(() => main().querySelector('[role="alert"]') !== null);
		expect(main().textContent).toContain("Cannot read the milestones");
		expect(main().textContent).not.toContain("No milestones yet");
		isServerFailing = false;
		await click(main(), "Retry");
		await waitFor(() => lines().length > 0);
		expect(lines()).toEqual([
			"Release 1.01/425%Due 2027-01-15",
			"Web launchWeb appArchived1/250%",
			"m-3labThe folder is missing.",
			"RedesignWeb app0/10%",
		]);
		expect(all("li a").map((link) => decodeURIComponent(link.getAttribute("href")!))).toEqual([
			"/tasks?milestone=m-0",
			"/tasks?milestone=web::m-0",
			"/tasks?milestone=web::m-1",
		]);
		await click(main(), "Completed milestones");
		await click(main(), "Archived milestones");
		expect(lines().slice(4)).toEqual(["Kick-off1/1100%", "m-2Old plan", "m-2Old siteWeb app"]);
		// Only the milestones of the workspace itself can be changed here.
		expect(all('button[aria-label="More actions"]')).toHaveLength(2);
		expect(all("button").filter((button) => button.textContent === "Restore")).toHaveLength(1);
		// The server does not announce a change in the archive, so the page has to read the rows again by itself.
		window.confirm = () => true;
		await click(main(), "Delete");
		await waitFor(() => !lines().includes("m-2Old plan"));

		await click(main(), "New milestone");
		expect(projectBoxes().map(({ label }) => label)).toEqual(["- Web app"]);
		await act(async () => setNativeInputValue(dialog()!.querySelector("input")!, "Release 2.0"));
		await act(async () => projectBoxes()[0]!.box.click());
		await click(dialog()!, "Create");
		expect(dialog()).toBeNull();

		await click(main(), "More actions");
		await click(main(), "Edit");
		// The link to the project that cannot be read can be removed.
		expect(projectBoxes().map(({ label }) => label)).toEqual(["x Web app", "x lab"]);
		await click(dialog()!, "Save");
		expect(dialog()).toBeNull();
		expect(saved).toHaveLength(1);

		await click(main(), "More actions");
		await click(main(), "Edit");
		await act(async () => projectBoxes()[1]!.box.click());
		await click(dialog()!, "Save");
		expect(saved).toEqual([
			{
				request: "POST /projects/@root/api/milestones",
				body: { title: "Release 2.0", linkedProjects: ["/platform/web"] },
			},
			{
				request: "PUT /projects/@root/api/milestones/m-0",
				body: { title: "Release 1.0", dueDate: "2027-01-15", linkedProjects: ["/platform/web"] },
			},
		]);
	} finally {
		close();
	}
});

it("identifies two checkouts with the same display name in mixed project lists", () => {
	const named = labelWorkspaceProjects([
		{ id: "a", path: "/first", name: "Backend" },
		{ id: "e", path: "/second", projectName: "Backend" },
		{ id: "web", path: "/web", name: "Frontend" },
	]);
	expect(named.map((project) => project.name)).toEqual(["Backend (a)", "Backend (e)", "Frontend"]);
});

it("renders 3-level nested Domain Roll-Up Cards, scoped downward attribution, and subtree task filter options", async () => {
	globalThis.localStorage = new JSDOM("", { url: "http://localhost" }).window.localStorage;
	const makeOverview = (prefix: string, taskId: string, title: string, questionBody?: string) => {
		const task = {
			id: taskId,
			title,
			status: "In Progress",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-12-01",
			isReady: false,
			isBlocked: false,
			...(questionBody
				? { questions: [{ index: 1, body: questionBody, createdDate: localDaysAgo(1), answers: [] }] }
				: {}),
		};
		return {
			branch: "main",
			taskPrefix: prefix,
			dateFormat: "yyyy-mm-dd",
			workflow: ["To Do", "In Progress", "Done"],
			statusCounts: new Map([
				["To Do", 0],
				["In Progress", 1],
				["Done", 1],
			]),
			inProgress: [task],
			upNext: [],
			upNextTotal: 0,
			questionEntries: questionBody
				? [{ task, question: { index: 1, body: questionBody, createdDate: localDaysAgo(1), answers: [] }, more: 0 }]
				: [],
			proposed: [],
			drafts: null,
		};
	};

	const tree: WorkspaceProjectView[] = [
		{
			id: "commerce",
			path: "/acme/commerce",
			relativePath: "./commerce",
			treePath: "commerce",
			name: "Commerce",
			isSuperproject: true,
			children: ["checkout"],
		},
		{
			id: "checkout",
			path: "/acme/commerce/checkout",
			relativePath: "./commerce/checkout",
			treePath: "commerce/checkout",
			name: "Checkout",
			parentId: "commerce",
			ancestors: [{ id: "commerce", name: "Commerce" }],
			isSuperproject: true,
			children: ["shop-fe"],
		},
		{
			id: "shop-fe",
			path: "/acme/commerce/checkout/shop-fe",
			relativePath: "./commerce/checkout/shop-fe",
			treePath: "commerce/checkout/shop-fe",
			name: "Shop Storefront",
			parentId: "checkout",
			ancestors: [
				{ id: "commerce", name: "Commerce" },
				{ id: "checkout", name: "Checkout" },
			],
			openTasks: 1,
			overview: makeOverview("FE-", "FE-1", "Build cart drawer", "Use slide-over drawer?"),
		},
		{
			id: "identity",
			path: "/acme/identity",
			relativePath: "./identity",
			treePath: "identity",
			name: "Identity",
			isSuperproject: true,
			children: ["auth-api"],
		},
		{
			id: "auth-api",
			path: "/acme/identity/auth-api",
			relativePath: "./identity/auth-api",
			treePath: "identity/auth-api",
			name: "Auth API",
			parentId: "identity",
			ancestors: [{ id: "identity", name: "Identity" }],
			openTasks: 1,
			overview: makeOverview("AUTH-", "AUTH-1", "Rotate JWT key", "RSA or EdDSA?"),
		},
	];

	const rootHtml = renderToStaticMarkup(
		<MemoryRouter>
			<WorkspaceOverview projects={tree} />
		</MemoryRouter>,
	);
	const rootDom = new JSDOM(rootHtml).window.document;
	const commerceCard = rootDom.querySelector('article[aria-label="Commerce"]')!;
	expect(commerceCard).toBeTruthy();
	expect(commerceCard.querySelector('a[href="/projects/commerce"]')?.textContent).toBe("Commerce");
	expect(commerceCard.querySelector('article[aria-label="Checkout"] a[href="/projects/checkout"]')?.textContent).toBe(
		"Checkout",
	);
	expect(
		[...rootDom.querySelectorAll(".overview-attribution")].map((node) => node.textContent),
	).toEqual(["Commerce / Checkout / Shop Storefront", "Identity / Auth API"]);

	// Inside Commerce, attribution is relative to Commerce and Identity is outside the scope.
	const commerceDescendants = tree.filter((item) => item.id === "checkout" || item.id === "shop-fe");
	const scopedHtml = renderToStaticMarkup(
		<MemoryRouter>
			<WorkspaceOverview projects={commerceDescendants} scopeEntry={tree[0]} scopeId="commerce" />
		</MemoryRouter>,
	);
	const scopedDom = new JSDOM(scopedHtml).window.document;
	expect(
		[...scopedDom.querySelectorAll(".overview-attribution")].map((node) => node.textContent),
	).toEqual(["Checkout / Shop Storefront"]);
	expect(scopedDom.querySelector('article[aria-label="Identity"]')).toBeNull();

	const interactiveDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	const prevWindow = globalThis.window;
	const prevDoc = globalThis.document;
	globalThis.window = interactiveDom.window as unknown as Window & typeof globalThis;
	globalThis.document = interactiveDom.window.document as unknown as Document;
	const mountNode = interactiveDom.window.document.getElementById("root")!;
	const root = createRoot(mountNode);
	try {
		await act(async () => {
			root.render(
				<MemoryRouter>
					<SuperprojectTasksView projects={tree} />
				</MemoryRouter>,
			);
		});
		const subprojectCombobox = findCombobox(mountNode, "Filter by subproject");
		const optionLabels = readComboboxChoices(subprojectCombobox).map((option) => option.label);
		expect(optionLabels).toEqual([
			"All subprojects (2)",
			"Commerce",
			"Commerce / Checkout",
			"Commerce / Checkout / Shop Storefront",
			"Identity",
			"Identity / Auth API",
		]);
	} finally {
		act(() => root.unmount());
		globalThis.window = prevWindow;
		globalThis.document = prevDoc;
	}

	expect(overviewTaskProject({ pathname: "/projects/commerce", search: "?project=shop-fe&task=FE-1" })).toBe("shop-fe");
});

it("collapses and expands draft rows inside Waiting for you and persists the toggle state in localStorage", async () => {
	const domEnv = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	const prevWindow = globalThis.window;
	const prevDoc = globalThis.document;
	globalThis.window = domEnv.window as unknown as Window & typeof globalThis;
	globalThis.document = domEnv.window.document as unknown as Document;
	globalThis.localStorage = domEnv.window.localStorage;

	globalThis.fetch = (async () =>
		Response.json({
			config: { projectName: "Alpha", statuses: ["To Do", "In Progress", "Done"], dateFormat: "yyyy-mm-dd" },
			tasks: [
				{
					id: "ALP-1",
					title: "Ship login",
					status: "In Progress",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-01",
					questions: [{ index: 1, body: "Use passkeys?", createdDate: localDaysAgo(1), answers: [] }],
				},
			],
			openTasks: 1,
			statusCounts: [
				["To Do", 0],
				["In Progress", 1],
				["Done", 0],
			],
			branch: "main",
			decisions: [],
			drafts: [
				{ id: "DRAFT-1", title: "Audit SSO", createdDate: localDaysAgo(5) },
				{ id: "DRAFT-2", title: "Rotate keys", createdDate: localDaysAgo(2) },
			],
		})) as unknown as typeof fetch;

	const project = await readWorkspaceProject({ id: "alpha", path: "/alpha" }, "overview");
	const mountNode = domEnv.window.document.getElementById("root")!;
	const root = createRoot(mountNode);
	try {
		await act(async () => {
			root.render(
				<MemoryRouter>
					<WorkspaceOverview projects={[project]} />
				</MemoryRouter>,
			);
		});
		expect(mountNode.querySelector('a[href="/projects/alpha/drafts"]')).toBeTruthy();
		const toggle = mountNode.querySelector<HTMLButtonElement>(".overview-drafts-toggle")!;
		expect(toggle.getAttribute("aria-expanded")).toBe("true");

		await act(async () => {
			toggle.click();
		});
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(domEnv.window.localStorage.getItem("overviewDraftsCollapsed")).toBe("true");
		expect(mountNode.querySelector('a[href="/projects/alpha/drafts"]')).toBeNull();
		// Blocking open question stays visible while drafts are collapsed.
		expect(mountNode.querySelector('a[href*="#q1"]')).toBeTruthy();

		await act(async () => {
			toggle.click();
		});
		expect(toggle.getAttribute("aria-expanded")).toBe("true");
		expect(domEnv.window.localStorage.getItem("overviewDraftsCollapsed")).toBe("false");
		expect(mountNode.querySelector('a[href="/projects/alpha/drafts"]')).toBeTruthy();
	} finally {
		act(() => root.unmount());
		globalThis.window = prevWindow;
		globalThis.document = prevDoc;
	}
});
