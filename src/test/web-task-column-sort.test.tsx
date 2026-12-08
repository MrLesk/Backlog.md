import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { Task } from "../types/index.ts";
import TaskColumn from "../web/components/TaskColumn.tsx";
import type { ReorderTaskPayload } from "../web/lib/api.ts";
import { createUnfilteredNesting } from "../web/lib/task-nesting.ts";
import { setNativeInputValue } from "./react-dom-input.ts";

const createTask = (overrides: Partial<Task>): Task => ({
	id: "TASK-1",
	title: "Task",
	status: "To Do",
	assignee: [],
	labels: [],
	dependencies: [],
	createdDate: "2026-01-01",
	...overrides,
});

let activeRoot: Root | null = null;

const setupDom = () => {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
};

const renderTaskColumn = (
	tasks: Task[],
	onTaskReorder: (payload: ReorderTaskPayload) => void,
	options: {
		title?: string;
		onCleanup?: () => void;
		priorityOrder?: string[];
		targetMilestone?: string | null;
		onQuickCreateTask?: (status: string, title: string, targetMilestone?: string | null) => Promise<void>;
	} = {},
): HTMLElement => {
	setupDom();
	const container = document.getElementById("root");
	expect(container).toBeTruthy();
	activeRoot = createRoot(container as HTMLElement);
	act(() => {
		activeRoot?.render(
			<MemoryRouter initialEntries={["/board"]}>
				<TaskColumn
					title={options.title ?? "To Do"}
					statuses={["To Do", "In Progress", options.title ?? "Done"]}
					tasks={tasks}
					onOpenTask={() => {}}
					nesting={createUnfilteredNesting(tasks)}
					subtaskLevels={{ recorded: {}, setOpen: () => {} }}
					onTaskReorder={onTaskReorder}
					onCleanup={options.onCleanup}
					priorityOrder={options.priorityOrder}
					targetMilestone={options.targetMilestone}
					onQuickCreateTask={options.onQuickCreateTask}
				/>
			</MemoryRouter>,
		);
	});
	return container as HTMLElement;
};

const clickElement = async (element: Element) => {
	await act(async () => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		await Promise.resolve();
	});
};

const openActionsMenu = async (container: HTMLElement) => {
	const actionsButton = container.querySelector("button[title='Column actions']");
	expect(actionsButton).toBeTruthy();
	await clickElement(actionsButton as Element);
};

const findMenuButton = (container: HTMLElement, label: string): HTMLButtonElement => {
	const button = Array.from(container.querySelectorAll("button")).find((button) =>
		button.textContent?.includes(label),
	);
	expect(button).toBeTruthy();
	return button as HTMLButtonElement;
};

afterEach(() => {
	if (activeRoot) {
		act(() => {
			activeRoot?.unmount();
		});
		activeRoot = null;
	}
});

describe("TaskColumn priority sorting", () => {
	it("emits a full-column reorder payload sorted by priority", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-1", title: "Low", priority: "low" }),
				createTask({ id: "TASK-2", title: "High", priority: "high" }),
				createTask({ id: "TASK-3", title: "None" }),
				createTask({ id: "TASK-4", title: "Medium", priority: "medium" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Priority"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-2",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-2", "TASK-4", "TASK-1", "TASK-3"],
			},
		]);
	});

	it("does not emit a reorder payload when priority order is unchanged", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-2", title: "High", priority: "high" }),
				createTask({ id: "TASK-4", title: "Medium", priority: "medium" }),
				createTask({ id: "TASK-1", title: "Low", priority: "low" }),
				createTask({ id: "TASK-3", title: "None" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Priority"));

		expect(payloads).toEqual([]);
	});

	it("uses the configured custom priority order", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-1", title: "Very low", priority: "very low" }),
				createTask({ id: "TASK-2", title: "Medium", priority: "medium" }),
				createTask({ id: "TASK-3", title: "Very high", priority: "very high" }),
			],
			(payload) => payloads.push(payload),
			{ priorityOrder: ["Very High", "Medium", "Very Low"] },
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Priority"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-3",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-3", "TASK-2", "TASK-1"],
			},
		]);
	});
});

describe("TaskColumn creation-date sorting", () => {
	it("emits a full-column reorder payload sorted by oldest created date first", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-3", title: "Newer", createdDate: "2026-01-03" }),
				createTask({ id: "TASK-1", title: "Older", createdDate: "2026-01-01" }),
				createTask({ id: "TASK-2", title: "Middle", createdDate: "2026-01-02" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Creation Date (oldest first)"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-1",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-1", "TASK-2", "TASK-3"],
			},
		]);
	});

	it("emits a full-column reorder payload sorted by newest created date first", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-1", title: "Older", createdDate: "2026-01-01" }),
				createTask({ id: "TASK-2", title: "Middle", createdDate: "2026-01-02" }),
				createTask({ id: "TASK-3", title: "Newer", createdDate: "2026-01-03" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Creation Date (newest first)"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-3",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-3", "TASK-2", "TASK-1"],
			},
		]);
	});

	it("places missing created dates last and falls back to task ID for ties", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-9", title: "Missing", createdDate: "" }),
				createTask({ id: "TASK-2", title: "Same date later ID", createdDate: "2026-01-01" }),
				createTask({ id: "TASK-1", title: "Same date earlier ID", createdDate: "2026-01-01" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Creation Date (oldest first)"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-1",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-1", "TASK-2", "TASK-9"],
			},
		]);
	});
});

describe("TaskColumn cleanup affordance", () => {
	it("renders cleanup when supplied for a non-Done terminal column", async () => {
		let cleanupCalls = 0;
		const container = renderTaskColumn([createTask({ status: "Closed" })], () => {}, {
			title: "Closed",
			onCleanup: () => {
				cleanupCalls += 1;
			},
		});

		const cleanupButton = container.querySelector("button[aria-label='Clean up old tasks']");
		expect(cleanupButton).toBeTruthy();

		await clickElement(cleanupButton as Element);
		expect(cleanupCalls).toBe(1);
	});
});

describe("TaskColumn due-date sorting and inline quick-add", () => {
	it("sorts earliest due date first and places tasks without due dates last", async () => {
		const payloads: ReorderTaskPayload[] = [];
		const container = renderTaskColumn(
			[
				createTask({ id: "TASK-3", title: "No due date" }),
				createTask({ id: "TASK-2", title: "Later due", dueDate: "2026-09-15" }),
				createTask({ id: "TASK-1", title: "Earlier due", dueDate: "2026-08-01" }),
			],
			(payload) => payloads.push(payload),
		);

		await openActionsMenu(container);
		await clickElement(findMenuButton(container, "Sort by Due Date"));

		expect(payloads).toEqual([
			{
				taskId: "TASK-1",
				targetStatus: "To Do",
				orderedTaskIds: ["TASK-1", "TASK-2", "TASK-3"],
			},
		]);
	});

	it("creates a task directly in the column on Enter and dismisses on Escape", async () => {
		const created: Array<{ status: string; title: string; targetMilestone?: string | null }> = [];
		const container = renderTaskColumn([], () => {}, {
			title: "In Progress",
			targetMilestone: "m-1",
			onQuickCreateTask: async (status, title, targetMilestone) => {
				created.push({ status, title, targetMilestone });
			},
		});
		(globalThis as { HTMLElement?: typeof window.HTMLElement }).HTMLElement = window.HTMLElement;
		(globalThis as { HTMLTextAreaElement?: typeof window.HTMLTextAreaElement }).HTMLTextAreaElement =
			window.HTMLTextAreaElement;

		await clickElement(findMenuButton(container, "Add task"));
		const textarea = container.querySelector("textarea[aria-label='Add task to In Progress']") as HTMLTextAreaElement;
		expect(textarea).toBeTruthy();

		await act(async () => {
			setNativeInputValue(textarea, "Ship inline card composer");
		});
		await act(async () => {
			textarea.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
			await Promise.resolve();
		});

		expect(created).toEqual([{ status: "In Progress", title: "Ship inline card composer", targetMilestone: "m-1" }]);

		await act(async () => {
			textarea.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
			await Promise.resolve();
		});
		expect(container.querySelector("textarea")).toBeNull();
	});
});
