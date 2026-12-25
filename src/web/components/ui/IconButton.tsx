import type { ButtonHTMLAttributes, Ref } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { type ButtonVariant, type ControlSize, iconButtonClass } from "./controls";
import { SpinnerIcon } from "./icons";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
	label: string;
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	loading?: boolean;
	touchTarget?: boolean;
	tooltipId?: string;
	ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
	label,
	variant = "quiet",
	size = "md",
	active = false,
	loading = false,
	touchTarget = false,
	tooltipId,
	title,
	type = "button",
	disabled,
	className,
	children,
	ref,
	...rest
}: IconButtonProps) {
	const spinnerSize = size === "sm" ? "size-3.5 shrink-0" : "size-4 shrink-0";
	const mergedClassName = [loading ? "disabled:opacity-85" : "", className].filter(Boolean).join(" ") || undefined;
	return (
		<button
			ref={ref}
			type={type}
			aria-label={label}
			title={title ?? (tooltipId ? undefined : label)}
			data-tooltip-id={tooltipId}
			data-tooltip-content={tooltipId ? label : undefined}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
			data-loading={loading ? "true" : undefined}
			className={iconButtonClass({ variant, size, active, touchTarget, className: mergedClassName })}
			{...rest}
		>
			{loading ? (
				<SpinnerIcon className={spinnerSize} />
			) : (
				children
			)}
		</button>
	);
}

export interface IconButtonLinkProps extends Omit<LinkProps, "aria-label"> {
	label: string;
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	touchTarget?: boolean;
	tooltipId?: string;
	ref?: Ref<HTMLAnchorElement>;
}

export function IconButtonLink({
	label,
	variant = "quiet",
	size = "md",
	active = false,
	touchTarget = false,
	tooltipId,
	title,
	className,
	children,
	ref,
	...rest
}: IconButtonLinkProps) {
	return (
		<Link
			ref={ref}
			aria-label={label}
			title={title ?? (tooltipId ? undefined : label)}
			data-tooltip-id={tooltipId}
			data-tooltip-content={tooltipId ? label : undefined}
			className={iconButtonClass({ variant, size, active, touchTarget, className })}
			{...rest}
		>
			{children}
		</Link>
	);
}

export default IconButton;
