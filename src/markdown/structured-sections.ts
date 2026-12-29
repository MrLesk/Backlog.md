import { fromMarkdown } from "mdast-util-from-markdown";
import type { AcceptanceCriterion, TaskComment } from "../types/index.ts";
import { normalizeAcceptanceCriterionText } from "../utils/acceptance-criteria.ts";
import { commentInputError } from "../utils/task-comment.ts";
import { getStructuredSectionTitles } from "./section-titles.ts";

export type StructuredSectionKey = "description" | "implementationPlan" | "implementationNotes" | "finalSummary";

export const STRUCTURED_SECTION_KEYS: Record<StructuredSectionKey, StructuredSectionKey> = {
	description: "description",
	implementationPlan: "implementationPlan",
	implementationNotes: "implementationNotes",
	finalSummary: "finalSummary",
};

interface SectionConfig {
	title: string;
	markerId: string;
}

const SECTION_CONFIG: Record<StructuredSectionKey, SectionConfig> = {
	description: { title: "Description", markerId: "DESCRIPTION" },
	implementationPlan: { title: "Implementation Plan", markerId: "PLAN" },
	implementationNotes: { title: "Implementation Notes", markerId: "NOTES" },
	finalSummary: { title: "Final Summary", markerId: "FINAL_SUMMARY" },
};

export const DECISION_SECTION_KEYS = ["context", "decision", "consequences", "alternatives"] as const;
export type DecisionSectionKey = (typeof DECISION_SECTION_KEYS)[number];
const DECISION_SECTION_CONFIG: Record<DecisionSectionKey, SectionConfig> = {
	context: { title: "Context", markerId: "CONTEXT" },
	decision: { title: "Decision", markerId: "DECISION" },
	consequences: { title: "Consequences", markerId: "CONSEQUENCES" },
	alternatives: { title: "Alternatives", markerId: "ALTERNATIVES" },
};
export function decisionSectionTitle(key: DecisionSectionKey): string {
	return DECISION_SECTION_CONFIG[key].title;
}

const MARKED_SECTION_CONFIG = { ...SECTION_CONFIG, ...DECISION_SECTION_CONFIG };
type MarkedSectionKey = StructuredSectionKey | DecisionSectionKey;

const SECTION_INSERTION_ORDER: StructuredSectionKey[] = [
	"description",
	"implementationPlan",
	"implementationNotes",
	"finalSummary",
];

const ACCEPTANCE_CRITERIA_SECTION_HEADER = "## Acceptance Criteria";
const ACCEPTANCE_CRITERIA_TITLE = ACCEPTANCE_CRITERIA_SECTION_HEADER.replace(/^##\s*/, "");
const DEFINITION_OF_DONE_SECTION_HEADER = "## Definition of Done";
const DEFINITION_OF_DONE_TITLE = DEFINITION_OF_DONE_SECTION_HEADER.replace(/^##\s*/, "");
const COMMENTS_SECTION_HEADER = "## Comments";
const COMMENTS_TITLE = COMMENTS_SECTION_HEADER.replace(/^##\s*/, "");
const ACCEPTANCE_CRITERIA_BEGIN_MARKER = "<!-- AC:BEGIN -->";
const ACCEPTANCE_CRITERIA_END_MARKER = "<!-- AC:END -->";
const DEFINITION_OF_DONE_BEGIN_MARKER = "<!-- DOD:BEGIN -->";
const DEFINITION_OF_DONE_END_MARKER = "<!-- DOD:END -->";
const COMMENTS_BEGIN_MARKER = "<!-- COMMENTS:BEGIN -->";
const COMMENTS_BEGIN_PATTERN = new RegExp(escapeForRegex(COMMENTS_BEGIN_MARKER), "i");
const COMMENTS_END_MARKER = "<!-- COMMENTS:END -->";
const COMMENT_BEGIN_MARKER = "<!-- COMMENT:BEGIN -->";
const COMMENT_END_MARKER = "<!-- COMMENT:END -->";
const COMMENT_DELIMITER = "---";
const KNOWN_SECTION_TITLES = new Set<string>([
	...getStructuredSectionTitles(),
	ACCEPTANCE_CRITERIA_TITLE,
	"Acceptance Criteria (Optional)",
]);

interface ChecklistSectionDefinition {
	sectionHeader: string;
	title: string;
	markerId: string;
	beginMarker: string;
	endMarker: string;
}

const ACCEPTANCE_CRITERIA_DEFINITION: ChecklistSectionDefinition = {
	sectionHeader: ACCEPTANCE_CRITERIA_SECTION_HEADER,
	title: ACCEPTANCE_CRITERIA_TITLE,
	markerId: "AC",
	beginMarker: ACCEPTANCE_CRITERIA_BEGIN_MARKER,
	endMarker: ACCEPTANCE_CRITERIA_END_MARKER,
};

const DEFINITION_OF_DONE_DEFINITION: ChecklistSectionDefinition = {
	sectionHeader: DEFINITION_OF_DONE_SECTION_HEADER,
	title: DEFINITION_OF_DONE_TITLE,
	markerId: "DOD",
	beginMarker: DEFINITION_OF_DONE_BEGIN_MARKER,
	endMarker: DEFINITION_OF_DONE_END_MARKER,
};

function normalizeToLF(content: string): { text: string; useCRLF: boolean } {
	const useCRLF = /\r\n/.test(content);
	return { text: content.replace(/\r\n/g, "\n"), useCRLF };
}

function restoreLineEndings(text: string, useCRLF: boolean): string {
	return useCRLF ? text.replace(/\n/g, "\r\n") : text;
}

const FENCE_OPENING_REGEX = /^(`{3,}|~{3,})(.*)$/;
const SENTINEL_LINE_REGEX = /^<!-- (SECTION:[A-Z][A-Z0-9_]*|COMMENTS|COMMENT|AC|DOD):(BEGIN|END) -->[\t ]*$/;
const SECTION_SENTINEL_LINE_REGEX = /^<!-- SECTION:[A-Z][A-Z0-9_]*:(BEGIN|END) -->$/;
const ALL_KNOWN_SECTION_TITLES = new Set<string>([
	...Array.from(KNOWN_SECTION_TITLES, (title) => title.toLowerCase()),
	DEFINITION_OF_DONE_TITLE.toLowerCase(),
	COMMENTS_TITLE.toLowerCase(),
	"questions & answers",
]);
const LIST_ITEM_MARKER_REGEX = /^( *)([-+*]|\d{1,9}[.)])(?:[\t ]+|$)/;
const HTML_BLOCK_TAG_NAMES =
	"address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
const HTML_TYPE1_OPENING_REGEX = /^ {0,3}<(script|pre|style|textarea)(?=[\t />]|$)/i;
const HTML_COMMENT_OPENING_REGEX = /^ {0,3}<!--/;
const HTML_COMMENT_END_REGEX = /--!?>/;
const HTML_PROCESSING_INSTRUCTION_OPENING_REGEX = /^ {0,3}<\?/;
const HTML_DECLARATION_OPENING_REGEX = /^ {0,3}<![a-zA-Z]/;
const HTML_CDATA_OPENING_REGEX = /^ {0,3}<!\[CDATA\[/;
const HTML_BLOCK_TAG_OPENING_REGEX = new RegExp(`^ {0,3}</?(?:${HTML_BLOCK_TAG_NAMES})(?=[\t />]|$)`, "i");
const HTML_COMPLETE_TAG_LINE_REGEX = /^ {0,3}<\/?[a-zA-Z][a-zA-Z0-9-]*(?:[\t ][^<>]*)?\/?>[\t ]*$/;

interface FenceSpec {
	character: string;
	minLength: number;
}

interface HtmlBlockState {
	endRegex?: RegExp;
	endsOnBlankLine: boolean;
}

/**
 * Collapses runs of two or more blank lines to a single blank line in prose
 * and leaves every newline inside fences untouched. Fence tracking follows
 * CommonMark: ``` or ~~~ openers indented up to three spaces past the content
 * column of any enclosing list container, backtick openers whose info string
 * contains a backtick are prose, closings repeat the same character with at
 * least the opening length, and raw HTML blocks never open or close fences.
 * Marker-shaped lines inside an open fence stay fence content. Callers that
 * must keep unterminated fences from leaking across sections collapse each
 * section body independently.
 */
function collapseBlankLines(text: string): string {
	const lines: string[] = [];
	let pendingBlankLines = 0;
	let fence: FenceSpec | undefined;
	let htmlBlock: HtmlBlockState | undefined;
	const containerColumns: number[] = [];
	for (const line of text.split("\n")) {
		if (fence) {
			lines.push(line);
			if (closesFence(line, fence, containerColumns)) fence = undefined;
			continue;
		}
		if (SECTION_SENTINEL_LINE_REGEX.test(line)) {
			htmlBlock = undefined;
			containerColumns.length = 0;
		}
		if (line === "") {
			if (htmlBlock?.endsOnBlankLine) htmlBlock = undefined;
			pendingBlankLines += 1;
			continue;
		}
		if (pendingBlankLines > 0) {
			lines.push("");
			pendingBlankLines = 0;
		}
		lines.push(line);
		if (htmlBlock) {
			if (htmlBlock.endRegex?.test(line)) htmlBlock = undefined;
			continue;
		}
		updateListContainers(line, containerColumns);
		fence = matchFenceOpener(line, containerColumns);
		if (!fence) htmlBlock = matchHtmlBlockStart(line, containerColumns);
	}
	if (pendingBlankLines > 0) lines.push("");
	return lines.join("\n");
}

function leadingSpaceCount(line: string): number {
	let count = 0;
	while (line.charAt(count) === " ") count += 1;
	return count;
}

function listItemContentColumn(line: string): number | undefined {
	const match = LIST_ITEM_MARKER_REGEX.exec(line);
	if (!match) return undefined;
	const markerIndent = match[1]?.length ?? 0;
	const marker = String(match[2] ?? "");
	const trailingWhitespace = match[0].length - markerIndent - marker.length;
	return markerIndent + marker.length + trailingWhitespace;
}

function updateListContainers(line: string, containerColumns: number[]): void {
	while ((containerColumns.at(-1) ?? 0) > leadingSpaceCount(line)) containerColumns.pop();
	const column = listItemContentColumn(line);
	if (column === undefined) return;
	containerColumns.push(column);
}

function isWithinContainerIndent(indent: number, containerColumns: number[]): boolean {
	return indent <= 3 || containerColumns.some((base) => indent - base >= 0 && indent - base <= 3);
}

function matchFenceOpener(line: string, containerColumns: number[]): FenceSpec | undefined {
	const indent = leadingSpaceCount(line);
	if (!isWithinContainerIndent(indent, containerColumns)) return undefined;
	const remainder = line.slice(indent);
	const opening = FENCE_OPENING_REGEX.exec(remainder);
	const run = opening?.[1] ?? "";
	const info = opening?.[2] ?? "";
	if (!run || (run.charAt(0) === "`" && info.includes("`"))) return undefined;
	return { character: run.charAt(0), minLength: run.length };
}

function closesFence(line: string, fence: FenceSpec, containerColumns: number[]): boolean {
	const indent = leadingSpaceCount(line);
	if (!isWithinContainerIndent(indent, containerColumns)) return false;
	const remainder = line.slice(indent);
	let runLength = 0;
	while (remainder.charAt(runLength) === fence.character) runLength += 1;
	return runLength >= fence.minLength && /^[\t ]*$/.test(remainder.slice(runLength));
}

function matchHtmlBlockStart(line: string, containerColumns: number[]): HtmlBlockState | undefined {
	const base = containerColumns.at(-1) ?? 0;
	const relative = base > 0 && leadingSpaceCount(line) >= base ? line.slice(base) : line;
	const type1Match = HTML_TYPE1_OPENING_REGEX.exec(relative);
	if (type1Match) {
		const endRegex = new RegExp(`</${type1Match[1]}>`, "i");
		return endRegex.test(relative) ? undefined : { endRegex, endsOnBlankLine: false };
	}
	if (HTML_COMMENT_OPENING_REGEX.test(relative)) {
		return HTML_COMMENT_END_REGEX.test(relative)
			? undefined
			: { endRegex: HTML_COMMENT_END_REGEX, endsOnBlankLine: false };
	}
	if (HTML_PROCESSING_INSTRUCTION_OPENING_REGEX.test(relative)) {
		return relative.includes("?>") ? undefined : { endRegex: /\?>/, endsOnBlankLine: false };
	}
	if (HTML_DECLARATION_OPENING_REGEX.test(relative)) {
		return relative.includes(">") ? undefined : { endRegex: />/, endsOnBlankLine: false };
	}
	if (HTML_CDATA_OPENING_REGEX.test(relative)) {
		return relative.includes("]]>") ? undefined : { endRegex: /\]\]>/, endsOnBlankLine: false };
	}
	if (HTML_BLOCK_TAG_OPENING_REGEX.test(relative) || HTML_COMPLETE_TAG_LINE_REGEX.test(relative)) {
		return { endsOnBlankLine: true };
	}
	return undefined;
}

function escapeForRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getConfig(key: MarkedSectionKey): SectionConfig {
	return MARKED_SECTION_CONFIG[key];
}

function getBeginMarker(key: MarkedSectionKey): string {
	return `<!-- SECTION:${getConfig(key).markerId}:BEGIN -->`;
}

function getEndMarker(key: MarkedSectionKey): string {
	return `<!-- SECTION:${getConfig(key).markerId}:END -->`;
}

function buildSectionBlock(key: StructuredSectionKey, body: string): string {
	const { title } = getConfig(key);
	const begin = getBeginMarker(key);
	const end = getEndMarker(key);
	const normalized = collapseBlankLines(body.replace(/\r\n/g, "\n").replace(/\s+$/g, ""));
	const content = normalized ? `${normalized}\n` : "";
	return `## ${title}\n\n${begin}\n${content}${end}`;
}

function commentSections(content: string): RegExpExecArray[] {
	if (!COMMENTS_BEGIN_PATTERN.test(content)) return [];
	const questions = findTaskQuestionSection(content) ?? null;
	const protectedRanges: TextRange[] = [
		...getStructuredSectionRanges(content),
		...findTopLevelCodeFenceRanges(content),
	];
	if (questions) protectedRanges.push(questions);

	const header = escapeForRegex(COMMENTS_SECTION_HEADER);
	const begin = escapeForRegex(COMMENTS_BEGIN_MARKER);
	const end = escapeForRegex(COMMENTS_END_MARKER);
	const pattern = new RegExp(`(\\n|^)${header}\\s*\\n${begin}\\s*\\n([\\s\\S]*?)${end}`, "gi");
	const sections: RegExpExecArray[] = [];
	for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
		const headingStart = match.index + (match[1]?.length ?? 0);
		const owner = protectedRanges.find((range) => headingStart >= range.start && headingStart < range.end);
		// An example opening can consume the real closing marker. Resume at the end of its owner.
		if (owner) pattern.lastIndex = owner.end;
		else sections.push(match);
	}
	return sections;
}

type SentinelKind = "BEGIN" | "END";

interface SentinelToken {
	family: string;
	kind: SentinelKind;
	start: number;
	end: number;
}

interface TextRange {
	start: number;
	end: number;
}

interface ChecklistSentinelPair extends TextRange {
	begin: SentinelToken;
	endToken: SentinelToken;
}

interface ChecklistSentinelResolution {
	foreignRanges: TextRange[];
	targetPairs: ChecklistSentinelPair[];
	targetState: "none" | "balanced" | "ambiguous";
	targetIssue?: "unexpected-end" | "repeated-begin" | "unclosed-begin";
}

function hasMatchingSentinelEnd(lines: string[], beginIndex: number, family: string): boolean {
	let depth = 1;
	for (let index = beginIndex + 1; index < lines.length; index += 1) {
		const raw = lines[index] ?? "";
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const match = SENTINEL_LINE_REGEX.exec(line);
		if (!match || match[1] !== family) continue;
		depth += match[2] === "BEGIN" ? 1 : -1;
		if (depth === 0) return true;
	}
	return false;
}

/**
 * Finds fenced code blocks outside balanced marked sections. Tracking stops at
 * the matching END marker of an active marked section so an unterminated fence
 * inside one section cannot leak into later sections.
 */
function findTopLevelCodeFenceRanges(content: string): TextRange[] {
	const rawLines = content.split("\n");
	const ranges: TextRange[] = [];
	let fence: FenceSpec | undefined;
	let fenceStart: number | undefined;
	let fenceMinIndent: number | undefined;
	let htmlBlock: HtmlBlockState | undefined;
	let activeSection: { family: string; depth: number } | undefined;
	const containerColumns: number[] = [];
	let offset = 0;

	for (let index = 0; index < rawLines.length; index += 1) {
		const raw = rawLines[index] ?? "";
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const lineStart = offset;
		const lineEnd = lineStart + line.length;
		offset += raw.length + 1;

		if (activeSection) {
			const sentinel = SENTINEL_LINE_REGEX.exec(line);
			if (sentinel && sentinel[1] === activeSection.family) {
				activeSection.depth += sentinel[2] === "BEGIN" ? 1 : -1;
				if (activeSection.depth === 0) activeSection = undefined;
			}
			continue;
		}
		if (fence) {
			if (fenceMinIndent !== undefined && line.trim() !== "" && leadingSpaceCount(line) < fenceMinIndent) {
				ranges.push({ start: fenceStart ?? lineStart, end: Math.max(fenceStart ?? 0, lineStart - 1) });
				fence = undefined;
				fenceStart = undefined;
				fenceMinIndent = undefined;
			} else {
				if (closesFence(line, fence, containerColumns)) {
					ranges.push({ start: fenceStart ?? lineStart, end: lineEnd });
					fence = undefined;
					fenceStart = undefined;
					fenceMinIndent = undefined;
				}
				continue;
			}
		}
		const sentinel = SENTINEL_LINE_REGEX.exec(line);
		if (sentinel) {
			htmlBlock = undefined;
			containerColumns.length = 0;
			if (sentinel[2] === "BEGIN" && hasMatchingSentinelEnd(rawLines, index, String(sentinel[1]))) {
				activeSection = { family: String(sentinel[1]), depth: 1 };
			}
			continue;
		}
		if (line === "") {
			if (htmlBlock?.endsOnBlankLine) htmlBlock = undefined;
			continue;
		}
		if (htmlBlock) {
			if (htmlBlock.endRegex?.test(line)) htmlBlock = undefined;
			continue;
		}
		updateListContainers(line, containerColumns);
		const opened = matchFenceOpener(line, containerColumns);
		if (opened) {
			const indent = leadingSpaceCount(line);
			fence = opened;
			fenceStart = lineStart;
			fenceMinIndent = containerColumns.findLast((base) => indent >= base);
			continue;
		}
		htmlBlock = matchHtmlBlockStart(line, containerColumns);
	}
	if (fence !== undefined && fenceStart !== undefined) {
		ranges.push({ start: fenceStart, end: content.length });
	}
	return ranges;
}

function maskRanges(content: string, ranges: TextRange[]): string {
	if (ranges.length === 0) return content;
	const parts: string[] = [];
	let offset = 0;
	for (const range of mergeRanges(ranges)) {
		parts.push(content.slice(offset, range.start), content.slice(range.start, range.end).replace(/[^\r\n]/g, " "));
		offset = range.end;
	}
	return parts.join("") + content.slice(offset);
}

function tokenizeKnownSentinels(content: string): SentinelToken[] {
	// Anchored to whole lines outside top-level fences: content that merely
	// mentions a marker inline or inside a code example never acts as a sentinel.
	const fenceRanges = findTopLevelCodeFenceRanges(content);
	const markerRegex = /^<!-- (SECTION:[A-Z][A-Z0-9_]*|COMMENTS|COMMENT|AC|DOD):(BEGIN|END) -->[\t ]*$/gm;
	const tokens: SentinelToken[] = [];
	for (const match of content.matchAll(markerRegex)) {
		const start = match.index ?? 0;
		if (isIndexWithinRanges(start, fenceRanges)) continue;
		tokens.push({
			family: String(match[1]),
			kind: match[2] as SentinelKind,
			start,
			end: start + match[0].length,
		});
	}
	return tokens;
}

function mergeRanges(ranges: TextRange[]): TextRange[] {
	const merged: TextRange[] = [];
	for (const range of [...ranges].sort((left, right) => left.start - right.start || left.end - right.end)) {
		const previous = merged[merged.length - 1];
		if (previous && range.start <= previous.end) {
			previous.end = Math.max(previous.end, range.end);
		} else {
			merged.push({ ...range });
		}
	}
	return merged;
}

function pairForeignFamily(tokens: SentinelToken[]): TextRange[] {
	const pending: SentinelToken[] = [];
	const ranges: TextRange[] = [];
	for (const token of tokens) {
		if (token.kind === "BEGIN") {
			pending.push(token);
			continue;
		}
		const begin = pending.pop();
		if (begin) ranges.push({ start: begin.start, end: token.end });
	}
	return ranges;
}

function resolveKnownSentinelRanges(tokens: SentinelToken[]): TextRange[] {
	const families = new Set(tokens.map((token) => token.family));
	const ranges: TextRange[] = [];
	for (const family of families) {
		ranges.push(...pairForeignFamily(tokens.filter((token) => token.family === family)));
	}
	return mergeRanges(ranges);
}

/** Hide owned Markdown before parsing a neighboring section. Keep line and character offsets
 * so the caller can splice the original source. Even an unfinished fence ends at its section marker. */
function maskOtherManagedSections(content: string, family: string): string {
	const tokens = tokenizeKnownSentinels(content).filter((token) => token.family !== family);
	return maskRanges(content, resolveKnownSentinelRanges(tokens));
}

function resolveChecklistSentinels(
	content: string,
	definition: ChecklistSectionDefinition,
): ChecklistSentinelResolution {
	const tokens = tokenizeKnownSentinels(content);
	const foreignRanges = resolveKnownSentinelRanges(tokens.filter((token) => token.family !== definition.markerId));
	const targetTokens = tokens.filter(
		(token) => token.family === definition.markerId && !isIndexWithinRanges(token.start, foreignRanges),
	);
	if (targetTokens.length === 0) {
		return { foreignRanges, targetPairs: [], targetState: "none" };
	}

	const targetPairs: ChecklistSentinelPair[] = [];
	let begin: SentinelToken | undefined;
	for (const token of targetTokens) {
		if (token.kind === "BEGIN") {
			if (begin) {
				return { foreignRanges, targetPairs: [], targetState: "ambiguous", targetIssue: "repeated-begin" };
			}
			begin = token;
			continue;
		}
		if (!begin) {
			return { foreignRanges, targetPairs: [], targetState: "ambiguous", targetIssue: "unexpected-end" };
		}
		targetPairs.push({ start: begin.start, end: token.end, begin, endToken: token });
		begin = undefined;
	}

	return begin
		? { foreignRanges, targetPairs: [], targetState: "ambiguous", targetIssue: "unclosed-begin" }
		: { foreignRanges, targetPairs, targetState: "balanced" };
}

function assertUnambiguousChecklistSentinels(
	resolution: ChecklistSentinelResolution,
	definition: ChecklistSectionDefinition,
): void {
	if (resolution.targetState !== "ambiguous") return;

	const detail =
		resolution.targetIssue === "unexpected-end"
			? `found ${definition.endMarker} without a preceding ${definition.beginMarker}`
			: resolution.targetIssue === "repeated-begin"
				? `found a second ${definition.beginMarker} before the matching ${definition.endMarker}`
				: `found ${definition.beginMarker} without a following ${definition.endMarker}`;
	throw new Error(`Malformed ${definition.title} markers: ${detail}.`);
}

function findSectionEndIndex(content: string, title: string): number | undefined {
	const normalizedTitle = title.trim();
	if (normalizedTitle.toLowerCase() === ACCEPTANCE_CRITERIA_TITLE.toLowerCase()) {
		return findChecklistSectionRanges(content, ACCEPTANCE_CRITERIA_DEFINITION)[0]?.end;
	}
	if (normalizedTitle.toLowerCase() === DEFINITION_OF_DONE_TITLE.toLowerCase()) {
		return findChecklistSectionRanges(content, DEFINITION_OF_DONE_DEFINITION)[0]?.end;
	}
	if (normalizedTitle.toLowerCase() === COMMENTS_TITLE.toLowerCase()) {
		const sentinelMatch = commentSections(content)[0];
		return sentinelMatch ? sentinelMatch.index + sentinelMatch[0].length : undefined;
	}
	return findSentinelBlockForTitle(content, normalizedTitle)?.end;
}

function findOtherFamilySentinelRanges(content: string, family: string): TextRange[] {
	return resolveKnownSentinelRanges(tokenizeKnownSentinels(content).filter((token) => token.family !== family));
}

function findSentinelBlockForTitle(content: string, normalizedTitle: string): SentinelBlock | undefined {
	const keyEntry = Object.entries(SECTION_CONFIG).find(
		([, config]) => config.title.toLowerCase() === normalizedTitle.toLowerCase(),
	);
	if (!keyEntry) return undefined;
	const key = keyEntry[0] as StructuredSectionKey;
	const otherRanges = findOtherFamilySentinelRanges(content, `SECTION:${getConfig(key).markerId}`);
	return findSentinelBlocks(content, key).find((candidate) => !isIndexWithinRanges(candidate.start, otherRanges));
}

function findSectionStartIndex(content: string, title: string): number | undefined {
	const normalizedTitle = title.trim();
	if (normalizedTitle.toLowerCase() === ACCEPTANCE_CRITERIA_TITLE.toLowerCase()) {
		return findChecklistSectionRanges(content, ACCEPTANCE_CRITERIA_DEFINITION)[0]?.start;
	}
	if (normalizedTitle.toLowerCase() === DEFINITION_OF_DONE_TITLE.toLowerCase()) {
		return findChecklistSectionRanges(content, DEFINITION_OF_DONE_DEFINITION)[0]?.start;
	}
	if (normalizedTitle.toLowerCase() === COMMENTS_TITLE.toLowerCase()) {
		return commentSections(content)[0]?.index;
	}
	return findSentinelBlockForTitle(content, normalizedTitle)?.start;
}

interface SentinelBlock {
	start: number;
	bodyStart: number;
	bodyEnd: number;
	end: number;
}

export const TASK_QUESTIONS_SECTION = {
	heading: "## Questions & answers",
	begin: "<!-- SECTION:QUESTIONS:BEGIN -->",
	end: "<!-- SECTION:QUESTIONS:END -->",
};

/** A code example or another section's content never owns question numbers or ends a legacy section. */
export function findTaskQuestionSection(source: string): SentinelBlock | undefined {
	if (!source.includes("<!-- SECTION:QUESTIONS:")) return undefined;
	const { heading, begin, end } = TASK_QUESTIONS_SECTION;
	const nodes = fromMarkdown(maskOtherManagedSections(source, "SECTION:QUESTIONS")).children;
	let opening: { start: number; bodyStart: number } | undefined;
	let section: SentinelBlock | undefined;
	for (const [index, node] of nodes.entries()) {
		if (node.type !== "html" || node.position?.start.offset === undefined || node.position.end.offset === undefined)
			continue;
		const marker = node.value.trimEnd();
		if (marker === begin && !opening && !section) {
			const previous = nodes[index - 1];
			const previousStart = previous?.position?.start.offset;
			const hasHeading =
				previous?.type === "heading" &&
				previousStart !== undefined &&
				source.slice(previousStart, previous.position?.end.offset).trimEnd() === heading;
			opening = { start: hasHeading ? previousStart : node.position.start.offset, bodyStart: node.position.end.offset };
		} else if (marker === end && opening) {
			section = { ...opening, bodyEnd: node.position.start.offset, end: node.position.end.offset };
			opening = undefined;
		} else if (marker === begin || marker === end) {
			throw new Error("Questions & answers must have one matching pair of section markers.");
		}
	}
	if (opening) throw new Error("Questions & answers is missing its closing section marker.");
	return section;
}

/**
 * Locates `## Title` + BEGIN...END sentinel blocks for a structured section.
 * Markers count only as whole lines (trailing whitespace tolerated), so a body
 * that merely mentions a marker inline can never terminate the block early.
 * Same-family BEGIN lines inside the block are depth-counted, so a file whose
 * markers were nested by pre-fix writes still resolves to one block containing
 * its full interior instead of hiding everything after the first END line.
 */
function findSentinelBlocks(content: string, key: MarkedSectionKey): SentinelBlock[] {
	const heading = `## ${getConfig(key).title}`.toLowerCase();
	const begin = getBeginMarker(key);
	const end = getEndMarker(key);
	const fenceRanges = findTopLevelCodeFenceRanges(content);
	const lines = content.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
	const rawLengths = content.split("\n").map((line) => line.length);
	let offset = 0;
	const offsets = rawLengths.map((length) => {
		const start = offset;
		offset += length + 1;
		return start;
	});
	const blocks: SentinelBlock[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const start = offsets[index] ?? 0;
		if (isIndexWithinRanges(start, fenceRanges)) continue;
		if ((lines[index] ?? "").trimEnd().toLowerCase() !== heading) continue;
		let beginIndex = index + 1;
		while (beginIndex < lines.length && (lines[beginIndex] ?? "").trim() === "") beginIndex += 1;
		if ((lines[beginIndex] ?? "").trimEnd() !== begin) continue;
		let depth = 1;
		let endIndex = beginIndex + 1;
		while (endIndex < lines.length) {
			const candidate = (lines[endIndex] ?? "").trimEnd();
			if (candidate === begin) depth += 1;
			else if (candidate === end) {
				depth -= 1;
				if (depth === 0) break;
			}
			endIndex += 1;
		}
		if (depth !== 0) continue;
		const beginOffset = offsets[beginIndex] ?? 0;
		const endOffset = offsets[endIndex] ?? content.length;
		blocks.push({
			start,
			bodyStart: Math.min(beginOffset + (rawLengths[beginIndex] ?? 0) + 1, content.length),
			bodyEnd: endOffset,
			end: endOffset + (rawLengths[endIndex] ?? 0),
		});
		index = endIndex;
	}
	return blocks;
}

/**
 * Rejects section input that contains the target section's own sentinel marker
 * as a whole line: wrapping such a payload would nest markers and hide content
 * from every reader. Inline mentions stay legal. Task sections allow other sections' markers;
 * decision inputs reserve every SECTION marker line.
 */
export function assertSectionInputHasNoMarkerLines(value: string | undefined, key: MarkedSectionKey): void {
	if (typeof value !== "string" || value.length === 0) return;
	const begin = getBeginMarker(key);
	const end = getEndMarker(key);
	for (const line of value.trim().split(/[\n\r\u2028\u2029]/)) {
		const trimmed = line.trimEnd();
		const reserved =
			key in DECISION_SECTION_CONFIG ? SECTION_SENTINEL_LINE_REGEX.test(trimmed) : trimmed === begin || trimmed === end;
		if (!reserved) continue;
		throw new Error(
			`${getConfig(key).title} content cannot contain the reserved marker line "${trimmed}". Mention it inline to include it as literal text.`,
		);
	}
}

interface SectionRange {
	key: StructuredSectionKey;
	start: number;
	end: number;
}

interface ChecklistSectionRange {
	start: number;
	end: number;
	body: string;
	maskedRanges: TextRange[];
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
	return aStart < bEnd && bStart < aEnd;
}

function isIndexWithinRanges(index: number, ranges: Array<{ start: number; end: number }>): boolean {
	return ranges.some((range) => index >= range.start && index < range.end);
}

function getStructuredSectionRanges(content: string): SectionRange[] {
	const ranges: SectionRange[] = [];
	for (const key of SECTION_INSERTION_ORDER) {
		const otherRanges = findOtherFamilySentinelRanges(content, `SECTION:${getConfig(key).markerId}`);
		for (const block of findSentinelBlocks(content, key)) {
			if (isIndexWithinRanges(block.start, otherRanges)) continue;
			ranges.push({ key, start: block.start, end: block.end });
		}
	}
	return ranges;
}

function parseChecklistBody(body: string, marked: boolean, maskedRanges: TextRange[]): AcceptanceCriterion[] {
	const lineRegex = marked ? /^- \[([ x])\] (?:#\d+ )?(.+)$/gm : /^- \[([ x])\] (.+)$/gm;
	const items: AcceptanceCriterion[] = [];
	for (const match of body.matchAll(lineRegex)) {
		const start = match.index ?? 0;
		if (isIndexWithinRanges(start, maskedRanges)) continue;
		items.push({ checked: match[1] === "x", text: String(match[2] ?? ""), index: items.length + 1 });
	}
	return items;
}

function findChecklistHeaderStart(
	content: string,
	markerStart: number,
	definition: ChecklistSectionDefinition,
): number | undefined {
	const prefix = content.slice(0, markerStart);
	const headerRegex = new RegExp(
		`(?:^|\\n)(${escapeForRegex(definition.sectionHeader)})[\\t ]*\\n(?:[\\t ]*\\n)*[\\t ]*$`,
		"i",
	);
	const match = headerRegex.exec(prefix);
	if (!match?.[1] || match.index === undefined) return undefined;
	return match.index + match[0].indexOf(match[1]);
}

function rangesRelativeToBody(ranges: TextRange[], bodyStart: number, bodyEnd: number): TextRange[] {
	return ranges
		.filter((range) => rangesOverlap(range.start, range.end, bodyStart, bodyEnd))
		.map((range) => ({
			start: Math.max(range.start, bodyStart) - bodyStart,
			end: Math.min(range.end, bodyEnd) - bodyStart,
		}));
}

function findChecklistSectionRanges(
	content: string,
	definition: ChecklistSectionDefinition,
	resolution = resolveChecklistSentinels(content, definition),
): ChecklistSectionRange[] {
	if (resolution.targetState === "ambiguous") return [];
	const ranges: ChecklistSectionRange[] = [];

	for (const pair of resolution.targetPairs) {
		const start = findChecklistHeaderStart(content, pair.begin.start, definition);
		if (start === undefined || isIndexWithinRanges(start, resolution.foreignRanges)) continue;
		const rawBody = content.slice(pair.begin.end, pair.endToken.start);
		const leadingWhitespace = rawBody.match(/^[\t ]*\n/)?.[0].length ?? 0;
		const bodyStart = pair.begin.end + leadingWhitespace;
		const bodyEnd = pair.endToken.start;
		const body = content.slice(bodyStart, bodyEnd);
		const maskedRanges = rangesRelativeToBody(resolution.foreignRanges, bodyStart, bodyEnd);
		ranges.push({ start, end: pair.end, body, maskedRanges });
	}

	return ranges.sort((left, right) => left.start - right.start);
}

function stripSectionInstances(content: string, key: StructuredSectionKey): string {
	let stripped = content;
	const otherRanges = findOtherFamilySentinelRanges(content, `SECTION:${getConfig(key).markerId}`);
	for (const block of findSentinelBlocks(content, key).sort((left, right) => right.start - left.start)) {
		if (isIndexWithinRanges(block.start, otherRanges)) continue;
		stripped = `${stripped.slice(0, block.start)}${stripped.slice(block.end)}`;
	}
	return collapseBlankLines(stripped).trimEnd();
}

function insertAfterSection(content: string, title: string, block: string): { inserted: boolean; content: string } {
	if (!block.trim()) return { inserted: false, content };
	const insertPos = findSectionEndIndex(content, title);
	if (insertPos === undefined) return { inserted: false, content };
	const before = content.slice(0, insertPos).trimEnd();
	const after = content.slice(insertPos).replace(/^\s+/, "");
	const newContent = `${before}${before ? "\n\n" : ""}${block}${after ? `\n\n${after}` : ""}`;
	return { inserted: true, content: newContent };
}

function insertBeforeSection(content: string, title: string, block: string): { inserted: boolean; content: string } {
	if (!block.trim()) return { inserted: false, content };
	const insertPos = findSectionStartIndex(content, title);
	if (insertPos === undefined) return { inserted: false, content };
	const before = content.slice(0, insertPos).trimEnd();
	const after = content.slice(insertPos).replace(/^\s+/, "");
	const newContent = `${before}${before ? "\n\n" : ""}${block}${after ? `\n\n${after}` : ""}`;
	return { inserted: true, content: newContent };
}

function insertAtStart(content: string, block: string): string {
	const trimmedBlock = block.trim();
	if (!trimmedBlock) return content;
	const trimmedContent = content.trim();
	if (!trimmedContent) return trimmedBlock;
	return `${trimmedBlock}\n\n${trimmedContent}`;
}

function appendBlock(content: string, block: string): string {
	const trimmedBlock = block.trim();
	if (!trimmedBlock) return content;
	const trimmedContent = content.trim();
	if (!trimmedContent) return trimmedBlock;
	return `${trimmedContent}\n\n${trimmedBlock}`;
}

export function extractStructuredSection(content: string, key: StructuredSectionKey): string | undefined {
	const heading = new RegExp(`## ${escapeForRegex(getConfig(key).title)}`, "i");
	if (!heading.test(content)) return;
	return getStructuredSections(content, [key])[key];
}

export interface StructuredSectionValues {
	description?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	finalSummary?: string;
}

interface SectionValues extends StructuredSectionValues {}

export function updateStructuredSections(content: string, sections: SectionValues): string {
	const { text: src, useCRLF } = normalizeToLF(content);

	let working = src;
	for (const key of SECTION_INSERTION_ORDER) {
		working = stripSectionInstances(working, key);
	}
	working = working.trim();

	const description = sections.description?.trim() || "";
	const plan = sections.implementationPlan?.trim() || "";
	const notes = sections.implementationNotes?.trim() || "";
	const finalSummary = sections.finalSummary?.trim() || "";

	let tail = working;

	if (plan) {
		const planBlock = buildSectionBlock("implementationPlan", plan);
		let res = insertAfterSection(tail, DEFINITION_OF_DONE_TITLE, planBlock);
		if (!res.inserted) {
			res = insertAfterSection(tail, ACCEPTANCE_CRITERIA_TITLE, planBlock);
		}
		if (!res.inserted) {
			res = insertAfterSection(tail, getConfig("description").title, planBlock);
		}
		if (!res.inserted) {
			tail = insertAtStart(tail, planBlock);
		} else {
			tail = res.content;
		}
	}

	if (notes) {
		const notesBlock = buildSectionBlock("implementationNotes", notes);
		let res = insertAfterSection(tail, getConfig("implementationPlan").title, notesBlock);
		if (!res.inserted) {
			res = insertAfterSection(tail, DEFINITION_OF_DONE_TITLE, notesBlock);
		}
		if (!res.inserted) {
			res = insertAfterSection(tail, ACCEPTANCE_CRITERIA_TITLE, notesBlock);
		}
		if (!res.inserted) {
			res = insertBeforeSection(tail, COMMENTS_TITLE, notesBlock);
		}
		if (!res.inserted) {
			res = insertBeforeSection(tail, getConfig("finalSummary").title, notesBlock);
		}
		if (!res.inserted) {
			tail = appendBlock(tail, notesBlock);
		} else {
			tail = res.content;
		}
	}

	if (finalSummary) {
		const finalBlock = buildSectionBlock("finalSummary", finalSummary);
		let res = insertAfterSection(tail, COMMENTS_TITLE, finalBlock);
		if (!res.inserted) {
			res = insertAfterSection(tail, getConfig("implementationNotes").title, finalBlock);
		}
		if (!res.inserted) {
			res = insertAfterSection(tail, getConfig("implementationPlan").title, finalBlock);
		}
		if (!res.inserted) {
			res = insertAfterSection(tail, DEFINITION_OF_DONE_TITLE, finalBlock);
		}
		if (!res.inserted) {
			res = insertAfterSection(tail, ACCEPTANCE_CRITERIA_TITLE, finalBlock);
		}
		if (!res.inserted) {
			tail = appendBlock(tail, finalBlock);
		} else {
			tail = res.content;
		}
	}

	let output = tail;
	if (description) {
		const descriptionBlock = buildSectionBlock("description", description);
		output = insertAtStart(tail, descriptionBlock);
	}

	const finalOutput = collapseBlankLines(output).trim();
	return restoreLineEndings(finalOutput, useCRLF);
}

export function getStructuredSections(
	content: string,
	keys: readonly StructuredSectionKey[] = SECTION_INSERTION_ORDER,
): StructuredSectionValues {
	const source = content.replace(/\r\n/g, "\n");
	const values: StructuredSectionValues = {};
	for (const key of keys) {
		const others = findOtherFamilySentinelRanges(source, `SECTION:${getConfig(key).markerId}`);
		const block = findSentinelBlocks(source, key).find((candidate) => !isIndexWithinRanges(candidate.start, others));
		const body = block ? source.slice(block.bodyStart, block.bodyEnd) : undefined;
		values[key] = body?.trim() || undefined;
	}
	return values;
}

function parseChecklist(content: string, definition: ChecklistSectionDefinition): AcceptanceCriterion[] {
	const src = content.replace(/\r\n/g, "\n");
	const resolution = resolveChecklistSentinels(src, definition);
	if (resolution.targetState === "ambiguous") return [];
	const range = findChecklistSectionRanges(src, definition, resolution)[0];
	if (!range) return [];

	const criteria: AcceptanceCriterion[] = [];
	for (const match of range.body.matchAll(/^- \[([ x])\] #(\d+) (.+)$/gm)) {
		const start = match.index ?? 0;
		if (isIndexWithinRanges(start, range.maskedRanges)) continue;
		criteria.push({
			checked: match[1] === "x",
			text: String(match[3] ?? ""),
			index: Number.parseInt(String(match[2]), 10),
		});
	}
	return criteria;
}

function composeChecklistBody(
	criteria: AcceptanceCriterion[],
	existingBody?: string,
	maskedRanges: TextRange[] = [],
): string {
	const sorted = [...criteria].sort((a, b) => a.index - b.index);
	const queue = [...sorted];
	const lines: string[] = [];
	let nextNumber = 1;
	const sourceLines = existingBody ? existingBody.replace(/\r\n/g, "\n").split("\n") : [];
	let sourceOffset = 0;

	if (sourceLines.length > 0) {
		for (const line of sourceLines) {
			const lineStart = sourceOffset;
			sourceOffset += line.length + 1;
			const checkboxMatch = isIndexWithinRanges(lineStart, maskedRanges)
				? null
				: line.trimEnd().match(/^- \[([ x])\] (?:#\d+ )?(.*)$/);
			if (checkboxMatch) {
				const criterion = queue.shift();
				if (!criterion) {
					// Skip stale checklist entries when there are fewer criteria now
					continue;
				}
				const newLine = `- [${criterion.checked ? "x" : " "}] #${nextNumber++} ${criterion.text}`;
				lines.push(newLine);
			} else {
				lines.push(line);
			}
		}
	}

	while (lines.length > 0 && lines[0]?.trim() === "") {
		lines.shift();
	}
	while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") {
		lines.pop();
	}

	while (queue.length > 0) {
		const criterion = queue.shift();
		if (!criterion) continue;
		const lastLine = lines.length > 0 ? lines[lines.length - 1] : undefined;
		if (lastLine && lastLine.trim() !== "" && !lastLine.trim().startsWith("- [")) {
			lines.push("");
		}
		lines.push(`- [${criterion.checked ? "x" : " "}] #${nextNumber++} ${criterion.text}`);
	}

	return lines.join("\n");
}

function formatChecklistSection(
	criteria: AcceptanceCriterion[],
	definition: ChecklistSectionDefinition,
	existingBody?: string,
	maskedRanges?: TextRange[],
): string {
	if (definition === ACCEPTANCE_CRITERIA_DEFINITION) {
		for (const criterion of criteria) normalizeAcceptanceCriterionText(criterion.text);
	}
	const effectiveMasks =
		maskedRanges ?? (existingBody ? resolveChecklistSentinels(existingBody, definition).foreignRanges : []);
	const body = composeChecklistBody(criteria, existingBody, effectiveMasks);
	if (body.trim() === "") {
		return "";
	}
	const lines = [definition.sectionHeader, definition.beginMarker];
	lines.push(...body.split("\n"));
	lines.push(definition.endMarker);
	return lines.join("\n");
}

function updateChecklistContent(
	content: string,
	criteria: AcceptanceCriterion[],
	definition: ChecklistSectionDefinition,
): string {
	const { text: src, useCRLF } = normalizeToLF(content);
	const resolution = resolveChecklistSentinels(src, definition);
	assertUnambiguousChecklistSentinels(resolution, definition);
	const mutableRanges = findChecklistSectionRanges(src, definition, resolution);
	if (criteria.length === 0 && mutableRanges.length === 0) {
		return content;
	}
	const existingRange = mutableRanges[0];
	const newSection = formatChecklistSection(criteria, definition, existingRange?.body, existingRange?.maskedRanges);
	let stripped = src;
	for (const range of mutableRanges.sort((left, right) => right.start - left.start)) {
		const before = stripped.slice(0, range.start).trimEnd();
		const after = stripped.slice(range.end).replace(/^\s+/, "");
		stripped = before && after ? `${before}\n\n${after}` : `${before}${after}`;
	}
	stripped = stripped.trim();

	if (!newSection) {
		return restoreLineEndings(stripped, useCRLF);
	}

	const precedingTitles =
		definition === ACCEPTANCE_CRITERIA_DEFINITION
			? [getConfig("description").title]
			: [ACCEPTANCE_CRITERIA_TITLE, getConfig("description").title];
	for (const title of precedingTitles) {
		const result = insertAfterSection(stripped, title, newSection);
		if (result.inserted) {
			return restoreLineEndings(result.content.trim(), useCRLF);
		}
	}

	const followingTitles =
		definition === ACCEPTANCE_CRITERIA_DEFINITION
			? [
					DEFINITION_OF_DONE_TITLE,
					getConfig("implementationPlan").title,
					getConfig("implementationNotes").title,
					COMMENTS_TITLE,
					getConfig("finalSummary").title,
				]
			: [
					getConfig("implementationPlan").title,
					getConfig("implementationNotes").title,
					COMMENTS_TITLE,
					getConfig("finalSummary").title,
				];
	for (const title of followingTitles) {
		const result = insertBeforeSection(stripped, title, newSection);
		if (result.inserted) {
			return restoreLineEndings(result.content.trim(), useCRLF);
		}
	}

	return restoreLineEndings(appendBlock(stripped, newSection).trim(), useCRLF);
}

function parseAllChecklistItems(content: string, definition: ChecklistSectionDefinition): AcceptanceCriterion[] {
	const items: AcceptanceCriterion[] = [];
	const src = content.replace(/\r\n/g, "\n");
	const resolution = resolveChecklistSentinels(src, definition);
	if (resolution.targetState === "ambiguous") return [];
	for (const range of findChecklistSectionRanges(src, definition, resolution)) {
		for (const item of parseChecklistBody(range.body, true, range.maskedRanges)) {
			items.push({ ...item, index: items.length + 1 });
		}
	}
	return items;
}

function findInvalidChecklistMarkInBody(body: string, definition: ChecklistSectionDefinition): string | undefined {
	let fence: FenceSpec | undefined;
	let htmlBlock: HtmlBlockState | undefined;
	const containerColumns: number[] = [];

	for (const line of body.split("\n")) {
		if (fence) {
			if (closesFence(line, fence, containerColumns)) fence = undefined;
			continue;
		}
		if (htmlBlock) {
			if (htmlBlock.endRegex?.test(line) || (htmlBlock.endsOnBlankLine && line.trim() === "")) {
				htmlBlock = undefined;
			}
			continue;
		}
		updateListContainers(line, containerColumns);
		fence = matchFenceOpener(line, containerColumns);
		if (fence) continue;
		htmlBlock = matchHtmlBlockStart(line, containerColumns);
		if (htmlBlock) continue;

		const match = /^- \[([^\]\r\n])\] (.+)$/.exec(line);
		if (match && match[1] !== " " && match[1] !== "x") {
			return `Invalid ${definition.title} checkbox mark in row "${line}". Use [ ] or [x].`;
		}
	}
	return undefined;
}

export function assertValidChecklistMarks(content: string, family: "AC" | "DOD"): void {
	const definition = family === "AC" ? ACCEPTANCE_CRITERIA_DEFINITION : DEFINITION_OF_DONE_DEFINITION;
	const src = content.replace(/\r\n/g, "\n");
	const resolution = resolveChecklistSentinels(src, definition);
	const ranges = findChecklistSectionRanges(src, definition, resolution);
	if (ranges.length === 0) return;
	let fence: FenceSpec | undefined;
	let htmlBlock: HtmlBlockState | undefined;
	const containerColumns: number[] = [];
	let offset = 0;

	for (const line of src.split("\n")) {
		const start = offset;
		offset += line.length + 1;
		if (isIndexWithinRanges(start, resolution.foreignRanges)) continue;
		if (fence) {
			if (closesFence(line, fence, containerColumns)) fence = undefined;
			continue;
		}
		if (htmlBlock) {
			if (htmlBlock.endRegex?.test(line) || (htmlBlock.endsOnBlankLine && line.trim() === "")) {
				htmlBlock = undefined;
			}
			continue;
		}
		updateListContainers(line, containerColumns);
		fence = matchFenceOpener(line, containerColumns);
		if (fence) continue;
		htmlBlock = matchHtmlBlockStart(line, containerColumns);
		if (htmlBlock || !isIndexWithinRanges(start, ranges)) continue;

		const match = /^- \[([^\]\r\n])\] (.+)$/.exec(line);
		if (match && match[1] !== " " && match[1] !== "x") {
			throw new Error(`Invalid ${definition.title} checkbox mark in row "${line}". Use [ ] or [x].`);
		}
	}
}

export type UnmarkedSectionKey = StructuredSectionKey | "acceptanceCriteria" | "definitionOfDone";

export interface UnmarkedSectionFinding {
	key: UnmarkedSectionKey;
	title: string;
	line: number;
	repairable: boolean;
	reason?: string;
}

export interface UnmarkedSectionPlan {
	findings: UnmarkedSectionFinding[];
	repairableCount: number;
	blockedCount: number;
	rewrittenBody?: string;
}

type MigratableSectionDef =
	| { kind: "structured"; key: StructuredSectionKey; title: string }
	| {
			kind: "checklist";
			key: "acceptanceCriteria" | "definitionOfDone";
			title: string;
			definition: ChecklistSectionDefinition;
	  };

const MIGRATABLE_SECTION_DEFS = new Map<string, MigratableSectionDef>([
	["description", { kind: "structured", key: "description", title: SECTION_CONFIG.description.title }],
	[
		"implementation plan",
		{ kind: "structured", key: "implementationPlan", title: SECTION_CONFIG.implementationPlan.title },
	],
	[
		"implementation notes",
		{ kind: "structured", key: "implementationNotes", title: SECTION_CONFIG.implementationNotes.title },
	],
	["final summary", { kind: "structured", key: "finalSummary", title: SECTION_CONFIG.finalSummary.title }],
	[
		"acceptance criteria",
		{
			kind: "checklist",
			key: "acceptanceCriteria",
			title: ACCEPTANCE_CRITERIA_TITLE,
			definition: ACCEPTANCE_CRITERIA_DEFINITION,
		},
	],
	[
		"definition of done",
		{
			kind: "checklist",
			key: "definitionOfDone",
			title: DEFINITION_OF_DONE_TITLE,
			definition: DEFINITION_OF_DONE_DEFINITION,
		},
	],
]);

function collectMarkedBlockSpans(src: string): Array<{ key: string; start: number; end: number }> {
	const blocks: Array<{ key: string; start: number; end: number }> = [];
	for (const key of SECTION_INSERTION_ORDER) {
		const others = findOtherFamilySentinelRanges(src, `SECTION:${getConfig(key).markerId}`);
		for (const block of findSentinelBlocks(src, key)) {
			if (!isIndexWithinRanges(block.start, others)) blocks.push({ key, start: block.start, end: block.end });
		}
	}
	for (const range of findChecklistSectionRanges(src, ACCEPTANCE_CRITERIA_DEFINITION)) {
		blocks.push({ key: "acceptanceCriteria", start: range.start, end: range.end });
	}
	for (const range of findChecklistSectionRanges(src, DEFINITION_OF_DONE_DEFINITION)) {
		blocks.push({ key: "definitionOfDone", start: range.start, end: range.end });
	}
	for (const match of commentSections(src)) {
		const start = match.index + (match[1]?.length ?? 0);
		blocks.push({ key: "comments", start, end: match.index + match[0].length });
	}
	try {
		const questions = findTaskQuestionSection(src);
		if (questions) blocks.push({ key: "questions", start: questions.start, end: questions.end });
	} catch {
		// Malformed question markers are reported separately by task parsing.
	}
	return blocks;
}

function scanTopLevelH2Headings(
	src: string,
	markedBlocks: Array<{ key: string; start: number; end: number }>,
): Array<{ start: number; end: number; title: string }> {
	const headings: Array<{ start: number; end: number; title: string }> = [];
	let offset = 0;
	while (offset < src.length) {
		// Mask self-closing raw-text HTML tags without shifting offsets so CommonMark matches task rules.
		const slice = src
			.slice(offset)
			.replace(/^ {0,3}<(?:pre|script|style|textarea)\/>[\t ]*$/gim, (line) => line.replaceAll("<", "x"));
		const heading = fromMarkdown(slice).children.find((node) => node.type === "heading" && node.depth === 2);
		if (!heading?.position) break;
		const start = offset + (heading.position.start.offset ?? 0);
		const end = offset + (heading.position.end.offset ?? 0);
		const insideBlock = markedBlocks.find((block) => start > block.start && start < block.end);
		if (insideBlock) {
			offset = insideBlock.end;
			continue;
		}
		const title = src
			.slice(start, end)
			.replace(/^##[\t ]+/, "")
			.trim();
		headings.push({ start, end, title });
		const owned = markedBlocks.find((block) => block.start === start);
		offset = owned ? owned.end : end;
	}
	return headings;
}

function sectionTrailingSeparator(src: string, sectionEnd: number): string {
	if (sectionEnd < src.length) return "\n\n";
	return src.endsWith("\n") ? "\n" : "";
}

function evaluateUnmarkedSection(
	src: string,
	heading: { start: number; end: number; title: string },
	nextHeading: { start: number; end: number; title: string } | undefined,
	spec: MigratableSectionDef,
	markedBlocks: Array<{ key: string; start: number; end: number }>,
	markedKeys: Set<string>,
	unmarkedCounts: Map<string, number>,
): { finding: UnmarkedSectionFinding; edit?: { start: number; end: number; text: string } } {
	const line = src.slice(0, heading.start).split("\n").length;
	if (markedKeys.has(spec.key)) {
		return {
			finding: {
				key: spec.key,
				title: spec.title,
				line,
				repairable: false,
				reason: `${spec.title} already has a marked section`,
			},
		};
	}
	if ((unmarkedCounts.get(spec.key) ?? 0) > 1) {
		return {
			finding: {
				key: spec.key,
				title: spec.title,
				line,
				repairable: false,
				reason: `more than one unmarked ${spec.title} heading exists`,
			},
		};
	}

	const sectionEnd = nextHeading?.start ?? src.length;
	const newlineIndex = src.indexOf("\n", heading.end);
	const bodyStart = newlineIndex < 0 ? src.length : newlineIndex + 1;
	const rawBody = src.slice(bodyStart, sectionEnd);
	const suffix = sectionTrailingSeparator(src, sectionEnd);

	if (spec.kind === "structured") {
		const nextIsKnown =
			nextHeading &&
			(ALL_KNOWN_SECTION_TITLES.has(nextHeading.title.toLowerCase()) ||
				markedBlocks.some((block) => block.start === nextHeading.start));
		if (nextHeading && !nextIsKnown) {
			return {
				finding: {
					key: spec.key,
					title: spec.title,
					line,
					repairable: false,
					reason:
						`followed by unrecognized heading "## ${nextHeading.title}"; ` +
						`wrap the intended body with ${getBeginMarker(spec.key)} and ${getEndMarker(spec.key)}`,
				},
			};
		}
		try {
			assertSectionInputHasNoMarkerLines(rawBody, spec.key);
		} catch (error) {
			return {
				finding: {
					key: spec.key,
					title: spec.title,
					line,
					repairable: false,
					reason: error instanceof Error ? error.message : String(error),
				},
			};
		}
		return {
			finding: { key: spec.key, title: spec.title, line, repairable: true },
			edit: {
				start: heading.start,
				end: sectionEnd,
				text: `${buildSectionBlock(spec.key, rawBody.replace(/^(?:[\t ]*\n)+/, ""))}${suffix}`,
			},
		};
	}

	const def = spec.definition;
	for (const bodyLine of rawBody.split("\n")) {
		const trimmed = bodyLine.trimEnd();
		if (trimmed === def.beginMarker || trimmed === def.endMarker) {
			return {
				finding: {
					key: spec.key,
					title: spec.title,
					line,
					repairable: false,
					reason: `${spec.title} contains a reserved marker line "${trimmed}"`,
				},
			};
		}
	}
	const invalidMark = findInvalidChecklistMarkInBody(rawBody, def);
	if (invalidMark) {
		return { finding: { key: spec.key, title: spec.title, line, repairable: false, reason: invalidMark } };
	}
	const fenceRanges = findTopLevelCodeFenceRanges(rawBody);
	const items = parseChecklistBody(rawBody, false, fenceRanges);
	if (items.length === 0) {
		return {
			finding: {
				key: spec.key,
				title: spec.title,
				line,
				repairable: false,
				reason: `${spec.title} contains no checklist items`,
			},
		};
	}
	const formatted = formatChecklistSection(items, def, rawBody, fenceRanges);
	return {
		finding: { key: spec.key, title: spec.title, line, repairable: true },
		edit: { start: heading.start, end: sectionEnd, text: `${formatted}${suffix}` },
	};
}

/**
 * Inspects a task or draft Markdown body for top-level Backlog headings that lack
 * explicit BEGIN/END markers. Fenced examples and custom headings stay untouched.
 */
export function planUnmarkedTaskSectionMigration(body: string): UnmarkedSectionPlan {
	const { text: src, useCRLF } = normalizeToLF(body);
	const markedBlocks = collectMarkedBlockSpans(src);
	const markedKeys = new Set(markedBlocks.map((block) => block.key));
	const headings = scanTopLevelH2Headings(src, markedBlocks);
	const unmarkedCounts = new Map<string, number>();

	for (const heading of headings) {
		if (markedBlocks.some((block) => block.start === heading.start)) continue;
		const spec = MIGRATABLE_SECTION_DEFS.get(heading.title.toLowerCase());
		if (!spec) continue;
		unmarkedCounts.set(spec.key, (unmarkedCounts.get(spec.key) ?? 0) + 1);
	}

	const findings: UnmarkedSectionFinding[] = [];
	const edits: Array<{ start: number; end: number; text: string }> = [];
	for (let index = 0; index < headings.length; index += 1) {
		const heading = headings[index];
		if (!heading || markedBlocks.some((block) => block.start === heading.start)) continue;
		const spec = MIGRATABLE_SECTION_DEFS.get(heading.title.toLowerCase());
		if (!spec) continue;
		const evaluated = evaluateUnmarkedSection(
			src,
			heading,
			headings[index + 1],
			spec,
			markedBlocks,
			markedKeys,
			unmarkedCounts,
		);
		findings.push(evaluated.finding);
		if (evaluated.edit) edits.push(evaluated.edit);
	}

	let rewrittenBody: string | undefined;
	if (edits.length > 0) {
		let next = src;
		for (const edit of edits.sort((left, right) => right.start - left.start)) {
			next = `${next.slice(0, edit.start)}${edit.text}${next.slice(edit.end)}`;
		}
		rewrittenBody = restoreLineEndings(next, useCRLF);
	}

	return {
		findings,
		repairableCount: edits.length,
		blockedCount: findings.length - edits.length,
		...(rewrittenBody !== undefined && { rewrittenBody }),
	};
}

function normalizeCommentMetadata(value: string | undefined): string | undefined {
	const normalized = value?.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
	return normalized && normalized.length > 0 ? normalized : undefined;
}

function parseCommentMetadata(
	lines: string[],
	fallbackIndex: number,
): {
	index: number;
	author?: string;
	createdDate: string;
} {
	let index = fallbackIndex;
	let author: string | undefined;
	let createdDate = "";
	for (const line of lines) {
		const match = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
		if (!match?.[1]) continue;
		const key = match[1].toLowerCase();
		const value = match[2] ?? "";
		if (key === "index") {
			const parsed = Number.parseInt(value, 10);
			if (Number.isFinite(parsed) && parsed > 0) {
				index = parsed;
			}
		} else if (key === "author") {
			author = normalizeCommentMetadata(value);
		} else if (key === "created") {
			createdDate = value.trim();
		}
	}
	return { index, ...(author && { author }), createdDate };
}

function parseLegacyCommentBlock(block: string, fallbackIndex: number): TaskComment | undefined {
	const normalized = block.replace(/\r\n/g, "\n").trim();
	if (!normalized) return undefined;

	const separatorIndex = normalized.search(/\n\s*\n/);
	const metadataText = separatorIndex >= 0 ? normalized.slice(0, separatorIndex) : "";
	const body = separatorIndex >= 0 ? normalized.slice(separatorIndex).replace(/^\s+/, "").trim() : normalized;
	if (!body) return undefined;

	const { index, author, createdDate } = parseCommentMetadata(metadataText.split("\n"), fallbackIndex);
	return {
		index,
		body,
		createdDate,
		...(author && { author }),
	};
}

function parseDelimitedComments(sectionBody: string): TaskComment[] {
	const lines = sectionBody.replace(/\r\n/g, "\n").split("\n");
	const comments: TaskComment[] = [];
	let lineIndex = 0;

	const isDelimiter = (line: string): boolean => line.trim() === COMMENT_DELIMITER;
	const skipBlankLines = () => {
		while (lineIndex < lines.length && lines[lineIndex]?.trim() === "") {
			lineIndex += 1;
		}
	};

	while (lineIndex < lines.length) {
		skipBlankLines();
		if (lineIndex >= lines.length) break;

		const metadataLines: string[] = [];
		while (lineIndex < lines.length && !isDelimiter(lines[lineIndex] ?? "")) {
			metadataLines.push(lines[lineIndex] ?? "");
			lineIndex += 1;
		}
		if (lineIndex >= lines.length) break;
		lineIndex += 1;

		const bodyLines: string[] = [];
		while (lineIndex < lines.length && !isDelimiter(lines[lineIndex] ?? "")) {
			bodyLines.push(lines[lineIndex] ?? "");
			lineIndex += 1;
		}
		if (lineIndex >= lines.length) break;
		lineIndex += 1;

		const body = bodyLines.join("\n").trim();
		if (!body) continue;
		const { author, createdDate } = parseCommentMetadata(metadataLines, comments.length + 1);
		comments.push({
			index: comments.length + 1,
			body,
			createdDate,
			...(author && { author }),
		});
	}

	return comments;
}

function parseComments(content: string): TaskComment[] {
	const src = content.replace(/\r\n/g, "\n");
	const sentinelMatch = commentSections(src)[0];
	const sectionBody = sentinelMatch?.[2];
	if (sectionBody === undefined) {
		return [];
	}

	if (!sectionBody.includes(COMMENT_BEGIN_MARKER)) {
		return parseDelimitedComments(sectionBody);
	}

	const blockRegex = new RegExp(
		`${escapeForRegex(COMMENT_BEGIN_MARKER)}\\s*\\n([\\s\\S]*?)${escapeForRegex(COMMENT_END_MARKER)}`,
		"gi",
	);
	const comments: TaskComment[] = [];
	let match: RegExpExecArray | null = blockRegex.exec(sectionBody);
	while (match !== null) {
		const parsed = parseLegacyCommentBlock(match[1] ?? "", comments.length + 1);
		if (parsed) {
			comments.push(parsed);
		}
		match = blockRegex.exec(sectionBody);
	}

	return comments.map((comment, index) => ({
		...comment,
		index: Number.isFinite(comment.index) && comment.index > 0 ? comment.index : index + 1,
	}));
}

function formatCommentBlock(comment: TaskComment): string {
	const body = String(comment.body ?? "")
		.replace(/\r\n/g, "\n")
		.trim();
	const author = normalizeCommentMetadata(comment.author);
	const createdDate = String(comment.createdDate ?? "").trim();
	const error = commentInputError({ body, author, createdDate });
	if (error) throw new Error(error);
	const lines: string[] = [];
	if (author) lines.push(`author: ${author}`);
	if (createdDate) {
		lines.push(`created: ${createdDate}`);
	}
	lines.push("", COMMENT_DELIMITER, "", body, "", COMMENT_DELIMITER);
	return lines.join("\n");
}

function formatCommentsSection(comments: TaskComment[]): string {
	const normalizedComments = comments
		.map((comment, index) => ({
			...comment,
			index: Number.isFinite(comment.index) && comment.index > 0 ? comment.index : index + 1,
			body: String(comment.body ?? "").trim(),
		}))
		.filter((comment) => comment.body.length > 0);
	if (normalizedComments.length === 0) {
		return "";
	}

	const lines = [COMMENTS_SECTION_HEADER, "", COMMENTS_BEGIN_MARKER];
	normalizedComments.forEach((comment, index) => {
		if (index > 0) {
			lines.push("");
		}
		lines.push(formatCommentBlock(comment));
	});
	lines.push(COMMENTS_END_MARKER);
	return lines.join("\n");
}

function stripCommentsSection(content: string): string {
	let stripped = content;
	for (const match of commentSections(content).reverse()) {
		stripped = `${stripped.slice(0, match.index)}\n${stripped.slice(match.index + match[0].length)}`;
	}
	return collapseBlankLines(stripped).trimEnd();
}

function updateCommentsContent(content: string, comments: TaskComment[]): string {
	const { text: src, useCRLF } = normalizeToLF(content);
	const stripped = stripCommentsSection(src).trim();
	const newSection = formatCommentsSection(comments);
	if (!newSection) {
		return restoreLineEndings(stripped, useCRLF);
	}

	let res = insertAfterSection(stripped, getConfig("implementationNotes").title, newSection);
	if (!res.inserted) {
		res = insertAfterSection(stripped, getConfig("implementationPlan").title, newSection);
	}
	if (!res.inserted) {
		res = insertBeforeSection(stripped, getConfig("finalSummary").title, newSection);
	}
	if (!res.inserted) {
		res = insertAfterSection(stripped, DEFINITION_OF_DONE_TITLE, newSection);
	}
	if (!res.inserted) {
		res = insertAfterSection(stripped, ACCEPTANCE_CRITERIA_TITLE, newSection);
	}
	if (!res.inserted) {
		res = insertAfterSection(stripped, getConfig("description").title, newSection);
	}
	const output = res.inserted ? res.content : appendBlock(stripped, newSection);
	return restoreLineEndings(collapseBlankLines(output).trim(), useCRLF);
}

/* biome-ignore lint/complexity/noStaticOnlyClass: Utility methods grouped for clarity */
export class CommentsManager {
	static readonly BEGIN_MARKER = COMMENTS_BEGIN_MARKER;
	static readonly END_MARKER = COMMENTS_END_MARKER;
	static readonly COMMENT_BEGIN_MARKER = COMMENT_BEGIN_MARKER;
	static readonly COMMENT_END_MARKER = COMMENT_END_MARKER;
	static readonly SECTION_HEADER = COMMENTS_SECTION_HEADER;

	static parseAllComments(content: string): TaskComment[] {
		return parseComments(content);
	}

	static updateContent(content: string, comments: TaskComment[]): string {
		return updateCommentsContent(content, comments);
	}
}

/* biome-ignore lint/complexity/noStaticOnlyClass: Utility methods grouped for clarity */
export class AcceptanceCriteriaManager {
	static readonly BEGIN_MARKER = ACCEPTANCE_CRITERIA_BEGIN_MARKER;
	static readonly END_MARKER = ACCEPTANCE_CRITERIA_END_MARKER;
	static readonly SECTION_HEADER = ACCEPTANCE_CRITERIA_SECTION_HEADER;

	static parseAcceptanceCriteria(content: string): AcceptanceCriterion[] {
		return parseChecklist(content, ACCEPTANCE_CRITERIA_DEFINITION);
	}

	static formatAcceptanceCriteria(criteria: AcceptanceCriterion[], existingBody?: string): string {
		return formatChecklistSection(criteria, ACCEPTANCE_CRITERIA_DEFINITION, existingBody);
	}

	static updateContent(content: string, criteria: AcceptanceCriterion[]): string {
		return updateChecklistContent(content, criteria, ACCEPTANCE_CRITERIA_DEFINITION);
	}

	static parseAllCriteria(content: string): AcceptanceCriterion[] {
		const list = parseAllChecklistItems(content, ACCEPTANCE_CRITERIA_DEFINITION);
		return list.map((c, i) => ({ ...c, index: i + 1 }));
	}

	static addCriteria(content: string, newCriteria: string[]): string {
		const existing = AcceptanceCriteriaManager.parseAllCriteria(content);
		let nextIndex = existing.length > 0 ? Math.max(...existing.map((c) => c.index)) + 1 : 1;
		for (const text of newCriteria) {
			existing.push({ checked: false, text: normalizeAcceptanceCriterionText(text), index: nextIndex++ });
		}
		return AcceptanceCriteriaManager.updateContent(content, existing);
	}

	static removeCriterionByIndex(content: string, index: number): string {
		assertValidChecklistMarks(content, "AC");
		const criteria = AcceptanceCriteriaManager.parseAllCriteria(content);
		const filtered = criteria.filter((c) => c.index !== index);
		if (filtered.length === criteria.length) {
			throw new Error(`Acceptance criterion #${index} not found`);
		}
		const renumbered = filtered.map((c, i) => ({ ...c, index: i + 1 }));
		return AcceptanceCriteriaManager.updateContent(content, renumbered);
	}

	static checkCriterionByIndex(content: string, index: number, checked: boolean): string {
		assertValidChecklistMarks(content, "AC");
		const criteria = AcceptanceCriteriaManager.parseAllCriteria(content);
		const criterion = criteria.find((c) => c.index === index);
		if (!criterion) {
			throw new Error(`Acceptance criterion #${index} not found`);
		}
		criterion.checked = checked;
		return AcceptanceCriteriaManager.updateContent(content, criteria);
	}
}

/* biome-ignore lint/complexity/noStaticOnlyClass: Utility methods grouped for clarity */
export class DefinitionOfDoneManager {
	static readonly BEGIN_MARKER = DEFINITION_OF_DONE_BEGIN_MARKER;
	static readonly END_MARKER = DEFINITION_OF_DONE_END_MARKER;
	static readonly SECTION_HEADER = DEFINITION_OF_DONE_SECTION_HEADER;

	static parseDefinitionOfDone(content: string): AcceptanceCriterion[] {
		return parseChecklist(content, DEFINITION_OF_DONE_DEFINITION);
	}

	static formatDefinitionOfDone(criteria: AcceptanceCriterion[], existingBody?: string): string {
		return formatChecklistSection(criteria, DEFINITION_OF_DONE_DEFINITION, existingBody);
	}

	static updateContent(content: string, criteria: AcceptanceCriterion[]): string {
		return updateChecklistContent(content, criteria, DEFINITION_OF_DONE_DEFINITION);
	}

	static parseAllCriteria(content: string): AcceptanceCriterion[] {
		const list = parseAllChecklistItems(content, DEFINITION_OF_DONE_DEFINITION);
		return list.map((c, i) => ({ ...c, index: i + 1 }));
	}

	static addCriteria(content: string, newCriteria: string[]): string {
		const existing = DefinitionOfDoneManager.parseAllCriteria(content);
		let nextIndex = existing.length > 0 ? Math.max(...existing.map((c) => c.index)) + 1 : 1;
		for (const text of newCriteria) {
			existing.push({ checked: false, text: text.trim(), index: nextIndex++ });
		}
		return DefinitionOfDoneManager.updateContent(content, existing);
	}

	static removeCriterionByIndex(content: string, index: number): string {
		assertValidChecklistMarks(content, "DOD");
		const criteria = DefinitionOfDoneManager.parseAllCriteria(content);
		const filtered = criteria.filter((c) => c.index !== index);
		if (filtered.length === criteria.length) {
			throw new Error(`Definition of Done item #${index} not found`);
		}
		const renumbered = filtered.map((c, i) => ({ ...c, index: i + 1 }));
		return DefinitionOfDoneManager.updateContent(content, renumbered);
	}

	static checkCriterionByIndex(content: string, index: number, checked: boolean): string {
		assertValidChecklistMarks(content, "DOD");
		const criteria = DefinitionOfDoneManager.parseAllCriteria(content);
		const criterion = criteria.find((c) => c.index === index);
		if (!criterion) {
			throw new Error(`Definition of Done item #${index} not found`);
		}
		criterion.checked = checked;
		return DefinitionOfDoneManager.updateContent(content, criteria);
	}
}

export class AmbiguousDecisionSectionError extends Error {
	constructor(title: string) {
		super(`Cannot save decision: more than one ${title} section exists. Keep one managed section before saving.`);
	}
}

interface DecisionSectionRange extends SentinelBlock {
	key: DecisionSectionKey;
	marked: boolean;
}

/** Markdown headings, not heading-shaped lines in fenced code, delimit legacy decision sections. */
function decisionSectionRanges(content: string): DecisionSectionRange[] {
	const blocks = DECISION_SECTION_KEYS.flatMap((key) =>
		findSentinelBlocks(content, key).map((block) => ({ ...block, key })),
	);
	const headings: Array<{ start: number; end: number }> = [];
	let offset = 0;
	while (offset < content.length) {
		const heading = fromMarkdown(content.slice(offset)).children.find(
			(node) => node.type === "heading" && node.depth === 2,
		);
		if (!heading?.position) break;
		const start = offset + (heading.position.start.offset ?? 0);
		const end = offset + (heading.position.end.offset ?? 0);
		headings.push({ start, end });
		// A marked body owns its Markdown, including unfinished fences. Resume parsing after its END.
		offset = blocks.find((block) => block.start === start)?.end ?? end;
	}
	const ranges: DecisionSectionRange[] = [];
	for (const [index, heading] of headings.entries()) {
		const title = content.slice(heading.start, heading.end).trimEnd().toLowerCase();
		const key = DECISION_SECTION_KEYS.find((key) => title === `## ${getConfig(key).title}`.toLowerCase());
		if (!key) continue;
		const block = blocks.find((block) => block.start === heading.start && block.key === key);
		const newline = content.indexOf("\n", heading.end);
		const end = headings[index + 1]?.start ?? content.length;
		ranges.push({
			key,
			start: heading.start,
			end: block?.end ?? end,
			bodyStart: block?.bodyStart ?? (newline < 0 ? content.length : newline + 1),
			bodyEnd: block?.bodyEnd ?? end,
			marked: block !== undefined,
		});
	}
	return ranges;
}

function assertUniqueDecisionSections(ranges: DecisionSectionRange[]): void {
	const seen = new Set<DecisionSectionKey>();
	for (const { key } of ranges) {
		if (seen.has(key)) throw new AmbiguousDecisionSectionError(getConfig(key).title);
		seen.add(key);
	}
}

/** Read section fields without exposing the stored marker lines. Duplicate headings are refused on write. */
export function getDecisionSections(content: string): Partial<Record<DecisionSectionKey, string>> {
	const sections: Partial<Record<DecisionSectionKey, string>> = {};
	for (const range of decisionSectionRanges(content)) {
		sections[range.key] ??= content.slice(range.bodyStart, range.bodyEnd).replace(/\r\n/g, "\n").trim();
	}
	return sections;
}

/** Keep free text, custom sections and repeated headings when a reader displays the four managed fields separately. */
export function getAdditionalDecisionMarkdown(content: string): string {
	const parts: string[] = [];
	const seen = new Set<DecisionSectionKey>();
	let previousEnd = 0;
	for (const { key, start, end } of decisionSectionRanges(content)) {
		// getDecisionSections selects the first section for each field. Later occurrences still belong to the reader.
		if (seen.has(key)) continue;
		parts.push(content.slice(previousEnd, start));
		seen.add(key);
		previousEnd = end;
	}
	parts.push(content.slice(previousEnd));
	return stripDecisionSectionMarkers(parts.join("\n\n")).trim();
}

/** Hide only structural marker lines when displaying the complete decision body. */
export function stripDecisionSectionMarkers(content: string): string {
	let result = content;
	for (const range of decisionSectionRanges(content)
		.filter((range) => range.marked)
		.reverse()) {
		const endOfMarker = content.indexOf("\n", range.bodyEnd);
		result = result.slice(0, range.bodyEnd) + result.slice(endOfMarker < 0 ? content.length : endOfMarker + 1);
		const beginOfMarker = content.lastIndexOf("\n", range.bodyStart - 2) + 1;
		result = result.slice(0, beginOfMarker) + result.slice(range.bodyStart);
	}
	return result;
}

/** Migrate legacy sections in place, then replace only named bodies. All outside source stays byte-for-byte. */
export function updateDecisionSections(
	content: string,
	updates: Partial<Record<DecisionSectionKey, string>>,
	newline: "\n" | "\r\n",
): string {
	const ranges = decisionSectionRanges(content);
	assertUniqueDecisionSections(ranges);
	const edits: Array<{ start: number; end: number; text: string }> = [];
	let appended = "";
	for (const key of DECISION_SECTION_KEYS) {
		const value = updates[key];
		assertSectionInputHasNoMarkerLines(value, key);
		const matching = ranges.filter((range) => range.key === key);
		const range = matching[0];
		const body = value === undefined ? undefined : value.replace(/\r\n/g, "\n").replace(/\n/g, newline);
		const terminated = (text: string) => (text && !text.endsWith("\n") ? text + newline : text);
		if (!range) {
			if (body !== undefined) {
				appended += `## ${getConfig(key).title}${newline}${newline}${getBeginMarker(key)}${newline}${terminated(body)}${getEndMarker(key)}${newline}${newline}`;
			}
			continue;
		}
		if (range.marked) {
			if (body !== undefined) edits.push({ start: range.bodyStart, end: range.bodyEnd, text: terminated(body) });
			continue;
		}
		const existingBody = content.slice(range.bodyStart, range.bodyEnd);
		// Wrapping a pre-existing marker line would give the text a new structural meaning.
		assertSectionInputHasNoMarkerLines(existingBody, key);
		const prefix = range.bodyStart > 0 && content[range.bodyStart - 1] !== "\n" ? newline : "";
		edits.push({
			start: range.bodyStart,
			end: range.bodyEnd,
			text: `${prefix}${getBeginMarker(key)}${newline}${terminated(body ?? existingBody)}${getEndMarker(key)}${range.bodyEnd === content.length && !content.endsWith("\n") ? "" : newline}`,
		});
	}
	let result = content;
	for (const edit of edits.sort((left, right) => right.start - left.start)) {
		result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
	}
	if (appended)
		result += `${result && !result.endsWith(newline + newline) ? (result.endsWith(newline) ? newline : newline + newline) : ""}${appended}`;
	return result;
}
