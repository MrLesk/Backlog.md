import { expect, it } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createTestDirOutsideRepository,
	HAS_PSEUDO_TERMINAL,
	initializeFilesystemTestProject,
	runCliInPseudoTerminal,
	safeCleanup,
} from "./test-utils.ts";

it.skipIf(!HAS_PSEUDO_TERMINAL)(
	"moves only the selected project's decision through the workspace terminal",
	async () => {
		const root = await createTestDirOutsideRepository("workspace-record-tui");
		try {
			const manifest = join(root, "team.yml");
			await writeFile(manifest, "projects:\n  api:\n    path: api\n  web:\n    path: web\n");
			const projects: Core[] = [];
			for (const name of ["api", "web"]) {
				const directory = join(root, name);
				await mkdir(directory);
				const core = new Core(directory);
				await initializeFilesystemTestProject(core, name);
				await core.createDecisionFromInput({ title: `Rule for ${name}` });
				projects.push(core);
			}
			const workspace = await openWorkspaceRecords(manifest);
			await workspace.createDecisionFromInput({ title: "Shared rule" });

			const down = "\u001b[B";
			const session = await runCliInPseudoTerminal(
				getTestCliPath(),
				["workspace", "browse", "--file", manifest],
				root,
				{ question: "Move a project decision to the workspace", keys: `${down.repeat(4)}\r` },
				{ question: "Source project", keys: `${down}\r` },
				{ question: "Rule for web", keys: "\r" },
				{ question: "from web to this workspace?", keys: "y" },
				{ question: "Moved web/decision-1 to workspace decision-2", keys: down.repeat(5) },
				{ question: "● Quit", keys: "\r" },
			);
			expect(session.timedOut, session.output).toBe(false);
			expect(session.exitCode, session.output).toBe(0);
			expect((await projects[0]?.getDecision("decision-1"))?.title).toBe("Rule for api");
			expect(await projects[1]?.getDecision("decision-1")).toBeNull();
			expect((await workspace.getDecision("decision-1"))?.title).toBe("Shared rule");
			expect((await workspace.getDecision("decision-2"))?.title).toBe("Rule for web");
		} finally {
			await safeCleanup(root);
		}
	},
	30_000,
);
