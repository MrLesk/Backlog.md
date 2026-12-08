import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { Milestone, Task } from "../types/index.ts";
import { createTaskSearchIndex } from "../utils/task-search.ts";
import MilestonesPage from "../web/components/MilestonesPage.tsx";
import { apiClient } from "../web/lib/api.ts";
import { taskLinkTarget } from "../web/lib/task-links.ts";
import { pinTimeZone } from "./pin-timezone.ts";
import { findCombobox, readComboboxChoices, selectComboboxOption, setNativeInputValue } from "./react-dom-input.ts";

const createTask = (overrides: Partial<Task>): Task => ({
	id: "task-1",
	title: "Task",
	status: "To Do",
	assignee: [],
	labels: [],
	dependencies: [],
	createdDate: "2026-01-01",
	...overrides,
});

const milestoneEntities: Milestone[] = [
	{
		id: "m-1",
		title: "Release 1",
		dueDate: "2026-09-01",
		description: "Milestone: Release 1",
		rawContent: "## Description\n\nMilestone: Release 1",
	},
	{
		id: "m-2",
		title: "Release 2",
		description: "Milestone: Release 2",
		rawContent: "## Description\n\nMilestone: Release 2",
	},
];

const baseTasks: Task[] = [
	createTask({ id: "task-101", title: "Setup authentication flow", status: "In Progress", milestone: "m-1" }),
	createTask({ id: "task-202", title: "Deploy pipeline", status: "To Do", milestone: "m-1" }),
	createTask({ id: "task-404", title: "Ship docs site", status: "To Do", milestone: "m-2" }),
	createTask({ id: "task-303", title: "Draft release notes", status: "To Do" }),
];

let activeRoot: Root | null = null;
const originalUpdateMilestone = apiClient.updateMilestone.bind(apiClient);
const originalRemoveMilestone = apiClient.removeMilestone.bind(apiClient);
const originalArchiveMilestone = apiClient.archiveMilestone.bind(apiClient);
const originalRestoreMilestone = apiClient.restoreMilestone.bind(apiClient);
const originalDeleteMilestone = apiClient.deleteMilestone.bind(apiClient);
const originalUpdateTask = apiClient.updateTask.bind(apiClient);

/** Shows where the page navigated, for the rows that open a task. */
const LocationProbe = () => {
	const location = useLocation();
	return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const setupDom = () => {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.localStorage = dom.window.localStorage as unknown as Storage;

	if (!window.matchMedia) {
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
	}

	const htmlElementPrototype = window.HTMLElement.prototype as unknown as {
		attachEvent?: () => void;
		detachEvent?: () => void;
	};
	if (typeof htmlElementPrototype.attachEvent !== "function") {
		htmlElementPrototype.attachEvent = () => {};
	}
	if (typeof htmlElementPrototype.detachEvent !== "function") {
		htmlElementPrototype.detachEvent = () => {};
	}
};

const renderPage = (
	tasks: Task[] = baseTasks,
	options: {
		onRefreshData?: () => Promise<void>;
		dateFormat?: string;
		showLocation?: boolean;
		archivedMilestones?: Milestone[];
	} = {},
): HTMLElement => {
	setupDom();
	const container = document.getElementById("root");
	expect(container).toBeTruthy();
	activeRoot = createRoot(container as HTMLElement);
	act(() => {
		activeRoot?.render(
			<MemoryRouter>
				<MilestonesPage
					tasks={tasks}
					statuses={["To Do", "In Progress", "Done"]}
					milestoneEntities={milestoneEntities}
					archivedMilestones={options.archivedMilestones ?? []}
					onRefreshData={options.onRefreshData}
					dateFormat={options.dateFormat}
				/>
				{options.showLocation && <LocationProbe />}
			</MemoryRouter>,
		);
	});
	return container as HTMLElement;
};

const getSearchInput = (container: HTMLElement): HTMLInputElement => {
	const input = container.querySelector("input[aria-label='Search tasks']");
	expect(input).toBeTruthy();
	return input as HTMLInputElement;
};

/** The row of a task: the element that drags, around the task's title link. */
const rowOf = (container: HTMLElement, title: string): HTMLElement => {
	const link = Array.from(container.querySelectorAll("a")).find((element) => element.textContent === title);
	expect(link).toBeTruthy();
	return link?.closest("li")?.firstElementChild as HTMLElement;
};

const dispatchDragEvent = (target: Element, type: string, data: Record<string, string>) => {
	const event = new window.Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(event, "dataTransfer", {
		value: {
			setData: (key: string, value: string) => {
				data[key] = value;
			},
			getData: (key: string) => data[key] ?? "",
			effectAllowed: "",
			dropEffect: "",
		},
	});
	target.dispatchEvent(event);
};

/** Drags a task's row onto a milestone's group, by the group's List link, and drops it there. */
const dragRowOnto = async (container: HTMLElement, title: string, milestoneId: string) => {
	const row = rowOf(container, title);
	const group = container.querySelector(`a[href='/tasks?milestone=${milestoneId}']`);
	expect(group).toBeTruthy();
	const data: Record<string, string> = {};
	act(() => dispatchDragEvent(row, "dragstart", data));
	act(() => dispatchDragEvent(group as Element, "dragover", data));
	await act(async () => {
		dispatchDragEvent(group as Element, "drop", data);
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
	act(() => dispatchDragEvent(row, "dragend", data));
};

const setSearchValue = (container: HTMLElement, value: string) => {
	const input = getSearchInput(container);
	act(() => {
		setNativeInputValue(input, value);
	});
};

const clickElement = (element: Element) => {
	act(() => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	});
};

const setInputValue = (input: HTMLInputElement, value: string) => {
	act(() => {
		setNativeInputValue(input, value);
	});
};

const submitForm = async (form: HTMLFormElement) => {
	await act(async () => {
		form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
		await Promise.resolve();
	});
};

const clickElementAsync = async (element: Element) => {
	await act(async () => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		await Promise.resolve();
	});
};

/** Opens the More actions menu of the first milestone and chooses an action in it. */
const chooseMilestoneAction = async (container: HTMLElement, action: "Edit" | "Archive" | "Remove") => {
	const menuButton = container.querySelector("button[aria-label='More actions']");
	expect(menuButton).toBeTruthy();
	clickElement(menuButton as HTMLButtonElement);
	const item = Array.from(container.querySelectorAll("[role='menuitem']")).find(
		(element) => element.textContent === action,
	);
	expect(item).toBeTruthy();
	await clickElementAsync(item as HTMLButtonElement);
};

afterEach(() => {
	if (activeRoot) {
		act(() => {
			activeRoot?.unmount();
		});
		activeRoot = null;
	}
	apiClient.updateMilestone = originalUpdateMilestone;
	apiClient.removeMilestone = originalRemoveMilestone;
	apiClient.archiveMilestone = originalArchiveMilestone;
	apiClient.restoreMilestone = originalRestoreMilestone;
	apiClient.deleteMilestone = originalDeleteMilestone;
	apiClient.updateTask = originalUpdateTask;
});

describe("Web milestones page search", () => {
	// The browser renders stored timestamps in the viewer's timezone, so pin one.
	pinTimeZone("Asia/Tokyo");

	it("puts a keyboard-focusable search input and the number of milestones in the page header", () => {
		const container = renderPage();
		const header = container.querySelector("header");
		const title = header?.querySelector("h1");
		expect(title?.textContent).toBe("Milestones");
		expect(title?.nextElementSibling?.textContent).toBe("2");

		const input = getSearchInput(container);
		expect(input.closest("header")).toBe(header);
		expect(input.disabled).toBe(false);

		input.focus();
		expect(document.activeElement).toBe(input);
	});

	it("renders milestone cards in ascending milestone ID order", () => {
		const container = renderPage();
		const text = container.textContent ?? "";

		expect(text.indexOf("Release 1")).toBeLessThan(text.indexOf("Release 2"));
		expect(text).toContain("Due 2026-09-01");
	});

	it("uses the configured date format for milestone due dates without a UTC hover", () => {
		const container = renderPage(baseTasks, { dateFormat: "dd/mm/yyyy hh:mm" });
		// The viewer is pinned to UTC+9. A due date names a day, so it is neither converted nor
		// given a time by the format's time part.
		expect(container.textContent).toContain("Due 01/09/2026");
		const renderedDue = Array.from(container.querySelectorAll("span")).find(
			(element) => element.textContent === "01/09/2026",
		);
		expect(renderedDue).toBeTruthy();
		expect(renderedDue?.getAttribute("title")).toBeNull();
	});

	it("lists only the groups with matches while searching", () => {
		const container = renderPage();
		const initialText = container.textContent ?? "";
		expect(initialText).toContain("Setup authentication flow");
		expect(initialText).toContain("Deploy pipeline");
		expect(initialText).toContain("Ship docs site");
		expect(initialText).toContain("Draft release notes");
		expect(initialText).toContain("Release 1");
		expect(initialText).toContain("Release 2");

		setSearchValue(container, "authentication");
		const filteredText = container.textContent ?? "";
		expect(filteredText).toContain("Release 1");
		expect(filteredText).toContain("Setup authentication flow");
		expect(filteredText).not.toContain("Deploy pipeline");
		expect(filteredText).not.toContain("Release 2");
		expect(filteredText).not.toContain("No milestone");
		expect(filteredText).not.toContain("No tasks");
	});

	it("opens the groups a search lists and lists them all again once the search is cleared", () => {
		const container = renderPage();
		// Release 2 starts open; closed, a search still shows its match.
		const release2 = Array.from(container.querySelectorAll("h3 button")).find((button) =>
			button.textContent?.startsWith("Release 2"),
		);
		clickElement(release2 as HTMLButtonElement);
		expect(container.textContent).not.toContain("Ship docs site");

		setSearchValue(container, "docs");
		const filteredText = container.textContent ?? "";
		expect(filteredText).toContain("Ship docs site");
		expect(filteredText).not.toContain("No milestone");
		expect(filteredText).not.toContain("Draft release notes");

		setSearchValue(container, "");

		const restoredText = container.textContent ?? "";
		expect(restoredText).toContain("Setup authentication flow");
		expect(restoredText).toContain("Deploy pipeline");
		expect(restoredText).toContain("Draft release notes");
	});

	it("matches exactly what the shared task search matches for the same query", () => {
		for (const query of ["authentication", "docs", "pipeline", "release", "task-404", "zzzz-no-match"]) {
			const expected = new Set(
				createTaskSearchIndex(baseTasks)
					.search({ query })
					.map((task) => task.id),
			);
			const container = renderPage();
			setSearchValue(container, query);
			const text = container.textContent ?? "";
			for (const task of baseTasks) {
				expect({ query, id: task.id, shown: text.includes(task.id) }).toEqual({
					query,
					id: task.id,
					shown: expected.has(task.id),
				});
			}
		}
	});

	it("shows one no-match line with Clear search when nothing matches", () => {
		const container = renderPage();

		setSearchValue(container, "zzzz-no-match");
		const noMatchText = container.textContent ?? "";
		expect(noMatchText).toContain('No tasks match "zzzz-no-match"');
		expect(noMatchText).not.toContain("Release 1");
		expect(noMatchText).not.toContain("No milestone");

		// Clear search empties the field and lists every task again.
		const clearSearch = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Clear search",
		);
		expect(clearSearch).toBeTruthy();
		clickElement(clearSearch as HTMLButtonElement);
		expect(getSearchInput(container).value).toBe("");
		expect(container.textContent).toContain("Draft release notes");
	});

	it("opens an edit modal from the More actions menu of each milestone", async () => {
		const container = renderPage();
		expect(container.querySelectorAll("button[aria-label='More actions']").length).toBeGreaterThanOrEqual(2);

		await chooseMilestoneAction(container, "Edit");

		expect(container.textContent).toContain("Edit milestone");
		const input = container.querySelector("#milestone-name") as HTMLInputElement | null;
		expect(input).toBeTruthy();
		expect(input?.value).toBe("Release 1");
	});

	it("opens a remove confirmation with clear and reassign choices", async () => {
		const container = renderPage();

		await chooseMilestoneAction(container, "Remove");

		const text = container.textContent ?? "";
		expect(text).toContain("Remove milestone");
		expect(text).toContain("Leave tasks without a milestone");
		expect(text).toContain("Reassign tasks");

		const reassignRadio = container.querySelector("input[value='reassign']") as HTMLInputElement | null;
		expect(reassignRadio).toBeTruthy();
		const reassignCombobox = findCombobox(container, "Reassign tasks");
		expect(reassignCombobox.disabled).toBe(true);
		clickElement(reassignRadio as HTMLInputElement);
		expect(reassignCombobox.disabled).toBe(false);
		expect(readComboboxChoices(reassignCombobox).map((option) => option.value)).toContain("m-2");
	});

	it("submits milestone edits through the API and refreshes data", async () => {
		let updateArgs: [string, string, string | null | undefined] | undefined;
		let refreshCount = 0;
		apiClient.updateMilestone = async (id: string, title: string, dueDate?: string | null) => {
			updateArgs = [id, title, dueDate];
			return { success: true, milestone: { ...milestoneEntities[0]!, title } };
		};

		const container = renderPage(baseTasks, {
			onRefreshData: async () => {
				refreshCount += 1;
			},
		});
		await chooseMilestoneAction(container, "Edit");

		const input = container.querySelector("#milestone-name") as HTMLInputElement | null;
		expect(input).toBeTruthy();
		setInputValue(input as HTMLInputElement, "Release 1.1");
		const dueDateInput = container.querySelector("#milestone-due-date") as HTMLInputElement | null;
		expect(dueDateInput?.type).toBe("date");
		expect(dueDateInput?.value).toBe("2026-09-01");
		setInputValue(dueDateInput as HTMLInputElement, "2026-09-02");
		await submitForm(input?.closest("form") as HTMLFormElement);

		expect(updateArgs?.[0]).toBe("m-1");
		expect(updateArgs?.[1]).toBe("Release 1.1");
		expect(updateArgs?.[2]).toBe("2026-09-02");
		expect(refreshCount).toBe(1);
	});

	it("submits milestone removal with reassign options through the API", async () => {
		let removeArgs: [
			string,
			{ taskHandling?: "clear" | "keep" | "reassign"; reassignTo?: string } | undefined,
		] | undefined;
		let refreshCount = 0;
		apiClient.removeMilestone = async (id, options) => {
			removeArgs = [id, options];
			return { success: true };
		};

		const container = renderPage(baseTasks, {
			onRefreshData: async () => {
				refreshCount += 1;
			},
		});
		await chooseMilestoneAction(container, "Remove");

		const reassignRadio = container.querySelector("input[value='reassign']") as HTMLInputElement | null;
		expect(reassignRadio).toBeTruthy();
		clickElement(reassignRadio as HTMLInputElement);
		const reassignCombobox = findCombobox(container, "Reassign tasks");
		await selectComboboxOption(reassignCombobox, "m-2");
		const submitButton = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Remove milestone",
		);
		expect(submitButton).toBeTruthy();
		await clickElementAsync(submitButton as HTMLButtonElement);

		expect(removeArgs?.[0]).toBe("m-1");
		expect(removeArgs?.[1]).toEqual({ taskHandling: "reassign", reassignTo: "m-2" });
		expect(refreshCount).toBe(1);
	});

	it("archives a milestone from its More actions menu once the person confirms", async () => {
		const archivedIds: string[] = [];
		let refreshCount = 0;
		apiClient.archiveMilestone = async (id: string) => {
			archivedIds.push(id);
			return { success: true };
		};
		const container = renderPage(baseTasks, {
			onRefreshData: async () => {
				refreshCount += 1;
			},
		});

		window.confirm = () => false;
		await chooseMilestoneAction(container, "Archive");
		expect(archivedIds).toEqual([]);

		window.confirm = () => true;
		await chooseMilestoneAction(container, "Archive");
		expect(archivedIds).toEqual(["m-1"]);
		expect(refreshCount).toBe(1);
	});

	it("restores and deletes archived milestones from the collapsible Archived milestones group", async () => {
		const restoredIds: string[] = [];
		const deletedIds: string[] = [];
		let refreshCount = 0;
		apiClient.restoreMilestone = async (id: string) => {
			restoredIds.push(id);
			return { success: true };
		};
		apiClient.deleteMilestone = async (id: string) => {
			deletedIds.push(id);
			return { success: true };
		};

		const archivedMilestone: Milestone = {
			id: "m-0",
			title: "Legacy Release",
			description: "",
			rawContent: "",
			dueDate: "2026-06-01",
		};
		const container = renderPage(baseTasks, {
			archivedMilestones: [archivedMilestone],
			onRefreshData: async () => {
				refreshCount += 1;
			},
		});

		const archivedToggle = Array.from(container.querySelectorAll("button")).find((button) =>
			button.textContent?.includes("Archived milestones"),
		);
		expect(archivedToggle).toBeTruthy();
		clickElement(archivedToggle as HTMLButtonElement);
		expect(container.textContent).toContain("Legacy Release");

		const restoreButton = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Restore",
		);
		const deleteButton = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Delete",
		);
		expect(restoreButton).toBeTruthy();
		expect(deleteButton).toBeTruthy();

		window.confirm = () => false;
		await clickElementAsync(restoreButton as HTMLButtonElement);
		await clickElementAsync(deleteButton as HTMLButtonElement);
		expect(restoredIds).toEqual([]);
		expect(deletedIds).toEqual([]);

		window.confirm = () => true;
		await clickElementAsync(restoreButton as HTMLButtonElement);
		await clickElementAsync(deleteButton as HTMLButtonElement);
		expect(restoredIds).toEqual(["m-0"]);
		expect(deletedIds).toEqual(["m-0"]);
		expect(refreshCount).toBe(2);
	});

	it("moves a task dragged onto another milestone and sends nothing for a drop on its own milestone", async () => {
		const updates: Array<[string, unknown]> = [];
		let refreshCount = 0;
		apiClient.updateTask = async (id, changes) => {
			updates.push([id, changes]);
			return baseTasks[1] as Task;
		};
		const container = renderPage(baseTasks, {
			onRefreshData: async () => {
				refreshCount += 1;
			},
		});

		await dragRowOnto(container, "Deploy pipeline", "m-1");
		expect(updates).toEqual([]);

		await dragRowOnto(container, "Deploy pipeline", "m-2");
		expect(updates).toEqual([["task-202", { milestone: "m-2" }]]);
		expect(refreshCount).toBe(1);
	});

	it("says under the header that a task could not move until the person dismisses it or a move succeeds", async () => {
		let refusal: string | null = "Task is read-only";
		apiClient.updateTask = async () => {
			if (refusal) throw new Error(refusal);
			return baseTasks[1] as Task;
		};
		const container = renderPage();
		const alertText = () => container.querySelector("[role='alert']")?.textContent ?? null;

		await dragRowOnto(container, "Deploy pipeline", "m-2");
		expect(alertText()).toContain("Could not move task-202");
		expect(alertText()).toContain("Task is read-only");
		clickElement(container.querySelector("[role='alert'] button[aria-label='Dismiss']") as HTMLButtonElement);
		expect(alertText()).toBeNull();

		await dragRowOnto(container, "Deploy pipeline", "m-2");
		expect(alertText()).toContain("Could not move task-202");
		refusal = null;
		await dragRowOnto(container, "Deploy pipeline", "m-2");
		expect(alertText()).toBeNull();
	});

	it("puts focus in the name field of the milestone dialog and returns it to the control that opened the dialog", async () => {
		const container = renderPage();
		const pressEscape = () =>
			act(() => {
				document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
			});

		const newMilestone = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "New milestone",
		) as HTMLButtonElement;
		newMilestone.focus();
		clickElement(newMilestone);
		expect(container.querySelector("[role='dialog'] h2")?.textContent).toBe("New milestone");
		expect(document.activeElement?.id).toBe("milestone-name");
		pressEscape();
		expect(document.activeElement).toBe(newMilestone);

		await chooseMilestoneAction(container, "Edit");
		expect(document.activeElement?.id).toBe("milestone-name");
		pressEscape();
		expect(document.activeElement?.getAttribute("aria-label")).toBe("More actions");
	});

	it("does not drag the row of a task that cannot change here, and names the branch of a task from another branch", () => {
		const container = renderPage([
			...baseTasks,
			createTask({ id: "task-505", title: "Login on another branch", milestone: "m-1", branch: "feature/login" }),
			createTask({ id: "task-606", title: "Archived setup", status: "Done", milestone: "m-1", source: "archived" }),
		]);

		expect(rowOf(container, "Deploy pipeline").getAttribute("draggable")).toBe("true");
		expect(rowOf(container, "Login on another branch").getAttribute("draggable")).toBe("false");
		expect(rowOf(container, "Archived setup").getAttribute("draggable")).toBe("false");
		expect(
			rowOf(container, "Login on another branch").querySelector("[title='Read-only task from the feature/login branch']"),
		).toBeTruthy();
	});

	it("draws a task row like a Tasks list row and opens the task the same way", () => {
		const task: Task = {
			...(baseTasks[0] as Task),
			priority: "high",
			questions: [{ index: 1, body: "Which identity provider?", createdDate: "2026-01-02" }],
		};
		const container = renderPage([task, ...baseTasks.slice(1)], { showLocation: true });
		const location = () => container.querySelector("[data-testid='location']")?.textContent;
		const link = container.querySelector(`a[aria-label='Open ${task.id}: ${task.title}']`);
		expect(link).toBeTruthy();
		const row = rowOf(container, task.title);

		// The marks of a Tasks list row, each named for screen readers.
		expect(row.querySelector("[aria-label='High priority']")).toBeTruthy();
		expect(row.querySelector("[aria-label='In Progress']")).toBeTruthy();
		expect(row.querySelector("[aria-label='1 open question']")).toBeTruthy();
		// The title is a real link to the task's own address, which opens in a new tab.
		expect(link?.getAttribute("href")).toBe(taskLinkTarget(task, { pathname: "/", search: "" }).href);

		// A plain click elsewhere on the row opens the task over the page; a click with Ctrl is left to the browser.
		const idCell = Array.from(row.querySelectorAll("span")).find((span) => span.textContent === task.id);
		expect(idCell).toBeTruthy();
		act(() => {
			idCell?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, ctrlKey: true }));
		});
		expect(location()).toBe("/");
		clickElement(idCell as HTMLElement);
		expect(location()).toBe(`/?task=${task.id}`);
	});
});
