import type { ReactNode, Ref } from "react";

interface PropertySelectProps {
	/** The accessible name of the select, such as "Task status". */
	label: string;
	value: string;
	choices: Array<{ value: string; label: string }>;
	onChange: (value: string) => void;
	disabled?: boolean;
	/** While the chosen value is being saved: the field dims as when disabled, but the select keeps keyboard focus. */
	saving?: boolean;
	describedBy?: string;
	invalid?: boolean;
	/** The select itself, for a page that moves keyboard focus to it. */
	ref?: Ref<HTMLSelectElement>;
	/** The value as drawn: a status mark or badge, priority bars, a chip or text. */
	children: ReactNode;
}

/**
 * A property value that changes in place: the value is drawn as in the page, and a native select lies over it,
 * invisible, so a click anywhere on it opens the choices and the keyboard and screen readers use the select as usual.
 * Only a change of the choice calls onChange. The filter panel of the Tasks page draws its selects the same way.
 */
export default function PropertySelect({
	label,
	value,
	choices,
	onChange,
	disabled,
	saving,
	describedBy,
	invalid,
	ref,
	children,
}: PropertySelectProps) {
	return (
		<span className="relative inline-flex property-field min-w-0 items-center gap-[7px] hover:bg-hover has-[select:disabled]:opacity-60 has-[select[aria-disabled=true]]:opacity-60">
			<span aria-hidden="true" className="flex min-w-0 items-center gap-[7px]">
				{children}
			</span>
			<select
				ref={ref}
				aria-label={label}
				aria-disabled={saving || undefined}
				aria-describedby={describedBy}
				aria-invalid={invalid || undefined}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				disabled={disabled}
				className="absolute inset-0 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
			>
				{choices.map((choice) => (
					<option key={choice.value} value={choice.value}>
						{choice.label}
					</option>
				))}
			</select>
		</span>
	);
}
