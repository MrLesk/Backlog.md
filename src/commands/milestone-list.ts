import {
	type ArchivedMilestoneRow,
	type LinkedMilestoneRow,
	listArchivedMilestones,
	listMilestones,
	type MilestoneListScope,
} from "../core/milestone-progress.ts";
import { formatScopeTag } from "../core/superproject-queries.ts";
import {
	milestoneListJson,
	printJson,
	toMilestoneMetadataJson,
	toMilestoneSummaryJson,
	toWorkspaceEntryJson,
} from "../formatters/json-output.ts";
import { formatArchivedMilestoneListRow, formatMilestoneListRow } from "../formatters/list-row-plain-text.ts";
import { milestoneSectionsInWindow, printListWindow, selectListWindow } from "../utils/list-window.ts";
import type { ListExecutionMode } from "./subproject-read.ts";

/** Prints `milestone list` for one project or for a whole workspace. In a workspace each row names its project. */
export async function runMilestoneList(
	scope: MilestoneListScope,
	options: { archived?: boolean; showCompleted?: boolean },
	mode: ListExecutionMode,
): Promise<void> {
	if (options.archived) await printArchivedMilestones(scope, mode);
	else await printMilestones(scope, options.showCompleted ?? false, mode);
}

async function printArchivedMilestones(
	scope: MilestoneListScope,
	{ outputMode, listWindow }: ListExecutionMode,
): Promise<void> {
	const milestones = await listArchivedMilestones(scope);
	if (outputMode === "json") {
		const page = selectListWindow(milestones, listWindow);
		const entries = page.items.map((milestone) => toEntryJson(scope, milestone, toMilestoneMetadataJson(milestone)));
		printJson(milestoneListJson(entries, page));
		return;
	}
	printListWindow(milestones, listWindow, (listed) => {
		const rows = listed.map((milestone) => formatRow(scope, milestone, formatArchivedMilestoneListRow(milestone)));
		console.log(formatSection("Archived", milestones.length, rows));
	});
}

async function printMilestones(
	scope: MilestoneListScope,
	showCompleted: boolean,
	{ outputMode, listWindow }: ListExecutionMode,
): Promise<void> {
	const rows = await listMilestones(scope);
	const active = rows.filter((row) => !row.isCompleted);
	const completed = rows.filter((row) => row.isCompleted);
	const milestones = showCompleted ? [...active, ...completed] : active;
	if (outputMode === "json") {
		const page = selectListWindow(milestones, listWindow);
		const entries = page.items.map((milestone) => toEntryJson(scope, milestone, toMilestoneSummaryJson(milestone)));
		printJson(milestoneListJson(entries, page));
		return;
	}
	// Section headings keep their full counts.
	printListWindow(milestones, listWindow, (listed, page) => {
		const prints = milestoneSectionsInWindow(page, active.length, showCompleted && completed.length > 0);
		const formatListed = (isCompleted: boolean) =>
			listed
				.filter((milestone) => milestone.isCompleted === isCompleted)
				.flatMap((milestone) => [
					formatRow(scope, milestone, formatMilestoneListRow(milestone)),
					...formatLinkedRows(milestone.linkedMilestones, "    "),
				]);
		const sections: string[] = [];
		if (prints.active) sections.push(formatSection("Active", active.length, formatListed(false)));
		if (prints.completed) {
			const rows = showCompleted ? formatListed(true) : ["  (collapsed, use --show-completed to list)"];
			sections.push(formatSection("Completed", completed.length, rows));
		}
		console.log(sections.join("\n\n"));
	});
}

function formatSection(name: string, count: number, rows: string[]): string {
	return [`${name} milestones (${count}):`, ...(count === 0 ? ["  (none)"] : rows)].join("\n");
}

function toEntryJson<Entry extends object>(scope: MilestoneListScope, row: ArchivedMilestoneRow, entry: Entry): Entry {
	return scope.ownRecordsOnly ? entry : toWorkspaceEntryJson(row, entry);
}

function formatRow(scope: MilestoneListScope, milestone: ArchivedMilestoneRow, text: string): string {
	return scope.ownRecordsOnly ? `  ${text}` : `  ${projectTag(milestone)} ${text}`;
}

/** The rows of the milestones linked to a listed one, each with its own linked milestones below it. */
function formatLinkedRows(links: LinkedMilestoneRow[], indent: string): string[] {
	return links.flatMap((link) => {
		if ("error" in link) return [`${indent}${projectTag(link)} ${link.id}: ${link.error}`];
		const row = `${indent}${projectTag(link)} ${formatMilestoneListRow(link)}`;
		return [row, ...formatLinkedRows(link.linkedMilestones, `${indent}  `)];
	});
}

function projectTag({ subproject, treePath }: Pick<ArchivedMilestoneRow, "subproject" | "treePath">): string {
	return formatScopeTag({ id: subproject, treePath });
}
