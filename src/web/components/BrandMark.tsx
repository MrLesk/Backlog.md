import { Link } from "react-router-dom";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { iconButtonClass } from "./ui";

interface BrandMarkProps {
	href?: string;
	iconOnly?: boolean;
	label?: string;
	tooltipId?: string;
	onClick?: () => void;
}

/**
 * The Backlog.md logo: the document outline takes the text color, the three bars the logo teal. In the app frame it
 * links to the top-level Overview (/), while on the initialization screen it renders as a static mark.
 */
export default function BrandMark({
	href,
	iconOnly = false,
	label = "Backlog.md",
	tooltipId,
	onClick,
}: BrandMarkProps = {}) {
	const inWorkspace = useWorkspace() !== null;
	const className = iconOnly
		? iconButtonClass({ variant: "quiet", size: "md", className: "text-ink" })
		: `flex min-w-0 flex-1 items-center gap-2 text-[15px] font-semibold tracking-tight text-ink${href ? " rounded-control py-1 transition-colors duration-200 hover:opacity-90 focus-ring" : ""}`;

	const content = (
		<>
			<svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
				<path
					d="M5.5 3.5h8.6L18.5 8v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19z"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinejoin="round"
				/>
				<path d="M13.8 3.8v4.5h4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
				<rect className="fill-accent" x="8.2" y="10.6" width="1.9" height="7" rx=".5" />
				<rect className="fill-accent" x="11.1" y="10.6" width="1.9" height="5.2" rx=".5" />
				<rect className="fill-accent" x="14" y="10.6" width="1.9" height="3.4" rx=".5" />
			</svg>
			{!iconOnly && (
				<span className="truncate">
					Backlog<span className="text-accent-text">.md</span>
				</span>
			)}
		</>
	);

	if (!href) {
		return <div className={className}>{content}</div>;
	}

	const linkProps = {
		onClick,
		className,
		"aria-label": iconOnly ? label : undefined,
		title: label,
		"data-tooltip-id": iconOnly ? tooltipId : undefined,
		"data-tooltip-content": iconOnly && tooltipId ? label : undefined,
	};

	if (inWorkspace) {
		return (
			<a href={href} {...linkProps}>
				{content}
			</a>
		);
	}

	return (
		<Link to={href} {...linkProps}>
			{content}
		</Link>
	);
}
