import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { Task } from "../types/index.ts";
import Statistics from "../web/components/Statistics.tsx";
import { apiClient } from "../web/lib/api.ts";

const task: Task = {
	id: "TASK-7",
	title: "Recently created task",
	status: "To Do",
	assignee: [],
	labels: [],
	dependencies: [],
	createdDate: "2026-11-20",
};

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

describe("Statistics task links", () => {
	it("keeps its task links through a render, so a task opened from one returns focus to it", async () => {
		activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
		(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
		globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
		globalThis.document = activeDom.window.document as Document;
		globalThis.navigator = activeDom.window.navigator as Navigator;
		globalThis.localStorage = activeDom.window.localStorage;
		const fetchStatistics = spyOn(apiClient, "fetchStatistics").mockResolvedValue({
			statusCounts: { "To Do": 1 },
			priorityCounts: {},
			noPriorityCount: 1,
			totalTasks: 1,
			completedTasks: 0,
			completionPercentage: 0,
			draftCount: 0,
			recentActivity: { created: [task], updated: [] },
			projectHealth: { averageTaskAge: 5, staleTasks: [], blockedTasks: [] },
		});

		try {
			activeRoot = createRoot(document.getElementById("root") as HTMLElement);
			// The page as the app shows it: each render of the app renders it again with the same data.
			const render = async () => {
				await act(async () => {
					activeRoot?.render(
						<MemoryRouter initialEntries={["/statistics"]}>
							<Statistics statuses={["To Do", "Done"]} />
						</MemoryRouter>,
					);
				});
			};
			await render();
			const link = document.querySelector("a[href^='/board/TASK-7/']");
			expect(link).toBeTruthy();

			await render();
			expect(link?.isConnected).toBe(true);
			expect(document.querySelector("a[href^='/board/TASK-7/']")).toBe(link);
		} finally {
			fetchStatistics.mockRestore();
		}
	});
});

type StatisticsResponse = Awaited<ReturnType<typeof apiClient.fetchStatistics>>;

const oneTaskStatistics: StatisticsResponse = {
	statusCounts: { "To Do": 1 },
	priorityCounts: {},
	noPriorityCount: 1,
	totalTasks: 1,
	completedTasks: 0,
	completionPercentage: 0,
	draftCount: 0,
	recentActivity: { created: [task], updated: [] },
	projectHealth: { averageTaskAge: 5, staleTasks: [], blockedTasks: [] },
};

/** Renders the page at /statistics with the statistics the API answers, and returns where the router is. */
async function renderStatistics(statuses: string[]): Promise<{ current: string }> {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
	globalThis.document = activeDom.window.document as Document;
	globalThis.navigator = activeDom.window.navigator as Navigator;
	globalThis.localStorage = activeDom.window.localStorage;
	const address = { current: "" };
	const AddressProbe = () => {
		const { pathname, search } = useLocation();
		address.current = pathname + search;
		return null;
	};
	activeRoot = createRoot(document.getElementById("root") as HTMLElement);
	await act(async () => {
		activeRoot?.render(
			<MemoryRouter initialEntries={["/statistics"]}>
				<Statistics statuses={statuses} />
				<AddressProbe />
			</MemoryRouter>,
		);
	});
	return address;
}

describe("Statistics page", () => {
	it("opens a task from a plain click elsewhere on its row, as a Tasks list row does", async () => {
		const fetchStatistics = spyOn(apiClient, "fetchStatistics").mockResolvedValue(oneTaskStatistics);
		try {
			const address = await renderStatistics(["To Do", "Done"]);
			const row = document.querySelector("a[href^='/board/TASK-7/']")?.closest("li")?.firstElementChild;
			expect(row).toBeTruthy();

			await act(async () => {
				row?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
			});
			expect(address.current).toBe("/statistics?task=TASK-7");
		} finally {
			fetchStatistics.mockRestore();
		}
	});

	it("lists the statuses in workflow order, then a status the configuration does not list", async () => {
		// The API sends the counts as an object, whose key order need not be the workflow's.
		const fetchStatistics = spyOn(apiClient, "fetchStatistics").mockResolvedValue({
			...oneTaskStatistics,
			statusCounts: { Waiting: 1, Done: 2, "To Do": 3, "In Progress": 1 },
			totalTasks: 7,
		});
		try {
			await renderStatistics(["To Do", "In Progress", "Done"]);
			const breakdown = [...document.querySelectorAll("section")].find(
				(section) => section.querySelector("h2")?.textContent === "Status distribution",
			);
			const text = breakdown?.textContent ?? "";
			const positions = ["To Do", "In Progress", "Done", "Waiting"].map((status) => text.indexOf(status));

			expect(positions.every((position) => position >= 0)).toBe(true);
			expect(positions).toEqual(positions.toSorted((left, right) => left - right));
		} finally {
			fetchStatistics.mockRestore();
		}
	});
});
