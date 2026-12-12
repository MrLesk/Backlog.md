import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { FileSystem } from "../file-system/operations.ts";
import { parseFrontmatter } from "../markdown/frontmatter.ts";
import { GROMA_ELEMENT_TYPES, type GromaReference } from "../types/groma.ts";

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

function matchingFiles(code: unknown, paths: Set<string>): string[] {
	const matches = new Set<string>();
	if (Array.isArray(code)) {
		for (const source of code) {
			if (paths.has(source?.file)) matches.add(source.file);
		}
	}
	return [...matches];
}

/** Source ownership requires reading every element. Only look it up when the user requests it. */
export async function readGromaElements(
	files: FileSystem,
	references: readonly string[],
	sourcePaths: readonly string[] = [],
): Promise<SavedElement[]> {
	const ids = new Set(references.filter((ref) => !ref.includes("/") && !ref.includes(".")));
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
			const matches = "code" in meta ? matchingFiles(meta.code, paths) : [];
			if (!ids.has(meta.id) && !matches.length) continue;
			elements.push({
				id: meta.id,
				kind,
				title: typeof data.title === "string" ? data.title : meta.id,
				status: typeof data.status === "string" ? data.status : "",
				description: typeof data.description === "string" ? data.description : "",
				body: content.trim(),
				files: matches,
			});
		} catch {
			// A missing or unreadable architecture record must not prevent opening the task.
		}
	}
	return elements;
}
