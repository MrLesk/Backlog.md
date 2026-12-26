import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { computeProjectStatistics, computeWorkspaceStatistics } from "../core/statistics.ts";
import type { Task } from "../types/index.ts";
import Statistics from "../web/components/Statistics.tsx";
import {
	BottlenecksTabView,
	PortfolioTabView,
	WorkloadAndHotspotsTabView,
} from "../web/components/StatisticsSections.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { apiClient } from "../web/lib/api.ts";

let activeRoot: Root | null = null;
let activeDom: JSDOM | null = null;

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	activeDom?.window.close();
	activeDom = null;
});

function setupDom() {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost/statistics",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
	globalThis.document = activeDom.window.document as Document;
	globalThis.navigator = activeDom.window.navigator as Navigator;
	globalThis.localStorage = activeDom.window.localStorage;
	activeRoot = createRoot(document.getElementById("root") as HTMLElement);
}

function LocationProbe() {
	const location = useLocation();
	return <div data-testid="router-location">{`${location.pathname}${location.search}`}</div>;
}

const sampleTasks: Task[] = [
	{
		id: "BACK-1",
		title: "Core statistics engine",
		status: "In Progress",
		priority: "high",
		type: "feature",
		assignee: ["@alice"],
		labels: ["stats"],
		dependencies: [],
		createdDate: "2026-11-25",
		updatedDate: "2026-12-07",
		modifiedFiles: ["src/core/statistics.ts"],
		acceptanceCriteriaItems: [
			{ index: 1, text: "Single project support", checked: true },
			{ index: 2, text: "Workspace support", checked: false },
		],
		questions: [{ index: 1, body: "Confirm treemap color scale?", createdDate: "2026-12-05", answers: [] }],
	},
	{
		id: "BACK-2",
		title: "Web chart components",
		status: "In Progress",
		priority: "medium",
		type: "feature",
		assignee: ["@bob"],
		labels: ["web", "stats"],
		dependencies: ["BACK-1"],
		createdDate: "2026-11-28",
		updatedDate: "2026-12-08",
		modifiedFiles: ["src/core/statistics.ts", "src/web/components/Statistics.tsx"],
	},
	{
		id: "BACK-3",
		title: "Fix archival timestamp bug",
		status: "Done",
		priority: "high",
		type: "bug",
		assignee: ["@alice"],
		labels: ["bugfix"],
		dependencies: [],
		createdDate: "2026-11-10",
		updatedDate: "2026-11-18",
		finalSummary: "Fixed UTC parsing",
	},
	{
		id: "BACK-4",
		title: "Historical summer task",
		status: "Done",
		priority: "low",
		type: "feature",
		assignee: ["@alice"],
		labels: ["v1"],
		dependencies: [],
		createdDate: "2026-07-01",
		updatedDate: "2026-07-15",
		finalSummary: "Shipped v1",
	},
];

describe("Web Statistics Studio 2.0", () => {
	it("renders interactive SVG charts, switches across studio tabs, and updates overview metrics across time windows", async () => {
		const fetchSpy = spyOn(apiClient, "fetchStatistics").mockImplementation(async (days) =>
			computeProjectStatistics({
				projectName: "Backlog Studio",
				tasks: sampleTasks,
				statuses: ["To Do", "In Progress", "Done"],
				priorities: ["high", "medium", "low"],
				types: ["feature", "bug"],
				referenceDate: new Date("2026-12-08T12:00:00Z"),
				windowDays: typeof days === "number" ? days : null,
			}),
		);

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics"]}>
						<Statistics statuses={["To Do", "In Progress", "Done"]} priorities={["high", "medium", "low"]} />
					</MemoryRouter>,
				);
			});

			// Default window is All (4 total tasks, 2 completed -> 50%)
			expect(fetchSpy).toHaveBeenCalledWith();
			expect(document.querySelectorAll("svg").length).toBeGreaterThanOrEqual(4);
			expect(document.body.textContent).toContain("50%");
			expect(document.body.textContent).toContain("11d"); // median of [8d, 14d]
			expect(document.body.textContent).toContain("Throughput & open scope");
			expect(document.body.textContent).toContain("Activity rhythm (16 weeks)");

			// Click 30d -> excludes BACK-4 (July), leaving 3 total tasks, 1 completed (33%) and 8d lead time
			const btn30d = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "30d");
			expect(btn30d).toBeTruthy();
			await act(async () => {
				btn30d?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(fetchSpy).toHaveBeenCalledWith(30);
			expect(document.body.textContent).toContain("33%");
			expect(document.body.textContent).toContain("8d");

			// Click 14d -> excludes BACK-3 (Nov 18) and BACK-4, leaving 2 active tasks, 0 completed (0%) and 0/wk pace
			const btn14d = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "14d");
			expect(btn14d).toBeTruthy();
			await act(async () => {
				btn14d?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(fetchSpy).toHaveBeenCalledWith(14);
			expect(document.body.textContent).toContain("0%");
			expect(document.body.textContent).toContain("0/wk");

			// Switch to Bottlenecks & aging tab
			const tabs = [...document.querySelectorAll("button[role='tab']")];
			const bottlenecksTab = tabs.find((btn) => btn.textContent?.includes("Bottlenecks"));
			expect(bottlenecksTab).toBeTruthy();
			await act(async () => {
				bottlenecksTab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.body.textContent).toContain("Highest-leverage unblockers");
			expect(document.body.textContent).toContain("Confirm treemap color scale?");

			// Switch to Delivery & rigor tab
			const deliveryTab = [...document.querySelectorAll("button[role='tab']")].find((btn) =>
				btn.textContent?.includes("Delivery"),
			);
			await act(async () => {
				deliveryTab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.body.textContent).toContain("Core Loop rigor");
			expect(document.body.textContent).toContain("Acceptance criteria");
			// The task list after the Core Loop boxes is named by its caption.
			const unplannedList = [...document.querySelectorAll("ul")].find((list) => {
				const captionId = list.getAttribute("aria-labelledby");
				return captionId && document.getElementById(captionId)?.textContent === "Unplanned in-progress";
			});
			expect(unplannedList?.textContent).toContain("BACK-2");

			// Switch to Workload & hotspots tab (shows concurrent collision on src/core)
			const workloadTab = [...document.querySelectorAll("button[role='tab']")].find((btn) =>
				btn.textContent?.includes("Workload"),
			);
			await act(async () => {
				workloadTab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.body.textContent).toContain("File collisions");
			expect(document.body.textContent).toContain("src/core");

			// Switch window to 90d
			const btn90d = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "90d");
			expect(btn90d).toBeTruthy();
			await act(async () => {
				btn90d?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(fetchSpy).toHaveBeenCalledWith(90);
		} finally {
			fetchSpy.mockRestore();
		}
	});

	it("renders the Workspace Portfolio treemap and nested health matrix in workspaceMode", async () => {
		const wsSnapshot = computeWorkspaceStatistics({
			scopeName: "Super Workspace",
			scopePath: "/ws",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			nodes: [
				{ id: "new", name: "New service", path: "/ws/new", projectInput: { tasks: [] } },
				{
					id: "api",
					name: "API Service",
					path: "/ws/api",
					relativePath: "api",
					treePath: "api",
					projectInput: { projectId: "api", projectName: "API Service", tasks: sampleTasks.slice(0, 3) },
				},
				{
					id: "support",
					name: "Support group",
					path: "/ws/support",
					treePath: "support",
					isSuperproject: true,
					children: ["docs-app"],
				},
				{
					id: "docs-app",
					name: "Docs Portal",
					parentId: "support",
					ancestors: [{ id: "support", name: "Support group" }],
					path: "/ws/support/docs-app",
					relativePath: "support/docs-app",
					treePath: "support/docs-app",
					projectInput: {
						projectId: "docs-app",
						projectName: "Docs Portal",
						tasks: [
							{
								id: "DOC-1",
								title: "Shipped docs",
								status: "Done",
								assignee: [],
								labels: [],
								dependencies: [],
								createdDate: "2026-11-10",
								updatedDate: "2026-11-12",
							},
						],
					},
				},
			],
		});
		const wsFetchSpy = spyOn(apiClient, "fetchWorkspaceStatistics").mockResolvedValue(wsSnapshot);

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics"]}>
						<Statistics
							workspaceMode
							statuses={["To Do", "In Progress", "Done"]}
							headerTitle="Super Workspace statistics"
							headerCount="3 projects"
						/>
					</MemoryRouter>,
				);
			});

			expect(document.body.textContent).toContain("Super Workspace statistics");
			expect(document.body.textContent).toContain("Projects health & velocity");
			expect(document.body.textContent).toContain("Docs Portal");
			const newProject = document.querySelector('a[href="/projects/new/statistics"]')?.closest("li");
			expect(newProject?.textContent).toContain("No tasks");
			const apiTasks = document.querySelector('a[href="/projects/api/tasks"]');
			expect(apiTasks?.textContent).toContain("2/3 open");
			expect(apiTasks?.textContent).toContain("33% done");
			// The waiting count and the lead time say what they are, as a tooltip and to screen readers.
			const apiRow = apiTasks?.closest("li");
			const waiting = apiRow?.querySelector<HTMLAnchorElement>('a[href$="needsFeedback=true"]');
			expect(waiting?.title).toBe("Waiting on you");
			expect(waiting?.getAttribute("aria-label")).toBe(`Waiting on you ${waiting?.textContent?.replace("? ", "")}`);
			const leadTime = apiRow?.querySelector<HTMLElement>('[title="Median lead time"]');
			expect(leadTime?.textContent).toMatch(/^Median lead time \d+d$/);
			// The period selector stays on Portfolio.
			expect([...document.querySelectorAll("button")].some((button) => button.textContent === "30d")).toBe(true);

			// Only projects with open work get a tile. The details must be available even when a tile is small.
			const tiles = document.querySelectorAll('ul[aria-label="Open tasks by project"] a');
			expect(tiles).toHaveLength(1);
			expect(tiles[0]?.getAttribute("href")).toBe("/projects/api/statistics");
			const label = tiles[0]?.getAttribute("aria-label");
			expect(label).toContain("API Service");
			expect(label).toContain("2 open");
			expect(label).toContain("0 ready");
			expect(label).toContain("33% completed");

			// The parent rolls up its completed child. Only the child contributes to the filter count.
			const complete = [...document.querySelectorAll("button")].find((item) => item.textContent === "Complete 1");
			expect(complete).toBeDefined();
			await act(async () => complete?.click());
			expect(document.body.textContent).toContain("Docs Portal");
			expect(document.body.textContent).not.toContain("Support group");
			expect(document.body.textContent).not.toContain("API Service");

			// All counts projects like the header ("3 projects") but still lists the parent row.
			const all = [...document.querySelectorAll("button")].find((item) => item.textContent === "All 3");
			expect(all).toBeDefined();
			await act(async () => all?.click());
			expect(document.body.textContent).toContain("Support group");

			// A project has its own router. The browser must load it for both the row and its tile.
			const destinations: string[] = [];
			document.addEventListener("click", (event) => {
				const link = event.target as HTMLAnchorElement;
				if (!event.defaultPrevented) destinations.push(link.pathname + link.search);
				event.preventDefault();
			});
			await act(async () => {
				for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="/projects/api/"]')) {
					link.click();
				}
			});
			expect(destinations.sort()).toEqual([
				"/projects/api/statistics",
				"/projects/api/statistics",
				"/projects/api/tasks",
				"/projects/api/tasks?needsFeedback=true",
			]);
			expect(wsFetchSpy).toHaveBeenCalledWith({ scopeId: undefined, windowDays: null });
		} finally {
			wsFetchSpy.mockRestore();
		}
	});

	it("gives the workspace's and a parent's own open tasks a tile, so the tiles add up to the open count", async () => {
		const openTask = (id: string): Task => ({
			id,
			title: `Open ${id}`,
			status: "To Do",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-12-01",
		});
		const snapshot = computeWorkspaceStatistics({
			scopeName: "Orbit",
			scopePath: "/ws",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			rootInput: { tasks: [openTask("ORB-1")] },
			nodes: [
				{
					id: "commerce",
					name: "Commerce",
					path: "/ws/commerce",
					treePath: "commerce",
					isSuperproject: true,
					hasOwnRecords: true,
					children: ["shop"],
					projectInput: { tasks: [openTask("COM-1")] },
				},
				{
					id: "shop",
					name: "Shop",
					parentId: "commerce",
					ancestors: [{ id: "commerce", name: "Commerce" }],
					path: "/ws/commerce/shop",
					treePath: "commerce/shop",
					projectInput: { tasks: [openTask("SHOP-1"), openTask("SHOP-2")] },
				},
			],
		});

		setupDom();
		await act(async () => {
			activeRoot?.render(
				<MemoryRouter>
					<PortfolioTabView snapshot={snapshot} />
				</MemoryRouter>,
			);
		});

		// A tile's label, also its tooltip, starts with "<project lineage> · <count> open".
		const tiles = [...document.querySelectorAll('ul[aria-label="Open tasks by project"] a')]
			.map((tile) => {
				const [lineage = "", open = ""] = (tile.getAttribute("aria-label") ?? "").split(" · ");
				return { lineage, open: Number.parseInt(open, 10), href: tile.getAttribute("href") };
			})
			.sort((a, b) => a.lineage.localeCompare(b.lineage));
		// The root's tile opens the root's own Statistics, not the workspace's.
		expect(tiles).toEqual([
			{ lineage: "Commerce", open: 1, href: "/projects/commerce/statistics" },
			{ lineage: "Commerce / Shop", open: 2, href: "/projects/shop/statistics" },
			{ lineage: "Orbit", open: 1, href: "/projects/@root/statistics" },
		]);
		expect(tiles.reduce((sum, tile) => sum + tile.open, 0)).toBe(snapshot.summary.openTasks);
	});

	it("loads the workspace's record pages and leads Open drafts to the Overview", async () => {
		const today = new Date().toISOString().slice(0, 10);
		const draft: Task = {
			id: "DRAFT-1",
			title: "Parked idea",
			status: "Draft",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: today,
		};
		const wsSnapshot = computeWorkspaceStatistics({
			scopeName: "Workspace",
			scopePath: "/ws",
			nodes: [
				{
					id: "api",
					name: "API Service",
					path: "/ws/api",
					projectInput: { projectId: "api", projectName: "API Service", tasks: [], drafts: [draft] },
				},
			],
		});
		const wsFetchSpy = spyOn(apiClient, "fetchWorkspaceStatistics").mockResolvedValue(wsSnapshot);

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics?tab=pulse"]}>
						<Statistics workspaceMode statuses={["To Do", "In Progress", "Done"]} />
					</MemoryRouter>,
				);
			});
			const openDrafts = [...document.querySelectorAll("a")].find((a) => a.textContent === "Open drafts");
			expect(openDrafts?.getAttribute("href")).toBe("/");

			const openTab = async (name: string) => {
				const tab = [...document.querySelectorAll("button[role='tab']")].find((item) => item.textContent?.includes(name));
				await act(async () => tab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
			};
			await openTab("Bottlenecks");
			const proposed = [...document.querySelectorAll("a")].find((a) => a.textContent?.endsWith("Proposed decisions"));
			expect(proposed?.getAttribute("href")).toBe("/workspace/decisions?status=proposed");

			await openTab("Delivery");
			const decisions = [...document.querySelectorAll("a")].find((a) => a.textContent === "Decisions");
			expect(decisions?.getAttribute("href")).toBe("/workspace/decisions");

			// Workspace decisions have their own router, so the browser must load the page.
			let loadedByBrowser = false;
			document.addEventListener("click", (event) => {
				loadedByBrowser = !event.defaultPrevented;
				event.preventDefault();
			});
			await act(async () => decisions?.click());
			expect(loadedByBrowser).toBe(true);
		} finally {
			wsFetchSpy.mockRestore();
		}
	});

	it("names the project of each milestone and opens the tasks of that project", async () => {
		const milestone = (id: string, title: string) => ({ id, title, description: "", rawContent: "" });
		const task = (id: string): Task => ({
			id,
			title: "Release work",
			status: "To Do",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: new Date().toISOString().slice(0, 10),
			milestone: "m-0",
		});
		const wsSnapshot = computeWorkspaceStatistics({
			scopeName: "Acme",
			scopePath: "/ws",
			rootInput: { tasks: [task("TASK-1")], milestones: [milestone("m-0", "Release 1.0")] },
			nodes: [
				{
					id: "web",
					name: "Web app",
					path: "/ws/web",
					projectInput: {
						tasks: [task("TASK-1")],
						milestones: [milestone("m-0", "Web launch"), milestone("m-1", "Redesign")],
					},
				},
			],
		});
		const wsFetchSpy = spyOn(apiClient, "fetchWorkspaceStatistics").mockResolvedValue(wsSnapshot);

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics?tab=delivery"]}>
						<Statistics workspaceMode statuses={["To Do", "Done"]} />
					</MemoryRouter>,
				);
			});
			const milestoneRow = (title: string) => {
				const link = [...document.querySelectorAll("a")].find((a) => a.textContent?.startsWith(title));
				return { link, text: link?.closest("li")?.textContent };
			};
			const release = milestoneRow("Release 1.0");
			const launch = milestoneRow("Web launch");
			expect(release.text).toStartWith("Acme");
			expect(launch.text).toStartWith("Web app");
			expect(document.body.textContent).toContain("No assigned tasks: [Web app] Redesign (m-1)");
			expect(release.link?.getAttribute("href")).toBe("/tasks?milestone=m-0");
			expect(launch.link?.getAttribute("href")).toBe("/projects/web/tasks?milestone=m-0");

			// The page of another project has its own router, so the browser must load it.
			const loadedByBrowser: boolean[] = [];
			document.addEventListener("click", (event) => {
				loadedByBrowser.push(!event.defaultPrevented);
				event.preventDefault();
			});
			await act(async () => launch.link?.click());
			await act(async () => release.link?.click());
			expect(loadedByBrowser).toEqual([true, false]);
		} finally {
			wsFetchSpy.mockRestore();
		}
	});

	it("separates Now live cards from Selected period, auto-hides/collapses Drafts, syncs URL params, shows error banner on failed window switch, and toggles tabular chart data", async () => {
		let failThirtyDay = true;
		const drafts = [
			{
				id: "DRAFT-9",
				title: "Collapsible parked draft idea",
				status: "Draft",
				assignee: [],
				labels: [],
				dependencies: [],
				createdDate: "2026-11-20",
			},
		];

		const fetchSpy = spyOn(apiClient, "fetchStatistics").mockImplementation(async (days) => {
			if (days === 30 && failThirtyDay) {
				throw new Error("Transient 30d network failure");
			}
			return computeProjectStatistics({
				projectName: "Backlog Studio",
				tasks: sampleTasks,
				drafts: days === 14 ? [] : drafts,
				statuses: ["To Do", "In Progress", "Done"],
				priorities: ["high", "medium", "low"],
				types: ["feature", "bug"],
				referenceDate: new Date("2026-12-08T12:00:00Z"),
				windowDays: typeof days === "number" ? days : null,
			});
		});

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics?assignee=@alice"]}>
						<LocationProbe />
						<Statistics statuses={["To Do", "In Progress", "Done"]} priorities={["high", "medium", "low"]} />
					</MemoryRouter>,
				);
			});

			// 1. Live Now zone + Selected period separation, retired hero ring & status donut SVGs, active URL cross-filter banner
			expect(document.body.textContent).toContain("Now");
			expect(document.body.textContent).toContain("Selected period (All)");
			expect(document.querySelector("svg[aria-label*='To Do:']")).toBeNull();
			expect(document.body.textContent).toContain("Filter: assignee=@alice");

			// 2. Drafts to triage is present and collapsed by default when draftCount > 0, expanding on click
			const draftsToggle = [...document.querySelectorAll("button")].find((btn) =>
				btn.textContent?.includes("Drafts to triage (1)"),
			);
			expect(draftsToggle).toBeTruthy();
			expect(draftsToggle?.getAttribute("aria-expanded")).toBe("false");
			expect(document.body.textContent).not.toContain("Collapsible parked draft idea");
			await act(async () => {
				draftsToggle?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(draftsToggle?.getAttribute("aria-expanded")).toBe("true");
			expect(document.body.textContent).toContain("Collapsible parked draft idea");

			// 3. Failed window switch keeps last loaded snapshot visible, shows role=alert banner, and recovers on Retry
			const errSpy = spyOn(console, "error").mockImplementation(() => {});
			const btn30d = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "30d");
			await act(async () => {
				btn30d?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.querySelector("[data-testid='router-location']")?.textContent).toContain("days=30");
			const alertBanner = document.querySelector("[role='alert']");
			expect(alertBanner?.textContent).toContain("Failed to load statistics (showing All)");

			failThirtyDay = false;
			const retryBtn = [...(alertBanner?.querySelectorAll("button") ?? [])].find((btn) =>
				btn.textContent?.includes("Retry"),
			);
			await act(async () => {
				retryBtn?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.querySelector("[role='alert']")).toBeNull();
			expect(document.body.textContent).toContain("Selected period (30d)");
			errSpy.mockRestore();

			// 4. When draftCount === 0 (14d mock above returns []), Drafts to triage section is completely hidden
			const btn14d = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "14d");
			await act(async () => {
				btn14d?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.body.textContent).not.toContain("Drafts to triage");

			// 5. Show data tabular fallback on SVG charts + KPI click-through to /tasks
			const showDataBtn = [...document.querySelectorAll("button")].find((btn) => btn.textContent === "Show data");
			expect(showDataBtn).toBeTruthy();
			await act(async () => {
				showDataBtn?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.querySelector("table")).toBeTruthy();

			const readyLink = [...document.querySelectorAll("a")].find((a) => a.textContent?.includes("Ready now"));
			expect(readyLink?.getAttribute("href")).toBe("/tasks?ready=true");
		} finally {
			fetchSpy.mockRestore();
		}
	});

	it("lists unblockers in core order and marks only the blocked one as blocked", async () => {
		const task = (id: string, title: string, dependencies: string[] = [], status = "To Do"): Task => ({
			id,
			title,
			status,
			assignee: [],
			labels: [],
			dependencies,
			createdDate: "2026-12-01",
		});
		const statuses = ["To Do", "In Progress", "Done"];
		const snapshot = computeProjectStatistics({
			statuses,
			tasks: [
				task("T-1", "Ready root"),
				task("T-2", "Middle step", ["T-1"]),
				task("T-3", "Leaf A", ["T-2"]),
				task("T-4", "Leaf B", ["T-2"]),
				task("T-5", "Started early", ["T-1"], "In Progress"),
				task("T-6", "Needs both", ["T-5", "T-2"]),
			],
		});

		setupDom();
		await act(async () => {
			activeRoot?.render(
				<MemoryRouter>
					<BottlenecksTabView snapshot={snapshot} statuses={statuses} workspaceMode={false} />
				</MemoryRouter>,
			);
		});

		const heading = [...document.querySelectorAll("h2")].find((h) => h.textContent === "Highest-leverage unblockers");
		const rows = [...(heading?.closest("section")?.querySelectorAll("li") ?? [])];
		const rowTexts = rows.map((row) => row.textContent ?? "");
		expect(rowTexts.map((text) => text.slice(0, 3))).toEqual(["T-1", "T-5", "T-2"]);
		expect(rowTexts[0]).toEndWith("Ready now");
		expect(rowTexts[1]).toEndWith("In Progress");
		expect(rowTexts[2]).toEndWith("Blocked");
		const barColors = rows.map((row) => row.querySelector<HTMLElement>("div[style]")?.style.backgroundColor);
		expect(barColors).toEqual(["var(--color-accent-strong)", "var(--color-accent-strong)", "var(--color-blocked)"]);
	});

	it("counts active collisions and predicted overlaps separately, with the active count matching Execution risk", async () => {
		const statuses = ["To Do", "In Progress", "Done"];
		const snapshot = computeProjectStatistics({
			statuses,
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			tasks: [
				{
					id: "T-1",
					title: "Active work on the parser",
					status: "In Progress",
					assignee: ["@alice"],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-07",
					updatedDate: "2026-12-08",
					modifiedFiles: ["src/parser.ts"],
				},
				{
					id: "T-2",
					title: "Ready work on the same file",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-07",
					references: ["src/parser.ts"],
				},
			],
		});
		const fetchSpy = spyOn(apiClient, "fetchStatistics").mockResolvedValue(snapshot);
		// The texts of the count chips beside the collision panel's title.
		const panelCounts = (title: string) => {
			const heading = [...document.querySelectorAll("h2")].find((h2) => h2.textContent === title);
			return [...(heading?.parentElement?.querySelectorAll("span") ?? [])]
				.filter((span) => span.children.length === 0)
				.map((span) => span.textContent);
		};

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics"]}>
						<Statistics statuses={statuses} priorities={["high", "medium", "low"]} />
					</MemoryRouter>,
				);
			});

			const riskTitle = [...document.querySelectorAll("span")].find((span) => span.textContent === "Execution risk");
			expect(riskTitle?.closest("a")?.querySelector("p")?.textContent).toStartWith("0 collisions");

			const workloadTab = [...document.querySelectorAll("button[role='tab']")].find((btn) =>
				btn.textContent?.includes("Workload"),
			);
			await act(async () => {
				workloadTab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});

			expect(panelCounts("File collisions")).toEqual(["0 active", "1 predicted"]);

			// Languages that inflect the words take the singular for one: Spanish says "1 prevista", "0 activas".
			await act(async () => {
				activeRoot?.render(
					<I18nProvider initialPreference="es">
						<MemoryRouter>
							<WorkloadAndHotspotsTabView snapshot={snapshot} />
						</MemoryRouter>
					</I18nProvider>,
				);
			});
			expect(panelCounts("Colisiones de archivos")).toEqual(["0 activas", "1 prevista"]);
		} finally {
			fetchSpy.mockRestore();
		}
	});

	it("words the Now block in the chosen language, with counts in the singular or plural the number needs", async () => {
		const statuses = ["To Do", "In Progress", "Done"];
		const inProgress = (id: string, extra: Partial<Task> = {}): Task => ({
			id,
			title: `Parser work ${id}`,
			status: "In Progress",
			assignee: ["@alice"],
			labels: [],
			dependencies: [],
			createdDate: "2026-12-07",
			updatedDate: "2026-12-08",
			modifiedFiles: ["src/parser.ts"],
			...extra,
		});
		// One collision pair, one open question, no proposed decision, one draft four days old.
		const snapshot = computeProjectStatistics({
			statuses,
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			tasks: [
				inProgress("T-1", { questions: [{ index: 1, body: "Which format?", createdDate: "2026-12-07", answers: [] }] }),
				inProgress("T-2"),
			],
			drafts: [
				{
					id: "DRAFT-1",
					title: "Parked idea",
					status: "Draft",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-04",
					rawContent: "",
				},
			],
		});
		const fetchSpy = spyOn(apiClient, "fetchStatistics").mockResolvedValue(snapshot);
		const tileMeta = (title: string) =>
			[...document.querySelectorAll("span")]
				.find((span) => span.textContent === title)
				?.closest("a, button")
				?.querySelector("p")?.textContent;
		// The Now block's own texts around the tiles, with the drafts row opened to show each draft's age.
		const nowBlockTexts = async (heading: string) => {
			const caption = [...document.querySelectorAll("h2")].find((h2) => h2.textContent === heading);
			const draftsToggle = caption?.parentElement?.parentElement?.querySelector("button[aria-expanded]");
			await act(async () => {
				(draftsToggle as HTMLButtonElement | null)?.click();
			});
			const draftItem = draftsToggle?.parentElement?.parentElement?.querySelector("li");
			return {
				caption: caption?.nextElementSibling?.textContent,
				draftsRow: [...(draftsToggle?.querySelectorAll("span") ?? [])].slice(1).map((span) => span.textContent),
				openDraftsLink: draftsToggle?.nextElementSibling?.textContent,
				draftAge: draftItem?.lastElementChild?.textContent,
			};
		};
		const renderIn = async (locale: "en" | "fr") => {
			await act(async () => {
				activeRoot?.render(
					<I18nProvider key={locale} initialPreference={locale}>
						<MemoryRouter initialEntries={["/statistics"]}>
							<Statistics statuses={statuses} priorities={["high", "medium", "low"]} />
						</MemoryRouter>
					</I18nProvider>,
				);
			});
		};

		try {
			setupDom();
			await renderIn("en");
			expect(tileMeta("Waiting on you")).toBe("1 question · 0 decisions · 1 draft");
			expect(tileMeta("Execution risk")).toBe("1 collision · 0 stale WIP · 0 overdue");
			expect(await nowBlockTexts("Now")).toEqual({
				caption: "Live board queue",
				draftsRow: ["Drafts to triage (1)", "oldest 4d"],
				openDraftsLink: "Open drafts",
				draftAge: "4d",
			});

			// French takes the singular for 0 as well.
			await renderIn("fr");
			expect(tileMeta("En attente de vous")).toBe("1 question · 0 décision · 1 brouillon");
			expect(tileMeta("Risque d'exécution")).toBe("1 collision · 0 inactive en cours · 0 en retard");
			expect(await nowBlockTexts("Maintenant")).toEqual({
				caption: "File du tableau en direct",
				draftsRow: ["Brouillon à trier (1)", "plus ancien 4j"],
				openDraftsLink: "Ouvrir les brouillons",
				draftAge: "4j",
			});
		} finally {
			fetchSpy.mockRestore();
		}
	});
});
