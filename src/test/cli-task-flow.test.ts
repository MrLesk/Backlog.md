import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import type { TaskFlow } from "../core/task-flow.ts";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

describe("task flow", () => {
	let dir: string;
	beforeEach(async () => {
		dir = await createTestDirOutsideRepository("task-flow");
		await initializeFilesystemTestProject(new Core(dir), "Flow");
	});
	afterEach(async () => {
		await safeCleanup(dir);
	});

	async function record(id: number, dependencies: number[], fields = "", folder = "tasks", title = "Work") {
		const file = join(dir, "backlog", folder, `task-${id} - ${title}.md`);
		const content = `---
id: TASK-${id}
title: ${title}
status: To Do
dependencies: [${dependencies.map((n) => `TASK-${n}`).join(", ")}]
${fields}
---
`;
		await writeFile(file, content);
		return file;
	}

	async function read(...args: string[]): Promise<TaskFlow> {
		const result = await $`bun ${getTestCliPath()} task flow --json ${args}`.cwd(dir).quiet();
		return result.json().projects[0];
	}

	async function complete(id: string) {
		await $`bun ${getTestCliPath()} task edit ${id} -s Done`.cwd(dir).quiet();
	}

	it("keeps a milestone's outside prerequisites and waits for every path to finish", async () => {
		const first = await record(1, []);
		const original = await readFile(first, "utf8");
		await record(2, [], "milestone: m-1");
		await record(3, [1, 1], "milestone: m-1");
		await record(4, [1, 2, 3], "milestone: m-1");
		await record(5, [], "priority: high");

		expect((await read()).recommendedId).toBe("TASK-5");
		const filter = ["-m", "m-1"];
		const initial = await read(...filter);
		expect(initial.recommendedId).toBe("TASK-1");
		expect(initial.nodes.map((node) => [node.id, node.step])).toEqual([
			["TASK-1", 0],
			["TASK-2", 0],
			["TASK-3", 1],
			["TASK-4", 2],
		]);
		expect(initial.nodes[0]).toMatchObject({ outsideScope: true, immediateReadyIds: ["TASK-3"], downstreamCount: 2 });
		expect(await readFile(first, "utf8")).toBe(original);

		await complete("TASK-1");
		await complete("TASK-3");
		const remaining = await read(...filter);
		expect(remaining.nodes.at(-1)).toMatchObject({ step: 1, blockers: ["TASK-2"] });
		await complete("TASK-2");
		expect((await read(...filter)).recommendedId).toBe("TASK-4");
	});

	it("keeps equally useful tasks in list order and recommends a unique leader when a chain grows", async () => {
		await record(1, [], "ordinal: 20");
		await record(2, [], "ordinal: 10");
		await record(3, [1]);
		await record(4, [2]);
		const tied = await read();
		expect(tied.recommendedId).toBeNull();
		expect(tied.nodes.filter((node) => node.step === 0).map((node) => node.id)).toEqual(["TASK-2", "TASK-1"]);

		await record(5, [3]);
		expect((await read()).recommendedId).toBe("TASK-1");
		const output = await $`bun ${getTestCliPath()} task flow --plain`.cwd(dir).quiet();
		expect(output.text()).toContain("Unlocks TASK-3 · 2 downstream");
		expect(output.text()).toContain("Unlocks TASK-4");
		expect(output.text()).not.toContain("1 downstream");
	});

	it("does not borrow a title or a prerequisite from either claimant of a contested ID", async () => {
		await record(7, [], "milestone: m-1", "tasks", "Design");
		await record(7, [9], "milestone: m-2", "tasks", "Release");
		await record(9, []);
		for (const milestone of ["m-1", "m-2"]) {
			const flow = await read("-m", milestone);
			expect(flow.recommendedId).toBeNull();
			expect(flow.nodes).toMatchObject([{ id: "TASK-7", ambiguous: true, step: null, blockers: [] }]);
			expect(flow.nodes[0]).not.toHaveProperty("title");
			expect(flow.nodes[0]).not.toHaveProperty("milestone");
		}
	});

	it("never offers a step for a cycle, missing, contested or abandoned dependency", async () => {
		await record(1, [2]);
		await record(2, [1]);
		await record(3, [99]);
		await record(4, [3]);
		await record(5, [], "", "archive/tasks");
		await record(6, [5]);
		await record(7, []);
		await record(7, [], "", "tasks", "Duplicate");
		await record(8, [7]);
		const flow = await read();
		expect(flow.recommendedId).toBeNull();
		expect(flow.nodes.every((node) => node.step === null)).toBe(true);
		expect(flow.nodes.find((node) => node.id === "TASK-6")?.archived).toEqual(["TASK-5"]);
		expect(flow.nodes.find((node) => node.id === "TASK-8")?.missing).toEqual(["TASK-7"]);
	});
});
