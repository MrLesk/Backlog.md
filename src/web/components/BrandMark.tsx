/**
 * The Backlog.md logo: the document outline takes the text color, the three bars the logo teal. The sidebar shows it at
 * its top, and while the sidebar is in the drawer, BrowserFrame shows it in the bar above the page.
 */
export default function BrandMark() {
	return (
		<div className="flex min-w-0 flex-1 items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
			<svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
				<path d="M5.5 3.5h8.6L18.5 8v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
				<path d="M13.8 3.8v4.5h4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
				<rect className="fill-accent" x="8.2" y="10.6" width="1.9" height="7" rx=".5" />
				<rect className="fill-accent" x="11.1" y="10.6" width="1.9" height="5.2" rx=".5" />
				<rect className="fill-accent" x="14" y="10.6" width="1.9" height="3.4" rx=".5" />
			</svg>
			<span className="truncate">
				Backlog<span className="text-accent-text">.md</span>
			</span>
		</div>
	);
}
