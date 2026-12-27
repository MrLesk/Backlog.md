import { Component, createRef, type ReactNode } from "react";
import { findMovedTasks, type PageBefore, TaskMotionPlayer } from "../lib/task-motion";

interface TaskMotionProps {
	/** The status of every task by its key, the one in data-motion-task. */
	statuses: ReadonlyMap<string, string>;
	/** A board or a list. Its cards, columns and groups carry the attributes that task-motion.ts names. */
	children: ReactNode;
}

/**
 * Lets the tasks on a board or in a list travel when their status changes while the person only watches.
 * A class, because only getSnapshotBeforeUpdate can read the page right before React changes it.
 */
export default class TaskMotion extends Component<TaskMotionProps> {
	private readonly root = createRef<HTMLDivElement>();
	private readonly player = new TaskMotionPlayer();

	override componentDidMount(): void {
		this.player.start();
	}

	override componentWillUnmount(): void {
		this.player.stop();
	}

	override getSnapshotBeforeUpdate(previous: TaskMotionProps): PageBefore | null {
		if (!this.root.current || previous.statuses === this.props.statuses) return null;
		const movedTasks = findMovedTasks(previous.statuses, this.props.statuses);
		return movedTasks.length === 0 ? null : this.player.measure(this.root.current, previous.statuses, movedTasks);
	}

	override componentDidUpdate(_: TaskMotionProps, __: unknown, before: PageBefore | null): void {
		if (this.root.current && before) this.player.play(this.root.current, this.props.statuses, before);
	}

	override render(): ReactNode {
		return (
			<div ref={this.root} className="contents">
				{this.props.children}
			</div>
		);
	}
}
