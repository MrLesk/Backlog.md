import { expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { addConfiguredSubprojects } from "../file-system/workspace.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createTestDirOutsideRepository,
	HAS_PSEUDO_TERMINAL,
	initializeFilesystemTestProject,
	runCliInPseudoTerminal,
	safeCleanup,
} from "./test-utils.ts";

it.skipIf(!HAS_PSEUDO_TERMINAL)(
	"switches Kanban -> Tasks -> Overview via Tab / Shift+Tab and adds a project from Workspace Overview",
	async () => {
		const root = await createTestDirOutsideRepository("workspace-3tab-pty");
		try {
			const apiDir = join(root, "api");
			const authDir = join(root, "auth-api");
			await mkdir(apiDir, { recursive: true });
			await mkdir(authDir, { recursive: true });

			const api = new Core(apiDir);
			await initializeFilesystemTestProject(api, "Core API");
			const created = await api.createTaskFromInput({ title: "Handle webhook retries", status: "In Progress" });
			await api.updateTaskFromInput(
				created.task.id,
				{ askQuestion: { body: "Which backoff jitter?", author: "@agent" } },
				false,
				{ includeCrossBranch: false },
			);

			const auth = new Core(authDir);
			await initializeFilesystemTestProject(auth, "Auth Service");

			await mkdir(join(root, "backlog"), { recursive: true });
			const configPath = join(root, "backlog", "config.yml");
			await writeFile(configPath, "project_name: Acme Workspace\nprojects:\n  - ./api\n");

			// Start on api's Kanban tab via --project, then Tab -> Tasks, Shift+Tab twice -> Overview -> [A] Add ./auth-api.
			const session = await runCliInPseudoTerminal(
				getTestCliPath(),
				["board", "--project", "api"],
				root,
				{ question: "Filters", keys: "\t" },
				{ question: "Demote", keys: "\x1b[Z\x1b[Z" },
				{ question: "WAITING", keys: "a" },
				{ question: "Relative", keys: "./auth-api\r" },
				{ question: "Added", keys: "q" },
			);
			expect(session.timedOut, session.output).toBe(false);
			expect(session.exitCode, session.output).toBe(0);
			expect(session.output).toContain("WAITING");
			expect(session.output).toContain("[2]Kanban");
			expect(session.output).toContain("[3]Tasks");
			expect(await readFile(configPath, "utf8")).toContain("./auth-api");
		} finally {
			await safeCleanup(root);
		}
	},
	30_000,
);

it.skipIf(!HAS_PSEUDO_TERMINAL)(
	"opens a parent project's own board with --project and switches from a leaf board to the parent or root project's own tasks",
	async () => {
		const root = await createTestDirOutsideRepository("workspace-switch-pty");
		try {
			const commerce = join(root, "commerce");
			const shop = join(commerce, "shop");
			await mkdir(shop, { recursive: true });
			for (const [dir, name, title] of [
				[root, "Acme", "Roadmap"],
				[commerce, "Commerce", "Pricing"],
				[shop, "Shop", "Storefront"],
			] as const) {
				const core = new Core(dir);
				await initializeFilesystemTestProject(core, name);
				await core.createTaskFromInput({ title });
			}
			await addConfiguredSubprojects(commerce, ["./shop"]);
			await addConfiguredSubprojects(root, ["./commerce"]);

			const parentBoard = await runCliInPseudoTerminal(getTestCliPath(), ["board", "--project", "commerce"], root, {
				question: "[R]",
				keys: "q",
			});
			expect(parentBoard.timedOut, parentBoard.output).toBe(false);
			expect(parentBoard.exitCode, parentBoard.output).toBe(0);
			expect(parentBoard.output).toContain("Pricing");
			expect(parentBoard.output).not.toContain("Storefront");

			for (const [keys, title] of [
				["k", "Pricing"],
				["kk", "Roadmap"],
			] as const) {
				const session = await runCliInPseudoTerminal(
					getTestCliPath(),
					["board", "--project", "shop"],
					root,
					{ question: "[R]", keys: "r" },
					{ question: "Switch", keys: `${keys}\r` },
					{ question: title, keys: "q" },
				);
				expect(session.timedOut, session.output).toBe(false);
				expect(session.exitCode, session.output).toBe(0);
				expect(session.output).toContain(title);
			}
		} finally {
			await safeCleanup(root);
		}
	},
	30_000,
);

it.skipIf(!HAS_PSEUDO_TERMINAL)(
	"starts backlog board on Workspace Overview, asks which project Tab opens, and Enter drills into nested workspaces",
	async () => {
		const root = await createTestDirOutsideRepository("workspace-nested-pty");
		try {
			const shopFeDir = join(root, "commerce", "shop-fe");
			await mkdir(shopFeDir, { recursive: true });
			const shopFe = new Core(shopFeDir);
			await initializeFilesystemTestProject(shopFe, "Shop Storefront");
			await shopFe.createTaskFromInput({ title: "Render cart summary", status: "In Progress" });

			await mkdir(join(root, "commerce", "backlog"), { recursive: true });
			await writeFile(
				join(root, "commerce", "backlog", "config.yml"),
				"project_name: Commerce\nprojects:\n  - ./shop-fe\n",
			);
			await mkdir(join(root, "backlog"), { recursive: true });
			await writeFile(join(root, "backlog", "config.yml"), "project_name: Acme Platform\nprojects:\n  - ./commerce\n");

			const tabSession = await runCliInPseudoTerminal(
				getTestCliPath(),
				["board"],
				root,
				{ question: "PROJECTS", keys: "\t" },
				// The list shows Projects Home, the Acme Platform root, then Shop Storefront. Match "Switch" only:
				// the terminal draws the title's space as a cursor move, so the stripped output reads "SwitchProject".
				{ question: "Switch", keys: "jj\r" },
				// The project ID is also in the overview. Wait for the board shortcut before quitting.
				{ question: "[R]", keys: "q" },
			);
			expect(tabSession.timedOut, tabSession.output).toBe(false);
			expect(tabSession.exitCode, tabSession.output).toBe(0);
			expect(tabSession.output).toContain("(shop-fe)");
			expect(tabSession.output).toContain("Shop Storefront (shop-fe) - Kanban");

			const drillSession = await runCliInPseudoTerminal(
				getTestCliPath(),
				["overview"],
				root,
				{ question: "PROJECTS", keys: "\r" },
				{ question: "Bksp", keys: "\r" },
				{ question: "[R]", keys: "q" },
			);
			expect(drillSession.timedOut, drillSession.output).toBe(false);
			expect(drillSession.exitCode, drillSession.output).toBe(0);
			expect(drillSession.output).toContain("(shop-fe)");
			expect(drillSession.output).toContain("[R]");
		} finally {
			await safeCleanup(root);
		}
	},
	30_000,
);
