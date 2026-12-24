import { feature } from "bun:bundle";
import { mkdir, rename, rm } from "node:fs/promises";
import { basename, resolve } from "node:path";
import lockfile from "proper-lockfile";
import type { Core } from "../core/backlog.ts";
import { collectArchivedMilestoneKeys, milestoneKey } from "../core/milestones.ts";
import { resolveTaskDocuments } from "../core/record-links.ts";
import { resolveTaskDecisionLinks, taskCorpusFromSnapshot } from "../core/task-detail.ts";
import { resolveTaskCapabilities } from "../core/task-lifecycle.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type { BacklogConfig, Decision, Document, Milestone, Task } from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { buildDependencyGraph } from "../utils/dependency-graph.ts";
import { documentStoreKey } from "../utils/document-id.ts";
import { createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import browserBundle from "../web/index.html";
import { BROWSER_SNAPSHOT_ID, type BrowserSnapshot, type PublishedTaskLinks } from "../web/lib/browser-snapshot.ts";
import { copyBrowserAttachments } from "./browser-export-assets.ts";

export type BrowserExportSections = Partial<Record<"tasks" | "docs" | "decisions" | "milestones", boolean>>;

function publishedConfig(config: BacklogConfig, sections: BrowserExportSections): BacklogConfig {
	return {
		projectName: config.projectName,
		statuses: config.statuses,
		...(sections.decisions && { decisionStatuses: config.decisionStatuses }),
		labels: config.labels,
		types: config.types,
		priorities: config.priorities,
		projects: config.projects,
		dateFormat: config.dateFormat,
		defaultStatus: config.defaultStatus,
		definitionOfDone: config.definitionOfDone,
		hideEmptyColumns: config.hideEmptyColumns,
		scrollBoardColumns: config.scrollBoardColumns,
		maxColumnWidth: config.maxColumnWidth,
		zeroPaddedIds: config.zeroPaddedIds,
		prefixes: config.prefixes,
	};
}

/** Read each linked checkout or commit once. Keep only links to records the publisher selected. */
async function publishedTaskLinks(
	core: Core,
	tasks: Task[],
	statuses: string[],
	docs?: Document[],
	decisions?: Decision[],
): Promise<Record<string, PublishedTaskLinks> | undefined> {
	const active = new Set(tasks.map((task) => canonicalTaskId(task.id)));
	const dependedOn = new Set(tasks.flatMap((task) => task.dependencies.map((id) => canonicalTaskId(id))));
	const publishedDocs = new Set(docs?.map(documentStoreKey));
	const publishedDecisions = new Set(decisions?.map((decision) => decisionIdKey(decision.id)));
	const needsGraph = (task: Task) =>
		task.fieldSources?.content && (task.dependencies.length > 0 || dependedOn.has(canonicalTaskId(task.id)));
	const linked = tasks.filter(
		(task) =>
			needsGraph(task) ||
			(docs && task.documentation?.length) ||
			(decisions && (task.decisions?.length || task.questions?.some((q) => q.decisionId))),
	);
	if (!linked.length) return undefined;
	const links: Record<string, PublishedTaskLinks> = {};
	const groups = Map.groupBy(
		linked,
		(task) => task.fieldSources?.content?.worktree ?? task.fieldSources?.content?.commit,
	);
	for (const group of groups.values()) {
		const source = await core.readRelatedRecords(group[0]?.fieldSources?.content);
		const documents = source.documents.filter((doc) => !doc.archived && publishedDocs.has(documentStoreKey(doc)));
		const rules = source.decisions.filter(
			(decision) => !decision.archived && publishedDecisions.has(decisionIdKey(decision.id)),
		);
		const corpus = {
			tasks: source.tasks.filter(
				(task) => active.has(canonicalTaskId(task.id)) && task.status.toLowerCase() !== "draft",
			),
			archivedTasks: source.archivedTasks.map(({ id, status }) => ({ id, status })),
			statuses,
		};
		for (const task of group) {
			const capabilities = resolveTaskCapabilities(task, { readOnly: true });
			links[task.id] = {
				...resolveTaskDecisionLinks(task, capabilities, rules, []),
				...(docs && task.documentation?.length && { resolvedDocuments: resolveTaskDocuments(core, task, documents) }),
				...(needsGraph(task) && { dependencyGraph: buildDependencyGraph(task, corpus) }),
			};
		}
	}
	return links;
}

async function loadPublishedTasks(core: Core, activeMilestones: Promise<Milestone[]>) {
	const fs = core.filesystem;
	const [snapshot, milestones, archivedMilestones] = await Promise.all([
		core.readTaskSnapshot(),
		activeMilestones,
		fs.listArchivedMilestones(),
	]);
	const { tasks: records, archivedTasks } = taskCorpusFromSnapshot(snapshot);
	const archivedKeys = new Set(collectArchivedMilestoneKeys(archivedMilestones, milestones));
	const resolveMilestone = createMilestoneFilterValueResolver([...milestones, ...archivedMilestones]);
	const activeTasks = records.filter((task) => task.status.trim().toLowerCase() !== "draft").map(taskWithDetails);
	const tasks = activeTasks.map(
		({
			filePath: _filePath,
			revision: _revision,
			fieldSources: _fieldSources,
			onStatusChange: _onStatusChange,
			...task
		}) => {
			const milestone = task.milestone ?? "";
			const resolvedMilestone = resolveMilestone.resolveId(milestone) ?? milestone;
			return archivedKeys.has(milestoneKey(resolvedMilestone)) ? { ...task, milestone: undefined } : task;
		},
	);
	// Keep statuses for referenced archives so final-status tasks still satisfy dependencies.
	const dependencyIds = new Set(tasks.flatMap((task) => task.dependencies.map((id) => canonicalTaskId(id))));
	const archivedDependencyStatuses = archivedTasks
		.filter(({ id }) => dependencyIds.has(canonicalTaskId(id)))
		.map(({ id, status }) => ({ id, status }));
	return { activeTasks, tasks, archivedDependencyStatuses };
}

async function loadBrowserSnapshot(
	core: Core,
	version: string,
	sections: BrowserExportSections,
): Promise<BrowserSnapshot> {
	const fs = core.filesystem;
	const config = await fs.loadConfig();
	if (!config) throw new Error("No Backlog.md project found. Run `backlog init` to initialize.");

	// Task exports use active milestone IDs to distinguish them from archived references.
	const activeMilestones = sections.tasks || sections.milestones ? fs.listMilestones() : Promise.resolve([]);
	const [taskData, docs, decisions, milestones] = await Promise.all([
		sections.tasks ? loadPublishedTasks(core, activeMilestones) : undefined,
		sections.docs ? core.listDocuments() : undefined,
		sections.decisions ? core.listDecisions() : undefined,
		sections.milestones ? activeMilestones : undefined,
	]);
	return {
		version,
		config: publishedConfig(config, sections),
		tasks: taskData?.tasks,
		archivedDependencyStatuses: taskData?.archivedDependencyStatuses,
		taskLinks: taskData && (await publishedTaskLinks(core, taskData.activeTasks, config.statuses, docs, decisions)),
		docs: docs?.map(({ recordSource: _, ...doc }) => doc),
		decisions: decisions?.map(({ recordSource: _, ...decision }) => decision),
		milestones,
	};
}

type BrowserAsset = { name: string; contents: Blob };

async function loadBrowserAssets(): Promise<{ html: string; assets: BrowserAsset[] }> {
	if (feature("embedded-browser")) {
		if (!browserBundle.files) throw new Error("The browser bundle has no files.");
		return {
			html: await Bun.file(resolve(import.meta.dir, browserBundle.index)).text(),
			assets: browserBundle.files
				.filter(({ path }) => path !== browserBundle.index)
				.map(({ path }) => ({ name: basename(path), contents: Bun.file(resolve(import.meta.dir, path)) })),
		};
	}

	// Source runs have no embedded bundle. Resolve the build-only plugin at runtime in that case.
	const pluginName = "bun-plugin-tailwind";
	const { default: tailwind }: typeof import("bun-plugin-tailwind") = await import(pluginName);
	const result = await Bun.build({
		entrypoints: [browserBundle.index],
		publicPath: "./",
		minify: true,
		plugins: [tailwind],
		define: { "process.env.NODE_ENV": JSON.stringify("production") },
	});
	const entry = result.outputs.find((file) => file.path === "./index.html");
	if (!entry) throw new Error("The browser bundle has no index.html.");
	return {
		html: await entry.text(),
		assets: result.outputs
			.filter((file) => file !== entry)
			.map((file) => ({ name: basename(file.path), contents: file })),
	};
}

function renderExportPage(html: string, snapshot: BrowserSnapshot, assets: BrowserAsset[]): string {
	const json = JSON.stringify(snapshot).replaceAll("<", "\\u003c");
	const assetNames = new Set(assets.map(({ name }) => name));
	return new HTMLRewriter()
		.on('base[href="/"], script[data-backlog-shell-refresh]', {
			element: (element) => {
				element.remove();
			},
		})
		.on("link[href], script[src]", {
			element: (element) => {
				const attribute = element.tagName === "link" ? "href" : "src";
				const name = basename(element.getAttribute(attribute) ?? "");
				if (assetNames.has(name)) element.setAttribute(attribute, `./${name}`);
			},
		})
		.on("head", {
			element: (element) => {
				element.append(
					`<meta name="robots" content="noindex"><script type="application/json" id="${BROWSER_SNAPSHOT_ID}">${json}</script>`,
					{ html: true },
				);
			},
		})
		.transform(html);
}

export async function exportBrowserSite(
	core: Core,
	directory: string,
	version: string,
	sections: BrowserExportSections,
): Promise<void> {
	const snapshot = await loadBrowserSnapshot(core, version, sections);
	const { html, assets } = await loadBrowserAssets();
	await mkdir(directory, { recursive: true });
	const release = await lockfile.lock(directory, { lockfilePath: resolve(directory, ".backlog-export.lock") });
	try {
		await writeBrowserSite(core.filesystem.backlogDir, directory, snapshot, html, assets);
	} finally {
		await release();
	}
}

async function writeBrowserSite(
	backlogDirectory: string,
	directory: string,
	snapshot: BrowserSnapshot,
	html: string,
	assets: BrowserAsset[],
): Promise<void> {
	const indexPath = resolve(directory, "index.html");
	const indexFile = Bun.file(indexPath);
	const snapshotMarker = `id="${BROWSER_SNAPSHOT_ID}"`;
	if ((await indexFile.exists()) && !(await indexFile.text()).includes(snapshotMarker)) {
		throw new Error(`The destination already contains an index.html outside a Backlog.md export: ${indexPath}`);
	}

	const pruneAttachments = await copyBrowserAttachments(backlogDirectory, directory, snapshot);
	await Promise.all(assets.map(({ name, contents }) => Bun.write(resolve(directory, name), contents)));

	// Swap in the new page only after its assets are available.
	const temporaryIndex = resolve(directory, `.backlog-index-${crypto.randomUUID()}.tmp`);
	try {
		await Bun.write(temporaryIndex, renderExportPage(html, snapshot, assets));
		await rename(temporaryIndex, indexPath);
		await pruneAttachments();
	} finally {
		await rm(temporaryIndex, { force: true });
	}
}
