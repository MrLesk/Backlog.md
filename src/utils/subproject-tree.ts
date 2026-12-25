import type { WorkspaceAncestor } from "../file-system/workspace.ts";

export interface SubprojectTreeNode {
	id: string;
	name?: string;
	parentId?: string;
	ancestors?: WorkspaceAncestor[];
	children?: string[];
	isSuperproject?: boolean;
	hasOwnRecords?: boolean;
	error?: string;
}

export interface ScopeBreadcrumb {
	id?: string;
	name: string;
	href: string;
}

export function isLeafOrRecordProject(project: SubprojectTreeNode): boolean {
	return Boolean(project.error) || !project.isSuperproject || Boolean(project.hasOwnRecords);
}

export function collectDescendantIds<T extends SubprojectTreeNode>(
	projects: readonly T[],
	scopeId: string,
): Set<string> {
	const byId = new Map(projects.map((project) => [project.id, project]));
	const visited = new Set<string>();
	const queue = [...(byId.get(scopeId)?.children ?? [])];

	while (queue.length > 0) {
		const currentId = queue.shift();
		if (!currentId || currentId === scopeId || visited.has(currentId)) continue;
		visited.add(currentId);
		const node = byId.get(currentId);
		if (node?.children?.length) {
			queue.push(...node.children);
		}
	}

	return visited;
}

export function directChildrenOfScope<T extends SubprojectTreeNode>(projects: readonly T[], scopeId?: string): T[] {
	const byId = new Map(projects.map((project) => [project.id, project]));
	if (!scopeId) {
		return projects.filter((project) => !project.parentId || !byId.has(project.parentId));
	}
	const scope = byId.get(scopeId);
	if (!scope?.children?.length) return [];
	return scope.children.map((childId) => byId.get(childId)).filter((item): item is T => item !== undefined);
}

export function descendantProjectsOfScope<T extends SubprojectTreeNode>(projects: readonly T[], scopeId?: string): T[] {
	if (!scopeId) return [...projects];
	const descendants = collectDescendantIds(projects, scopeId);
	return projects.filter((project) => descendants.has(project.id));
}

export function subtreeProjectsOfScope<T extends SubprojectTreeNode>(projects: readonly T[], scopeId?: string): T[] {
	if (!scopeId) return [...projects];
	const scope = projects.find((project) => project.id === scopeId);
	const descendants = descendantProjectsOfScope(projects, scopeId);
	return scope ? [scope, ...descendants] : descendants;
}

export function countLeafReposInSubtree<T extends SubprojectTreeNode>(
	projects: readonly T[],
	scopeId?: string,
): number {
	const descendants = descendantProjectsOfScope(projects, scopeId);
	const leaves = descendants.filter((project) => !project.isSuperproject);
	return leaves.length || descendants.length;
}

export function relativeLineageLabel(
	project: SubprojectTreeNode,
	scopeId?: string,
	byId?: ReadonlyMap<string, { name?: string }>,
): string {
	const displayName = project.name ?? project.id;
	if (project.id === "." || project.id === scopeId) return displayName;
	const ancestors = project.ancestors ?? [];
	if (ancestors.length === 0) return displayName;

	let relativeAncestors = ancestors;
	if (scopeId) {
		const scopeIndex = ancestors.findIndex((item) => item.id === scopeId);
		if (scopeIndex < 0) return displayName;
		relativeAncestors = ancestors.slice(scopeIndex + 1);
	}
	if (relativeAncestors.length === 0) return displayName;

	const prefix = relativeAncestors.map((item) => byId?.get(item.id)?.name ?? item.name);
	return [...prefix, displayName].join(" / ");
}

export function sessionScopeBreadcrumbs<T extends SubprojectTreeNode>(
	projects: readonly T[],
	rootName: string | undefined,
	scopeId?: string,
): ScopeBreadcrumb[] {
	if (!scopeId) return [];
	const byId = new Map(projects.map((project) => [project.id, project]));
	const scope = byId.get(scopeId);
	if (!scope) return [];

	const trail: ScopeBreadcrumb[] = [{ name: rootName || "Overview", href: "/" }];
	for (const ancestor of scope.ancestors ?? []) {
		const resolvedName = byId.get(ancestor.id)?.name ?? ancestor.name;
		trail.push({
			id: ancestor.id,
			name: resolvedName,
			href: `/projects/${encodeURIComponent(ancestor.id)}`,
		});
	}
	trail.push({
		id: scope.id,
		name: scope.name ?? scope.id,
		href: `/projects/${encodeURIComponent(scope.id)}`,
	});
	return trail;
}
