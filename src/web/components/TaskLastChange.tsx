import type { Task } from "../../types";
import StoredDate from "./StoredDate";

interface TaskLastChangeProps {
	task: Pick<Task, "createdDate" | "updatedDate">;
	dateFormat?: string;
}

/**
 * When a task last changed: its updated date, or its created date if it was never updated, in the compact form of a
 * list. The label is for screen readers only. Rows of the list and cards of the board both show it through this
 * component, each in its own wrapper.
 */
export default function TaskLastChange({ task, dateFormat }: TaskLastChangeProps) {
	return (
		<>
			<span className="sr-only">Updated </span>
			<StoredDate value={task.updatedDate || task.createdDate} dateFormat={dateFormat} compact />
		</>
	);
}
