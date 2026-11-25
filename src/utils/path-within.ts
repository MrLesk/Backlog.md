import { isAbsolute, relative, sep } from "node:path";

/**
 * Whether `target` lies inside the folder `root`: below it, not the folder itself. The paths are compared as written,
 * so pass both through realpath first when a symbolic link must not lead outside the folder.
 */
export function isWithin(root: string, target: string): boolean {
	const fromRoot = relative(root, target);
	return fromRoot !== "" && fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot);
}
