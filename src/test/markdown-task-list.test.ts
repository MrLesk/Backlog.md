import { describe, expect, it } from "bun:test";
import { findMarkdownCheckboxes, toggleMarkdownCheckbox } from "../markdown/task-list.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";

describe("markdown task-list checkbox toggling", () => {
	it("toggles nested, ordered, blockquote, and uppercase checkboxes without changing surrounding bytes", () => {
		const source = [
			"Intro <!-- hidden comment --> line",
			"",
			"- [ ] Parent",
			"  - [X] Child done",
			"1. [ ] Ordered dot",
			"2) [x] Ordered paren",
			"> - [ ] Quoted item",
			"",
			"```md",
			"- [ ] Inside fence",
			"```",
			"",
			"    - [ ] Indented code",
			"",
			"<!--",
			"- [ ] Inside HTML comment",
			"-->",
			"",
			"- [x] Final item",
		].join("\r\n");

		const boxes = findMarkdownCheckboxes(source);
		expect(boxes.map((item) => item.checked)).toEqual([false, true, false, true, false, true]);

		const toggledChild = toggleMarkdownCheckbox(source, 1, false);
		expect(toggledChild.changed).toBe(true);
		expect(toggledChild.source).toContain("  - [ ] Child done\r\n");
		expect(toggledChild.source).toContain("- [ ] Inside fence\r\n");
		expect(toggledChild.source).toContain("- [ ] Inside HTML comment\r\n");
		expect(toggledChild.source.includes("\r\n")).toBe(true);

		const noop = toggleMarkdownCheckbox(toggledChild.source, 1, false);
		expect(noop.changed).toBe(false);
		expect(noop.source).toBe(toggledChild.source);

		const toggledFinal = toggleMarkdownCheckbox(source, 5, false);
		expect(toggledFinal.changed).toBe(true);
		expect(toggledFinal.source.endsWith("- [ ] Final item")).toBe(true);
		expect(toggledFinal.source).toContain("- [ ] Inside HTML comment\r\n");
	});

	it("matches multiline task items and ignores non-GFM forms", () => {
		const source = [
			"-",
			"  [ ] First multiline",
			"- [ ] Second",
			"1.",
			"   [X] Ordered multiline",
			"> -",
			">   [ ] Quoted multiline",
			"- [x]",
			"- [x] ",
			"- [ ]item",
			"- \\[ ] escaped",
		].join("\n");

		expect(findMarkdownCheckboxes(source).map((item) => item.checked)).toEqual([false, false, true, false]);
		const toggled = toggleMarkdownCheckbox(source, 0, true);
		expect(toggled.source).toContain("  [x] First multiline\n- [ ] Second");
	});

	it("rejects out-of-range and negative indices", () => {
		expect(() => toggleMarkdownCheckbox("- [ ] Only one", -1, true)).toThrow(RecordRefusedError);
		expect(() => toggleMarkdownCheckbox("- [ ] Only one", 1, true)).toThrow(RecordRefusedError);
	});
});
