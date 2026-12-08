import { describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chooseGromaPackageManager, inferBacklogInstallSource } from "../server/groma-plugin.ts";
import {
	BACKLOG_GROMA_DARK_THEME_ID,
	BACKLOG_GROMA_LIGHT_THEME_ID,
	writeEphemeralGromaThemes,
} from "../server/groma-themes.ts";
import { BacklogServer } from "../server/index.ts";

describe("Groma installer detection and ephemeral Backlog themes", () => {
	it("infers Backlog install source from executable paths and chooses global Groma installer", () => {
		expect(inferBacklogInstallSource(["/Users/alex/.bun/install/global/node_modules/backlog.md/bin/backlog"])).toBe(
			"bun",
		);
		expect(inferBacklogInstallSource(["/usr/local/lib/node_modules/backlog.md/dist/cli.js"])).toBe("npm");
		expect(inferBacklogInstallSource(["/opt/homebrew/Cellar/backlog-md/1.57.4/bin/backlog"])).toBe("brew");
		expect(inferBacklogInstallSource(["/$bunfs/root/backlog", "/usr/local/bin/backlog"])).toBe("binary");

		expect(chooseGromaPackageManager("npm", (cmd) => cmd === "bun" || cmd === "npm")).toBe("npm");
		expect(chooseGromaPackageManager("bun", (cmd) => cmd === "bun" || cmd === "npm")).toBe("bun");
		// Homebrew Backlog installs fall back to bun or npm on PATH because groma.md is distributed via npm/Bun.
		expect(chooseGromaPackageManager("brew", (cmd) => cmd === "npm")).toBe("npm");
		expect(chooseGromaPackageManager("brew", () => false)).toBeNull();
	});

	it("writes complete 6-digit hex Backlog light and dark theme JSON files and cleans them up", async () => {
		const ephemeral = await writeEphemeralGromaThemes();
		try {
			const [lightFile, darkFile] = ephemeral.files;
			expect(lightFile.endsWith(`${BACKLOG_GROMA_LIGHT_THEME_ID}.theme.json`)).toBe(true);
			expect(darkFile.endsWith(`${BACKLOG_GROMA_DARK_THEME_ID}.theme.json`)).toBe(true);

			const light = JSON.parse(await readFile(lightFile, "utf8"));
			const dark = JSON.parse(await readFile(darkFile, "utf8"));
			expect(light.scheme).toBe("light");
			expect(light.palette.paper).toBe("#FFFFFF");
			expect(light.palette.ink).toBe("#0E3149");
			expect(dark.scheme).toBe("dark");
			expect(dark.palette.paper).toBe("#0D1A26");
			expect(dark.palette.highlight).toBe("#00C0C9");
		} finally {
			await ephemeral.cleanup();
		}
		expect(existsSync(ephemeral.directory)).toBe(false);
	});

	it("reports Groma CLI and initialization status and blocks global install on non-loopback servers", async () => {
		const projectDir = await mkdtemp(join(tmpdir(), "backlog-groma-server-"));
		const previousGromaBin = process.env.GROMA_BIN;
		const loopbackServer = new BacklogServer(projectDir);
		const lanServer = new BacklogServer(projectDir);
		try {
			await mkdir(join(projectDir, "backlog"), { recursive: true });
			await writeFile(join(projectDir, "backlog", "config.yml"), 'project_name: "Demo"\n', "utf8");

			process.env.GROMA_BIN = "none";
			await loopbackServer.start(0, false, { hostname: "127.0.0.1", address: "127.0.0.1" });
			const loopbackPort = loopbackServer.getPort();
			if (loopbackPort === null) throw new Error("Expected loopback server port");

			const missingRes = await fetch(`http://127.0.0.1:${loopbackPort}/api/groma/status`);
			expect(missingRes.status).toBe(200);
			const missingStatus = (await missingRes.json()) as {
				cliInstalled: boolean;
				architectureInitialized: boolean;
				canInstall: boolean;
			};
			expect(missingStatus.cliInstalled).toBe(false);
			expect(missingStatus.architectureInitialized).toBe(false);
			expect(missingStatus.canInstall).toBe(true);

			await mkdir(join(projectDir, "groma"), { recursive: true });
			await writeFile(join(projectDir, "groma", "index.md"), "# Architecture\n", "utf8");
			process.env.GROMA_BIN = process.execPath;

			const readyRes = await fetch(`http://127.0.0.1:${loopbackPort}/api/groma/status`);
			const readyStatus = (await readyRes.json()) as {
				cliInstalled: boolean;
				architectureInitialized: boolean;
			};
			expect(readyStatus.cliInstalled).toBe(true);
			expect(readyStatus.architectureInitialized).toBe(true);

			await lanServer.start(0, false, { hostname: "0.0.0.0", address: "0.0.0.0" });
			const lanPort = lanServer.getPort();
			if (lanPort === null) throw new Error("Expected LAN server port");
			const forbiddenInstall = await fetch(`http://127.0.0.1:${lanPort}/api/groma/install`, { method: "POST" });
			expect(forbiddenInstall.status).toBe(403);
		} finally {
			if (previousGromaBin === undefined) delete process.env.GROMA_BIN;
			else process.env.GROMA_BIN = previousGromaBin;
			await loopbackServer.stop();
			await lanServer.stop();
			await rm(projectDir, { recursive: true, force: true });
		}
	});
});
