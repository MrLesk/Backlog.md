import { describe, expect, it } from "bun:test";
import { codeLines } from "../web/lib/code-tokens.ts";

/** The colored tokens of each line of the file at `path`, as [kind, text] pairs, leaving plain text out. */
function coloredLines(path: string, lines: string[]): Array<Array<[string, string]>> {
	return codeLines(path, lines).map((tokens) =>
		tokens.flatMap((token): Array<[string, string]> => (token.kind ? [[token.kind, token.text]] : [])),
	);
}

/** The colored tokens of one line. */
const colored = (path: string, line: string) => coloredLines(path, [line])[0] ?? [];

describe("file viewer syntax coloring", () => {
	it("colors keywords, strings, numbers and comments, and keeps the text of the line", () => {
		const line = 'const label = "say \\"hi\\""; // 42 is not a number here';
		expect(colored("src/app.ts", line)).toEqual([
			["keyword", "const"],
			["string", '"say \\"hi\\""'],
			["comment", "// 42 is not a number here"],
		]);
		expect(colored("src/app.ts", "let total = `count` + 4.5 /* rate */;")).toEqual([
			["keyword", "let"],
			["string", "`count`"],
			["number", "4.5"],
			["comment", "/* rate */"],
		]);
		expect(
			codeLines("src/app.ts", [line])[0]
				?.map((token) => token.text)
				.join(""),
		).toBe(line);
	});

	it("colors a block comment over all the lines it spans, and the code after its end", () => {
		expect(
			coloredLines("src/app.ts", ["/**", " * Explains what this is for.", " */ export const answer = 42;", "let x;"]),
		).toEqual([
			[["comment", "/**"]],
			[["comment", " * Explains what this is for."]],
			[
				["comment", " */"],
				["keyword", "export"],
				["keyword", "const"],
				["number", "42"],
			],
			[["keyword", "let"]],
		]);
	});

	it("colors YAML field names, keeping quoted comments and indented sequence fields intact", () => {
		expect(colored(".github/workflows/ci.yml", 'name: "build # nightly" # runs at night')).toEqual([
			["keyword", "name"],
			["string", '"build # nightly"'],
			["comment", "# runs at night"],
		]);
		expect(colored("build.yaml", "    - runs-on: ubuntu-latest")).toEqual([["keyword", "runs-on"]]);
	});

	it("preserves a long line of compact JSON within the viewer's file size limit", () => {
		const json = JSON.stringify(Array.from({ length: 70_000 }, (_, id) => id));
		const [tokens] = codeLines("ids.json", [json]);
		expect(tokens?.map((token) => token.text).join("")).toBe(json);
	});

	it("leaves Markdown, plain text and files without an extension uncolored", () => {
		expect(colored("README.md", "Don't color this 'prose'.")).toEqual([]);
		expect(colored("notes.txt", "true")).toEqual([]);
		expect(colored("Makefile", "build: 'all'")).toEqual([]);
	});
});
