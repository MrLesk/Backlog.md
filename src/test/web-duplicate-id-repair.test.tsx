import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DuplicateRepairPlan } from "../core/duplicate-task-repair.ts";
import type { Task } from "../types/index.ts";
import { DuplicateIdWarning } from "../web/components/DuplicateIdWarning.tsx";

let activeRoot: Root | null = null;
const originalFetch = globalThis.fetch;

function makeTask(id: string, title: string, filePath: string): Task {
	return {
		id,
		title,
		status: "To Do",
		assignee: [],
		createdDate: "2026-01-01",
		labels: [],
		dependencies: [],
		filePath,
	};
}

function makePlan(overrides: Partial<DuplicateRepairPlan> = {}): DuplicateRepairPlan {
	return {
		groups: [
			{
				id: "TASK-1",
				tasks: [
					makeTask("TASK-1", "Alpha", "backlog/tasks/task-1 - Alpha.md"),
					makeTask("TASK-01", "Beta", "backlog/tasks/task-01 - Beta.md"),
				],
			},
		],
		crossBranchFindings: [],
		changes: [
			{
				sourcePath: "backlog/tasks/task-01 - Beta.md",
				targetPath: "backlog/tasks/task-2 - Beta.md",
				oldId: "TASK-01",
				newId: "TASK-2",
				title: "Beta",
				location: "active",
				sourceHash: "abc",
			},
		],
		references: [
			{
				path: "backlog/docs/guide.md",
				line: 12,
				text: "See TASK-1 before continuing.",
				ids: ["TASK-1"],
			},
		],
		referenceScanComplete: true,
		blockedReasons: [],
		repairable: true,
		fingerprint: "preview-fingerprint",
		...overrides,
	};
}

function renderWarning(plan = makePlan(), onRepaired = async () => {}): HTMLElement {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	const container = document.getElementById("root") as HTMLElement;
	activeRoot = createRoot(container);
	act(() => {
		activeRoot?.render(<DuplicateIdWarning plan={plan} onRepaired={onRepaired} />);
	});
	return container;
}

async function click(button: Element): Promise<void> {
	await act(async () => {
		button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		await Promise.resolve();
	});
}

async function pressKey(key: string, options: KeyboardEventInit = {}): Promise<void> {
	await act(async () => {
		document.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, ...options }));
		await Promise.resolve();
	});
}

function buttonWithText(container: HTMLElement, text: string): HTMLButtonElement {
	const button = Array.from(container.querySelectorAll("button")).find((candidate) => candidate.textContent?.includes(text));
	expect(button).toBeTruthy();
	return button as HTMLButtonElement;
}

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	globalThis.fetch = originalFetch;
});

describe("DuplicateIdWarning", () => {
	it("uses a compact human repair action and removes copy/prompt language", async () => {
		const container = renderWarning();
		expect(container.textContent).toContain("Duplicate task IDs");
		expect(container.textContent).toContain("Review repair");
		expect(container.textContent?.toLowerCase()).not.toContain("copy");
		expect(container.textContent?.toLowerCase()).not.toContain("prompt");
		expect(container.textContent?.toLowerCase()).not.toContain("agent");

		await click(buttonWithText(container, "Review repair"));
		expect(container.textContent).toContain("Repair duplicate task IDs");
		expect(container.textContent).toContain("backlog/tasks/task-01 - Beta.md");
		expect(container.textContent).toContain("backlog/tasks/task-2 - Beta.md");
		expect(container.textContent).toContain("backlog/docs/guide.md:12");
		expect(container.textContent).toContain("not changed automatically");
	});

	it("requires a second explicit confirmation before applying the preview fingerprint", async () => {
		let repairedCalls = 0;
		let requestBody = "";
		globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
			requestBody = String(init?.body ?? "");
			return new Response(
				JSON.stringify({ repairedFiles: 1, changes: [], references: [], remainingGroups: [] }),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);
		}) as typeof fetch;
		const container = renderWarning(makePlan(), async () => {
			repairedCalls += 1;
		});

		await click(buttonWithText(container, "Review repair"));
		expect(container.textContent).not.toContain("Confirm repair");
		await click(buttonWithText(container, "Continue"));
		expect(container.textContent).toContain("Confirm repair");
		await click(buttonWithText(container, "Repair 1 file"));

		expect(JSON.parse(requestBody)).toEqual({ fingerprint: "preview-fingerprint" });
		expect(repairedCalls).toBe(1);
	});

	it("traps focus, advances it for confirmation, closes with Escape, and restores the trigger", async () => {
		const container = renderWarning();
		const reviewButton = buttonWithText(container, "Review repair");
		reviewButton.focus();
		await click(reviewButton);

		const dialog = container.querySelector('[role="dialog"]');
		const cancelButton = buttonWithText(container, "Cancel");
		const continueButton = buttonWithText(container, "Continue");
		const closeButton = container.querySelector('[aria-label="Close modal"]') as HTMLButtonElement;
		expect(dialog?.contains(document.activeElement)).toBe(true);
		expect(document.activeElement).toBe(cancelButton);

		closeButton.focus();
		await pressKey("Tab", { shiftKey: true });
		expect(document.activeElement).toBe(continueButton);
		await pressKey("Tab");
		expect(document.activeElement).toBe(closeButton);

		await click(continueButton);
		const repairButton = buttonWithText(container, "Repair 1 file");
		expect(document.activeElement).toBe(repairButton);
		await pressKey("Escape");
		expect(container.querySelector('[role="dialog"]')).toBeNull();
		expect(document.activeElement).toBe(reviewButton);

		await click(reviewButton);
		const reopenedCloseButton = container.querySelector('[aria-label="Close modal"]') as HTMLButtonElement;
		await click(reopenedCloseButton);
		expect(container.querySelector('[role="dialog"]')).toBeNull();
		expect(document.activeElement).toBe(reviewButton);
	});

	it("shows blocked reasons and does not offer a repair confirmation", async () => {
		const container = renderWarning(
			makePlan({
				repairable: false,
				blockedReasons: ["Target path already exists."],
			}),
		);
		await click(buttonWithText(container, "Review repair"));
		expect(container.textContent).toContain("Automatic repair is blocked");
		expect(container.textContent).toContain("Target path already exists.");
		expect(Array.from(container.querySelectorAll("button")).some((button) => button.textContent === "Continue")).toBe(false);
	});

	it("explains an incomplete reference scan without claiming zero references", async () => {
		const container = renderWarning(
			makePlan({
				references: [],
				referenceScanComplete: false,
				repairable: false,
				blockedReasons: ["Reference scan could not read backlog/docs/private.md"],
			}),
		);
		await click(buttonWithText(container, "Review repair"));
		expect(container.textContent).toContain("Reference scan incomplete");
		expect(container.textContent).toContain("could not inspect every Markdown file");
		expect(container.textContent).not.toContain("References requiring review: 0");
	});

	it("keeps warning, IDs, and actions flexible for a 390px viewport", async () => {
		const container = renderWarning();
		Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
		const warningLayout = container.querySelector("section > div");
		expect(warningLayout?.className).toContain("flex-wrap");

		await click(buttonWithText(container, "Review repair"));
		const dialog = container.querySelector('[role="dialog"]');
		expect(dialog?.className).toContain("w-full");
		const renameRow = Array.from(container.querySelectorAll("li > div")).find((element) =>
			element.textContent?.includes("TASK-01"),
		);
		expect(renameRow?.className).toContain("flex-wrap");
		expect(renameRow?.querySelector("span")?.className).toContain("break-all");
		const actionRow = buttonWithText(container, "Cancel").parentElement;
		expect(actionRow?.className).toContain("flex-wrap");
	});

	it("surfaces and repairs duplicate doc-N and decision-N IDs even when task IDs have no duplicates", async () => {
		let requestBody = "";
		let repairedCalls = 0;
		globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
			requestBody = String(init?.body ?? "");
			return new Response(
				JSON.stringify({
					repairedFiles: 2,
					changes: [],
					references: [],
					remainingGroups: [],
					remainingContentGroups: [],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);
		}) as typeof fetch;

		const contentOnlyPlan = makePlan({
			groups: [],
			contentGroups: [
				{
					kind: "document",
					id: "doc-1",
					keeperPath: "backlog/docs/doc-1 - Architecture.md",
					records: [
						{ id: "doc-1", title: "Architecture", projectPath: "backlog/docs/doc-1 - Architecture.md", archived: false },
						{ id: "doc-01", title: "Architecture copy", projectPath: "backlog/docs/doc-01 - Architecture-copy.md", archived: false },
					],
				},
				{
					kind: "decision",
					id: "decision-1",
					keeperPath: "backlog/decisions/decision-1 - Storage.md",
					records: [
						{ id: "decision-1", title: "Storage", projectPath: "backlog/decisions/decision-1 - Storage.md", archived: false },
						{ id: "decision-01", title: "Storage copy", projectPath: "backlog/decisions/decision-01 - Storage-copy.md", archived: false },
					],
				},
			],
			changes: [
				{
					kind: "document",
					sourcePath: "backlog/docs/doc-01 - Architecture-copy.md",
					targetPath: "backlog/docs/doc-2 - Architecture-copy.md",
					oldId: "doc-01",
					newId: "doc-2",
					title: "Architecture copy",
					location: "active",
					sourceHash: "doc-hash",
				},
				{
					kind: "decision",
					sourcePath: "backlog/decisions/decision-01 - Storage-copy.md",
					targetPath: "backlog/decisions/decision-2 - Storage-copy.md",
					oldId: "decision-01",
					newId: "decision-2",
					title: "Storage copy",
					location: "active",
					sourceHash: "dec-hash",
				},
			],
			fingerprint: "task-fp:content-fp",
		});

		const container = renderWarning(contentOnlyPlan, async () => {
			repairedCalls += 1;
		});
		expect(container.textContent).toContain("Duplicate record IDs:");
		expect(container.textContent).toContain("2 groups across 4 files");

		await click(buttonWithText(container, "Review repair"));
		expect(container.textContent).toContain("Repair duplicate record IDs");
		expect(container.textContent).toContain("doc-01");
		expect(container.textContent).toContain("decision-01");

		await click(buttonWithText(container, "Continue"));
		await click(buttonWithText(container, "Repair 2 files"));
		expect(JSON.parse(requestBody)).toEqual({ fingerprint: "task-fp:content-fp" });
		expect(repairedCalls).toBe(1);
	});
});
