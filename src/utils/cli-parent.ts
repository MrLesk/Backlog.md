// Capture the parent before parsing and project lookup. The npm launcher identifies itself and its caller.
const parent = process.ppid;
const [launcher, launcherParent] = (process.env.BACKLOG_LAUNCHER ?? "").split(":").map(Number);
const bunScript = !Bun.isStandaloneExecutable && process.env.npm_lifecycle_event === "cli";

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

/** Keep a second Ctrl+C available to force an exit while the browser is stopping. */
export function onBrowserInterrupt(stop: () => void): void {
	if (!bunScript) {
		process.once("SIGINT", stop);
		return;
	}

	// bun run can forward a duplicate of the terminal's SIGINT on a later event loop turn.
	const interrupt = () => {
		setTimeout(() => process.off("SIGINT", interrupt), 50).unref();
		stop();
	};
	process.on("SIGINT", interrupt);
}

/** A browser service can outlive its shell. Follow only the launcher that runs the CLI. */
export function onLauncherExit(stop: () => void): void {
	// On macOS, launchd (PID 1) can adopt a script or npm binary before this module loads.
	// A service started directly by launchd has neither launcher marker.
	const adoptedByLaunchd = process.platform === "darwin" && parent === 1;
	const npmLauncher = launcher && (launcher === parent || adoptedByLaunchd);
	if (!bunScript && !npmLauncher) return;
	if (adoptedByLaunchd || parentExited()) {
		stop();
		return;
	}

	const timer = setInterval(() => {
		if (!parentExited()) return;
		clearInterval(timer);
		stop();
	}, 1000);
	timer.unref();
}
