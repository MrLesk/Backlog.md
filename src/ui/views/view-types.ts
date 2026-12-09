import type { Core } from "../../core/backlog.ts";
import type { BacklogConfig, Task } from "../../types/index.ts";
import type { TuiTabId } from "../components/top-nav.ts";
import type { BoxInterface, ScreenInterface } from "../tui.ts";

export type ShellNavigateRequest =
	| {
			tab: TuiTabId;
			selectedTaskId?: string;
			selectedDraftId?: string;
			selectedDocId?: string;
			selectedDecisionId?: string;
			milestoneFilter?: string;
			needsFeedback?: boolean;
	  }
	| {
			tab: "workspace-project";
			projectId: string;
			targetTab?: TuiTabId;
			selectedTask?: Task;
	  }
	| {
			tab: "workspace-domain";
			root: string;
	  }
	| {
			tab: "workspace-parent";
	  };

export interface ScopedKeyBinder {
	bind(keys: string | string[], handler: (...args: unknown[]) => unknown): void;
	unbindAll(): void;
}

export function createScopedKeyBinder(screen: ScreenInterface): ScopedKeyBinder {
	const bindings: Array<{ keys: string | string[]; handler: (...args: unknown[]) => unknown }> = [];
	return {
		bind(keys, handler) {
			bindings.push({ keys, handler });
			screen.key(keys, handler);
		},
		unbindAll() {
			for (const entry of bindings) {
				screen.unkey(entry.keys, entry.handler);
			}
			bindings.length = 0;
		},
	};
}

export interface ShellTabContext {
	screen: ScreenInterface;
	viewport: BoxInterface;
	core: Core;
	workspaceRoot?: string;
	parentWorkspaceRoot?: string;
	activeProjectId?: string;
	navigate: (request: ShellNavigateRequest) => void;
	onDataChanged?: () => void;
	onConfigChanged?: (nextConfig: BacklogConfig) => void;
	onThemeChanged?: () => void;
	onOpenHelp?: () => void;
	onQuit: () => void;
}

export interface MountedTabController {
	isModalActive(): boolean;
	focus(): void;
	onResize?(): void;
	destroy(): void;
}
