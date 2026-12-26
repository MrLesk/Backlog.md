import { describe, expect, it } from "bun:test";
import { mergeWorkspaceBoardColumns } from "../core/workspace-board.ts";

/** The merged titles of workflows written as "a,b,c", joined with " | ". */
const titlesOf = (...workflows: string[]) =>
	mergeWorkspaceBoardColumns(workflows.map((workflow) => workflow.split(","))).titles.join(" | ");

describe("workspace board columns", () => {
	it("shares the first and the last column and keeps the order of earlier projects in between", () => {
		expect(titlesOf("a,b,c,d,e", "a,b,c")).toBe("a | b | c | d | c/e");
		expect(titlesOf("a,b,c,d,e", "a,c,f,g,h")).toBe("a | b | c | d | f | g | e/h");
		expect(titlesOf("To Do,Doing,Done", "Inbox,Doing,Completed")).toBe("To Do/Inbox | Doing | Done/Completed");
	});

	it("puts a new middle status before the next status of its project that already has a column", () => {
		expect(titlesOf("a,b,c,e", "a,x,c,y,e")).toBe("a | b | x | c | y | e");
	});

	it("matches names without regard to case and shows the spelling of the first project", () => {
		expect(titlesOf("To Do,In Progress,Done", "to do,in progress,DONE")).toBe("To Do | In Progress | Done");
	});

	it("puts a joined name that is also a middle column on the side of the middle columns", () => {
		expect(titlesOf("To Do,Doing,Done", "Backlog,To Do,Done")).toBe("Backlog/To Do | Doing | To Do | Done");
	});

	it("finds the column of a task from the position of its status in its own project", () => {
		const first = ["a", "b", "c", "d", "e"];
		const second = ["b", "a", "c"];
		const { titles, columnOf, statusIn } = mergeWorkspaceBoardColumns([first, second]);
		expect(titles).toEqual(["a/b", "b", "c", "d", "a", "c/e"]);
		expect(first.map((status) => columnOf(status, first))).toEqual([0, 1, 2, 3, 5]);
		expect(second.map((status) => columnOf(status.toUpperCase(), second))).toEqual([0, 4, 5]);
		// Only the first project configures "d".
		expect(columnOf("d", second)).toBeNull();
		// The other way around, a column gives the status that the project itself has there.
		expect(titles.map((_, column) => statusIn(column, first))).toEqual(["a", "b", "c", "d", null, "e"]);
		expect(titles.map((_, column) => statusIn(column, second))).toEqual(["b", null, null, null, "a", "c"]);
	});

	it("counts the only status of a project as its last one", () => {
		const { titles, columnOf } = mergeWorkspaceBoardColumns([["To Do", "Done"], ["Done"]]);
		expect(titles).toEqual(["To Do", "Done"]);
		expect(columnOf("Done", ["Done"])).toBe(1);
		expect(titlesOf("Done")).toBe("Done");
	});
});
