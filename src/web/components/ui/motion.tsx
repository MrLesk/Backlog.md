import { type Ref, useCallback, useLayoutEffect, useRef, useState } from "react";

export type PresenceState = "open" | "closed";

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
	);
}

export function supportsCssAnimationExit(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.AnimationEvent === "function" &&
		!prefersReducedMotion()
	);
}

export function mergeRefs<T>(...refs: Array<Ref<T> | undefined>): (node: T | null) => void {
	return (node: T | null) => {
		for (const ref of refs) {
			if (!ref) continue;
			if (typeof ref === "function") ref(node);
			else (ref as { current: T | null }).current = node;
		}
	};
}

/**
 * Tracks enter/exit presence for animated overlays and disclosures.
 *
 * When CSS animations are active in a real browser, setting `present` to `false` flips `state` to `"closed"`
 * and keeps `isPresent` true until the element's exit `@keyframes` completes (`animationend`).
 * Under `prefers-reduced-motion: reduce` or in non-animated DOM environments (such as JSDOM tests),
 * `isPresent` becomes `false` synchronously on the closing render with zero timers.
 */
export function usePresence<T extends HTMLElement = HTMLElement>(
	present: boolean,
	fallbackExitMs = 260,
): {
	isPresent: boolean;
	state: PresenceState;
	ref: (node: T | null) => void;
} {
	const [mounted, setMounted] = useState(present);
	const nodeRef = useRef<T | null>(null);
	const canAnimate = supportsCssAnimationExit();

	if (present && !mounted) {
		setMounted(true);
	} else if (!present && mounted && !canAnimate) {
		setMounted(false);
	}

	const isPresent = present || (mounted && canAnimate);
	const state: PresenceState = present ? "open" : "closed";

	const setNode = useCallback((node: T | null) => {
		nodeRef.current = node;
	}, []);

	useLayoutEffect(() => {
		if (present || !isPresent) return;
		const node = nodeRef.current;
		if (!node || typeof window === "undefined") {
			setMounted(false);
			return;
		}
		return onExitAnimation(node, () => setMounted(false), fallbackExitMs);
	}, [present, isPresent, fallbackExitMs]);

	return { isPresent, state, ref: setNode };
}

/**
 * Retains the most recent non-null value so a closing drawer, modal, or toast keeps rendering
 * its departing content throughout its exit animation instead of blanking out.
 */
export function useLatestDefined<T>(value: T | null | undefined): T | null {
	const lastRef = useRef<T | null>(value ?? null);
	if (value !== null && value !== undefined) {
		lastRef.current = value;
	}
	return (value ?? lastRef.current) ?? null;
}

/** A cancelled entrance can arrive after the exit has started. Only finish the exit we observed. */
export function onExitAnimation(node: HTMLElement, finish: () => void, timeout: number) {
	const animationName = window.getComputedStyle?.(node)?.animationName ?? "";
	if (!animationName || animationName === "none") {
		finish();
		return;
	}

	const complete = () => {
		cleanup();
		finish();
	};
	const handleEnd = (event: AnimationEvent) => {
		if (event.target === node && event.animationName === animationName) complete();
	};
	node.addEventListener("animationend", handleEnd);
	node.addEventListener("animationcancel", handleEnd);
	const timer = window.setTimeout(complete, timeout);
	function cleanup() {
		node.removeEventListener("animationend", handleEnd);
		node.removeEventListener("animationcancel", handleEnd);
		window.clearTimeout(timer);
	}
	return cleanup;
}
