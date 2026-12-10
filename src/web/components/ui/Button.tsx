import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { type ButtonVariant, buttonClass, type ControlSize } from "./controls";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLButtonElement>;
}

export function Button({
	variant = "secondary",
	size = "md",
	active = false,
	leadingIcon,
	trailingIcon,
	type = "button",
	className,
	children,
	ref,
	...rest
}: ButtonProps) {
	return (
		<button
			ref={ref}
			type={type}
			className={buttonClass({ variant, size, active, className })}
			{...rest}
		>
			{leadingIcon}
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
