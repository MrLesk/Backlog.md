import { loadWorkspaceOverviewViewModel, printPlainWorkspaceOverview } from "./superproject-overview-model.ts";
import { openSubprojectUnifiedSession } from "./superproject-session.ts";

export async function runSuperprojectOverviewTui(workspaceRoot: string): Promise<void> {
	if (!process.stdout.isTTY) {
		const vm = await loadWorkspaceOverviewViewModel(workspaceRoot);
		printPlainWorkspaceOverview(vm.rootTitle, vm.rows, vm.totalRepos, vm.totalOpen, vm.totalDone, vm.totalTasks);
		return;
	}
	await openSubprojectUnifiedSession(workspaceRoot, undefined, "projects");
}
