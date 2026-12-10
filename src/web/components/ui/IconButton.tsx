import type { ButtonHTMLAttributes, Ref } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { type ButtonVariant, type ControlSize, iconButtonClass } from "./controls";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
	label: string;
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	touchTarget?: boolean;
	tooltipId?: string;
	ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
	label,
	variant = "quiet",
	size = "md",
	active = false,
	touchTarget = false,
	tooltipId,
	title,
	type = "button",
	className,
	children,
	ref,
	...rest
}: IconButtonProps) {
	return (
		<button
			ref={ref}
			type={type}
			aria-label={label}
			title={title ?? (tooltipId ? undefined : label)}
			data-tooltip-id={tooltipId}
			data-tooltip-content={tooltipId ? label : undefined}
			className={iconButtonClass({ variant, size, active, touchTarget, className })}
			{...rest}
		>
			{children}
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
