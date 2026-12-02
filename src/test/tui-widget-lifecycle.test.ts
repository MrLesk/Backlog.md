import { expect, it } from "bun:test";
import { box, list, type ScreenInterface } from "neo-neo-bblessed";
import { createScreen } from "../ui/tui.ts";

type InputScreen = ScreenInterface & { clickable: unknown[]; keyable: unknown[] };

function emit(widget: unknown, event: string, ...args: unknown[]): void {
	(widget as { emit: (event: string, ...args: unknown[]) => void }).emit(event, ...args);
}

it("releases nested input widgets on teardown and keeps sibling input working", () => {
	const descriptor = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
	Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: true });
	const screen = createScreen({ smartCSR: false }) as InputScreen;
	Object.defineProperty(screen, "width", { configurable: true, value: 100 });
	Object.defineProperty(screen, "height", { configurable: true, value: 30 });
	try {
		const sibling = list({
			parent: screen,
			top: 12,
			width: 50,
			height: 5,
			mouse: true,
			keys: true,
			items: ["First", "Second"],
		});
		const initialMouseWidgets = screen.clickable.length;
		const initialKeyboardWidgets = screen.keyable.length;
		const panel = box({ parent: screen, width: 50, height: 10, mouse: true });
		list({ parent: panel, width: 40, height: 8, mouse: true, keys: true, items: ["Old A", "Old B"] });

		panel.destroy();
		expect(screen.clickable.length).toBe(initialMouseWidgets);
		expect(screen.keyable.length).toBe(initialKeyboardWidgets);
		expect(screen.clickable).toContain(sibling);
		expect(screen.keyable).toContain(sibling);

		screen.render();
		emit(screen.program, "mouse", { action: "mousedown", x: 2, y: 13 });
		emit(screen.program, "mouse", { action: "mouseup", x: 2, y: 13 });
		expect(sibling.selected).toBe(1);
		sibling.focus();
		emit(screen.program, "keypress", "", { name: "up", full: "up" });
		expect(sibling.selected).toBe(0);
	} finally {
		screen.destroy();
		if (descriptor) Object.defineProperty(process.stdout, "isTTY", descriptor);
		else Reflect.deleteProperty(process.stdout, "isTTY");
	}
});
