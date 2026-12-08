/**
 * View switcher module for handling Tab key navigation between task views and kanban board
 * with state preservation.
 */

import type { Core } from "../core/backlog.ts";
import type { Task } from "../types/index.ts";

export type ViewType = "projects" | "task-list" | "task-detail" | "kanban";

export interface ViewState {
	type: ViewType;
	selectedTask?: Task;
	tasks?: Task[];
	filter?: {
		status?: string | string[];
		assignee?: string;
		priority?: string;
		sort?: string;
		title?: string;
		filterDescription?: string;
		searchQuery?: string;
		parentTaskId?: string;
		limit?: number;
	};
	kanbanData?: {
		tasks: Task[];
		statuses: string[];
		isLoading: boolean;
		loadError?: string;
	};
}

export interface ViewSwitcherOptions {
	core?: Core;
	initialState: ViewState;
	onViewChange?: (newState: ViewState) => void;
}

export class ViewSwitcher {
	private state: ViewState;
	private onViewChange?: (newState: ViewState) => void;

	constructor(options: ViewSwitcherOptions) {
		this.state = options.initialState;
		this.onViewChange = options.onViewChange;
	}

	getState(): ViewState {
		return { ...this.state };
	}

	async switchView(): Promise<ViewState> {
		switch (this.state.type) {
			case "task-list":
			case "task-detail":
				this.state = {
					...this.state,
					type: "kanban",
				};
				this.onViewChange?.(this.state);
				return this.state;
			case "kanban":
				return this.switchToTaskView();
			default:
				return this.state;
		}
	}

	private switchToTaskView(): ViewState {
		const viewType = this.state.selectedTask ? "task-detail" : "task-list";
		this.state = {
			...this.state,
			type: viewType,
		};
		this.onViewChange?.(this.state);
		return this.state;
	}

	updateState(updates: Partial<ViewState>): ViewState {
		this.state = { ...this.state, ...updates };
		this.onViewChange?.(this.state);
		return this.state;
	}
}
