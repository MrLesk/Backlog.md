import { useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../../types";
import { summarizeMilestoneTasks } from "../utils/milestones";
import { DEFAULT_LANE_KEY, type LaneDefinition } from "./lanes";

const COMPLETED_GROUP = "completed";
type OpenByKey = Record<string, boolean>;
const NO_OVERRIDES: OpenByKey = {};

/** The board keeps a finished lane where it was until the next visit. Reopening work always reveals it. */
function useLaneVisit(lanes: { key: string; isCompleted: boolean }[], filterKey: string) {
	const [activeThisVisit, setActiveThisVisit] = useState(() => new Set<string>());
	const previouslyCompleted = useRef(new Set<string>());
	const [open, setOpen] = useState(NO_OVERRIDES);
	const [filteredOpen, setFilteredOpen] = useState(NO_OVERRIDES);

	// Each search or filter change starts with every match visible. Leave the normal folds alone.
	useEffect(() => {
		if (filterKey) setFilteredOpen(NO_OVERRIDES);
	}, [filterKey]);

	useEffect(() => {
		const active = lanes.filter((lane) => !lane.isCompleted).map((lane) => lane.key);
		const reopened = active.filter((key) => previouslyCompleted.current.has(key));
		previouslyCompleted.current = new Set(lanes.filter((lane) => lane.isCompleted).map((lane) => lane.key));
		setActiveThisVisit((seen) => (active.every((key) => seen.has(key)) ? seen : new Set([...seen, ...active])));
		if (reopened.length > 0) {
			const reveal = (current: OpenByKey) => {
				const next = { ...current };
				for (const key of reopened) next[key] = true;
				return next;
			};
			setOpen(reveal);
			setFilteredOpen(reveal);
		}
	}, [lanes]);

	const overrides = filterKey ? filteredOpen : open;
	const update = filterKey ? setFilteredOpen : setOpen;
	return { activeThisVisit, overrides, update };
}

/** Classify the full lanes once per data change. A filter affects their visible counts and folds only. */
export function useMilestoneLanes(
	lanes: LaneDefinition[],
	statuses: string[],
	visibleTasksByLane: Map<string, Map<string, Task[]>>,
	filterKey: string,
	focusMilestone: boolean,
) {
	const milestones = useMemo(() => {
		return lanes
			.filter((lane) => lane.key !== DEFAULT_LANE_KEY && lane.tasks.length > 0)
			.map((lane) => {
				const { total, doneCount, progress } = summarizeMilestoneTasks(lane.tasks, statuses);
				return { ...lane, progress, isCompleted: !lane.isNoMilestone && doneCount === total };
			});
	}, [lanes, statuses]);
	const { activeThisVisit, overrides, update } = useLaneVisit(milestones, filterKey);

	return useMemo(() => {
		const toggle = (key: string, defaultOpen: boolean) => {
			const isOpen = overrides[key] ?? (Boolean(filterKey) || defaultOpen);
			return { isOpen, onToggle: () => update((previous) => ({ ...previous, [key]: !isOpen })) };
		};
		const visible = milestones.flatMap((lane) => {
			let count = 0;
			for (const column of visibleTasksByLane.get(lane.key)?.values() ?? []) count += column.length;
			if (!count) return [];
			const inHistory = !focusMilestone && lane.isCompleted && !activeThisVisit.has(lane.key);
			return [{ ...lane, count, inHistory, ...toggle(lane.key, !inHistory) }];
		});
		const active = visible.filter((lane) => !lane.inHistory);
		const completed = visible.filter((lane) => lane.inHistory);
		// If everything is complete, show the milestone names instead of an otherwise empty board.
		const history = toggle(COMPLETED_GROUP, active.length === 0);
		const hiddenKeys = new Set(
			visible.filter((lane) => !lane.isOpen || (lane.inHistory && !history.isOpen)).map((lane) => lane.key),
		);
		return { active, completed, history, hiddenKeys };
	}, [milestones, visibleTasksByLane, activeThisVisit, overrides, update, filterKey, focusMilestone]);
}
