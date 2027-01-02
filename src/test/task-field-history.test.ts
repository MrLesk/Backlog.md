import { afterEach, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";
import { mkdir, rename, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { getAcceptanceCriteriaProgressCounts, loadTaskDetail, loadTaskListItems } from "../core/task-detail.ts";
import { taskRevision } from "../core/task-fields.ts";
import { readProjectTaskList } from "../core/workspace.ts";
import { parseTask } from "../markdown/parser.ts";
import * as sections from "../markdown/structured-sections.ts";
import type { SearchResultType, WorkflowHistoryEntry } from "../types/index.ts";
import { RecordChangedError } from "../utils/revision.ts";
import { formatUtcTimestamp } from "../utils/utc-timestamp.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

describe("actual changes in task history", () => {
	let dir: string;
	let path: string;
	let now: number;
	let core: Core;
	async function commit(minutes: number, status: string, labels: string[] = [], body = "Base", fieldTime?: string) {
		const date = new Date(now + minutes * 60_000).toISOString();
		const stamp = fieldTime ? `field_updated_at:\n  status: '${fieldTime}'\n` : "";
		await Bun.write(
			path,
			`---
id: TASK-1
title: History
status: ${status}
labels: ${JSON.stringify(labels)}
created_date: '2025-01-02T03:04:05Z'
${stamp}---

${body}
`,
		);
		await $`git add backlog`.cwd(dir).quiet();
		await $`git commit -m ${String(minutes)}`
			.cwd(dir)
			.env({ ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date })
			.quiet();
	}

	beforeEach(async () => {
		dir = createUniqueTestDir("field-history");
		await mkdir(dir, { recursive: true });
		await $`git init -b main`.cwd(dir).quiet();
		core = new Core(dir);
		await initializeTestProject(core, "History", true);
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: false });
		path = join(core.fs.tasksDir, "task-1 - History.md");
		now = Date.now() - 3_600_000;
		await commit(0, "To Do");
		await $`git switch -c feature`.cwd(dir).quiet();
	});

	afterEach(async () => {
		setSystemTime();
		core.disposeContentStore();
		await safeCleanup(dir);
	});

	it("refuses an edit when the checkout switches during fetch even if the task is identical", async () => {
		const config = await core.fs.loadConfig();
		const task = await core.getTask("1");
		if (!config || !task) throw new Error("Missing local task or configuration");
		await core.fs.saveConfig({ ...config, remoteOperations: true });
		const fetch = spyOn(core.gitOps, "fetch").mockImplementation(async () => {
			await $`git switch main`.cwd(dir).quiet();
		});
		try {
			await expect(
				core.editTaskOrDraft("TASK-1", { title: "Edited", expectedRevision: taskRevision(task) }, false),
			).rejects.toThrow("checkout changed");
			expect(fetch).toHaveBeenCalledTimes(1);
			expect((await core.fs.loadTask("1"))?.fileRevision).toBe(task.fileRevision);
		} finally {
			fetch.mockRestore();
		}
	});

	it("keeps the local archive refusal when another branch supplies the displayed contents", async () => {
		await mkdir(core.fs.archiveTasksDir, { recursive: true });
		const archived = join(core.fs.archiveTasksDir, "task-1 - History.md");
		await rename(path, archived);
		path = archived;
		await commit(1, "To Do");
		await $`git branch local-archive`.cwd(dir).quiet();
		await commit(
			2,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nBranch text\n<!-- SECTION:DESCRIPTION:END -->",
		);
		await $`git switch local-archive`.cwd(dir).quiet();

		expect(await core.getTask("1")).toMatchObject({ description: "Branch text", source: "archived" });
		await expect(core.demoteTask("1", false)).rejects.toThrow("backlog task restore TASK-1");
	});

	async function trackLibraryReads() {
		await Bun.write(join(core.fs.docsDir, "guide.md"), "---\nid: doc-4\ntitle: History guide\n---\n");
		await Bun.write(
			join(core.fs.decisionsDir, "rule.md"),
			"---\nid: decision-9\ntitle: History rule\nstatus: accepted\n---\n",
		);
		const active = spyOn(core.fs, "listDocuments");
		const stored = spyOn(core.fs, "listStoredDocuments");
		const decisions = spyOn(core.fs, "listDecisions");
		return () => ({
			documents: active.mock.calls.length + stored.mock.calls.length,
			decisions: decisions.mock.calls.length,
		});
	}

	it("lists and opens an unlinked task before a caller requests the full store", async () => {
		const reads = await trackLibraryReads();
		const [task] = await core.queryTasks();
		if (!task) throw new Error("Missing task");
		expect((await loadTaskDetail(core, task)).readiness.isReady).toBe(true);
		expect(reads()).toEqual({ documents: 0, decisions: 0 });

		const store = await core.getContentStore();
		expect(store.getDocuments().map((doc) => doc.title)).toEqual(["History guide"]);
		expect(store.getDecisions().map((decision) => decision.title)).toEqual(["History rule"]);
		expect(reads()).toEqual({ documents: 1, decisions: 1 });
	});

	for (const type of ["task", "document", "decision", "all"] as const) {
		it(`reads only the requested collections once when searching ${type}`, async () => {
			const reads = await trackLibraryReads();
			const types: SearchResultType[] | undefined = type === "all" ? undefined : [type];
			const hits = await core.searchRecords({ query: "History", types });
			expect(hits.map((hit) => hit.type).sort()).toEqual(types ?? ["decision", "document", "task"]);
			expect(reads()).toEqual({
				documents: type === "all" || type === "document" ? 1 : 0,
				decisions: type === "all" || type === "decision" ? 1 : 0,
			});
		});
	}

	it("resolves body changes for list rows without parsing details until a search needs them", async () => {
		await commit(
			1,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nObsolete\n<!-- SECTION:DESCRIPTION:END -->",
		);
		await commit(
			2,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nZanzibar\n<!-- SECTION:DESCRIPTION:END -->\n\n## Acceptance Criteria\n<!-- AC:BEGIN -->\n- [x] #1 Reviewed\n<!-- AC:END -->",
		);
		await $`git switch main`.cwd(dir).quiet();
		await commit(3, "In Progress");

		const details = spyOn(sections, "getStructuredSections");
		const checklists = spyOn(sections.AcceptanceCriteriaManager, "parseAllCriteria");
		try {
			const rows = await core.queryTasks();
			expect(rows).toMatchObject([{ id: "TASK-1", status: "In Progress" }]);
			expect(checklists).not.toHaveBeenCalled();
			expect(rows.map(getAcceptanceCriteriaProgressCounts)).toEqual([{ checked: 1, total: 1 }]);
			expect(checklists).toHaveBeenCalledTimes(1);
			expect(details).not.toHaveBeenCalled();
			const matches = await core.queryTasks({ query: "Zanzibar", refreshCrossBranch: false });
			expect(matches.map((task) => task.id)).toEqual(["TASK-1"]);
		} finally {
			details.mockRestore();
			checklists.mockRestore();
		}
	});

	it("ignores Git checkout line endings when dating and comparing task, document and decision content", async () => {
		await $`git config core.autocrlf true`.cwd(dir).quiet();
		await $`git switch main`.cwd(dir).quiet();
		const writeLibrary = async (version: string) => {
			await Bun.write(join(core.fs.docsDir, "guide.md"), `---\nid: doc-4\ntitle: ${version} guide\n---\n# Guide\n`);
			await Bun.write(
				join(core.fs.decisionsDir, "rule.md"),
				`---\nid: decision-9\ntitle: ${version} rule\nstatus: accepted\n---\n## Decision\nText\n`,
			);
		};
		await writeLibrary("Original");
		await commit(
			1,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nOriginal text\n<!-- SECTION:DESCRIPTION:END -->",
		);
		await $`git switch -c update`.cwd(dir).quiet();
		await writeLibrary("Updated");
		await commit(
			2,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nUpdated text\n<!-- SECTION:DESCRIPTION:END -->",
		);
		await $`git switch main`.cwd(dir).quiet();
		expect(await Bun.file(path).text()).toContain("\r\n");
		expect([
			(await core.getTask("1"))?.description,
			(await core.getDocument("4"))?.title,
			(await core.getDecision("9"))?.title,
		]).toEqual(["Updated text", "Updated guide", "Updated rule"]);
		await $`git merge --squash update`.cwd(dir).quiet();
		await commit(
			3,
			"To Do",
			[],
			"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nUpdated text\n<!-- SECTION:DESCRIPTION:END -->",
		);
		await $`git switch update`.cwd(dir).quiet();
		// The newer commit on main has the same text as the files here, so they can still be edited.
		expect(await Bun.file(join(core.fs.docsDir, "guide.md")).text()).toContain("\r\n");
		await core.updateDocumentFromInput({ id: "4", title: "Edited guide" }, false);
		await core.updateDecisionFromInput("9", { title: "Edited rule" }, false);
	});

	it("keeps a task's decisions, document and dependency at its captured commit when main and the branch move", async () => {
		await Bun.write(join(core.fs.docsDir, "Design.MD"), "---\nid: doc-4\ntitle: Branch guide\n---\n# Branch doc\n");
		await Bun.write(
			join(core.fs.decisionsDir, "choice.md"),
			"---\nid: decision-9\ntitle: Branch rule\nstatus: accepted\n---\n## Decision\nAllowed.\n",
		);
		await core.createTaskFromInput(
			{ title: "Branch only", decisions: ["decision-9"], documentation: ["doc-4"], dependencies: ["TASK-1"] },
			false,
		);
		await commit(2, "Done");
		await $`git switch main`.cwd(dir).quiet();
		const branchTask = await core.getTask("2");
		if (!branchTask) throw new Error("Missing branch record");
		await $`git switch feature`.cwd(dir).quiet();
		await Bun.write(
			join(core.fs.decisionsDir, "choice.md"),
			"---\nid: decision-9\ntitle: Later rule\nstatus: rejected\n---\n",
		);
		await commit(3, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		const detail = await loadTaskDetail(core, branchTask);
		expect(detail.resolvedDecisions).toEqual([{ id: "decision-9", title: "Branch rule", status: "accepted" }]);
		expect(detail.decisionNotices).toBeUndefined();
		expect(detail.resolvedDocuments).toEqual([
			{ id: "doc-4", selector: "doc-4", title: "Branch guide", path: "Design.MD" },
		]);
		expect(detail.dependencyGraph.nodes.find((node) => node.id === "TASK-1")?.completed).toBe(true);
		expect(detail.readiness.isReady).toBe(true);
		expect(detail.capabilities.canEdit).toBe(false);
		expect((await core.getDecision("9"))?.title).toBe("Later rule");
		expect((await core.getDocument("4"))?.title).toBe("Branch guide");
		expect(await core.getDocumentViewText("./Design.MD")).toContain("# Branch doc");
	});

	it("respects the exclusion on the selected version and only changes it on the owning branch", async () => {
		const guide = join(core.fs.docsDir, "guide.md");
		await Bun.write(guide, "---\nid: doc-4\n---\n# Original\n");
		await commit(1, "To Do");
		await $`git switch -c update`.cwd(dir).quiet();
		await core.setDocumentExcluded("doc-4", true);
		await commit(2, "To Do");
		await $`git switch feature`.cwd(dir).quiet();
		expect(await core.listDocuments()).toEqual([]);
		expect(await core.getDocument("doc-4")).toBeNull();
		await expect(core.setDocumentExcluded("doc-4", false)).rejects.toThrow("update");
	});

	it("loads branch documents and decisions without opening tasks and keeps them read-only", async () => {
		await Bun.write(join(core.fs.docsDir, "Design.MD"), "---\nid: doc-4\ntitle: Branch guide\n---\n# Branch doc\n");
		await Bun.write(
			join(core.fs.decisionsDir, "choice.md"),
			"---\nid: decision-9\ntitle: Branch rule\nstatus: accepted\n---\n## Decision\nAllowed.\n",
		);
		await Bun.write(join(core.fs.docsDir, "README.md"), '---\nexclude-from-backlog: "true"\n---\n# Loose note\n');
		await Bun.write(join(core.fs.docsDir, "index.md"), "---\nexclude-from-backlog: true\n---\n# Branch index\n");
		await Bun.write(
			join(core.fs.docsDir, "hidden.md"),
			"---\nid: doc-7\nexclude-from-backlog: true\n---\n# Branch note\n",
		);
		await Bun.write(join(core.fs.docsDir, ".trash", "Design.md"), "---\nid: doc-4\ntitle: Branch backup\n---\n");
		await Bun.write(join(core.fs.docsDir, ".trash", "broken.md"), "---\nid: [doc-5\n---\n");
		await Bun.write(
			join(core.fs.decisionsDir, ".old.md"),
			"---\nid: decision-12\ntitle: Branch backup\nstatus: accepted\n---\n",
		);
		await commit(3, "Done");
		await $`git switch main`.cwd(dir).quiet();
		const read = core.fs.listTasks;
		core.fs.listTasks = async () => {
			throw new Error("Should not load tasks");
		};
		try {
			const result = await core.searchRecords({ query: "Branch", types: ["document", "decision"] });
			expect(result.map((hit) => hit.type).sort()).toEqual(["decision", "document"]);
			const [docs, decisions] = await Promise.all([core.listDocuments(), core.listDecisions()]);
			expect(docs.map((doc) => doc.path)).toEqual(["Design.MD", "README.md"]);
			expect(decisions.map((dec) => dec.path)).toEqual(["choice.md"]);
		} finally {
			core.fs.listTasks = read;
		}
		expect((await core.getDecisionDetail("9"))?.capabilities.canAccept).toBe(false);
		expect((await core.getDocumentDetail("./Design.MD"))?.capabilities.canEdit).toBe(false);
		await expect(core.updateDocumentFromInput({ id: "4", title: "Local edit" })).rejects.toThrow();
		await expect(core.updateDecisionFromInput("9", { title: "Local decision" })).rejects.toThrow();
		expect(await core.fs.listDocuments()).toEqual([]);
		expect(await core.fs.listDecisions()).toEqual([]);
		expect((await core.createDocumentFromInput({ title: "Local" })).id).toBe("doc-8");
		// No list shows the committed hidden decision-12, but its number is not given to a new record.
		expect((await core.createDecisionFromInput({ title: "Here" })).id).toBe("decision-13");
	});

	it("loads branch documents and decisions when the project folder itself is called .backlog", async () => {
		await $`git mv backlog .backlog`.cwd(dir).quiet();
		await $`git commit -m folder`.cwd(dir).quiet();
		await $`git switch -c records`.cwd(dir).quiet();
		core = new Core(dir);
		await Bun.write(join(core.fs.docsDir, "guide.md"), "---\nid: doc-4\ntitle: Branch guide\n---\n");
		await Bun.write(
			join(core.fs.decisionsDir, "choice.md"),
			"---\nid: decision-9\ntitle: Branch rule\nstatus: accepted\n---\n",
		);
		await $`git add .backlog`.cwd(dir).quiet();
		await $`git commit -m records`.cwd(dir).quiet();
		await $`git switch feature`.cwd(dir).quiet();
		expect((await core.listDocuments()).map((doc) => doc.path)).toEqual(["guide.md"]);
		expect((await core.listDecisions()).map((dec) => dec.path)).toEqual(["choice.md"]);
	});

	it.skipIf(process.platform === "win32")(
		"reserves a linked document only in the Git trees that contain the link",
		async () => {
			await mkdir(core.fs.docsDir, { recursive: true });
			await Bun.write(join(dir, "shared.md"), "---\nid: doc-8\ntitle: Shared guide\n---\n");
			await symlink("../../shared.md", join(core.fs.docsDir, "guide.md"));
			await $`git add backlog shared.md`.cwd(dir).quiet();
			await $`git commit -m link`.cwd(dir).quiet();
			await $`git switch -c second main`.cwd(dir).quiet();
			await Bun.write(join(core.fs.docsDir, "second.md"), "---\nid: doc-3\ntitle: Unrelated guide\n---\n");
			await commit(3, "To Do");
			await $`git switch main`.cwd(dir).quiet();
			expect((await core.createDocumentFromInput({ title: "Next document" })).id).toBe("doc-9");
		},
	);

	it("keeps the latest whole document and decision across two descendants of a branch-only creation", async () => {
		const draft = join(core.fs.docsDir, "draft.md");
		const choice = join(core.fs.decisionsDir, "policy.md");
		await Bun.write(draft, "---\nid: doc-4\ntitle: First version\n---\n\nDraft\n");
		await Bun.write(choice, "---\nid: decision-9\ntitle: Policy\nstatus: proposed\n---\n");
		await commit(1, "To Do");
		await $`git switch -c revision`.cwd(dir).quiet();
		const final = join(core.fs.docsDir, "final guide.md");
		await rename(draft, final);
		await Bun.write(final, "---\nid: doc-4\ntitle: Published\n---\n\nEdited\n");
		await Bun.write(choice, "---\nid: decision-9\ntitle: Policy\nstatus: accepted\n---\n");
		await commit(2, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		expect(await core.listDocuments()).toMatchObject([{ id: "doc-4", title: "Published", path: "final guide.md" }]);
		expect(await core.listDecisions()).toMatchObject([{ id: "decision-9", status: "accepted" }]);
		expect(await core.getDocumentViewText("doc-4")).toContain("Edited");
	});

	it("keeps conflicting adoptions of different tracked paths separate", async () => {
		const a = join(core.fs.docsDir, "a.md");
		const b = join(core.fs.docsDir, "b.md");
		const shared = join(core.fs.docsDir, "common.md");
		for (const file of [a, b, shared]) await Bun.write(file, "# Pending\n");
		await commit(1, "To Do");
		await $`git branch -f main HEAD`.cwd(dir).quiet();
		await Bun.write(a, "---\nid: doc-1\ntitle: Guide A\n---\n");
		await Bun.write(shared, "---\nid: doc-2\ntitle: Common feature\n---\n");
		await commit(2, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await Bun.write(b, "---\nid: doc-1\ntitle: Guide B\n---\n");
		await Bun.write(shared, "---\nid: doc-2\ntitle: Common main\n---\n");
		await commit(3, "To Do");
		for (const branch of ["main", "feature"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			const docs = await core.listDocuments();
			expect(docs.map((doc) => doc.title).sort()).toEqual(["Common main", "Guide A", "Guide B"]);
			await expect(core.getDocument("1")).rejects.toThrow(/ambiguous/i);
			await expect(core.updateDocumentFromInput({ id: "1", title: "Wrong" })).rejects.toThrow(/ambiguous/i);
			expect((await core.getDocument("2"))?.title).toBe("Common main");
			expect((await $`git status --porcelain`.cwd(dir).text()).trim()).toBe("");
		}
	});

	it("keeps subsequent edits connected to a squashed task, document and decision", async () => {
		const { task: second } = await core.createTaskFromInput({ title: "Squashed" }, false);
		const doc = join(core.fs.docsDir, "notes.md");
		const decision = join(core.fs.decisionsDir, "policy.md");
		const writeLibrary = async (version: string) => {
			await Bun.write(doc, `---\nid: doc-3\ntitle: Notes ${version}\n---\n`);
			await Bun.write(decision, `---\nid: decision-4\ntitle: Policy ${version}\nstatus: proposed\n---\n`);
		};
		await writeLibrary("first");
		await commit(1, "To Do");
		await core.updateTaskFromInput(second.id, { status: "In Progress" }, false);
		await writeLibrary("second");
		await commit(2, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --squash feature`.cwd(dir).quiet();
		await commit(3, "To Do");
		await core.updateTaskFromInput(second.id, { addLabels: ["review"] }, false);
		await writeLibrary("third");
		const check = async () => {
			expect(await core.getTask(second.id)).toMatchObject({ status: "In Progress", labels: ["review"] });
			expect((await core.getDocument("3"))?.title).toBe("Notes third");
			expect((await core.getDecision("4"))?.title).toBe("Policy third");
		};
		await check();
		await commit(4, "To Do");
		await check();
		await $`git switch feature`.cwd(dir).quiet();
		await check();
	});

	it("keeps one task, document and decision when the squash commit also edits them", async () => {
		const { task } = await core.createTaskFromInput({ title: "Squashed" }, false);
		const doc = await core.createDocumentFromInput({ title: "Notes" }, false);
		const decision = await core.createDecisionFromInput({ title: "Policy" }, false);
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --squash feature`.cwd(dir).quiet();
		await core.updateTaskFromInput(task.id, { title: "Merged task", status: "Done" }, false);
		await core.updateDocumentFromInput({ id: doc.id, title: "Merged notes" }, false);
		await core.updateDecisionFromInput(decision.id, { title: "Merged policy" }, false);
		const { task: next } = await core.createTaskFromInput({ title: "Next", dependencies: [task.id] }, false);
		const check = async () => {
			expect(await core.getTask(task.id)).toMatchObject({ title: "Merged task", status: "Done" });
			expect((await core.listDocuments()).map((item) => item.title)).toEqual(["Merged notes"]);
			expect((await core.getDocument(doc.id))?.title).toBe("Merged notes");
			expect((await core.listDecisions()).map((item) => item.title)).toEqual(["Merged policy"]);
			expect((await core.getDecision(decision.id))?.title).toBe("Merged policy");
		};
		await check();
		await commit(2, "To Do");
		await check();
		const project = await readProjectTaskList(core);
		expect(project.tasks.find((item) => item.id === next.id)?.isReady).toBe(true);
		await $`git switch feature`.cwd(dir).quiet();
		await check();
		// The copies on the feature branch have older, different text, so an edit of them is refused.
		await expect(core.updateTaskFromInput(task.id, { title: "New" }, false)).rejects.toThrow('on branch "main"');
		await expect(core.updateDocumentFromInput({ id: doc.id, title: "New" }, false)).rejects.toThrow("Edit it on main");
		await expect(core.updateDecisionFromInput(decision.id, { title: "New" }, false)).rejects.toThrow("Edit it on main");
	});

	it("keeps an identical task, document and decision editable after a squash merge with a later commit time", async () => {
		const { task } = await core.createTaskFromInput({ title: "Squashed" }, false);
		const doc = await core.createDocumentFromInput({ title: "Notes" }, false);
		const decision = await core.createDecisionFromInput({ title: "Policy" }, false);
		const editDocument = () => core.updateDocumentFromInput({ id: doc.id, title: "Edited notes" }, false);
		const editDecision = () => core.updateDecisionFromInput(decision.id, { title: "Edited policy" }, false);
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --squash feature`.cwd(dir).quiet();
		await commit(90, "To Do"); // 30 minutes after the clock here. The computer that merged has a clock that is ahead.
		await commit(91, "In Progress"); // Later work on main that does not touch the three records.
		await $`git switch feature`.cwd(dir).quiet();
		await core.updateTaskFromInput(task.id, { description: "Edited task" }, false);
		// These two edits would get the earlier time of the clock here and stay hidden behind the copies on main.
		await expect(editDocument()).rejects.toThrow("Edit it on main");
		await expect(editDecision()).rejects.toThrow("Edit it on main");
		const later = new Date(now + 92 * 60_000);
		setSystemTime(later); // The clock here has now passed the time of the copies on main.
		await editDocument();
		await editDecision();
		await commit(93, "To Do");
		for (const branch of ["feature", "main"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			expect((await core.getTask(task.id))?.description).toBe("Edited task");
			expect((await core.getDocument(doc.id))?.title).toBe("Edited notes");
			expect((await core.getDecision(decision.id))?.title).toBe("Edited policy");
		}
		// When main finishes the task, the feature branch also shows when that was.
		await $`git switch main`.cwd(dir).quiet();
		await core.updateTaskFromInput(task.id, { status: "Done" }, false);
		await commit(94, "To Do");
		await $`git switch feature`.cwd(dir).quiet();
		expect(await core.getTask(task.id)).toMatchObject({ status: "Done", updatedDate: formatUtcTimestamp(later) });
	});

	it("keeps a document and decision edited and committed in the same second as an identical squash", async () => {
		now = Date.parse("2025-02-01T10:00:00Z");
		setSystemTime(new Date(now));
		const doc = await core.createDocumentFromInput({ title: "Notes" }, false);
		const decision = await core.createDecisionFromInput({ title: "Policy" }, false);
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --squash feature`.cwd(dir).quiet();
		await commit(2, "To Do");

		await $`git switch feature`.cwd(dir).quiet();
		setSystemTime(new Date(now + 2 * 60_000));
		await core.updateDocumentFromInput({ id: doc.id, title: "Edited notes" }, false);
		await core.updateDecisionFromInput(decision.id, { title: "Edited policy" }, false);
		await commit(2, "To Do");
		for (const branch of ["main", "feature"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			expect([(await core.getDocument(doc.id))?.title, (await core.getDecision(decision.id))?.title]).toEqual([
				"Edited notes",
				"Edited policy",
			]);
		}
		await core.updateDocumentFromInput({ id: doc.id, title: "Final notes" }, false);
		await core.updateDecisionFromInput(decision.id, { title: "Final policy" }, false);
		await commit(2, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		expect((await core.getDocument(doc.id))?.title).toBe("Final notes");
		expect((await core.getDecision(decision.id))?.title).toBe("Final policy");
	});

	it("shows values changed by hand in the squash commit although their old timestamps stay in the files", async () => {
		const created = "2025-02-01T09:00:00Z";
		const updated = "2025-02-01T10:00:00Z";
		const write = async (number: number, status: string, title: string) => {
			await Bun.write(
				join(core.fs.tasksDir, `task-${number} - Item.md`),
				`---\nid: TASK-${number}\ntitle: ${title}\nstatus: ${status}\ncreated_date: '${created}'\nfield_updated_at:\n  status: '${updated}'\n  content: '${updated}'\n---\n`,
			);
			await Bun.write(
				join(core.fs.docsDir, `item-${number}.md`),
				`---\nid: doc-${number}\ntitle: ${title}\ncreated_date: '${created}'\nupdated_date: '${updated}'\n---\n`,
			);
			await Bun.write(
				join(core.fs.decisionsDir, `item-${number}.md`),
				`---\nid: decision-${number}\ntitle: ${title}\nstatus: proposed\ndate: '${created}'\nupdated_date: '${updated}'\n---\n`,
			);
		};
		const edited = [2, 3, 4];
		const untouched = 5;
		for (const number of [...edited, untouched]) await write(number, "In Progress", "Branch title");
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --squash feature`.cwd(dir).quiet();
		for (const number of edited) await write(number, "Done", "Hand edited");
		const check = async () => {
			for (const number of edited) {
				expect(await core.getTask(`${number}`)).toMatchObject({ title: "Hand edited", status: "Done" });
				expect((await core.getDocument(`${number}`))?.title).toBe("Hand edited");
				expect((await core.getDecision(`${number}`))?.title).toBe("Hand edited");
			}
		};
		await check();
		await commit(2, "To Do");
		await check();
		await $`git switch feature`.cwd(dir).quiet();
		await check();
		// A copy that is identical on both branches stays editable on either one.
		await core.updateTaskFromInput(`${untouched}`, { description: "Edited on feature" }, false);
		await core.updateDocumentFromInput({ id: `${untouched}`, title: "Edited on feature" }, false);
		await core.updateDecisionFromInput(`${untouched}`, { title: "Edited on feature" }, false);
	});

	it("detects unrelated creations instead of editing the local claimant of a duplicate ID or path", async () => {
		const doc = join(core.fs.docsDir, "design.md");
		const choice = join(core.fs.decisionsDir, "policy.md");
		const loose = join(core.fs.docsDir, "README.md");
		await Bun.write(doc, "---\nid: doc-4\ntitle: Notes on feature\ncreated_date: '2025-02-01T09:00:00Z'\n---\n");
		await Bun.write(
			choice,
			"---\nid: decision-9\ntitle: Feature policy\nstatus: proposed\ndate: '2025-02-01T09:00:00Z'\n---\n",
		);
		await Bun.write(loose, "# Feature\n");
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await Bun.write(doc, "---\nid: doc-4\ntitle: Other notes\ncreated_date: '2025-02-01T09:00:01Z'\n---\n");
		await Bun.write(
			choice,
			"---\nid: decision-9\ntitle: Local policy\nstatus: proposed\ndate: '2025-02-01T09:00:01Z'\n---\n",
		);
		await Bun.write(loose, "# Local\n");
		await commit(2, "To Do");
		await expect(core.getDecision("9")).rejects.toThrow(/ambiguous/i);
		await expect(core.getDocument("4")).rejects.toThrow(/ambiguous/i);
		await expect(core.getDocument("./README.md")).rejects.toThrow(/ambiguous/i);
		await expect(core.updateDocumentFromInput({ id: "4", title: "Wrong" })).rejects.toThrow(/ambiguous/i);
		await expect(core.updateDecisionFromInput("9", { title: "Wrong" })).rejects.toThrow(/ambiguous/i);
		expect((await core.getStoredDocument("4"))?.title).toBe("Other notes");
		expect((await core.getStoredDecision("9"))?.title).toBe("Local policy");
	});

	it("keeps a copied task ambiguous when the source path is inherited on the other branch", async () => {
		await Bun.write(join(core.fs.tasksDir, "task-1 - Copy.md"), await Bun.file(path).text());
		await $`git add backlog`.cwd(dir).quiet();
		await $`git commit -m copy`.cwd(dir).quiet();
		await $`git switch main`.cwd(dir).quiet();
		await expect(core.getTask("1")).rejects.toThrow(/ambiguous/i);
		await expect(core.updateTaskFromInput("1", { status: "Done" }, false)).rejects.toThrow(/ambiguous/i);
		expect((await core.fs.loadTask("1"))?.status).toBe("To Do");
	});

	it("keeps copied documents and decisions ambiguous even when the originals did not change", async () => {
		const doc = join(core.fs.docsDir, "Note.md");
		const choice = join(core.fs.decisionsDir, "Original.md");
		await Bun.write(doc, "---\nid: doc-4\ntitle: Shared note\ncreated_date: '2025-02-01T09:00:00Z'\n---\n");
		await Bun.write(
			choice,
			"---\nid: decision-9\ntitle: Shared choice\nstatus: accepted\ndate: '2025-02-01T09:00:00Z'\n---\n",
		);
		await commit(1, "To Do");
		await $`git branch -f main HEAD`.cwd(dir).quiet();
		await Bun.write(join(core.fs.docsDir, "Copy.md"), await Bun.file(doc).text());
		await Bun.write(join(core.fs.decisionsDir, "Copy.md"), await Bun.file(choice).text());
		await commit(2, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await expect(core.getDocument("4")).rejects.toThrow(/ambiguous/i);
		await expect(core.getDecision("9")).rejects.toThrow(/ambiguous/i);
		await expect(core.updateDocumentFromInput({ id: "4", title: "Wrong" })).rejects.toThrow(/ambiguous/i);
		await expect(core.updateDecisionFromInput("9", { title: "Wrong" })).rejects.toThrow(/ambiguous/i);
	});

	it("checks a branch task's inherited dependency in its own commit in every list and detail", async () => {
		await core.createTaskFromInput({ title: "Only on feature", dependencies: ["TASK-1"] }, false);
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await commit(2, "Done");
		const branchTask = await core.getTask("2");
		if (!branchTask) throw new Error("Missing branch task");
		expect((await loadTaskDetail(core, branchTask)).readiness).toMatchObject({
			isReady: false,
			blockingDependencies: ["TASK-1"],
		});
		const rows = await loadTaskListItems(core, [branchTask]);
		expect(rows[0]).toMatchObject({ isReady: false, isBlocked: true, flow: { blockers: ["TASK-1"] } });
		const project = await readProjectTaskList(core);
		expect(project.tasks.find((task) => task.id === "TASK-2")?.isReady).toBe(false);
	});

	it("dates a manual document edit by the changing commit when inherited frontmatter is stale", async () => {
		const doc = join(core.fs.docsDir, "guide.md");
		const write = (title: string) =>
			Bun.write(doc, `---\nid: doc-1\ntitle: ${title}\nupdated_date: '2023-02-01T10:00:00Z'\n---\n`);
		await write("Base");
		await commit(1, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --ff-only feature`.cwd(dir).quiet();
		await write("Main");
		await commit(4, "To Do");
		await $`git switch feature`.cwd(dir).quiet();
		await write("Feature");
		await commit(2, "To Do");
		expect((await core.getDocument("1"))?.title).toBe("Main");
		await $`git switch main`.cwd(dir).quiet();
		expect((await core.getDocument("1"))?.title).toBe("Main");
	});

	it("uses actual legacy edits on both sides, independent of the current checkout", async () => {
		await commit(5, "Done");
		await commit(20, "Done", ["urgent"]);
		await $`git switch main`.cwd(dir).quiet();
		await commit(10, "In Progress");
		await commit(15, "In Progress", [], "Main body");
		for (const branch of ["main", "feature", "main"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			expect(await core.getTask("1")).toMatchObject({
				status: "In Progress",
				labels: ["urgent"],
				rawContent: "Main body",
			});
		}
	});

	it("recognizes an actual revert to the exact starting bytes", async () => {
		await commit(5, "In Progress");
		await commit(15, "To Do");
		await $`git switch main`.cwd(dir).quiet();
		await commit(10, "Done");
		expect((await core.getTask("1"))?.status).toBe("To Do");
		await $`git switch feature`.cwd(dir).quiet();
		expect((await core.getTask("1"))?.status).toBe("To Do");
	});

	it("dates a Git revert that restores older field and document timestamps by the revert itself", async () => {
		const doc = join(core.fs.docsDir, "guide.md");
		const at = (minute: number) => new Date(now + minute * 60_000).toISOString();
		const save = async (minute: number, status: string, title: string) => {
			await Bun.write(doc, `---\nid: doc-1\ntitle: ${title}\nupdated_date: '${at(minute)}'\n---\n`);
			await commit(minute, status, [], "Base", at(minute));
		};
		await save(1, "To Do", "Base");
		await $`git branch -f main HEAD`.cwd(dir).quiet();
		await save(5, "In Progress", "Feature");
		await $`git revert --no-edit HEAD`
			.cwd(dir)
			.env({ ...process.env, GIT_AUTHOR_DATE: at(15), GIT_COMMITTER_DATE: at(15) })
			.quiet();
		await $`git switch main`.cwd(dir).quiet();
		await save(10, "Done", "Main");
		for (const branch of ["main", "feature"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			expect([(await core.getTask("1"))?.status, (await core.getDocument("1"))?.title]).toEqual(["To Do", "Base"]);
		}
	});

	it("uses the original change time when a merge carries a value forward", async () => {
		await commit(5, "Done");
		await $`git switch -c release HEAD~1`.cwd(dir).quiet();
		await Bun.write(join(dir, "untouched.txt"), "unrelated");
		await $`git add untouched.txt`.cwd(dir).quiet();
		await $`git commit -m "unrelated"`.cwd(dir).quiet();
		await $`git merge --no-ff feature -m integrated`.cwd(dir).quiet();
		await $`git switch main`.cwd(dir).quiet();
		await commit(10, "In Progress");
		expect((await core.getTask("1"))?.status).toBe("In Progress");
	});

	it("keeps the original status change across two merges with opposite first parents", async () => {
		await commit(5, "Done");
		await $`git switch main`.cwd(dir).quiet();
		await commit(10, "To Do", [], "Main body");
		const initialMain = (await $`git rev-parse HEAD`.cwd(dir).text()).trim();
		await $`git merge --no-ff feature -m integrated`.cwd(dir).quiet();
		await $`git switch feature`.cwd(dir).quiet();
		await $`git merge --no-ff ${initialMain} -m integrated`.cwd(dir).quiet();
		await commit(20, "In Progress", [], "Main body");
		await $`git switch main`.cwd(dir).quiet();
		await commit(25, "Done", ["urgent"], "Main body");
		for (const branch of ["main", "feature"]) {
			await $`git switch ${branch}`.cwd(dir).quiet();
			expect(await core.getTask("1")).toMatchObject({
				status: "In Progress",
				labels: ["urgent"],
				rawContent: "Main body",
			});
		}
	});

	it("reads edits to both original histories after merging two previously unrelated repositories", async () => {
		await commit(5, "Done");
		await $`git switch --orphan imported`.cwd(dir).quiet();
		const second = join(dir, "backlog", "tasks", "task-2 - Imported.md");
		const imported = "---\nid: TASK-2\ntitle: Imported\nstatus: To Do\n---\n";
		await Bun.write(second, imported);
		await $`git add backlog`.cwd(dir).quiet();
		await $`git commit -m imported`.cwd(dir).quiet();
		await $`git switch main`.cwd(dir).quiet();
		await $`git merge --allow-unrelated-histories imported -m combined`.cwd(dir).quiet();
		await $`git switch imported`.cwd(dir).quiet();
		await Bun.write(second, imported.replace("To Do", "In Progress"));
		await $`git commit -am started`.cwd(dir).quiet();
		await $`git switch main`.cwd(dir).quiet();
		expect(await core.getTask("1")).toMatchObject({ status: "Done" });
		expect(await core.getTask("2")).toMatchObject({ status: "In Progress" });
	});

	it("discards files read during a switch away and back to the same commit", async () => {
		await commit(5, "Done");
		const lists = core.fs.readWorkingCopyTaskLists.bind(core.fs);
		let switched = false;
		core.fs.readWorkingCopyTaskLists = async (...args) => {
			if (switched) return lists(...args);
			switched = true;
			await $`git switch main`.cwd(dir).quiet();
			const earlier = await lists(...args);
			await $`git switch feature`.cwd(dir).quiet();
			return earlier;
		};
		expect((await core.loadTasks()).map((task) => task.status)).toEqual(["Done"]);
	});

	it("prefers an edit made on top of a change committed in the same second", async () => {
		await commit(5, "Done");
		await $`git switch -c revision`.cwd(dir).quiet();
		await commit(5, "In Progress");
		await $`git switch main`.cwd(dir).quiet();
		expect((await core.getTask("1"))?.status).toBe("In Progress");
	});

	it("does not break an equal-time status tie again when a label changes", async () => {
		await commit(5, "Done");
		await $`git switch main`.cwd(dir).quiet();
		await commit(5, "In Progress");
		const selected = (await core.getTask("1"))?.status;
		expect(["Done", "In Progress"]).toContain(selected ?? "");
		await commit(6, "In Progress", ["urgent"]);
		expect(await core.getTask("1")).toMatchObject({ status: selected, labels: ["urgent"] });
		await $`git switch feature`.cwd(dir).quiet();
		await commit(7, "Done", ["new"]);
		expect(await core.getTask("1")).toMatchObject({ status: selected, labels: ["new"] });
	});

	it("never restores a locally deleted task from an unchanged or edited inherited copy", async () => {
		await commit(10, "Done");
		await $`git switch main`.cwd(dir).quiet();
		await $`git rm ${path}`.cwd(dir).quiet();
		expect(await core.queryTasks()).toEqual([]);
		await $`git commit -m removed`.cwd(dir).quiet();
		expect(await core.queryTasks()).toEqual([]);
	});

	it("shows the workflow history of every branch copy once and saves an edit's entry only in the local file", async () => {
		const transitions = (entries: WorkflowHistoryEntry[] | undefined) =>
			(entries ?? []).map((entry) => `${entry.from} -> ${entry.status}`);
		const commitStatus = async (status: string) => {
			await core.updateTaskFromInput("1", { status });
			await $`git commit -am ${status}`.cwd(dir).quiet();
		};
		await commitStatus("In Progress");
		await $`git switch -c review`.cwd(dir).quiet();
		await commitStatus("Done");
		await $`git switch feature`.cwd(dir).quiet();
		// The displayed status is Done from the review branch, so reopening records Done as the prior status.
		await core.updateTaskFromInput("1", { status: "In Progress" });

		const shown = (await core.getTask("1"))?.workflowHistory;
		expect(transitions(shown).sort()).toEqual(["Done -> In Progress", "In Progress -> Done", "To Do -> In Progress"]);
		const times = (shown ?? []).map((entry) => Date.parse(entry.at));
		expect(times).toEqual([...times].sort((a, b) => a - b));
		const saved = parseTask(await Bun.file(path).text()).workflowHistory;
		expect(transitions(saved)).toEqual(["To Do -> In Progress", "Done -> In Progress"]);
	});

	it("invalidates a task revision after A -> B -> A status or content edits", async () => {
		const initial = await core.getTask("1");
		if (!initial) throw new Error("Missing task");
		const before = taskRevision(initial);

		const changed = await core.updateTaskFromInput("1", { status: "In Progress", expectedRevision: before }, false);
		const restored = await core.updateTaskFromInput(
			"1",
			{ status: "To Do", expectedRevision: taskRevision(changed) },
			false,
		);
		expect(restored.status).toBe("To Do");
		await expect(
			core.updateTaskFromInput("1", { implementationPlan: "Stale plan", expectedRevision: before }, false),
		).rejects.toThrow(RecordChangedError);

		const contentBase = taskRevision(restored);
		const renamed = await core.updateTaskFromInput("1", { title: "Temporary", expectedRevision: contentBase }, false);
		await core.updateTaskFromInput("1", { title: restored.title, expectedRevision: taskRevision(renamed) }, false);
		await expect(
			core.updateTaskFromInput("1", { description: "Stale body", expectedRevision: contentBase }, false),
		).rejects.toThrow(RecordChangedError);
	});

	it("preserves a task revision across genuine no-op edits and board ordinal changes", async () => {
		const initial = await core.getTask("1");
		if (!initial) throw new Error("Missing task");
		const before = taskRevision(initial);

		const noop = await core.updateTaskFromInput("1", { status: initial.status, expectedRevision: before }, false);
		expect(taskRevision(noop)).toBe(before);

		const reordered = await core.updateTaskFromInput("1", { ordinal: 5000, expectedRevision: before }, false);
		expect(taskRevision(reordered)).toBe(before);

		const edited = await core.updateTaskFromInput("1", { labels: ["fresh"], expectedRevision: before }, false);
		expect(edited.labels).toEqual(["fresh"]);
	});
});
