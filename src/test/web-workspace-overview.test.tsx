import { afterEach, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import WorkspaceOverview from "../web/components/WorkspaceOverview";
import { labelWorkspaceProjects, readWorkspaceProject } from "../web/lib/workspace-overview";

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterEach(() => {
	globalThis.fetch = originalFetch;
	if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
});

it("shows working-copy counts and keeps tasks, proposed decisions and drafts in their own project", async () => {
	globalThis.localStorage = new JSDOM("", { url: "http://localhost" }).window.localStorage;
	const names = ["First", "Second"];
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		const [, , id, , endpoint] = url.pathname.split("/");
		if (!id || !names.includes(id)) throw new Error("Unscoped request: " + url);
		const statuses = id === "First" ? ["To Do", "Building", "Done"] : ["Inbox", "Building", "Review", "Released"];
		const records = [
			{ id: "TASK-1", status: "Building", ordinal: 2 },
			{ id: "TASK-2", status: statuses[0], ordinal: 8 },
			{ id: "TASK-3", status: statuses[0], ordinal: 1 },
			{ id: "TASK-4", status: statuses.at(-1) },
			...(id === "Second" ? [{ id: "TASK-5", status: "review" }] : []),
		].map((task) => ({
			...task,
			isReady: task.id === "TASK-2" || (task.id === "TASK-3" && id === "Second"),
			isBlocked: id === "First" && (task.id === "TASK-1" || task.id === "TASK-3"),
			title: id + " " + task.id,
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-11-01",
		}));
		expect(endpoint).toBe("overview");
		expect(url.searchParams.get("records")).toBe("true");
		return Response.json({
			config: { projectName: id, statuses },
			tasks: records,
			openTasks: id === "First" ? 3 : 4,
			statusCounts: statuses.map((status) => [
				status,
				records.filter((record) => record.status?.toLowerCase() === status.toLowerCase()).length,
			]),
			branch: "main",
			decisions: ["Proposed", "Accepted"].map((status, index) => ({
				id: "decision-" + (index + 1),
				title: id + " proposal",
				status,
				date: "2026-11-01",
			})),
			drafts: [
				{ id: "DRAFT-2", title: "Later", createdDate: "2026-11-02" },
				{ id: "DRAFT-1", title: id + " draft", createdDate: "2026-10-01" },
			],
		});
	}) as typeof fetch;
	const views = await Promise.all(names.map((id) => readWorkspaceProject({ id, path: "/" + id }, "overview")));
	expect(views.map((view) => view.openTasks)).toEqual([3, 4]);
	const html = renderToStaticMarkup(
		<MemoryRouter>
			<WorkspaceOverview projects={[...views, { id: "missing", path: "/missing", error: "Directory missing" }]} />
		</MemoryRouter>,
	);
	const dom = new JSDOM(html).window.document;
	for (const name of names) {
		const card = dom.querySelector(`article[aria-label="${name}"]`)!;
		expect(card.textContent?.includes("Blocked")).toBe(name === "First");
		const tasks = [...card.querySelectorAll("a[href*='/TASK-']")].map((link) => link.getAttribute("href"));
		expect(tasks).toEqual(
			(name === "First" ? [1, 2] : [1, 5, 3, 2]).map(
				(number) => `/projects/${name}/board/TASK-${number}/${name.toLowerCase()}-task-${number}`,
			),
		);
		const waiting = [...dom.querySelectorAll(`.overview-waiting[href^="/projects/${name}/"]`)];
		expect(waiting.map((link) => link.getAttribute("href"))).toEqual([
			`/projects/${name}/decisions/1/${name.toLowerCase()}-proposal`,
			`/projects/${name}/drafts`,
		]);
		expect(waiting[1]?.textContent).toContain(name + " draft, and 1 more");
		expect(waiting.map((link) => link.querySelector(".overview-attribution")?.textContent)).toEqual([name, name]);
	}
	expect(dom.querySelector('[role="alert"]')?.textContent).toBe("Directory missing");
});

it("identifies two checkouts with the same display name in mixed project lists", () => {
	const named = labelWorkspaceProjects([
		{ id: "a", path: "/first", name: "Backend" },
		{ id: "e", path: "/second", projectName: "Backend" },
		{ id: "web", path: "/web", name: "Frontend" },
	]);
	expect(named.map((project) => project.name)).toEqual(["Backend (a)", "Backend (e)", "Frontend"]);
});
