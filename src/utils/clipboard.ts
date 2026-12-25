export interface Osc52ClipboardTarget {
	copyToClipboard?: (text: string) => boolean;
}

/**
 * Lightweight clipboard utility for copying text to the system clipboard.
 * Emits universal OSC 52 when a TUI screen is provided (supporting SSH, tmux, and containers)
 * alongside macOS (pbcopy), Windows (clip.exe), and Linux (wl-copy/xclip/xsel).
 */
export async function copyToClipboard(text: string, screen?: Osc52ClipboardTarget): Promise<boolean> {
	let osc52Copied = false;
	try {
		osc52Copied = Boolean(screen?.copyToClipboard?.(text));
	} catch {
		osc52Copied = false;
	}
	try {
		const platform = process.platform;

		if (platform === "darwin") {
			const proc = Bun.spawn(["pbcopy"], {
				stdin: "pipe",
			});
			proc.stdin.write(text);
			await proc.stdin.end();
			return (await proc.exited) === 0 || osc52Copied;
		}

		if (platform === "win32") {
			const proc = Bun.spawn(["clip.exe"], {
				stdin: "pipe",
			});
			proc.stdin.write(text);
			await proc.stdin.end();
			return (await proc.exited) === 0 || osc52Copied;
		}

		if (platform === "linux") {
			// Try wl-copy first, then xclip, then xsel
			const commands = ["wl-copy", "xclip -selection clipboard", "xsel --clipboard --input"];
			for (const cmdStr of commands) {
				const cmd = cmdStr.split(" ");
				try {
					const proc = Bun.spawn(cmd, {
						stdin: "pipe",
					});
					proc.stdin.write(text);
					await proc.stdin.end();
					if ((await proc.exited) === 0) return true;
				} catch {}
			}
		}

		return osc52Copied;
	} catch (error) {
		if (process.env.DEBUG) {
			console.error("Clipboard copy failed:", error);
		}
		return osc52Copied;
	}
}
