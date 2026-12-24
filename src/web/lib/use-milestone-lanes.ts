import { useEffect, useMemo, useState } from "react";
import {
	arrangeLanes,
	followLanes,
	forgetFilterFolds,
	type MilestoneLane,
	NEW_LANE_VISIT,
	setLaneOpen,
} from "../../core/milestone-lanes.ts";
import type { Task } from "../../types";

/** Keeps which lanes are open while the board is on the page. The rules are in core/milestone-lanes.ts. */
export function useMilestoneLanes(
	lanes: MilestoneLane[],
	visibleTasksByLane: Map<string, Map<string, Task[]>>,
	filterKey: string,
	focusMilestone: boolean,
) {
	const [visit, setVisit] = useState(NEW_LANE_VISIT);
	const isFiltering = Boolean(filterKey);

	useEffect(() => {
		if (filterKey) setVisit(forgetFilterFolds);
	}, [filterKey]);

	useEffect(() => {
		setVisit((current) => followLanes(current, lanes));
	}, [lanes]);

	return useMemo(() => {
		const countVisible = (laneKey: string) => {
			let count = 0;
			for (const column of visibleTasksByLane.get(laneKey)?.values() ?? []) count += column.length;
			return count;
		};
		const arrangement = arrangeLanes(lanes, visit, { countVisible, isFiltering, focusMilestone });
		const { active, completed, isCompletedGroupOpen } = arrangement;
		const hiddenKeys = new Set([
			...active.filter((lane) => !lane.isOpen).map((lane) => lane.key),
			...completed.filter((lane) => !lane.isOpen || !isCompletedGroupOpen).map((lane) => lane.key),
		]);
		const setOpen = (key: string, isOpen: boolean) =>
			setVisit((current) => setLaneOpen(current, key, isOpen, isFiltering));
		return { ...arrangement, hiddenKeys, setOpen };
	}, [lanes, visibleTasksByLane, visit, isFiltering, focusMilestone]);
}
