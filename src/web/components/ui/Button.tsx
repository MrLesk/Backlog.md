import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { type ButtonVariant, buttonClass, type ControlSize } from "./controls";
import { SpinnerIcon } from "./icons";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	loading?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLButtonElement>;
}

export function Button({
	variant = "secondary",
	size = "md",
	active = false,
	loading = false,
	leadingIcon,
	trailingIcon,
	type = "button",
	disabled,
	className,
	children,
	ref,
	...rest
}: ButtonProps) {
	const spinnerSize = size === "sm" ? "size-3 shrink-0" : "size-3.5 shrink-0";
	const mergedClassName = [loading ? "disabled:opacity-85" : "", className].filter(Boolean).join(" ") || undefined;
	return (
		<button
			ref={ref}
			type={type}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
			data-loading={loading ? "true" : undefined}
			className={buttonClass({ variant, size, active, className: mergedClassName })}
			{...rest}
		>
			{loading ? (
				<SpinnerIcon className={spinnerSize} />
			) : (
				leadingIcon
			)}
			{children}
			{trailingIcon}
		</button>
	);
}

export interface ButtonLinkProps extends LinkProps {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLAnchorElement>;
}

export function ButtonLink({
	variant = "secondary",
	size = "md",
	active = false,
	leadingIcon,
	trailingIcon,
	className,
	children,
	ref,
	...rest
}: ButtonLinkProps) {
	return (
		<Link
			ref={ref}
			className={buttonClass({ variant, size, active, className })}
			{...rest}
		>
			{leadingIcon}
			{children}
			{trailingIcon}
		</Link>
	);
}

export interface ButtonAnchorProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLAnchorElement>;
}

export function ButtonAnchor({
	variant = "secondary",
	size = "md",
	active = false,
	leadingIcon,
	trailingIcon,
	className,
	children,
	ref,
	...rest
}: ButtonAnchorProps) {
	return (
		<a
			ref={ref}
			className={buttonClass({ variant, size, active, className })}
			{...rest}
		>
			{leadingIcon}
			{children}
			{trailingIcon}
		</a>
	);
}

export default Button;
