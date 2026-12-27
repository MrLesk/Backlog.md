import { prefersReducedMotion } from "../components/ui/motion";

/**
 * Shows where tasks go when their status changes in the background: a copy of the card travels from the old place to
 * the new one, and the other cards slide to theirs. TaskMotion.tsx connects it to React.
 *
 * It knows the page only by these attributes:
 * - data-motion-task: the card or row of a task, with the key of the task.
 * - data-motion-group: a column or a list group, with the name of its status.
 * - data-motion-slide: any other block that moves when the cards above it change, such as a milestone lane.
 * - data-motion-list: the cards of a column that nothing stands below. The column grows and shrinks with them.
 * - data-status-mark: the mark of StatusMark. The first one in a group is the one in its header.
 */
const SLIDING = "[data-motion-task], [data-motion-group], [data-motion-slide]";
const CARD_LIST = "[data-motion-list]";
const STATUS_MARK = "[data-status-mark]";

// The travel has the time, the curve and the arc of the task pins on the Groma map.
const TRAVEL_MS = 850;
const TRAVEL_STEPS = 24;
const MAX_ARC_PX = 40;
/** Tasks that move together start one after the other. */
const STAGGER_MS = 90;
/** More tasks than this are a branch switch or a bulk edit, not work to watch. */
const MAX_TRAVELLERS = 8;
const SLIDE = { duration: 450, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
const FLIP_DELAY_MS = 320;
const FLIP_MS = 500;
/** How long the badge stays on the card after the landing. */
const BADGE_HOLD_MS = 900;
const HALO_MS = 2000;
/** The page counts as idle when the person has done nothing in it for this long. */
const IDLE_AFTER_MS = 2000;
const PERSON_ACTS = ["pointerdown", "keydown", "wheel", "touchmove", "dragover"] as const;

/**
 * Where a travel starts or ends: the middle of the copy's left edge in the window, and how it looks there. The left
 * edge, because a row of the list is as wide as the page and has to shrink towards the status mark at its left end.
 */
interface Spot {
	x: number;
	y: number;
	scale: number;
	opacity: number;
}

/** Where a task stands on the page. */
interface Place {
	card: HTMLElement | null;
	/** The size of the card before any scaling. */
	width: number;
	height: number;
	/**
	 * The card, or the status mark of its group while the card is not in view. When both are out of view, the edge of the
	 * page in their direction. Null when the page has neither.
	 */
	spot: Spot | null;
	isCardInView: boolean;
	mark: Element | null;
}

/** The page before an update. */
export interface PageBefore {
	boxes: Map<Element, DOMRect>;
	places: Map<string, Place>;
}

interface Flight {
	copy: HTMLElement;
	/** Keeps the real card hidden until the copy lands on it. */
	hiding: Animation | undefined;
	isLanded: () => boolean;
}

export class TaskMotionPlayer {
	private readonly flights = new Map<string, Flight>();
	private slides: Animation[] = [];
	private lastActionAt = Number.NEGATIVE_INFINITY;

	/** Starts to watch for what the person does. Call stop() when the page goes away. */
	start(): void {
		for (const event of PERSON_ACTS)
			window.addEventListener(event, this.onPersonActs, { capture: true, passive: true });
	}

	stop(): void {
		for (const event of PERSON_ACTS) window.removeEventListener(event, this.onPersonActs, { capture: true });
		this.endFlights();
	}

	private canPlay(): boolean {
		return (
			document.visibilityState === "visible" &&
			typeof document.body.animate === "function" &&
			!prefersReducedMotion() &&
			performance.now() - this.lastActionAt > IDLE_AFTER_MS
		);
	}

	/**
	 * Reads the page before React updates it, or returns null when the update should not move. `statuses` holds the status
	 * every task still has on the page.
	 */
	measure(root: HTMLElement, statuses: ReadonlyMap<string, string>, movedTasks: readonly string[]): PageBefore | null {
		if (movedTasks.length > MAX_TRAVELLERS || !this.canPlay()) {
			this.endFlights();
			return null;
		}
		const boxes = new Map(
			[...root.querySelectorAll(`${SLIDING}, ${CARD_LIST}`)].map((element) => [
				element,
				element.getBoundingClientRect(),
			]),
		);
		const places = new Map(movedTasks.map((key) => [key, findPlace(root, key, statuses.get(key))]));
		// A task that is still on its way continues from where it is, also when only another task moved.
		for (const [key, { copy, isLanded }] of this.flights) {
			if (isLanded()) continue;
			const place = places.get(key) ?? findPlace(root, key, statuses.get(key));
			places.set(key, { ...place, spot: spotOfCopy(copy), isCardInView: true });
		}
		return { boxes, places };
	}

	/** Plays the way from the page before to the page now. `statuses` holds the new status of every task. */
	play(root: HTMLElement, statuses: ReadonlyMap<string, string>, before: PageBefore): void {
		this.endFlights();
		for (const slide of this.slides) slide.cancel();
		this.slides = [];

		const travels = [...before.places]
			.map(([key, from]) => ({ key, from, to: findPlace(root, key, statuses.get(key)) }))
			.filter(({ from, to }) => from.isCardInView || to.isCardInView);
		if (travels.length === 0) return;

		this.slides = [...slideToNewPlaces(root, before.boxes), ...resizeCardLists(root, before.boxes)];
		travels.forEach(({ key, from, to }, index) => {
			this.flights.set(key, fly(from, to, index * STAGGER_MS));
		});
	}

	private readonly onPersonActs = () => {
		this.lastActionAt = performance.now();
		// The copies are fixed to the window, so they must not outlive a scroll or cover what the person points at.
		this.endFlights();
	};

	private endFlights(): void {
		for (const { copy, hiding } of this.flights.values()) {
			hiding?.cancel();
			copy.remove();
		}
		this.flights.clear();
	}
}

/** The key of a task in data-motion-task. Two projects of a workspace can use the same task ID. */
export function taskMotionKey(taskId: string, projectId?: string): string {
	return projectId === undefined ? taskId : `${projectId}:${taskId}`;
}

/** The tasks that are in both maps with a different status. */
export function findMovedTasks(before: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): string[] {
	return [...now].filter(([key, status]) => before.has(key) && before.get(key) !== status).map(([key]) => key);
}

function findPlace(root: HTMLElement, key: string, status: string | undefined): Place {
	const card = root.querySelector<HTMLElement>(`[data-motion-task="${CSS.escape(key)}"]`);
	// A closed group of the list has no row for the task, so the group is found by its status.
	const group =
		card?.closest("[data-motion-group]") ??
		(status === undefined ? null : root.querySelector(`[data-motion-group="${CSS.escape(status)}"]`));
	const mark = (group ?? card)?.querySelector(STATUS_MARK) ?? null;
	const box = card?.getBoundingClientRect();
	const isCardInView = card !== null && isInView(card);
	return {
		card,
		width: box?.width ?? 0,
		height: box?.height ?? 0,
		spot: isCardInView && card ? { ...leftEdgeOf(card), scale: 1, opacity: 1 } : findSpotWithoutCard(root, card, mark),
		isCardInView,
		mark,
	};
}

function findSpotWithoutCard(root: HTMLElement, card: HTMLElement | null, mark: Element | null): Spot | null {
	if (mark && isInView(mark)) return { ...centerOf(mark), scale: 0.15, opacity: 0 };
	const page = root.closest("main")?.getBoundingClientRect();
	const target = (card ?? mark)?.getBoundingClientRect();
	if (!page || !target?.width) return null;
	return {
		x: Math.min(Math.max(target.left, page.left), page.right),
		y: Math.min(Math.max(target.top, page.top), page.bottom),
		scale: 0.9,
		opacity: 0,
	};
}

/** Whether the center of the element is what the person sees there: not scrolled away and not under a panel. */
function isInView(element: Element): boolean {
	const { x, y } = centerOf(element);
	return element.contains(document.elementFromPoint(x, y));
}

function centerOf(element: Element): { x: number; y: number } {
	const { left, top, width, height } = element.getBoundingClientRect();
	return { x: left + width / 2, y: top + height / 2 };
}

function leftEdgeOf(element: Element): { x: number; y: number } {
	return { x: element.getBoundingClientRect().left, y: centerOf(element).y };
}

function spotOfCopy(copy: HTMLElement): Spot {
	return {
		...leftEdgeOf(copy),
		scale: copy.getBoundingClientRect().width / copy.offsetWidth,
		opacity: Number(getComputedStyle(copy).opacity),
	};
}

/** Moves every block that stands somewhere else now from its old place to the new one. */
function slideToNewPlaces(root: HTMLElement, boxesBefore: ReadonlyMap<Element, DOMRect>): Animation[] {
	const slides: Animation[] = [];
	const offsets = new Map<Element, { x: number; y: number }>();
	const blocks = [...root.querySelectorAll<HTMLElement>(SLIDING)].map((element) => ({
		element,
		now: element.getBoundingClientRect(),
	}));
	// Outer blocks come first. They carry their inner blocks along, so an inner block moves only by the rest.
	for (const { element, now } of blocks) {
		const outer = element.parentElement?.closest(SLIDING);
		const carried = (outer && offsets.get(outer)) ?? { x: 0, y: 0 };
		const old = boxesBefore.get(element);
		const offset = old ? { x: old.left - now.left, y: old.top - now.top } : carried;
		offsets.set(element, offset);

		const x = offset.x - carried.x;
		const y = offset.y - carried.y;
		const hasMoved = Math.abs(x) >= 1 || Math.abs(y) >= 1;
		// A long column can have thousands of cards that nobody sees.
		const isSeen =
			Math.max(now.bottom, now.bottom + offset.y) > 0 && Math.min(now.top, now.top + offset.y) < window.innerHeight;
		if (!hasMoved || !isSeen) continue;
		slides.push(element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], SLIDE));
	}
	return slides;
}

function resizeCardLists(root: HTMLElement, boxesBefore: ReadonlyMap<Element, DOMRect>): Animation[] {
	return [...root.querySelectorAll<HTMLElement>(CARD_LIST)].flatMap((list) => {
		const old = boxesBefore.get(list)?.height;
		const now = list.getBoundingClientRect().height;
		return old === undefined || old === now
			? []
			: [list.animate([{ height: `${old}px` }, { height: `${now}px` }], SLIDE)];
	});
}

/** Sends a copy of the card from one place to the other. A place that is not on the page is where the other one is. */
function fly(from: Place, to: Place, delay: number): Flight {
	const start = from.spot ?? { ...(to.spot as Spot), scale: 0.9, opacity: 0 };
	const end = to.spot ?? { ...start, scale: 0.9, opacity: 0 };
	const model = to.card ? to : from;
	const { copy, face, badge, coin } = createCopy(model, from.mark ?? to.mark, to.mark ?? from.mark);
	document.body.append(copy);

	const travel = copy.animate(travelFrames(start, end, model), { duration: TRAVEL_MS, delay, fill: "both" });
	const landing = delay + TRAVEL_MS;
	face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: landing, fill: "forwards" });
	coin.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(180deg)" }], {
		duration: FLIP_MS,
		delay: delay + FLIP_DELAY_MS,
		easing: "ease",
		fill: "both",
	});
	badge.animate(
		[
			{ transform: "scale(0)", easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
			{ transform: "scale(1)", offset: 0.14 },
			{ transform: "scale(1)", offset: 0.88, easing: "ease-in" },
			{ transform: "scale(0)" },
		],
		{ duration: TRAVEL_MS + BADGE_HOLD_MS, delay, fill: "both" },
	).onfinish = () => copy.remove();

	let hiding: Animation | undefined;
	if (to.isCardInView && to.card) {
		hiding = to.card.animate([{ opacity: 0 }, { opacity: 0 }], landing);
		to.card.animate(HALO_FRAMES, { duration: HALO_MS, delay: landing });
	} else if (to.spot) {
		to.mark?.animate([{ transform: "scale(1)" }, { transform: "scale(1.6)" }, { transform: "scale(1)" }], {
			duration: 320,
			delay: landing - 80,
			easing: "ease-out",
		});
	}
	return { copy, hiding, isLanded: () => travel.playState === "finished" };
}

/** A halo that lights up, breathes once and goes out. */
const HALO_FRAMES: Keyframe[] = [0, 1, 0.35, 0.9, 0].map((strength) => ({
	borderRadius: "10px",
	boxShadow: ["0 0 0 2px", "0 0 14px 2px"]
		.map((shape) => `${shape} color-mix(in srgb, var(--color-accent-strong) ${strength * 100}%, transparent)`)
		.join(", "),
	easing: "ease-in-out",
}));

function travelFrames(start: Spot, end: Spot, size: { width: number; height: number }): Keyframe[] {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const distance = Math.hypot(dx, dy);
	const arc = distance === 0 ? 0 : Math.min(MAX_ARC_PX, distance * 0.15) / distance;
	// Across the way: up, or to the side for a way straight up or down. Two tasks that swap places pass each other.
	const side = dx < 0 ? -1 : 1;
	return Array.from({ length: TRAVEL_STEPS + 1 }, (_, step) => {
		const progress = step / TRAVEL_STEPS;
		const eased = progress * progress * (3 - 2 * progress);
		const lift = Math.sin(Math.PI * eased);
		const x = start.x + dx * eased + side * dy * arc * lift;
		const y = start.y + dy * eased - side * dx * arc * lift;
		// The copy stays readable for most of the way and changes its size close to a status mark.
		const change = end.scale < start.scale ? eased ** 3 : 1 - (1 - eased) ** 3;
		const raised = 1 + (10 / Math.max(size.width, 1)) * lift;
		const scale = (start.scale + (end.scale - start.scale) * change) * raised;
		return {
			opacity: start.opacity + (end.opacity - start.opacity) * change,
			transform: `translate(${x}px, ${y - size.height / 2}px) scale(${scale})`,
		};
	});
}

/** The copy of a card, with a badge that turns from the old status to the new one. Its look is in motion.css. */
function createCopy(model: Place, oldMark: Element | null, newMark: Element | null) {
	const copy = createElement("task-copy");
	copy.inert = true;
	copy.ariaHidden = "true";
	copy.style.width = `${model.width}px`;
	copy.style.height = `${model.height}px`;

	const face = createElement("task-copy-face");
	if (model.card) face.append(model.card.cloneNode(true));

	const badge = createElement("task-copy-badge");
	const coin = createElement("task-copy-coin");
	for (const mark of [oldMark, newMark]) {
		const side = createElement("task-copy-coin-side");
		if (mark) side.append(mark.cloneNode(true));
		coin.append(side);
	}
	badge.append(coin);
	copy.append(face, badge);
	return { copy, face, badge, coin };
}

function createElement(className: string): HTMLElement {
	const element = document.createElement("div");
	element.className = className;
	return element;
}
