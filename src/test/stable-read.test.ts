import { afterEach, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";
import { mkdir, readFile, rename, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { MOVE_LOCK_STALE_MS } from "../file-system/stable-read.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
let core: Core;
let boardFile: string;

/** The file keeps its name. A temporary file takes its place, as in every save. */
async function save(path: string, change: (text: string) => string) {
	const text = await readFile(path, "utf8");
	await core.fs.writeRecordIfUnchanged(path, text, change(text), "Task TASK-1");
}

/** A read notices a change by the new time of the folder. Some file systems store times in steps of several milliseconds,
 * so a change right after another one can be invisible. */
const waitForNewFolderTime = () => Bun.sleep(20);

const addLabel = (label: string) => (text: string) => text.replace("labels: []", `labels: [${label}]`);

/** A second project in its own Git repository. `folders` are links in it that lead to the same folders of TEST_DIR. */
async function createLinkedProject(folders: string[]) {
	const root = join(TEST_DIR, "linked-project");
	await $`git init ${root}`.quiet();
	for (const folder of folders) {
		await mkdir(dirname(join(root, folder)), { recursive: true });
		await symlink(join(TEST_DIR, folder), join(root, folder), "junction");
	}
	return root;
}

async function setFilesystemOnly() {
	const config = await core.fs.loadConfig();
	if (!config) throw new Error("Expected a project configuration");
	await core.fs.saveConfig({ ...config, filesystemOnly: true });
	return TEST_DIR;
}

describe("reading records while other programs change them", () => {
	// TASK-1 is on the board and TASK-2 is in the archive. On the branch "other" both have the label "other".
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-stable-read");
		await mkdir(TEST_DIR, { recursive: true });
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		core = new Core(TEST_DIR);
		await initializeTestProject(core, "Busy project", true);
		await core.createTaskFromInput({ title: "On the board" }, false);
		await core.createTaskFromInput({ title: "Archived" }, false);
		await core.archiveTask("2", false);
		const { activeTasks, archivedTasks } = await core.fs.readWorkingCopyTaskLists();
		const files = [...activeTasks, ...archivedTasks].map((task) => task.filePath ?? "");
		boardFile = files[0] ?? "";
		await $`git add backlog && git commit -m "Two tasks" && git switch -c other`.cwd(TEST_DIR).quiet();
		for (const file of files) await save(file, addLabel("other"));
		await $`git commit -am "Label both tasks" && git switch main`.cwd(TEST_DIR).quiet();
	});

	afterEach(async () => {
		setSystemTime();
		delete process.env.GIT_INDEX_FILE;
		await safeCleanup(TEST_DIR);
	});

	/**
	 * Every attempt to read the tasks reads the board first, then lets another program make its change, and reads the
	 * archive last. So an attempt that is accepted by mistake has the board from before the change. No change here may make
	 * the read wait until its time limit.
	 */
	async function readDuring(change: (attempt: number) => Promise<unknown>) {
		const listTasks = core.fs.listTasks.bind(core.fs);
		const listArchivedTasks = core.fs.listArchivedTasks.bind(core.fs);
		let attempts = 0;
		let changed: Promise<unknown> = Promise.resolve();
		core.fs.listTasks = async (...args) => {
			const tasks = listTasks(...args);
			changed = tasks.then(waitForNewFolderTime).then(() => change(++attempts));
			await changed;
			return tasks;
		};
		core.fs.listArchivedTasks = async (...args) => {
			await changed;
			return listArchivedTasks(...args);
		};
		const start = performance.now();
		const { activeTasks, archivedTasks } = await core.fs.readWorkingCopyTaskLists();
		expect(performance.now() - start).toBeLessThan(MOVE_LOCK_STALE_MS);
		Object.assign(core.fs, { listTasks, listArchivedTasks });
		return { attempts, tasks: [...activeTasks, ...archivedTasks].map(({ id, labels }) => [id, ...labels].join(" ")) };
	}

	// Git replaces the files in the checkout that has them. Every project here must watch that one, the repository of
	// TEST_DIR, and no other.
	const bothTasks = ["TASK-1 other", "TASK-2 other"];
	it.each<[string, () => Promise<string>, string[]]>([
		["the records are in the repository of the project", async () => TEST_DIR, bothTasks],
		["filesystem_only is true", setFilesystemOnly, bothTasks],
		["the backlog folder is a link", () => createLinkedProject(["backlog"]), bothTasks],
		["only the archive is a link", () => createLinkedProject(["backlog/archive"]), ["TASK-2 other"]],
	])("starts again when Git pulls commits, but not after saves, when %s", async (_, createProject, tasks) => {
		core = new Core(await createProject());
		const pull = await readDuring(async (attempt) => {
			if (attempt === 1) await $`git merge --ff-only other`.cwd(TEST_DIR).quiet();
		});
		expect(pull).toEqual({ attempts: 2, tasks });

		const saves = await readDuring((attempt) => save(boardFile, (text) => `${text}\nSave ${attempt}\n`));
		expect(saves).toEqual({ attempts: 1, tasks });
	});

	it.each<[string, () => Promise<unknown>]>([
		["cannot read the repository", () => writeFile(join(TEST_DIR, ".git", "config"), "[broken")],
		[
			"was killed and left its lock behind",
			async () => {
				const lock = join(TEST_DIR, ".git", "index.lock");
				const longAgo = new Date(Date.now() - 2 * MOVE_LOCK_STALE_MS);
				await writeFile(lock, "");
				await utimes(lock, longAgo, longAgo);
			},
		],
	])("starts again after a save when filesystem_only is true and Git %s", async (_, breakGit) => {
		core = new Core(await setFilesystemOnly());
		await breakGit();
		const read = await readDuring(async (attempt) => {
			if (attempt === 1) await save(boardFile, addLabel("saved"));
		});
		expect(read).toEqual({ attempts: 2, tasks: ["TASK-1 saved", "TASK-2"] });
	});

	it("does not wait until a commit editor is closed when filesystem_only is true", async () => {
		core = new Core(await setFilesystemOnly());
		const read = await readDuring(async (attempt) => {
			if (attempt > 1) return;
			// `git commit -a` holds the lock while its editor is open.
			await writeFile(join(TEST_DIR, ".git", "index.lock"), "");
			// Moves the clock, so that the test does not have to wait.
			setTimeout(() => setSystemTime(Date.now() + 3_000), 50);
		});
		expect(read).toEqual({ attempts: 2, tasks: ["TASK-1", "TASK-2"] });
	});

	it.each([false, true])("does not wait for the commit whose hook runs it, with filesystem_only %s", async (value) => {
		core = new Core(value ? await setFilesystemOnly() : TEST_DIR);
		// `git commit -a` holds the lock while its hook runs, and tells the hook to use this file as the index.
		const lock = join(TEST_DIR, ".git", "index.lock");
		await writeFile(lock, "");
		process.env.GIT_INDEX_FILE = lock;
		expect(await readDuring(async () => {})).toEqual({ attempts: 1, tasks: ["TASK-1", "TASK-2"] });
	});

	it("starts again when Git pulls commits into a linked backlog folder while a hook of the project runs", async () => {
		const root = await createLinkedProject(["backlog"]);
		core = new Core(root);
		process.env.GIT_INDEX_FILE = join(root, ".git", "index");
		const read = await readDuring(async (attempt) => {
			// The pull is not part of the hook.
			delete process.env.GIT_INDEX_FILE;
			if (attempt === 1) await $`git merge --ff-only other`.cwd(TEST_DIR).quiet();
		});
		expect(read).toEqual({ attempts: 2, tasks: ["TASK-1 other", "TASK-2 other"] });
	});

	it("has a record that the file system leaves out of a listing, because it is saved at that moment", async () => {
		const scan = Bun.Glob.prototype.scan;
		let saved = false;
		const listing = spyOn(Bun.Glob.prototype, "scan").mockImplementation(async function* (this: Bun.Glob, options) {
			for await (const name of scan.call(this, options)) {
				if (saved || name !== basename(boardFile)) {
					yield name;
					continue;
				}
				saved = true;
				await waitForNewFolderTime();
				await save(boardFile, (text) => `${text}\nSaved\n`);
			}
		});
		try {
			const { activeTasks } = await core.fs.readWorkingCopyTaskLists();
			expect(saved).toBe(true);
			expect(activeTasks.map(({ id }) => id)).toEqual(["TASK-1"]);
		} finally {
			listing.mockRestore();
		}
	});

	it("accepts the second attempt when a record is saved and committed during every attempt", async () => {
		const read = await readDuring(async (attempt) => {
			await save(boardFile, (text) => `${text}\nSave ${attempt}\n`);
			await $`git commit -am ${`Save ${attempt}`}`.cwd(TEST_DIR).quiet();
		});
		expect(read).toEqual({ attempts: 2, tasks: ["TASK-1", "TASK-2"] });
	});

	it("waits for a Git command that is still running after the attempt, and keeps the result", async () => {
		const lock = join(TEST_DIR, ".git", "index.lock");
		const read = await readDuring(async () => {
			await writeFile(lock, "");
			setTimeout(() => void rm(lock, { force: true }), 100);
		});
		expect(read).toEqual({ attempts: 1, tasks: ["TASK-1", "TASK-2"] });
	});

	it("starts again every time Git switches the branch", async () => {
		const read = await readDuring(async (attempt) => {
			if (attempt === 1) await $`git switch other`.cwd(TEST_DIR).quiet();
			if (attempt === 2) await $`git switch main`.cwd(TEST_DIR).quiet();
		});
		expect(read).toEqual({ attempts: 3, tasks: ["TASK-1", "TASK-2"] });
	});

	it("starts again when a record is removed, also after an attempt that took longer than the time limit", async () => {
		const read = await readDuring(async (attempt) => {
			if (attempt > 1) return;
			await rm(boardFile);
			setSystemTime(Date.now() + MOVE_LOCK_STALE_MS + 1);
		});
		expect(read).toEqual({ attempts: 2, tasks: ["TASK-2"] });
	});

	it("starts again when Git pulls commits after an attempt in which a file was removed", async () => {
		const note = join(core.fs.tasksDir, "note.md");
		await writeFile(note, "");
		const read = await readDuring(async (attempt) => {
			if (attempt === 1) await rm(note);
			if (attempt === 2) await $`git merge --ff-only other`.cwd(TEST_DIR).quiet();
		});
		expect(read).toEqual({ attempts: 3, tasks: ["TASK-1 other", "TASK-2 other"] });
	});

	it("starts again when a document is moved out of a subfolder", async () => {
		const file = join(core.fs.docsDir, "guides", "setup.md");
		await Bun.write(file, "---\nid: doc-1\ntitle: Setup\n---\n");
		const listStoredDocuments = core.fs.listStoredDocuments.bind(core.fs);
		let attempts = 0;
		core.fs.listStoredDocuments = async (...args) => {
			const documents = await listStoredDocuments(...args);
			if (++attempts === 1) {
				await waitForNewFolderTime();
				await rename(file, join(core.fs.docsDir, "setup.md"));
			}
			return documents;
		};
		expect((await core.readLibrary()).documents.map(({ path }) => path)).toEqual(["setup.md"]);
		expect(attempts).toBe(2);
	});
});
