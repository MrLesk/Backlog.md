import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useI18n } from "../contexts/I18nContext";
import { POPOVER_ITEM, POPOVER_MENU } from "./ui/controls";

interface LabelFilterDropdownProps {
	availableLabels: string[];
	selectedLabels: string[];
	onChange: (labels: string[]) => void;
	menuId: string;
	className?: string;
	label?: string;
	emptyLabel?: string;
	noOptionsLabel?: string;
	clearLabel?: string;
}

/** A button that opens a checkbox list for choosing several values, such as labels or statuses. */
export default function LabelFilterDropdown({
	availableLabels,
	selectedLabels,
	onChange,
	menuId,
	className = "min-w-[200px]",
	label,
	emptyLabel,
	noOptionsLabel,
	clearLabel,
}: LabelFilterDropdownProps) {
	const { t } = useI18n();
	const effectiveLabel = label ?? t("common.labels");
	const effectiveEmptyLabel = emptyLabel ?? t("common.all");
	const effectiveNoOptionsLabel = noOptionsLabel ?? t("tasks.noLabels");
	const effectiveClearLabel = clearLabel ?? t("tasks.clearLabelFilter");
	const [isOpen, setIsOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement | null>(null);
	const menuRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (!isOpen) return;
		const handleClickOutside = (event: MouseEvent) => {
			const target = event.target as Node;
			if (
				buttonRef.current &&
				menuRef.current &&
				!buttonRef.current.contains(target) &&
				!menuRef.current.contains(target)
			) {
				setIsOpen(false);
			}
		};
		document.addEventListener("mousedown", handleClickOutside);
		return () => document.removeEventListener("mousedown", handleClickOutside);
	}, [isOpen]);

	const toggleLabel = (label: string) => {
		const next = selectedLabels.includes(label)
			? selectedLabels.filter((item) => item !== label)
			: [...selectedLabels, label];
		onChange(next);
	};

	// Escape closes the list and returns focus to the button, so keyboard users never leave an open list behind.
	const closeOnEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !isOpen) return;
		event.stopPropagation();
		setIsOpen(false);
		buttonRef.current?.focus();
	};

	return (
		<div className="relative" onKeyDown={closeOnEscape}>
			<button
				type="button"
				ref={buttonRef}
				onClick={() => setIsOpen((open) => !open)}
				aria-expanded={isOpen}
				aria-controls={menuId}
				className={`${className} h-8 rounded-control border border-line bg-surface px-2.5 text-left text-sm text-ink transition-colors duration-200 hover:bg-hover focus-ring`}
			>
				<div className="flex items-center justify-between gap-2">
					<span>{effectiveLabel}</span>
					<span className="truncate text-xs text-ink-3">
						{selectedLabels.length === 0
							? effectiveEmptyLabel
							: selectedLabels.length === 1
								? selectedLabels[0]
								: t("tasks.selectedCount", { count: selectedLabels.length })}
					</span>
				</div>
			</button>
			{isOpen && (
				<div
					id={menuId}
					ref={menuRef}
					className={`absolute mt-1 max-h-56 w-[220px] ${POPOVER_MENU}`}
				>
					{availableLabels.length === 0 ? (
						<div className="px-2.5 py-1.5 text-[13px] text-ink-3">{effectiveNoOptionsLabel}</div>
					) : (
						availableLabels.map((optionLabel) => {
							const isSelected = selectedLabels.includes(optionLabel);
							return (
								<label
									key={optionLabel}
									className={POPOVER_ITEM}
								>
									<input
										type="checkbox"
										checked={isSelected}
										onChange={() => toggleLabel(optionLabel)}
										className="checkbox focus-ring"
									/>
									<span className="truncate">{optionLabel}</span>
								</label>
							);
						})
					)}
					{selectedLabels.length > 0 && (
						<>
							<div className="my-1 border-t border-line-soft" />
							<button
								type="button"
								className={`${POPOVER_ITEM} text-xs text-accent-text focus-ring`}
								onClick={() => {
									onChange([]);
									setIsOpen(false);
								}}
							>
								{effectiveClearLabel}
							</button>
						</>
					)}
				</div>
			)}
		</div>
	);
}
