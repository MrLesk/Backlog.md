/**
 * The light syntax coloring of the file viewer, taken from Groma's source viewer (groma src/viewers/source/
 * highlight.ts). It knows four kinds of token: keywords, strings, numbers and comments. It is not a parser: it colors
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

/** The line comment of the file at `path`, or undefined when the viewer shows the file without coloring. */
export function lineCommentOf(path: string): LineComment | undefined {
	const name = path.slice(path.lastIndexOf("/") + 1);
	const dot = name.lastIndexOf(".");
	return dot > 0 ? LINE_COMMENTS[name.slice(dot + 1).toLowerCase()] : undefined;
}

/**
 * The tokens of each line of a file whose line comment is `lineComment`; together the tokens of a line spell it. A
 * block comment that a line opens and does not close colors the lines after it as a comment up to its end.
 */
export function codeLines(lines: string[], lineComment: LineComment): CodeToken[][] {
	let inBlockComment = false;
	return lines.map((line) => {
		const tokens: CodeToken[] = [];
		let rest = line;
		if (inBlockComment) {
			const end = line.indexOf("*/");
			if (end === -1) return [{ text: line, kind: "comment" }];
			tokens.push({ text: line.slice(0, end + 2), kind: "comment" });
			rest = line.slice(end + 2);
		}
		tokens.push(...codeTokens(rest, lineComment));
		const last = tokens.at(-1);
		inBlockComment = last?.kind === "comment" && last.text.startsWith("/*") && !/^\/\*.*\*\/$/.test(last.text);
		return tokens;
	});
}

/** The tokens of one line, in order. */
function codeTokens(line: string, lineComment: LineComment): CodeToken[] {
	const tokens: CodeToken[] = [];
	let offset = 0;
	for (const match of line.matchAll(TOKEN_PATTERNS[lineComment])) {
		if (match.index > offset) tokens.push({ text: line.slice(offset, match.index) });
		offset = match.index + match[0].length;
		tokens.push({ text: match[0], kind: tokenKind(match[0], lineComment) });
	}
	if (offset < line.length) tokens.push({ text: line.slice(offset) });
	return tokens;
}

function tokenKind(token: string, lineComment: LineComment): TokenKind | undefined {
	if (token.startsWith(lineComment) || (lineComment === "//" && token.startsWith("/*"))) return "comment";
	if (/^['"`]/.test(token)) return "string";
	if (/^\d/.test(token)) return "number";
	if (KEYWORDS.has(token)) return "keyword";
	return undefined;
}
