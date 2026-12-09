import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { computeProjectStatistics, computeWorkspaceStatistics } from "../core/statistics.ts";
import type { Task } from "../types/index.ts";
import Statistics from "../web/components/Statistics.tsx";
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
		questions: [{ index: 1, body: "Confirm treemap color scale?", createdDate: "2026-12-05" }],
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

			// Switch to Workload & hotspots tab (shows concurrent collision on src/core)
			const workloadTab = [...document.querySelectorAll("button[role='tab']")].find((btn) =>
				btn.textContent?.includes("Workload"),
			);
			await act(async () => {
				workloadTab?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
			});
			expect(document.body.textContent).toContain("Concurrent file collisions");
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
				{
					id: "api",
					name: "API Service",
					path: "/ws/api",
					relativePath: "api",
					treePath: "api",
					projectInput: { projectId: "api", projectName: "API Service", tasks: sampleTasks },
				},
				{
					id: "docs-app",
					name: "Docs Portal",
					path: "/ws/docs-app",
					relativePath: "docs-app",
					treePath: "docs-app",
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
							headerCount="2 projects"
						/>
					</MemoryRouter>,
				);
			});

			expect(document.body.textContent).toContain("Super Workspace statistics");
			expect(document.body.textContent).toContain("Portfolio volume & health");
			expect(document.body.textContent).toContain("API Service");
			expect(document.body.textContent).toContain("Docs Portal");
			expect(wsFetchSpy).toHaveBeenCalledWith({ scopeId: undefined, windowDays: null });
		} finally {
			wsFetchSpy.mockRestore();
		}
	});
});
