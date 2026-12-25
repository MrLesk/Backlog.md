import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import type { LaneMode } from "./lanes.ts";
import { readLaneMode, rememberLaneMode, type TaskLayout } from "./task-view.ts";

/** The lanes of the board on a page with tasks, and how to change them. The page's address keeps them, see task-view.ts. */
export function useLaneMode(layout: TaskLayout): [LaneMode, (mode: LaneMode) => void] {
	const [searchParams, setSearchParams] = useSearchParams();
	const laneMode = readLaneMode(searchParams);

	useEffect(() => {
		if (layout === "board") rememberLaneMode(laneMode);
	}, [layout, laneMode]);

	const changeLaneMode = (mode: LaneMode) => {
		// Remembered first: "none" leaves the URL without a lane, and readLaneMode then reads the remembered mode.
		rememberLaneMode(mode);
		setSearchParams(
			(params) => {
				const next = new URLSearchParams(params);
				if (mode === "none") next.delete("lane");
				else next.set("lane", mode);
				return next;
			},
			{ replace: true },
		);
	};
	return [laneMode, changeLaneMode];
}
