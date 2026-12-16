import { existsSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import type { FileSystem } from "../file-system/operations.ts";
import { GitOperations } from "../git/operations.ts";
import { parseFrontmatter } from "../markdown/frontmatter.ts";
import { GROMA_ELEMENT_TYPES, GROMA_FLOW_TYPE, type GromaReference } from "../types/groma.ts";
import { classifyTaskReference, isBareName, type TaskReference } from "./task-references.ts";

function gromaDirectory(projectDir: string): string | undefined {
	return ["groma", ".groma"].find(
		(dir) => existsSync(join(projectDir, dir, "config.json")) || existsSync(join(projectDir, dir, "index.md")),
	);
}

export function directoryHasGroma(projectDir: string): boolean {
	return gromaDirectory(projectDir) !== undefined;
}

interface SavedElement extends GromaReference {
	title: string;
	status: string;
	description: string;
	body: string;
	files: string[];
}

function sourceFiles(code: unknown): string[] {
	const matches = new Set<string>();
	if (Array.isArray(code)) {
		for (const source of code) {
			if (typeof source?.file === "string") matches.add(source.file);
		}
	}
	return [...matches];
}

async function addRenamedPaths(files: FileSystem, paths: Set<string>, matchedIds: Set<string>): Promise<void> {
	const missing = [...paths].filter(
		(path) =>
			!matchedIds.has(path) &&
			!isAbsolute(path) &&
			!path.split(/[\\/]/).includes("..") &&
			!existsSync(join(files.rootDir, path)),
	);
	if (!missing.length) return;
	const git = new GitOperations(files.rootDir, null, () => files.loadConfig());
	// Git is optional. Exact saved links still work in an empty or unavailable checkout.
	const renamed = await git.renamedFiles(missing).catch(() => []);
	for (const file of renamed) {
		if (existsSync(join(files.rootDir, file))) paths.add(file);
	}
}

/** Source ownership requires reading every element. Only look it up when the user requests it. */
export async function readGromaElements(
	files: FileSystem,
	references: readonly string[],
	sourcePaths: readonly string[] = [],
): Promise<SavedElement[]> {
	const ids = new Set(references.filter(isBareName));
	const paths = new Set(sourcePaths);
	if (!ids.size && !paths.size) return [];
	const directory = gromaDirectory(files.rootDir);
	if (!directory) return [];

	const elements: SavedElement[] = [];
	const concepts = new Bun.Glob("{actors,externals,systems}/**/*.md");
	for await (const path of concepts.scan({ cwd: join(files.rootDir, directory) })) {
		// Systems and containers use <id>/system.md and <id>/container.md. Other elements use <id>.md.
		if (!paths.size && !ids.has(basename(path, ".md")) && !ids.has(basename(dirname(path)))) continue;
		try {
			const { data, content } = parseFrontmatter(await files.readProjectFileText(join(directory, path)));
			const kind = typeof data.type === "string" && GROMA_ELEMENT_TYPES.get(data.type);
			const meta = data.groma;
			if (!kind || !meta || typeof meta !== "object" || !("id" in meta) || typeof meta.id !== "string") continue;
			if (!paths.size && !ids.has(meta.id)) continue;
			elements.push({
				id: meta.id,
				kind,
				title: typeof data.title === "string" ? data.title : meta.id,
				status: typeof data.status === "string" ? data.status : "",
				description: typeof data.description === "string" ? data.description : "",
				body: content.trim(),
				files: paths.size && "code" in meta ? sourceFiles(meta.code) : [],
			});
		} catch {
			// A missing or unreadable architecture record must not prevent opening the task.
		}
	}
	if (!paths.size) return elements;

	// An extensionless file at the project root can look like an ID. Resolve exact IDs first.
	const matchedIds = new Set(elements.filter((element) => ids.has(element.id)).map((element) => element.id));
	await addRenamedPaths(files, paths, matchedIds);
	for (const element of elements) {
		element.files = element.files.filter((file) => paths.has(file));
	}
	return elements.filter((element) => ids.has(element.id) || element.files.length);
}

interface SavedFlow {
	id: string;
	title: string;
	description: string;
	/** The flow's Markdown: its overview and its table of steps. */
	body: string;
}

/** The saved flows a task's references name. Groma stores each flow at flows/<id>.md, so no scan is needed. */
export async function readGromaFlows(files: FileSystem, references: readonly string[]): Promise<SavedFlow[]> {
	const directory = gromaDirectory(files.rootDir);
	if (!directory) return [];
	const flows: SavedFlow[] = [];
	// A bare name has no "/" or ".", so its file name cannot lead out of the flows folder.
	for (const id of new Set(references.filter(isBareName))) {
		const path = join(directory, "flows", `${id}.md`);
		if (!existsSync(join(files.rootDir, path))) continue;
		try {
			const { data, content } = parseFrontmatter(await files.readProjectFileText(path));
			const meta = data.groma;
			if (data.type !== GROMA_FLOW_TYPE || !meta || typeof meta !== "object" || !("id" in meta) || meta.id !== id) {
				continue;
			}
			flows.push({
				id,
				title: typeof data.title === "string" ? data.title : id,
				description: typeof data.description === "string" ? data.description : "",
				body: content.trim(),
			});
		} catch {
			// A missing or unreadable architecture record must not prevent opening the task.
		}
	}
	return flows;
}

/** The kind of each of a task's references, after reading what the checkout holds under its bare names. */
export async function readTaskReferences(files: FileSystem, references: readonly string[]): Promise<TaskReference[]> {
	const [savedElements, savedFlows] = await Promise.all([
		readGromaElements(files, references),
		readGromaFlows(files, references),
	]);
	const elements = savedElements.map(({ id, kind }) => ({ id, kind }));
	const flows = savedFlows.map((flow) => flow.id);
	const rootFiles = references.filter((value) => isBareName(value) && existsSync(join(files.rootDir, value)));
	return references.map((value) => classifyTaskReference(value, { elements, flows, rootFiles }));
}
