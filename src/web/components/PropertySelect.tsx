import type { ReactNode, Ref } from "react";
import SelectPopover, { type SelectChoice } from "./ui/SelectPopover";

interface PropertySelectProps {
	/** The accessible name of the select, such as "Task status". */
	label: string;
	value: string;
	choices: readonly SelectChoice[];
	onChange: (value: string) => void;
	disabled?: boolean;
	/** Use all available space and show the dropdown arrow in a form. */
	framed?: boolean;
	/** While the chosen value is being saved: the field dims as when disabled, but the control keeps keyboard focus. */
	saving?: boolean;
	describedBy?: string;
	invalid?: boolean;
	/** The combobox trigger button itself, for a page that moves keyboard focus to it. */
	ref?: Ref<HTMLButtonElement>;
	/** The value as drawn: a status mark or badge, priority bars, a chip or text. */
	children: ReactNode;
}

/**
 * A property value that changes in place: the value is drawn as in the page inside a Backlog 2.0 property-field
 * trigger, and clicking or pressing Enter/Space/Arrow keys opens the themed SelectPopover listbox.
 */
export default function PropertySelect({
	label,
	value,
	choices,
	onChange,
	disabled,
	framed,
	saving,
	describedBy,
	invalid,
	ref,
	children,
}: PropertySelectProps) {
	return (
		<SelectPopover
			ref={ref}
			label={label}
			value={value}
			choices={choices}
			onChange={onChange}
			disabled={disabled}
			saving={saving}
			describedBy={describedBy}
			invalid={invalid}
			showCaret={framed}
			wrapperClassName={`relative inline-flex min-w-0 ${framed ? "w-full" : ""}`}
			align={framed ? "end" : "start"}
			triggerClassName={framed ? undefined : "inline-flex property-field min-w-0 items-center gap-[7px] text-left hover:bg-hover focus-ring disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:opacity-60"}
		>
			<span className={`flex min-w-0 items-center gap-[7px] ${framed ? "flex-1" : ""}`}>{children}</span>
		</SelectPopover>
	);
}
