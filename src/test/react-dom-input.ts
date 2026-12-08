import { act } from "react";

// react-dom decides once, while its module is evaluated, whether it can listen for `input`
// events. Evaluated without a DOM on globalThis - which happens whenever the jsdom preload is
// not the module instance a realm ends up using, as under `bun test --isolate` - it falls back
// to its legacy focus + keyup value polyfill and ignores `input` entirely, silently dropping the
// typed value. Driving both paths keeps the value reaching onChange exactly once either way: the
// polyfill ignores `input`, and the modern path ignores `keyup`.
//
// The value has to go through the prototype setter because react-dom overwrites `value` on the
// element itself to track what it last rendered, and a write it can see is a write it ignores.
//
// The polyfill also watches the focused element through IE's `onpropertychange` hook, so a jsdom
// window rendered into by these tests needs the `attachEvent`/`detachEvent` no-ops its setup
// installs - react-dom throws out of its own focus listener otherwise.
//
// Callers keep their own `act` wrapping: how much each of them needs to flush afterwards differs.
export function setNativeInputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
	const ownerWindow = element.ownerDocument.defaultView ?? window;
	element.focus();
	const valueSetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set;
	valueSetter?.call(element, value);
	element.dispatchEvent(new ownerWindow.Event("input", { bubbles: true }));
	element.dispatchEvent(new ownerWindow.KeyboardEvent("keyup", { bubbles: true }));
}

export function comboboxValue(trigger: HTMLElement): string {
	return trigger.getAttribute("data-value") ?? "";
}

export function findCombobox(scope: ParentNode, ariaLabel: string): HTMLButtonElement {
	const match = Array.from(scope.querySelectorAll<HTMLButtonElement>('[role="combobox"]')).find(
		(element) => element.getAttribute("aria-label") === ariaLabel,
	);
	if (!match) {
		throw new Error(`Missing combobox with aria-label ${JSON.stringify(ariaLabel)}`);
	}
	return match;
}

export function readComboboxChoices(trigger: HTMLElement): Array<{ value: string; label: string }> {
	const ownerDocument = trigger.ownerDocument;
	const ownerWindow = ownerDocument.defaultView ?? window;
	const wasOpen = trigger.getAttribute("aria-expanded") === "true";
	if (!wasOpen) {
		act(() => {
			trigger.dispatchEvent(new ownerWindow.MouseEvent("click", { bubbles: true }));
		});
	}
	const listboxId = trigger.getAttribute("aria-controls");
	const listbox = listboxId
		? ownerDocument.getElementById(listboxId)
		: trigger.parentElement?.querySelector('[role="listbox"]');
	const choices = Array.from(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).map((option) => ({
		value: option.getAttribute("data-value") ?? "",
		label: option.getAttribute("data-label") ?? option.textContent?.trim() ?? "",
	}));
	if (!wasOpen && trigger.getAttribute("aria-expanded") === "true") {
		act(() => {
			trigger.dispatchEvent(new ownerWindow.MouseEvent("click", { bubbles: true }));
		});
	}
	return choices;
}

export async function selectComboboxOption(trigger: HTMLElement, value: string): Promise<void> {
	if ((trigger as HTMLButtonElement).disabled || trigger.getAttribute("aria-disabled") === "true") {
		return;
	}
	const ownerDocument = trigger.ownerDocument;
	const ownerWindow = ownerDocument.defaultView ?? window;
	if (trigger.getAttribute("aria-expanded") !== "true") {
		await act(async () => {
			trigger.dispatchEvent(new ownerWindow.MouseEvent("click", { bubbles: true }));
		});
	}
	const listboxId = trigger.getAttribute("aria-controls");
	const listbox = listboxId
		? ownerDocument.getElementById(listboxId)
		: trigger.parentElement?.querySelector('[role="listbox"]');
	const option = Array.from(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).find(
		(candidate) => candidate.getAttribute("data-value") === value,
	);
	if (!option) {
		throw new Error(
			`Combobox ${JSON.stringify(trigger.getAttribute("aria-label"))} offers no option ${JSON.stringify(value)}`,
		);
	}
	await act(async () => {
		option.dispatchEvent(new ownerWindow.MouseEvent("click", { bubbles: true }));
		await Promise.resolve();
	});
}
