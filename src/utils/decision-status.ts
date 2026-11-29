import { DEFAULT_DECISION_STATUSES } from "../constants/index.ts";
import type { BacklogConfig } from "../types/index.ts";

/** The ordered status choices, including the defaults for projects without a configured list. */
export function getDecisionStatusValues(config?: Pick<BacklogConfig, "decisionStatuses"> | null): string[] {
	return config?.decisionStatuses?.length ? config.decisionStatuses : [...DEFAULT_DECISION_STATUSES];
}
