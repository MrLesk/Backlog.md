/**
 * Shared 16x16 stroke-1.5 icons for Backlog.md Web UI controls.
 * Using one vector coordinate grid and stroke weight prevents glyph thickness and optical-size drift across buttons.
 */

interface IconProps {
	className?: string;
}

export function ArchitectureIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 16 16"
			className={className}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.4"
		>
			<rect x="2" y="2" width="4.5" height="3.5" rx="0.8" />
			<rect x="9.5" y="2" width="4.5" height="3.5" rx="0.8" />
			<rect x="5.75" y="10.5" width="4.5" height="3.5" rx="0.8" />
			<path d="M4.25 5.5V8h7.5V5.5M8 8v2.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function ListIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
			<path d="M6 3.5h7.5M6 8h7.5M6 12.5h7.5" />
			<path d="M2.5 3.5h.1M2.5 8h.1M2.5 12.5h.1" strokeWidth="2" />
		</svg>
	);
}

export function DocumentTextIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M9 1.5H4A1.5 1.5 0 0 0 2.5 3v10A1.5 1.5 0 0 0 4 14.5h8a1.5 1.5 0 0 0 1.5-1.5V6L9 1.5Z" />
			<path d="M9 1.5V6h4.5M5.5 8.5h5m-5 3h3" />
		</svg>
	);
}

export function PlusIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M8 3.25v9.5M3.25 8h9.5" />
		</svg>
	);
}

export function CloseIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="m4 4 8 8M12 4l-8 8" />
		</svg>
	);
}

export function MenuIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
		</svg>
	);
}

export function ChevronLeftIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="m10 3.5-4.5 4.5 4.5 4.5" />
		</svg>
	);
}

export function ChevronRightIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="m6 3.5 4.5 4.5L6 12.5" />
		</svg>
	);
}

export function ChevronDownIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="m4 6 4 4 4-4" />
		</svg>
	);
}

export function ExpandIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M9 3h4v4M13 3 8.5 7.5M7 13H3V9m0 4 4.5-4.5" />
		</svg>
	);
}

export function EditPencilIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="m10.8 2.8 2.4 2.4-7.7 7.7-3 .6.6-3zM9.4 4.2l2.4 2.4" />
		</svg>
	);
}

export function ArchiveBoxIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M3.5 3h9a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM3.5 6v6.5h9V6M6.5 9h3" />
		</svg>
	);
}

export function SearchGlyphIcon({ className = "size-3.5 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<circle cx="7" cy="7" r="4.25" />
			<path d="m10.2 10.2 3.3 3.3" />
		</svg>
	);
}

export function MoreHorizontalIcon({ className = "size-4 shrink-0" }: IconProps = {}) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
			<circle cx="3.5" cy="8" r="1.2" />
			<circle cx="8" cy="8" r="1.2" />
			<circle cx="12.5" cy="8" r="1.2" />
		</svg>
	);
}
