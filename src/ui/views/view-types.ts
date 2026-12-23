import type { Core } from "../../core/backlog.ts";
import type { BacklogConfig, Task } from "../../types/index.ts";
import type { HelpPopupContext } from "../components/help-popup.ts";
import type { TuiTabId } from "../components/top-nav.ts";
import type { BoxInterface, ScreenInterface } from "../tui.ts";

type WorkspaceDestination =
	| { targetTab: "kanban" }
	| { targetTab: "tasks"; selectedTask?: Task }
	| { targetTab: "decisions" | "drafts"; recordId: string };

export type ShellNavigateRequest =
	| {
			tab: TuiTabId;
			selectedTaskId?: string;
			selectedDraftId?: string;
			selectedDocId?: string;
			selectedDecisionId?: string;
			milestoneFilter?: string;
			needsFeedback?: boolean;
			ready?: boolean;
			statusFilter?: string[];
			priorityFilter?: string;
			labelFilter?: string[];
			searchQuery?: string;
			resetFilters?: boolean;
	  }
	| ({ tab: "workspace-project"; projectId: string } & WorkspaceDestination)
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

export function createScopedKeyBinder(screen: ScreenInterface, isBlocked?: () => boolean): ScopedKeyBinder {
	const bindings: Array<{ keys: string | string[]; handler: (...args: unknown[]) => unknown }> = [];
	return {
		bind(keys, handler) {
			const wrapped = (...args: unknown[]) => {
				if (isBlocked?.()) return;
				return handler(...args);
			};
			bindings.push({ keys, handler: wrapped });
			screen.key(keys, wrapped);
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
	isOverlayOpen?: () => boolean;
	navigate: (request: ShellNavigateRequest) => void;
	onDataChanged?: () => void;
	onConfigChanged?: (nextConfig: BacklogConfig) => void;
	onThemeChanged?: () => void;
	onOpenHelp?: () => void;
	/** Shows the Switch Project list. */
	onOpenProjectSwitcher?: () => void;
	onOpenSplash?: () => void;
	onQuit: () => void;
}

export interface MountedTabController {
	/** The view binds ? (help) and q / Ctrl+C (quit) itself. The shell handles these keys for every other view. */
	bindsHelpAndQuit?: boolean;
	/** The shortcuts the shell's help lists while this view is open. Without it, the help lists those of all tabs. */
	helpContext?: HelpPopupContext;
	isModalActive(): boolean;
	focus(): void;
	onResize?(): void;
	destroy(): void;
}
