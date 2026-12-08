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
		createdDate: "2026-11-20",
		updatedDate: "2026-11-23",
		finalSummary: "Fixed UTC parsing",
	},
];

describe("Web Statistics Studio 2.0", () => {
	it("renders interactive SVG charts, switches across studio tabs, and updates time windows", async () => {
		const snapshot = computeProjectStatistics({
			projectName: "Backlog Studio",
			tasks: sampleTasks,
			statuses: ["To Do", "In Progress", "Done"],
			priorities: ["high", "medium", "low"],
			types: ["feature", "bug"],
			referenceDate: new Date("2026-12-08T12:00:00Z"),
		});
		const fetchSpy = spyOn(apiClient, "fetchStatistics").mockResolvedValue(snapshot);

		try {
			setupDom();
			await act(async () => {
				activeRoot?.render(
					<MemoryRouter initialEntries={["/statistics"]}>
						<Statistics statuses={["To Do", "In Progress", "Done"]} priorities={["high", "medium", "low"]} />
					</MemoryRouter>,
				);
			});

			// Default tab is Pulse & flow with SVG visualizations
			expect(document.querySelectorAll("svg").length).toBeGreaterThanOrEqual(4);
			expect(document.body.textContent).toContain("Throughput & open scope");
			expect(document.body.textContent).toContain("Activity rhythm (16 weeks)");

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
			expect(wsFetchSpy).toHaveBeenCalledWith({ scopeId: undefined, windowDays: 30 });
		} finally {
			wsFetchSpy.mockRestore();
		}
	});
});
