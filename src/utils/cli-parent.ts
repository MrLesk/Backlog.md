// Capture the parent before parsing and project lookup. The npm launcher identifies itself and its caller.
const parent = process.ppid;
const [launcher, launcherParent] = (process.env.BACKLOG_LAUNCHER ?? "").split(":").map(Number);
const bunScript = !Bun.isStandaloneExecutable && process.env.npm_lifecycle_event === "cli";

export const TERMINATION_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"] as const;
export type TerminationSignal = (typeof TERMINATION_SIGNALS)[number];

export const SIGNAL_EXIT_CODES: Record<TerminationSignal, number> = {
	SIGHUP: 129,
	SIGINT: 130,
	SIGQUIT: 131,
	SIGTERM: 143,
};

const EXIT_CODE_SET = new Set<number>(Object.values(SIGNAL_EXIT_CODES));

/** Only a missing process counts as ended. Permission errors do not imply an exit. */
function isRunning(pid: number | undefined): boolean {
	if (!pid || pid < 1) return true;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code !== "ESRCH";
	}
}

function parentExited(): boolean {
	// POSIX reparents orphans. Windows keeps the original parent ID.
	return process.ppid !== parent || !isRunning(parent);
}

/** A task stream belongs to the subscriber, even when the npm launcher sits between them. */
export function watchStarterExited(): boolean {
	return parentExited() || (launcher === parent && !isRunning(launcherParent));
}

export interface TerminationSignalOptions {
	signals?: readonly TerminationSignal[];
	/** Keep a second Ctrl+C available to force an exit while graceful shutdown runs. */
	allowSecondInterrupt?: boolean;
}

/** Register handlers for termination signals and return a cleanup function that removes them. */
export function onTerminationSignals(
	handler: (signal: TerminationSignal, exitCode: number) => void,
	options: TerminationSignalOptions = {},
): () => void {
	const signals = options.signals ?? TERMINATION_SIGNALS;
	const cleanups: Array<() => void> = [];
	let interruptTimer: ReturnType<typeof setTimeout> | undefined;

	for (const signal of signals) {
		const exitCode = SIGNAL_EXIT_CODES[signal];
		if (signal === "SIGINT" && options.allowSecondInterrupt) {
			if (!bunScript) {
				const listener = () => handler(signal, exitCode);
				process.once("SIGINT", listener);
				cleanups.push(() => process.off("SIGINT", listener));
			} else {
				// bun run can forward a duplicate of the terminal's SIGINT on a later event loop turn.
				const listener = () => {
					interruptTimer = setTimeout(() => {
						interruptTimer = undefined;
						process.off("SIGINT", listener);
					}, 50);
					interruptTimer.unref();
					handler(signal, exitCode);
				};
				process.on("SIGINT", listener);
				cleanups.push(() => {
					if (interruptTimer) {
						clearTimeout(interruptTimer);
						interruptTimer = undefined;
					}
					process.off("SIGINT", listener);
				});
			}
			continue;
		}
		const listener = () => handler(signal, exitCode);
		process.on(signal, listener);
		cleanups.push(() => process.off(signal, listener));
	}

	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}

/** Exit immediately when a termination signal already set the process exit code. */
export function exitIfTerminated(): void {
	if (typeof process.exitCode === "number" && EXIT_CODE_SET.has(process.exitCode)) {
		process.exit(process.exitCode);
	}
}

/** A browser service can outlive its shell. Follow only the launcher that runs the CLI. */
export function onLauncherExit(stop: () => void): () => void {
	// On macOS, launchd (PID 1) can adopt a script or npm binary before this module loads.
	// A service started directly by launchd has neither launcher marker.
	const adoptedByLaunchd = process.platform === "darwin" && parent === 1;
	const npmLauncher = launcher && (launcher === parent || adoptedByLaunchd);
	if (!bunScript && !npmLauncher) return () => {};
	if (adoptedByLaunchd || parentExited()) {
		stop();
		return () => {};
	}

	const timer = setInterval(() => {
		if (!parentExited()) return;
		clearInterval(timer);
		stop();
	}, 1000);
	timer.unref();
	return () => clearInterval(timer);
}
