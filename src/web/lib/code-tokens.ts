/**
 * The light syntax coloring of the file viewer, taken from Groma's source viewer (groma src/viewers/source/
 * highlight.ts). It colors keywords, YAML field names, strings, numbers and comments. It is not a parser: it colors
 * each line on its own, and only a block comment (from /* to its end) is followed from one line to the next.
 */

export type TokenKind = "comment" | "keyword" | "number" | "string";

export interface CodeToken {
	text: string;
	/** Absent for text that is not colored. */
	kind?: TokenKind;
}

/** How a line comment starts in a kind of file. */
type LineComment = "//" | "#";

const KEYWORDS = new Set([
	"as",
	"async",
	"await",
	"break",
	"case",
	"catch",
	"class",
	"const",
	"continue",
	"default",
	"do",
	"else",
	"enum",
	"export",
	"extends",
	"false",
	"finally",
	"for",
	"foreach",
	"from",
	"function",
	"get",
	"if",
	"implements",
	"import",
	"in",
	"interface",
	"internal",
	"is",
	"let",
	"namespace",
	"new",
	"null",
	"of",
	"override",
	"private",
	"protected",
	"public",
	"readonly",
	"return",
	"set",
	"static",
	"switch",
	"this",
	"throw",
	"true",
	"try",
	"type",
	"typeof",
	"undefined",
	"using",
	"var",
	"virtual",
	"void",
	"while",
	"yield",
]);

/**
 * The files the viewer colors, by extension, with their line comment. Other files, such as Markdown and plain text,
 * are shown without coloring, because an apostrophe in prose would read as the start of a string.
 */
const LINE_COMMENTS: Record<string, LineComment> = {
	c: "//",
	cc: "//",
	cjs: "//",
	cpp: "//",
	cs: "//",
	css: "//",
	cts: "//",
	dart: "//",
	go: "//",
	h: "//",
	hpp: "//",
	java: "//",
	js: "//",
	json: "//",
	jsonc: "//",
	jsx: "//",
	kt: "//",
	mjs: "//",
	mts: "//",
	php: "//",
	rs: "//",
	scss: "//",
	swift: "//",
	ts: "//",
	tsx: "//",
	bash: "#",
	nix: "#",
	py: "#",
	rb: "#",
	sh: "#",
	toml: "#",
	yaml: "#",
	yml: "#",
	zsh: "#",
};

// Strings in single, double or back quotes (\x60 is the back quote), whole numbers and decimals, and words. A word is
// matched so that a keyword is only found as a whole word.
const STRINGS_NUMBERS_AND_WORDS = String.raw`'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\x60(?:\\.|[^\x60\\])*\x60|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b`;

// For files with // comments, a block comment that does not end on its line runs to the end of the line.
const TOKEN_PATTERNS: Record<LineComment, RegExp> = {
	"//": new RegExp(String.raw`\/\/.*|\/\*.*?\*\/|\/\*.*|${STRINGS_NUMBERS_AND_WORDS}`, "g"),
	"#": new RegExp(`#.*|${STRINGS_NUMBERS_AND_WORDS}`, "g"),
};

// A plain YAML key at the start of a mapping or list item, such as "runs-on" in "- runs-on: linux".
const YAML_FIELD = /^(\s*(?:-\s+)?)([\w.-]+)(?=:(?:\s|$))/;

/** Colors the file's lines, preserving their text and following block comments across lines. */
export function codeLines(path: string, lines: string[]): CodeToken[][] {
	const name = path.slice(path.lastIndexOf("/") + 1);
	const dot = name.lastIndexOf(".");
	const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
	const lineComment = LINE_COMMENTS[extension];
	if (!lineComment) return lines.map((text) => [{ text }]);

	const isYaml = extension === "yml" || extension === "yaml";
	let inBlockComment = false;
	return lines.map((line) => {
		const tokens: CodeToken[] = [];
		let rest = line;
		const field = isYaml ? YAML_FIELD.exec(line) : null;
		if (field) {
			const [, indent = "", key = ""] = field;
			if (indent) tokens.push({ text: indent });
			tokens.push({ text: key, kind: "keyword" });
			rest = line.slice(field[0].length);
		} else if (inBlockComment) {
			const end = line.indexOf("*/");
			if (end === -1) return [{ text: line, kind: "comment" }];
			tokens.push({ text: line.slice(0, end + 2), kind: "comment" });
			rest = line.slice(end + 2);
		}
		appendCodeTokens(tokens, rest, lineComment);
		const last = tokens.at(-1);
		inBlockComment = last?.kind === "comment" && last.text.startsWith("/*") && !/^\/\*.*\*\/$/.test(last.text);
		return tokens;
	});
}

/** The tokens of one line, in order. */
function appendCodeTokens(tokens: CodeToken[], line: string, lineComment: LineComment): void {
	let offset = 0;
	for (const match of line.matchAll(TOKEN_PATTERNS[lineComment])) {
		if (match.index > offset) tokens.push({ text: line.slice(offset, match.index) });
		offset = match.index + match[0].length;
		tokens.push({ text: match[0], kind: tokenKind(match[0], lineComment) });
	}
	if (offset < line.length) tokens.push({ text: line.slice(offset) });
}

function tokenKind(token: string, lineComment: LineComment): TokenKind | undefined {
	if (token.startsWith(lineComment) || (lineComment === "//" && token.startsWith("/*"))) return "comment";
	if (/^['"`]/.test(token)) return "string";
	if (/^\d/.test(token)) return "number";
	if (KEYWORDS.has(token)) return "keyword";
	return undefined;
}
