export type MutationStateKey = "archiveState" | "restoreState" | "deleteState" | "demotionState";
export type MutationProgressState = "moved" | "partial";
export type DemotionFailureCause = "cleanup" | "commit";

const MUTATION_STATE_SYMBOL = Symbol.for("backlog.partialMutationState");

export interface PartialMutationMetadata {
	states: Partial<Record<MutationStateKey, MutationProgressState>>;
	demotionFailureCause?: DemotionFailureCause;
}

type MutationTaggedObject = {
	[MUTATION_STATE_SYMBOL]?: PartialMutationMetadata;
	data?: unknown;
} & Partial<Record<MutationStateKey, unknown>> & {
		demotionFailureCause?: unknown;
	};

/**
 * Tag an error thrown after the filesystem phase of a two-phase mutation succeeded,
 * preserving both typed symbol metadata in-process and wire-compatible properties.
 */
export function attachMutationState(
	error: unknown,
	key: MutationStateKey,
	state: MutationProgressState = "moved",
	demotionFailureCause?: DemotionFailureCause,
): Error {
	const failure = (error instanceof Error ? error : new Error(String(error))) as Error & MutationTaggedObject;
	const existing = failure[MUTATION_STATE_SYMBOL] ?? { states: {} };
	existing.states[key] = state;
	if (key === "demotionState" && demotionFailureCause) {
		existing.demotionFailureCause = demotionFailureCause;
	}
	failure[MUTATION_STATE_SYMBOL] = existing;
	failure[key] = state;
	if (key === "demotionState" && demotionFailureCause) {
		failure.demotionFailureCause = demotionFailureCause;
	}
	return failure;
}

function readWireCandidate(source: unknown): Record<string, unknown> | null {
	if (!source || typeof source !== "object") {
		return null;
	}
	const tagged = source as MutationTaggedObject;
	if (tagged.data && typeof tagged.data === "object") {
		return tagged.data as Record<string, unknown>;
	}
	return source as Record<string, unknown>;
}

export function readMutationState(error: unknown, key: MutationStateKey): MutationProgressState | undefined {
	if (error && typeof error === "object") {
		const symbolState = (error as MutationTaggedObject)[MUTATION_STATE_SYMBOL]?.states[key];
		if (symbolState === "moved" || symbolState === "partial") {
			return symbolState;
		}
	}

	const wire = readWireCandidate(error);
	const raw = wire?.[key];
	return raw === "moved" || raw === "partial" ? raw : undefined;
}

export function readMutationDemotionCause(error: unknown): DemotionFailureCause | undefined {
	if (error && typeof error === "object") {
		const symbolCause = (error as MutationTaggedObject)[MUTATION_STATE_SYMBOL]?.demotionFailureCause;
		if (symbolCause === "cleanup" || symbolCause === "commit") {
			return symbolCause;
		}
	}

	const wire = readWireCandidate(error);
	const raw = wire?.demotionFailureCause;
	return raw === "cleanup" || raw === "commit" ? raw : undefined;
}
