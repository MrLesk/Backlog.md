import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import { toTaskDetail } from "../core/task-detail.ts";
import type { Task } from "../types/index.ts";
import TaskDetails from "../web/components/TaskDetails";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext";
import { findCombobox, selectComboboxOption, setNativeInputValue } from "./react-dom-input.ts";

let activeRoot: Root | null = null;
let activeDom: JSDOM | null = null;
let currentPath = "";

const dependency: Task = {
	id: "BACK-2",
	title: "Dependency task",
	status: "To Do",
	assignee: [],
	createdDate: "2026-08-07",
	labels: [],
	dependencies: [],
};

const task: Task = {
	id: "BACK-1",
	title: "Task being edited",
	status: "To Do",
	assignee: [],
	createdDate: "2026-08-07",
	labels: [],
	dependencies: ["BACK-2"],
	references: [],
	comments: [{ index: 1, body: "Blocked by BACK-2 until it lands.", createdDate: "2026-08-07" }],
};

// A subtask of the task being edited, for the task page's parent link and Subtasks tree.
const subtask: Task = {
	id: "BACK-1.1",
	title: "Subtask being edited",
	status: "To Do",
	assignee: [],
	createdDate: "2026-08-07",
	labels: [],
	dependencies: [],
	parentTaskId: "BACK-1",
};

const setupDom = () => {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
	globalThis.document = activeDom.window.document as Document;
	globalThis.navigator = activeDom.window.navigator as Navigator;
	globalThis.localStorage = activeDom.window.localStorage;
	globalThis.Element = activeDom.window.Element;
	globalThis.HTMLElement = activeDom.window.HTMLElement;
	globalThis.HTMLInputElement = activeDom.window.HTMLInputElement;
	globalThis.HTMLTextAreaElement = activeDom.window.HTMLTextAreaElement;
	globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => window.setTimeout(callback, 0);
	globalThis.cancelAnimationFrame = (handle: number) => window.clearTimeout(handle);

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
	htmlElementPrototype.attachEvent = () => {};
	htmlElementPrototype.detachEvent = () => {};
};

function LocationProbe() {
	const location = useLocation();
	currentPath = location.pathname + location.search;
	return null;
}

// The task view inside the app's router, with a link outside it that stands for the sidebar.
const renderTask = async (
	shownTask: Task | undefined,
	options: {
		availableStatuses?: string[];
		availableTasks?: Task[];
		definitionOfDoneDefaults?: string[];
		revision?: string;
		onClose?: () => void;
		onSubmit?: (created: Partial<Task>) => Promise<void>;
	} = {},
): Promise<HTMLElement> => {
	setupDom();
	currentPath = "";
	const corpus = { tasks: [task, dependency], archivedTasks: [], statuses: undefined };
	const detail = shownTask && { ...toTaskDetail(shownTask, corpus), revision: options.revision };
	const container = document.getElementById("root");
	activeRoot = createRoot(container as HTMLElement);
	await act(async () => {
		activeRoot?.render(
			<MemoryRouter initialEntries={["/tasks/BACK-1"]}>
				<ThemeProvider>
					<TaskIdIndexProvider tasks={[task, dependency]}>
						<LocationProbe />
						<Link to="/milestones">Milestones</Link>
						<TaskDetails
							task={detail}
							presentation={shownTask ? "page" : "panel"}
							onTogglePresentation={() => {}}
							onClose={options.onClose ?? (() => {})}
							onSubmit={options.onSubmit}
							availableTasks={options.availableTasks ?? [task, dependency]}
							availableStatuses={options.availableStatuses}
							definitionOfDoneDefaults={options.definitionOfDoneDefaults}
						/>
					</TaskIdIndexProvider>
				</ThemeProvider>
			</MemoryRouter>,
		);
		await Promise.resolve();
	});
	return container as HTMLElement;
};

/** Existing task, opens in preview mode. */
const mountPage = () => renderTask(task);
const mountCreatePanel = (onClose: () => void) => renderTask(undefined, { onClose });

const headerButtons = (container: HTMLElement) =>
	Array.from(container.querySelectorAll<HTMLButtonElement>("article > header button"));
const cancelButton = (container: HTMLElement) => headerButtons(container).find((button) => button.textContent === "Cancel")!;

const click = async (element: Element): Promise<MouseEvent> => {
	const event = new window.MouseEvent("click", { bubbles: true, cancelable: true });
	await act(async () => {
		element.dispatchEvent(event);
		await Promise.resolve();
	});
	return event;
};

const typeInto = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => {
	await act(async () => {
		setNativeInputValue(element, value);
		await Promise.resolve();
	});
};

const pressKey = async (element: Element, key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> => {
	const event = new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
	await act(async () => {
		element.dispatchEvent(event);
		await Promise.resolve();
	});
	return event;
};

const pasteInto = async (element: Element, text: string): Promise<Event> => {
	const event = new window.Event("paste", { bubbles: true, cancelable: true });
	Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
	await act(async () => {
		element.dispatchEvent(event);
		await Promise.resolve();
	});
	return event;
};

const startEditing = async (container: HTMLElement) => {
	const editButton = Array.from(container.querySelectorAll("button")).find(
		(button) => button.textContent?.trim() === "Edit",
	);
	expect(editButton).toBeTruthy();
	await click(editButton as Element);
};

const declineOnConfirm = () => {
	const prompts: string[] = [];
	window.confirm = (message?: string) => {
		prompts.push(message ?? "");
		return false;
	};
	return prompts;
};

const startEditingWithUnsavedChanges = async (container: HTMLElement, editedTask: Task = task) => {
	await startEditing(container);

	const titleInput = Array.from(container.querySelectorAll("input")).find((input) => input.value === editedTask.title);
	expect(titleInput).toBeTruthy();
	await typeInto(titleInput as HTMLInputElement, `${editedTask.title} with unsaved work`);
};

const findLinkByText = (container: HTMLElement, text: string): HTMLAnchorElement => {
	const link = Array.from(container.querySelectorAll('a[href^="/tasks/BACK-2/"]')).find(
		(candidate) => candidate.textContent === text,
	);
	expect(link, `link "${text}"`).toBeTruthy();
	return link as HTMLAnchorElement;
};

/** Dependency chip: a task link. */
const findChipLink = (container: HTMLElement) => findLinkByText(container, `${dependency.id} - ${dependency.title}`);
/** Auto-linked task ID in a comment: a task link too. */
const findCommentLink = (container: HTMLElement) => findLinkByText(container, dependency.id);

afterEach(() => {
	if (activeRoot) {
		act(() => {
			activeRoot?.unmount();
		});
		activeRoot = null;
	}
	activeDom?.window.close();
	activeDom = null;
});

it("restores the displayed status when completion is declined and forces only a confirmed change", async () => {
	const container = await renderTask(task, { revision: "initial" });
	const status = findCombobox(container, "Task status");
	const originalFetch = globalThis.fetch;
	const requests: { status: string; expectedRevision: string; force?: boolean }[] = [];
	globalThis.fetch = (async (_input, options) => {
		const request = JSON.parse(String(options?.body));
		requests.push(request);
		if (request.force) return Response.json({ ...task, status: "Done", revision: "saved" });
		return Response.json({ code: "UNCHECKED_CRITERIA" }, { status: 409 });
	}) as typeof fetch;
	try {
		const prompts = declineOnConfirm();
		await selectComboboxOption(status, "Done");
		expect(prompts).toHaveLength(1);
		expect(status.textContent).toContain(task.status);
		expect(requests).toEqual([{ status: "Done", expectedRevision: "initial" }]);

		window.confirm = () => true;
		await selectComboboxOption(status, "Done");
		expect(requests.at(-1)).toEqual({ status: "Done", expectedRevision: "initial", force: true });
		expect(status.textContent).toContain("Done");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

it("asks before creating a finished task with unchecked Definition of Done defaults", async () => {
	const created: Partial<Task>[] = [];
	const container = await renderTask(undefined, {
		availableStatuses: ["To Do", "Done"],
		definitionOfDoneDefaults: ["Tests pass"],
		onSubmit: async (input) => {
			created.push(input);
		},
	});
	const title = container.querySelector<HTMLInputElement>("input[aria-label='Title']")!;
	const create = headerButtons(container).find((button) => button.textContent === "Create")!;
	await typeInto(title, "Release");
	await selectComboboxOption(findCombobox(container, "Task status"), "Done");

	const prompts = declineOnConfirm();
	await click(create);
	expect(prompts).toHaveLength(1);
	expect(created).toEqual([]);
	expect(title.value).toBe("Release");

	window.confirm = () => true;
	await click(create);
	expect(created).toMatchObject([{ title: "Release", status: "Done", force: true }]);
});

it("restores the current assignee when cancelled and confirms only the reviewed assignment", async () => {
	const container = await renderTask({ ...task, assignee: ["@alex"] }, { revision: "initial" });
	const remove = () => container.querySelector("button[aria-label='Remove @alex']");
	const originalFetch = globalThis.fetch;
	const requests: { assignee?: string[]; takeOver?: string; expectedRevision?: string }[] = [];
	globalThis.fetch = (async (_input, options) => {
		const request = JSON.parse(String(options?.body));
		requests.push(request);
		if (request.takeOver === "holder") return Response.json({ ...task, revision: "saved" });
		return Response.json(
			{ code: "TASK_ASSIGNED", revision: "holder", error: "Remove @alex?" },
			{ status: 409 },
		);
	}) as typeof fetch;
	try {
		const prompts = declineOnConfirm();
		await click(remove() as Element);
		expect(prompts).toEqual(["Remove @alex?"]);
		expect(requests).toEqual([{ assignee: [], expectedRevision: "initial" }]);
		expect(remove()).toBeTruthy();

		window.confirm = () => true;
		await click(remove() as Element);
		expect(requests).toHaveLength(3);
		expect(requests.at(-1)).toEqual({ assignee: [], expectedRevision: "initial", takeOver: "holder" });
		expect(remove()).toBeNull();
	} finally {
		globalThis.fetch = originalFetch;
	}
});

describe("Task details navigation with unsaved edits", () => {
	it("keeps the editor open when a dependency chip is clicked and the discard prompt is declined", async () => {
		const container = await mountPage();
		await startEditingWithUnsavedChanges(container);

		let prompts = 0;
		window.confirm = () => {
			prompts += 1;
			return false;
		};

		const event = await click(findChipLink(container));

		expect(prompts).toBe(1);
		expect(event.defaultPrevented).toBe(true);
		expect(currentPath).toBe("/tasks/BACK-1");
	});

	it("navigates from a dependency chip once the discard prompt is accepted", async () => {
		const container = await mountPage();
		await startEditingWithUnsavedChanges(container);

		window.confirm = () => true;

		await click(findChipLink(container));

		expect(currentPath).toBe("/tasks/BACK-1?panelTask=BACK-2");
	});

	it("guards comment drafts in preview, on Cancel and on Escape", async () => {
		const container = await mountPage();
		const comment = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Comment"]')!;
		await typeInto(comment, "Keep this draft");
		const prompts = declineOnConfirm();
		expect((await click(findChipLink(container))).defaultPrevented).toBe(true);
		await startEditing(container);
		await pressKey(comment, "Escape");
		await click(cancelButton(container));
		expect(prompts).toHaveLength(3);
		expect(comment.value).toBe("Keep this draft");
	});

	it("keeps a rejected comment beside its error and saves a correction once with the task", async () => {
		const container = await mountPage();
		await startEditingWithUnsavedChanges(container);
		const comment = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Comment"]')!;
		const author = container.querySelector<HTMLInputElement>('input[aria-label="Comment author"]')!;
		const button = (name: string) => Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === name)!;
		const originalFetch = globalThis.fetch;
		const writes: unknown[] = [];
		globalThis.fetch = (async (_input, options) => {
			const update = JSON.parse(String(options?.body));
			writes.push(update);
			return Response.json({ ...task, title: update.title, comments: [{ index: 1, body: "Corrected", author: "Alex" }] });
		}) as typeof fetch;
		try {
			await typeInto(author, "Alex");
			await typeInto(comment, "First\n---\nSecond");
			for (const action of ["Add comment", "Save"]) {
				await click(button(action));
				expect(comment.value).toContain("---");
				expect(comment.parentElement?.querySelector('[role="alert"]')?.textContent).toContain("---");
				expect(writes).toHaveLength(0);
			}
			await typeInto(comment, "Corrected");
			await click(button("Save"));
			expect(writes).toEqual([expect.objectContaining({
				title: task.title + " with unsaved work", commentsAppend: ["Corrected"], author: "Alex",
			})]);
			expect(comment.value).toBe("");
			expect(container.querySelector("article")?.textContent).toContain("Corrected");
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it("protects a comment draft that is the only unsaved work", async () => {
		const container = await mountPage();
		await startEditing(container);

		const commentBox = container.querySelector('textarea[placeholder="Add a comment..."]');
		expect(commentBox).toBeTruthy();
		await typeInto(commentBox as HTMLTextAreaElement, "Draft comment nobody has submitted yet");

		const prompts = declineOnConfirm();
		const event = await click(findChipLink(container));

		expect(prompts.length).toBe(1);
		expect(event.defaultPrevented).toBe(true);
		expect(currentPath).toBe("/tasks/BACK-1");
	});

	it("focuses the title and offers only Cancel to dismiss a new task from the header", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));
		const actions = headerButtons(container).map((button) => button.getAttribute("aria-label") ?? button.textContent);
		expect(actions).toEqual(["Expand", "Cancel", "Create"]);
		const cancel = cancelButton(container);
		expect(cancel.disabled).toBe(false);
		expect(document.activeElement).toBe(container.querySelector("input[aria-label='Title']"));
		await click(cancel);
		expect(closes).toBe(1);
	});

	it("lets the user format a new task description immediately and returns focus to the editor", async () => {
		const container = await renderTask(undefined);
		const editor = container.querySelector("[role='textbox'][aria-label='Description']");
		const bold = container.querySelector("button[aria-label='Bold']");
		expect(bold).toBeTruthy();
		await click(bold!);
		expect(document.activeElement).toBe(editor);
		expect(editor?.textContent).toMatch(/^\*\*.+\*\*$/);
	});

	it("keeps the panel open until creation finishes and closes once", async () => {
		const pending = Promise.withResolvers<void>();
		let closes = 0;
		const container = await renderTask(undefined, { onClose: () => (closes += 1), onSubmit: () => pending.promise });
		const title = container.querySelector<HTMLInputElement>("input[aria-label='Title']")!;
		const buttons = headerButtons(container);
		const create = buttons.find((button) => button.textContent === "Create")!;
		expect(create.disabled).toBe(true);
		await typeInto(title, "Review keyboard focus");
		await click(create);
		expect(buttons.find((button) => button.textContent === "Expand")!.disabled).toBe(true);
		expect(cancelButton(container).disabled).toBe(true);
		await pressKey(title, "Escape");
		await click(container.querySelector("article")!.previousElementSibling!);
		expect(closes).toBe(0);

		await act(async () => pending.resolve());
		expect(closes).toBe(1);
	});

	it("lets an open picker handle Escape before asking to discard a status-only change", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));
		const status = findCombobox(container, "Task status");
		await selectComboboxOption(status, "In Progress");
		const prompts = declineOnConfirm();
		container.querySelector<HTMLInputElement>("input[aria-label='Title']")!.focus();
		await click(status);
		await pressKey(document.activeElement!, "Escape");
		expect(status.getAttribute("aria-expanded")).toBe("false");
		expect(prompts).toHaveLength(0);
		expect(closes).toBe(0);

		await pressKey(status, "Escape");
		expect(prompts).toHaveLength(1);
		expect(closes).toBe(0);
		window.confirm = () => true;
		await pressKey(status, "Escape");
		expect(closes).toBe(1);
	});

	it("dismisses dependency suggestions before the create panel", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));
		const search = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Add a dependency']")!;
		await typeInto(search, dependency.id);
		expect(container.textContent).toContain(dependency.title);
		await pressKey(search, "Escape");
		expect(container.textContent).not.toContain(dependency.title);
		expect(closes).toBe(0);
		await pressKey(search, "Escape");
		expect(closes).toBe(1);
	});

	it("asks before discarding an unfinished checklist entry, until the user clears it", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));
		const entry = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='New Acceptance Criteria item']")!;
		const cancel = cancelButton(container);
		const prompts = declineOnConfirm();
		await typeInto(entry, "Keyboard focus returns");
		await click(cancel);
		expect(prompts).toHaveLength(1);
		expect(closes).toBe(0);
		expect(entry.value).toBe("Keyboard focus returns");

		await typeInto(entry, "");
		await click(cancel);
		expect(closes).toBe(1);
	});

	it("adds a typed acceptance criterion on Enter and keeps the entry ready for the next one", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));
		const entry = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='New Acceptance Criteria item']")!;
		const criteria = () =>
			Array.from(container.querySelectorAll<HTMLTextAreaElement>("textarea[aria-label^='Acceptance Criteria item']"));
		const prompts = declineOnConfirm();
		await typeInto(entry, "Keyboard focus returns");

		// This Enter confirms a character of an input method, such as a Japanese keyboard, and belongs to it.
		await pressKey(entry, "Enter", { isComposing: true });
		expect(criteria()).toHaveLength(0);
		expect(entry.value).toBe("Keyboard focus returns");

		await pressKey(entry, "Enter");
		expect(criteria().map((criterion) => criterion.value)).toEqual(["Keyboard focus returns"]);
		expect(entry.value).toBe("");
		expect(document.activeElement).toBe(entry);

		await pressKey(entry, "Enter");
		expect(criteria()).toHaveLength(1);
		expect(container.querySelector("[role='alert']")).toBeNull();
		expect(prompts).toHaveLength(0);
		expect(closes).toBe(0);
	});

	it.each(["Acceptance Criteria", "Definition of Done"])("rejects line breaks typed or pasted in %s", async (label) => {
		const container = await mountCreatePanel(() => {});
		const entry = container.querySelector<HTMLTextAreaElement>(`textarea[aria-label='New ${label} item']`)!;
		const alert = () => container.querySelector("[role='alert']");
		await typeInto(entry, "Keyboard focus returns");
		await pressKey(entry, "Enter");
		const criterion = container.querySelector<HTMLTextAreaElement>(`textarea[aria-label='${label} item 1']`)!;

		const enter = await pressKey(criterion, "Enter");
		expect(enter.defaultPrevented).toBe(true);
		expect(alert()?.textContent).toContain("single line");
		expect(criterion.value).toBe("Keyboard focus returns");

		await typeInto(entry, "Second criterion");
		expect(alert()).toBeNull();
		const paste = await pasteInto(entry, "First line\nSecond line");
		expect(paste.defaultPrevented).toBe(true);
		expect(alert()?.textContent).toContain("single line");
		expect(entry.value).toBe("Second criterion");
	});

	it("protects create-mode metadata entered before any title", async () => {
		let closes = 0;
		const container = await mountCreatePanel(() => (closes += 1));

		const dependencyInput = container.querySelector("textarea[aria-label='Add a dependency']");
		expect(dependencyInput).toBeTruthy();
		await typeInto(dependencyInput as HTMLTextAreaElement, dependency.id);
		await pressKey(dependencyInput as Element, "Enter");

		const prompts = declineOnConfirm();
		const event = await click(findChipLink(container));

		expect(prompts.length).toBe(1);
		expect(event.defaultPrevented).toBe(true);
		expect(currentPath).toBe("/tasks/BACK-1");

		const cancel = cancelButton(container);
		await click(cancel);
		await pressKey(cancel, "Escape");
		await click(container.querySelector("article")!.previousElementSibling!);
		expect(prompts).toHaveLength(4);
		expect(closes).toBe(0);
		window.confirm = () => true;
		await click(cancel);
		expect(closes).toBe(1);
	});

	it("blocks an auto-linked task ID in a comment when the discard prompt is declined", async () => {
		const container = await mountPage();
		await startEditingWithUnsavedChanges(container);

		window.confirm = () => false;

		const event = await click(findCommentLink(container));

		expect(event.defaultPrevented).toBe(true);
	});

	it("asks before a subtask in the Subtasks tree leaves unsaved edits, and stays when declined", async () => {
		const container = await renderTask(task, { availableTasks: [task, dependency, subtask] });
		await startEditingWithUnsavedChanges(container);
		const subtaskTitle = container.querySelector("a[aria-label^='Open BACK-1.1:']");
		expect(subtaskTitle).toBeTruthy();

		const prompts = declineOnConfirm();
		await click(subtaskTitle as Element);
		expect(prompts).toEqual(["Discard unsaved changes and leave this task?"]);
		expect(currentPath).toBe("/tasks/BACK-1");

		// A click elsewhere on the subtask's row asks the same question.
		await click(subtaskTitle?.closest("li")?.querySelector(".font-mono") as Element);
		expect(prompts).toHaveLength(2);
		expect(currentPath).toBe("/tasks/BACK-1");

		window.confirm = () => true;
		await click(subtaskTitle as Element);
		expect(currentPath).toBe("/tasks/BACK-1?panelTask=BACK-1.1");
	});

	it("asks before the Parent row leaves unsaved edits", async () => {
		const container = await renderTask(subtask, { availableTasks: [task, dependency, subtask] });
		await startEditingWithUnsavedChanges(container, subtask);

		const prompts = declineOnConfirm();
		await click(container.querySelector("a[aria-label^='Parent task BACK-1:']") as Element);

		expect(prompts.length).toBe(1);
		expect(currentPath).toBe("/tasks/BACK-1");
	});

	it("asks before a link outside the task, such as the sidebar's, leaves unsaved edits", async () => {
		const container = await mountPage();
		await startEditingWithUnsavedChanges(container);
		const sidebarLink = Array.from(container.querySelectorAll("a")).find((link) => link.textContent === "Milestones");

		const prompts = declineOnConfirm();
		const event = await click(sidebarLink as Element);

		expect(prompts).toEqual(["Discard unsaved changes and leave this task?"]);
		expect(event.defaultPrevented).toBe(true);
		expect(currentPath).toBe("/tasks/BACK-1");
	});

	it("asks before the close button leaves unsaved edits, and closes once accepted", async () => {
		let closes = 0;
		const container = await renderTask(task, { onClose: () => (closes += 1) });
		await startEditingWithUnsavedChanges(container);
		const closeButton = container.querySelector("button[aria-label='Close task']") as Element;

		const prompts = declineOnConfirm();
		await click(closeButton);
		expect(prompts).toHaveLength(1);
		expect(closes).toBe(0);

		window.confirm = () => true;
		await click(closeButton);
		expect(closes).toBe(1);
	});

	it("lets links through while there is nothing unsaved to lose", async () => {
		const container = await mountPage();

		let prompts = 0;
		window.confirm = () => {
			prompts += 1;
			return false;
		};

		await click(findChipLink(container));

		expect(prompts).toBe(0);
		expect(currentPath).toBe("/tasks/BACK-1?panelTask=BACK-2");
	});
});
