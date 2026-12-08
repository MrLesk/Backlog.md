import { describe, expect, it } from "bun:test";
import {
	applyBrowserConfigUpdates,
	applyCliConfigSet,
	applyFilesystemOnlyCascade,
	CONFIG_SCHEMA,
	formatConfigGetValue,
} from "../core/config-schema.ts";
import { attachMutationState, readMutationDemotionCause, readMutationState } from "../core/mutation-state.ts";
import { normalizeSearchRequest } from "../core/search-filters.ts";
import type { BacklogConfig } from "../types/index.ts";
import { ApiError } from "../web/lib/api.ts";

const BASE_CONFIG: BacklogConfig = {
	projectName: "State Machine Test",
	statuses: ["To Do", "In Progress", "Done"],
	labels: ["core"],
	dateFormat: "yyyy-mm-dd",
	autoCommit: true,
	remoteOperations: true,
	checkActiveBranches: true,
	bypassGitHooks: true,
	defaultEditor: "vim",
	onStatusChange: "echo changed",
};

describe("Declarative config schema", () => {
	it("classifies CLI-only, init-only, managed, and browser-safe settings without leaking unsafe keys to browser", () => {
		expect(CONFIG_SCHEMA.defaultEditor?.tier).toBe("cli-only");
		expect(CONFIG_SCHEMA.onStatusChange?.tier).toBe("cli-only");
		expect(CONFIG_SCHEMA.filesystemOnly?.tier).toBe("cli-only");
		expect(CONFIG_SCHEMA.taskPrefix?.tier).toBe("init-only");
		expect(CONFIG_SCHEMA.statuses?.tier).toBe("managed");
		expect(CONFIG_SCHEMA.projectName?.browserMutable).toBe(true);
		expect(CONFIG_SCHEMA.filesystemOnly?.browserMutable).toBe(false);

		const browserApplied = applyBrowserConfigUpdates(BASE_CONFIG, {
			projectName: "Renamed Project",
			defaultPort: 6500,
			defaultEditor: "rm -rf /",
			onStatusChange: "curl attacker",
			filesystemOnly: true,
		});
		expect(browserApplied.ok).toBe(true);
		if (browserApplied.ok) {
			expect(browserApplied.next.projectName).toBe("Renamed Project");
			expect(browserApplied.next.defaultPort).toBe(6500);
			expect(browserApplied.next.defaultEditor).toBe("vim");
			expect(browserApplied.next.onStatusChange).toBe("echo changed");
			expect(browserApplied.next.filesystemOnly).toBeUndefined();
		}

		expect(applyBrowserConfigUpdates(BASE_CONFIG, { projectName: "Line 1\nLine 2" })).toEqual({
			ok: false,
			error: "Invalid projectName",
		});
	});

	it("cascades filesystemOnly=true across CLI config set and shared cascade helper", () => {
		const cascaded = applyFilesystemOnlyCascade(BASE_CONFIG, true);
		expect(cascaded).toMatchObject({
			filesystemOnly: true,
			autoCommit: false,
			remoteOperations: false,
			checkActiveBranches: false,
			bypassGitHooks: false,
		});

		const cliSet = applyCliConfigSet(BASE_CONFIG, "filesystemOnly", "yes");
		expect(cliSet.ok).toBe(true);
		if (cliSet.ok) {
			expect(cliSet.next.filesystemOnly).toBe(true);
			expect(cliSet.next.autoCommit).toBe(false);
			expect(cliSet.next.remoteOperations).toBe(false);
			expect(cliSet.next.checkActiveBranches).toBe(false);
			expect(cliSet.next.bypassGitHooks).toBe(false);
		}

		const clearPadding = applyCliConfigSet({ ...BASE_CONFIG, zeroPaddedIds: 3 }, "zeroPaddedIds", "0");
		expect(clearPadding.ok).toBe(true);
		if (clearPadding.ok) {
			expect(clearPadding.next.zeroPaddedIds).toBeUndefined();
			expect(formatConfigGetValue(clearPadding.next, "zeroPaddedIds")).toEqual({
				ok: true,
				output: "(disabled)",
			});
		}
	});
});

describe("Typed partial mutation state and search filter normalization", () => {
	it("round-trips partial mutation state across in-process errors and HTTP ApiError payloads", () => {
		const coreError = attachMutationState(new Error("Commit failed"), "demotionState", "moved", "commit");
		expect(readMutationState(coreError, "demotionState")).toBe("moved");
		expect(readMutationDemotionCause(coreError)).toBe("commit");

		const wireError = new ApiError("Commit failed", 500, "Internal Server Error", {
			error: "Commit failed",
			restoreState: "moved",
		});
		expect(readMutationState(wireError, "restoreState")).toBe("moved");
	});

	it("validates search limit, types, priority, and excludeStatus identically", () => {
		expect(normalizeSearchRequest({ limitRaw: "0" }, BASE_CONFIG)).toEqual({
			ok: false,
			error: "limit must be a positive integer",
		});
		expect(normalizeSearchRequest({ typesRaw: ["unknown"] }, BASE_CONFIG)).toEqual({
			ok: false,
			error: "type must be task, document, or decision",
		});
		expect(normalizeSearchRequest({ priority: "urgent" }, BASE_CONFIG)).toEqual({
			ok: false,
			error: "Unsupported priority 'urgent'. Use High, Medium, Low.",
		});
		expect(normalizeSearchRequest({ excludeStatus: "Archived" }, BASE_CONFIG)).toEqual({
			ok: false,
			error: "Invalid excludeStatus filter: Archived. Valid statuses are: To Do, In Progress, Done",
		});

		const valid = normalizeSearchRequest(
			{
				query: "auth",
				limitRaw: "25",
				typesRaw: ["TASK", "Decision"],
				excludeStatus: ["done"],
				priority: ["HIGH"],
			},
			BASE_CONFIG,
		);
		expect(valid).toEqual({
			ok: true,
			request: {
				query: "auth",
				limit: 25,
				types: ["task", "decision"],
				filters: {
					excludeStatus: "Done",
					priority: "high",
				},
				includeReadiness: undefined,
			},
		});
	});
});
