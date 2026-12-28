import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { toTaskDetail } from "../core/task-detail.ts";
import type { Task } from "../types/index.ts";
import type { VacatedIdCleanupReport } from "../utils/task-links.ts";
import DraftsList from "../web/components/DraftsList.tsx";
import TaskDetails from "../web/components/TaskDetails.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import type { ReportDependencyCleanup } from "../web/hooks/useDependencyCleanupNotice.tsx";
import type { BrowserTaskDetail } from "../web/lib/api.ts";
import { taskRouteOf } from "../web/lib/task-links.ts";
import { comboboxValue, findCombobox, readComboboxChoices } from "./react-dom-input.ts";

let activeRoot: Root | null = null;
const originalFetch = globalThis.fetch;
const STATUSES = ["To Do", "In Progress", "Done"];

function draft(id: string, title: string): Task {
	return {
		id,
		title,
		status: "Draft",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-08-15 10:00",
	};
}

function detailOf(task: Task): BrowserTaskDetail {
	return toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses: STATUSES });
}

function setupDom(): HTMLElement {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as typeof globalThis.document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLInputElement = dom.window.HTMLInputElement;
	globalThis.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
	globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => dom.window.setTimeout(callback, 0);
	globalThis.cancelAnimationFrame = (handle: number) => dom.window.clearTimeout(handle);
	window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
	const htmlElementPrototype = dom.window.HTMLElement.prototype as unknown as {
		attachEvent?: () => void;
		detachEvent?: () => void;
	};
	htmlElementPrototype.attachEvent = () => {};
	htmlElementPrototype.detachEvent = () => {};
	return dom.window.document.getElementById("root") as unknown as HTMLElement;
}

function serveJson(body: () => unknown): void {
	globalThis.fetch = (async () =>
		new Response(JSON.stringify(body()), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		})) as unknown as typeof globalThis.fetch;
}

/** Serves /api/drafts from a mutable list so a reload can observe a saved edit. */
function serveDrafts(current: () => Task[]): void {
	serveJson(current);
}

function serveStatuses(): void {
	serveJson(() => STATUSES);
}

let currentAddress = "";

function LocationProbe() {
	const location = useLocation();
	currentAddress = location.pathname + location.search;
	return null;
}

async function renderDrafts({
	onNewDraft = () => {},
	onDependencyCleanup = () => {},
}: { onNewDraft?: () => void; onDependencyCleanup?: ReportDependencyCleanup } = {}): Promise<HTMLElement> {
	const container = setupDom();
	activeRoot = createRoot(container);
	await act(async () => {
		activeRoot?.render(
			<MemoryRouter initialEntries={["/drafts"]}>
				<LocationProbe />
				<ThemeProvider>
					<DraftsList onNewDraft={onNewDraft} statuses={STATUSES} onDependencyCleanup={onDependencyCleanup} />
				</ThemeProvider>
			</MemoryRouter>,
		);
		await Promise.resolve();
	});
	return container;
}

/** The row of a draft, found by the link its title is. */
function draftRow(container: HTMLElement, id: string): HTMLElement {
	const row = container.querySelector(`li a[aria-label^='Open ${id}:']`)?.closest("li");
	if (!row) throw new Error(`No row for ${id}`);
	return row as HTMLElement;
}

/** The cell of a row that shows its draft's ID. */
function idCellOf(row: HTMLElement): HTMLElement | undefined {
	return Array.from(row.querySelectorAll("span")).find((cell) => /^DRAFT-\d+$/.test(cell.textContent ?? ""));
}

function buttonNamed(scope: HTMLElement, name: string): HTMLButtonElement | undefined {
	return Array.from(scope.querySelectorAll("button")).find((button) => button.textContent === name);
}

async function click(element: Element | null | undefined): Promise<void> {
	await act(async () => {
		element?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
		await Promise.resolve();
	});
}

/** Lets pending reads land, a few event-loop turns at most, until `condition` holds. */
async function waitFor(condition: () => boolean): Promise<void> {
	for (let turn = 0; turn < 20 && !condition(); turn++) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
}

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	globalThis.fetch = originalFetch;
});

describe("Web drafts list", () => {
	it("opens the clicked draft in a panel on the Drafts page, from its title or anywhere else on its row", async () => {
		serveDrafts(() => [draft("DRAFT-1", "First draft"), draft("DRAFT-2", "Second draft")]);
		const container = await renderDrafts();

		// Ctrl or Cmd-click and middle-click follow the title's address: the draft's own page, not the panel.
		const title = draftRow(container, "DRAFT-2").querySelector("a");
		expect(taskRouteOf({ pathname: title?.getAttribute("href") ?? "", search: "" })).toEqual({
			presentation: "page",
			taskId: "DRAFT-2",
		});

		await click(title);
		expect(currentAddress).toBe("/drafts?task=DRAFT-2");

		await click(idCellOf(draftRow(container, "DRAFT-1")));
		expect(currentAddress).toBe("/drafts?task=DRAFT-1");
	});

	// App.refreshData fires this event after every save, so a draft edit shows up without a reload.
	it("reloads the drafts when a drafts-updated event fires", async () => {
		let drafts = [draft("DRAFT-1", "First draft")];
		serveDrafts(() => drafts);
		const container = await renderDrafts();
		expect(container.textContent).toContain("First draft");

		drafts = [draft("DRAFT-1", "Reviewed scope")];
		await act(async () => {
			window.dispatchEvent(new window.Event("drafts-updated"));
			await Promise.resolve();
		});

		expect(container.textContent).toContain("Reviewed scope");
		expect(container.textContent).not.toContain("First draft");
	});

	it("promotes a draft from its row without opening it, and sends one request while the promotion runs", async () => {
		let drafts = [draft("DRAFT-1", "First draft"), draft("DRAFT-2", "Second draft")];
		const promotions: string[] = [];
		let answerPromotion = () => {};
		globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (init?.method === "POST") {
				promotions.push(String(input));
				await new Promise<void>((resolve) => {
					answerPromotion = resolve;
				});
				drafts = drafts.filter((item) => item.id !== "DRAFT-2");
				return Response.json({ success: true, newId: "TASK-3", cleanedRecordIds: ["TASK-1"], notCleaned: [] });
			}
			return Response.json(drafts);
		}) as unknown as typeof globalThis.fetch;
		const cleanups: Array<{ id: string; report: VacatedIdCleanupReport }> = [];
		const container = await renderDrafts({ onDependencyCleanup: (id, report) => cleanups.push({ id, report }) });

		// Screen readers hear the label, then the ID of the draft it promotes.
		await click(buttonNamed(draftRow(container, "DRAFT-2"), "Promote to task DRAFT-2"));
		await click(buttonNamed(draftRow(container, "DRAFT-2"), "Promote to task DRAFT-2"));

		expect(promotions).toEqual(["/api/drafts/DRAFT-2/promote"]);
		expect(currentAddress).toBe("/drafts");

		answerPromotion();
		await waitFor(() => !container.textContent?.includes("Second draft"));

		expect(container.textContent).not.toContain("Second draft");
		expect(container.textContent).toContain("First draft");
		expect(cleanups).toEqual([{ id: "DRAFT-2", report: expect.objectContaining({ newId: "TASK-3", cleanedRecordIds: ["TASK-1"] }) }]);
		// The promoted row was the last, so keyboard focus moves to the row before it.
		expect(document.activeElement).toBe(buttonNamed(draftRow(container, "DRAFT-1"), "Promote to task DRAFT-1") ?? null);
	});

	it("keeps the rows when a promotion fails, and says why above them", async () => {
		globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) =>
			init?.method === "POST"
				? new Response(JSON.stringify({ error: "Draft is locked" }), { status: 409, statusText: "Conflict" })
				: Response.json([draft("DRAFT-1", "First draft")])) as unknown as typeof globalThis.fetch;
		const container = await renderDrafts();

		await click(buttonNamed(draftRow(container, "DRAFT-1"), "Promote to task DRAFT-1"));
		await waitFor(() => container.querySelector("[role='alert']") !== null);

		expect(container.querySelector("[role='alert']")?.textContent).toContain("Conflict");
		expect(container.textContent).toContain("First draft");
		// Retry reloads the list, which a failed promotion does not need.
		expect(buttonNamed(container, "Retry")).toBeUndefined();
	});

	it("keeps the newest read when an older read lands after it", async () => {
		const pendingReads: Array<(drafts: Task[]) => void> = [];
		let isFirstRead = true;
		globalThis.fetch = (async () => {
			if (isFirstRead) {
				isFirstRead = false;
				return Response.json([draft("DRAFT-1", "First draft"), draft("DRAFT-2", "Second draft")]);
			}
			return Response.json(await new Promise<Task[]>((answer) => pendingReads.push(answer)));
		}) as unknown as typeof globalThis.fetch;
		const container = await renderDrafts();

		await act(async () => {
			window.dispatchEvent(new window.Event("drafts-updated"));
			window.dispatchEvent(new window.Event("drafts-updated"));
			await Promise.resolve();
		});
		const [olderRead, newerRead] = pendingReads;
		newerRead?.([draft("DRAFT-1", "First draft")]);
		await waitFor(() => !container.textContent?.includes("Second draft"));
		// The older read still lists DRAFT-2, promoted since it started; it must not bring the draft back.
		olderRead?.([draft("DRAFT-1", "First draft"), draft("DRAFT-2", "Second draft")]);
		await waitFor(() => container.textContent?.includes("Second draft") ?? false);

		expect(container.textContent).not.toContain("Second draft");
	});

	it("says there are no drafts and still offers New draft", async () => {
		serveDrafts(() => []);
		let newDraftClicks = 0;
		const container = await renderDrafts({
			onNewDraft: () => {
				newDraftClicks += 1;
			},
		});

		expect(container.textContent).toContain("No drafts");
		await click(buttonNamed(container, "New draft"));
		expect(newDraftClicks).toBe(1);
	});

	it("lists the drafts in the order of `backlog draft list`: priority, then ID", async () => {
		serveDrafts(() => [
			{ ...draft("DRAFT-1", "Someday"), priority: "low" },
			{ ...draft("DRAFT-2", "Urgent"), priority: "high" },
			draft("DRAFT-3", "Unranked"),
			{ ...draft("DRAFT-10", "Also urgent"), priority: "high" },
		]);
		const container = await renderDrafts();

		const listedIds = Array.from(container.querySelectorAll("li"), (row) => idCellOf(row as HTMLElement)?.textContent);
		expect(listedIds).toEqual(["DRAFT-2", "DRAFT-10", "DRAFT-1", "DRAFT-3"]);
	});

	it("switches between Active and Archived drafts and restores or deletes archived drafts", async () => {
		let activeDrafts = [draft("DRAFT-1", "Active draft")];
		let archivedDrafts: Task[] = [{ ...draft("DRAFT-2", "Archived draft"), source: "archived" }];
		const calls: string[] = [];

		globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			calls.push(`${init?.method ?? "GET"} ${url}`);
			if (url === "/api/drafts?archived=true") return Response.json(archivedDrafts);
			if (url === "/api/drafts") return Response.json(activeDrafts);
			if (url === "/api/drafts/DRAFT-2/restore" && init?.method === "POST") {
				const moved = archivedDrafts.find((item) => item.id === "DRAFT-2");
				archivedDrafts = archivedDrafts.filter((item) => item.id !== "DRAFT-2");
				if (moved) activeDrafts = [...activeDrafts, { ...moved, source: "local" }];
				return Response.json({ success: true });
			}
			if (url === "/api/drafts/DRAFT-3/delete" && init?.method === "POST") {
				archivedDrafts = archivedDrafts.filter((item) => item.id !== "DRAFT-3");
				return Response.json({ success: true, cleanedRecordIds: ["TASK-1"], notCleaned: [] });
			}
			return Response.json([]);
		}) as unknown as typeof globalThis.fetch;
		const cleanups: Array<{ id: string; report: VacatedIdCleanupReport }> = [];

		const container = await renderDrafts({ onDependencyCleanup: (id, report) => cleanups.push({ id, report }) });
		window.confirm = () => true;
		expect(container.textContent).toContain("Active draft");

		archivedDrafts.push({ ...draft("DRAFT-3", "Obsolete draft"), source: "archived" });
		await click(buttonNamed(container, "Archived"));
		await waitFor(() => container.textContent?.includes("Archived draft") ?? false);
		expect(currentAddress).toBe("/drafts?archived=true");

		await click(buttonNamed(draftRow(container, "DRAFT-2"), "Restore DRAFT-2"));
		await waitFor(() => !container.textContent?.includes("Archived draft"));

		await click(buttonNamed(draftRow(container, "DRAFT-3"), "Delete DRAFT-3"));
		await waitFor(() => container.textContent?.includes("No archived drafts") ?? false);

		expect(calls).toContain("POST /api/drafts/DRAFT-2/restore");
		expect(calls).toContain("POST /api/drafts/DRAFT-3/delete");
		// The page hands the delete's cleanup report to the app's notice, which names the changed records.
		expect(cleanups).toEqual([{ id: "DRAFT-3", report: expect.objectContaining({ cleanedRecordIds: ["TASK-1"] }) }]);
	});
});

describe("Task view status field", () => {
	async function renderPage(task: BrowserTaskDetail): Promise<HTMLElement> {
		const container = setupDom();
		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(
				<MemoryRouter initialEntries={["/"]}>
					<ThemeProvider>
						<TaskIdIndexProvider tasks={[task]}>
							<TaskDetails task={task} onClose={() => {}} />
						</TaskIdIndexProvider>
					</ThemeProvider>
				</MemoryRouter>,
			);
			await Promise.resolve();
		});
		return container;
	}

	function statusField(container: HTMLElement): { options: string[]; selected?: string; disabled?: boolean } {
		const combobox = findCombobox(container, "Task status");
		return {
			options: readComboboxChoices(combobox).map((option) => option.value),
			selected: comboboxValue(combobox),
			disabled: combobox.disabled,
		};
	}

	it("shows the status a draft actually has, and offers no other", async () => {
		serveStatuses();
		const container = await renderPage(detailOf(draft("DRAFT-1", "Draft under review")));

		// A draft is promoted with Promote to task on the Drafts page, so its status here is shown, not a second way to promote.
		expect(container.querySelector("[role='combobox'][aria-label='Task status']")).toBeNull();
		const statusRow = Array.from(container.querySelectorAll("dt")).find((term) => term.textContent === "Status");
		expect(statusRow?.nextElementSibling?.textContent).toBe("Draft");
	});

	it("offers only the configured statuses for a task", async () => {
		serveStatuses();
		const container = await renderPage(detailOf({ ...draft("TASK-1", "Ordinary task"), status: "To Do" }));

		const { options, selected, disabled } = statusField(container);
		expect(options).toEqual(["To Do", "In Progress", "Done"]);
		expect(selected).toBe("To Do");
		expect(disabled).toBe(false);
	});

	it.each(["completed", "archived"] as const)("uses the %s state for the notice, warning and delete request", async (recordState) => {
		const requests: string[] = [];
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			if (String(input).includes("/delete")) requests.push(String(input));
			return Response.json({ success: true, cleanedRecordIds: [], notCleaned: [] });
		}) as unknown as typeof globalThis.fetch;

		const completed = recordState === "completed";
		const task: Task = {
			...draft("TASK-6", "Return receipts"),
			status: "Done",
			source: "archived",
			// A checkout may itself live under a directory called completed.
			filePath: `/work/completed/library/backlog/${completed ? "completed" : "archive/tasks"}/task-6.md`,
		};
		const detail = { ...toTaskDetail(task, { tasks: [], archivedTasks: [task], statuses: STATUSES }), recordState };
		const page = await renderPage(detail);
		const remove = buttonNamed(page, "Delete");
		expect(page.textContent?.toLowerCase()).toContain(recordState);
		expect(buttonNamed(page, "Restore")).toBeDefined();
		let prompt = "";
		window.confirm = (message) => {
			prompt = String(message);
			return false;
		};
		await click(remove);
		expect(prompt.toLowerCase()).toContain(recordState);
		expect(prompt).toContain(task.title);
		expect(requests).toEqual([]);

		window.confirm = () => true;
		await click(remove);
		expect(requests).toEqual([`/api/tasks/TASK-6/delete${completed ? "?force=true" : ""}`]);
	});

	it("renders Restore and Delete for archived tasks and renders resolvedQuestions without N+1 decision fetches", async () => {
		const decisionFetches: string[] = [];
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url.includes("/api/decisions")) {
				decisionFetches.push(url);
			}
			return Response.json({ success: true, cleanedRecordIds: [], notCleaned: [] });
		}) as unknown as typeof globalThis.fetch;

		const baseTask: Task = {
			id: "TASK-7",
			title: "Archived task with promoted question",
			status: "Done",
			source: "archived",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-08-15 10:00",
			questions: [
				{
					index: 1,
					body: "Keep Markdown?",
					createdDate: "2026-08-15 10:00",
					answers: [{ body: "Yes.", createdDate: "2026-08-15 10:05" }],
					decisionId: "decision-4",
				},
			],
		};
		const detail: BrowserTaskDetail = {
			...toTaskDetail(baseTask, { tasks: [], archivedTasks: [baseTask], statuses: STATUSES }),
			resolvedQuestions: [
				{
					index: 1,
					status: "promoted",
					canAnswer: false,
					canPromote: false,
					linkedDecision: {
						id: "decision-4",
						title: "Keep Markdown files",
						status: "accepted",
						archived: false,
					},
				},
			],
		};

		const container = await renderPage(detail);
		expect(buttonNamed(container, "Restore")).toBeDefined();
		expect(buttonNamed(container, "Delete")).toBeDefined();
		expect(container.textContent).toContain("decision-4 · Keep Markdown files");
		expect(decisionFetches).toEqual([]);
	});
});
