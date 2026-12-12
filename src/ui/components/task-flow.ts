import blessed, { box } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import { buildTaskFlow, type FlowNode } from "../../core/task-flow.ts";
import { readCheckoutTaskList } from "../../core/workspace.ts";
import { flowStepLabel, flowTaskSummary } from "../../formatters/task-flow.ts";
import type { Task } from "../../types/index.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { BoxInterface, ScreenInterface } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";
import { createGenericList } from "./generic-list.ts";

export async function openTaskFlow(
	screen: ScreenInterface,
	core: Core,
	visibleTasks: Task[],
): Promise<Task | undefined> {
	const { tasks: items, config } = await readCheckoutTaskList(core);
	const visible = new Set(visibleTasks.map((task) => task.id));
	const flow = buildTaskFlow(items, visible, config.priorities);

	return new Promise((resolve) => {
		const theme = getTuiTheme();
		const width = 104;
		const height = "85%";
		const help = " [↑↓]Move  [Enter]Details";
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title: "Task Flow",
			width,
			height,
			helpText: help,
			onDismiss: () => finish(),
			onHelpClick: (x) => {
				if (x >= help.indexOf("[Enter]") && x < help.length) open();
			},
		});
		const summary = box({ parent: popup, top: 0, left: 1, right: 1, height: 1, tags: true }) as BoxInterface;
		const detail = box({ parent: popup, bottom: 1, left: 1, right: 1, height: 3 }) as BoxInterface;
		const content = box({ parent: popup, top: 1, left: 1, right: 1, bottom: 4 }) as BoxInterface;
		const list = createGenericList<FlowNode>({
			parent: content,
			showHelp: false,
			border: false,
			items: flow.nodes,
			selectedIndex: Math.max(
				0,
				flow.nodes.findIndex((node) => node.id === flow.recommendedId),
			),
			groupBy: (node) => flowStepLabel(node.step),
			itemRenderer: (node) => {
				const mark = node.step !== 0 ? "○" : node.started ? "◐" : "●";
				const id = tuiFg(blessed.helpers.escape(node.id), node.step === 0 ? theme.accentText : theme.muted);
				return `${mark} ${id} ${node.outsideScope ? "[outside filter] " : ""}${blessed.helpers.escape(node.title ?? "Ambiguous ID")}`;
			},
			onHighlight: (node) => detail.setContent(node ? `${node.id}  ${node.title ?? ""}\n${flowTaskSummary(node)}` : ""),
			keys: { cancel: [], select: [] },
		});
		const body = list.getListBox();
		body.key(["escape", "q"], () => finish());
		body.key(["enter"], open);

		const label = flow.recommendedId ? `Recommended next · ${flow.recommendedId}` : `${flow.nodes.length} open`;
		summary.setContent(tuiFg(label, theme.accentText));
		if (!flow.nodes.length) detail.setContent("No open tasks.");

		function resize() {
			reflow(width, height);
			screen.render();
		}
		function finish(task?: Task) {
			screen.removeListener?.("resize", resize);
			list.destroy();
			content.destroy();
			close();
			screen.render();
			resolve(task);
		}
		function open() {
			const node = list.getSelected();
			if (!node || Array.isArray(node) || node.ambiguous) return;
			finish(items.find((task) => task.id === node.id));
		}

		screen.on("resize", resize);
		list.focus();
		screen.render();
	});
}
