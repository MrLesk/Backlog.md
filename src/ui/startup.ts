let onOpen: (() => void) | undefined;

/** A command may print results instead of opening a UI. Defer startup until a real screen or server opens. */
export function onUiOpen(prepare: () => void): void {
	onOpen = prepare;
}

/** One CLI session can create many screens. Only the first needs startup work. */
export function runUiStartup(): void {
	const prepare = onOpen;
	onOpen = undefined;
	prepare?.();
}
