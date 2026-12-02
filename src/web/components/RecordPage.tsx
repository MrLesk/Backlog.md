import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Breadcrumb, PageHeader } from "./PageHeader";

interface FilterOption {
	value: string;
	label: string;
}

export function RecordFilterTabs({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: FilterOption[];
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<div aria-label={label} role="group" className="flex flex-wrap gap-0.5 rounded-[9px] bg-surface-2 p-0.5">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className="rounded-[7px] px-2.5 py-1 text-[13px] font-medium text-ink-2 hover:text-ink focus-ring aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-line"
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

interface RecordIndexHeaderProps {
	title: string;
	count: string | number;
	/** Tabs that narrow the list, such as the type of a document. */
	filter?: ReactNode;
	search: { label: string; value: string; onChange: (value: string) => void };
	/** New: a link to the page that creates a record, or a button that opens the dialog that creates one. */
	create?: { label: string; to: string } | { label: string; onClick: () => void };
}

const CREATE_BUTTON =
	"inline-flex h-[30px] items-center gap-1.5 rounded-control bg-ink px-3 text-[13px] font-medium text-on-ink hover:opacity-90 focus-ring";

/** The header of a record index: PageHeader with the index's toolbar, its filter, its search field and New. */
export function RecordIndexHeader({ title, count, filter, search, create }: RecordIndexHeaderProps) {
	const createLabel = create && (
		<>
			<svg className="size-3.5" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
				<path d="M8 3v10M3 8h10" />
			</svg>
			{create.label}
		</>
	);
	return (
		<PageHeader title={title} count={count}>
			<div className="flex flex-wrap items-center gap-2">
				{filter}
				<label className="flex h-[30px] min-w-32 flex-1 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-accent-strong sm:ml-auto sm:max-w-60">
					<svg
						className="size-3.5 shrink-0"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						aria-hidden="true"
					>
						<circle cx="7" cy="7" r="4.25" />
						<path d="m10.2 10.2 3.3 3.3" />
					</svg>
					<input
						type="search"
						aria-label={search.label}
						placeholder={search.label}
						value={search.value}
						onChange={(event) => search.onChange(event.target.value)}
						className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
					/>
				</label>
				{create &&
					("to" in create ? (
						<Link to={create.to} className={CREATE_BUTTON}>
							{createLabel}
						</Link>
					) : (
						<button type="button" onClick={create.onClick} className={CREATE_BUTTON}>
							{createLabel}
						</button>
					))}
			</div>
		</PageHeader>
	);
}

interface RecordReaderProps {
	index: { path: string; label: string };
	id: string;
	closeLabel: string;
	actions?: ReactNode;
	children: ReactNode;
	properties?: ReactNode;
	/** Rebuild the outline when the displayed Markdown changes. Omitted in edit mode. */
	outlineKey?: string;
	/** A decision outlines only its four named sections; documents outline all headings. */
	outlineTitles?: readonly string[];
}

/** Page layout shared by documents and decisions. Outline buttons target the actual Markdown headings,
 * so repeated titles work and jumping to a heading also works in a hash-routed export. */
export function RecordReader({
	index,
	id,
	closeLabel,
	actions,
	children,
	properties,
	outlineKey,
	outlineTitles,
}: RecordReaderProps) {
	const location = useLocation();
	const indexSearch = typeof location.state?.indexSearch === "string" ? location.state.indexSearch : "";
	const indexAddress = { pathname: index.path, search: indexSearch };
	const page = useRef<HTMLElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const scrollBody = useRef<HTMLDivElement>(null);
	const [headings, setHeadings] = useState<HTMLElement[]>([]);

	useEffect(() => {
		page.current?.focus({ preventScroll: true });
		if (scrollBody.current) scrollBody.current.scrollTop = 0;
	}, [id]);
	useLayoutEffect(() => {
		const body = content.current;
		if (!body || outlineKey === undefined) {
			setHeadings([]);
			return;
		}
		const readHeadings = () => {
			const prose = body.querySelector("[data-record-prose]");
			const entries = Array.from(prose?.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6") ?? []);
			const visible = outlineTitles
				? outlineTitles.flatMap(
						(title) => entries.find((heading) => heading.getAttribute("data-record-section") === title) ?? [],
					)
				: entries;
			setHeadings(visible);
		};
		readHeadings();
		// The preview replaces its rendered Markdown when its theme or leading heading changes.
		// Keep jumps attached to the visible elements, including repeated headings, in live and static readers.
		const observer = new window.MutationObserver(readHeadings);
		observer.observe(body, { childList: true, characterData: true, subtree: true });
		return () => observer.disconnect();
	}, [id, outlineKey, outlineTitles]);
	const firstLevel = headings.length ? Math.min(...headings.map((heading) => Number(heading.tagName.slice(1)))) : 1;

	return (
		<article
			ref={page}
			tabIndex={-1}
			aria-label={id}
			className="@container flex h-full min-h-0 flex-col text-ink outline-none"
		>
			<header className="z-10 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-surface panel-gutter py-2">
				<Breadcrumb page={{ label: index.label, to: indexAddress }} recordId={id} />
				<div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
					{actions}
					<Link
						to={indexAddress}
						aria-label={closeLabel}
						title={closeLabel}
						className="inline-flex size-6 items-center justify-center rounded-[6px] text-ink-2 hover:bg-hover hover:text-ink focus-ring"
					>
						<svg
							className="size-3.5"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							aria-hidden="true"
						>
							<path d="m4 4 8 8m0-8-8 8" />
						</svg>
					</Link>
				</div>
			</header>
			<div ref={scrollBody} className="min-h-0 flex-1 overflow-y-auto">
				<div className="flex flex-col gap-8 px-4 pt-7 pb-12 @md:px-8 @3xl:flex-row @3xl:items-start @3xl:gap-10">
					<div ref={content} className="flex min-w-0 flex-col gap-3.5 @3xl:max-w-[720px] @3xl:flex-[999_1_480px]">
						{children}
					</div>
					{(headings.length > 0 || properties) && (
						<aside className="flex min-w-0 flex-col gap-[18px] @3xl:sticky @3xl:top-7 @3xl:max-w-[280px] @3xl:flex-[1_1_220px]">
							{headings.length > 0 && (
								<nav aria-label="On this page" className="flex flex-col items-start gap-2.5">
									<h3 className="section-caption">On this page</h3>
									{headings.map((heading, index) => (
										<button
											key={index}
											type="button"
											className="text-left text-[12.5px] leading-snug text-ink-2 hover:text-ink hover:underline focus-ring"
											style={{ paddingInlineStart: 12 * (Number(heading.tagName.slice(1)) - firstLevel) }}
											onClick={() => {
												heading.tabIndex = -1;
												heading.focus({ preventScroll: true });
												const body = scrollBody.current;
												if (body) {
													// Scroll the record only. scrollIntoView() can also move the outer app header.
													body.scrollTop += heading.getBoundingClientRect().top - body.getBoundingClientRect().top - 16;
												}
											}}
										>
											{heading.textContent}
										</button>
									))}
								</nav>
							)}
							{properties}
						</aside>
					)}
				</div>
			</div>
		</article>
	);
}

export function RecordProperties({ children }: { children: ReactNode }) {
	return (
		<section
			aria-label="Properties"
			className="flex min-w-0 flex-col gap-2.5 rounded-[10px] border border-line px-4 py-3.5"
		>
			<h3 className="section-caption">Properties</h3>
			<dl className="grid grid-cols-[minmax(4rem,5.75rem)_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 text-[12.5px] [&_dt]:flex [&_dt]:min-h-[26px] [&_dt]:items-center [&_dt]:text-ink-3 [&_dd]:flex [&_dd]:min-h-[26px] [&_dd]:min-w-0 [&_dd]:flex-wrap [&_dd]:items-center [&_dd]:gap-1 [&_dd]:text-ink-2">
				{children}
			</dl>
		</section>
	);
}

/** The title of a document or decision being edited: a field in the title's place, in the title's type (record-title). */
export function RecordTitleField({
	value,
	placeholder,
	onChange,
}: {
	value: string;
	placeholder: string;
	onChange: (value: string) => void;
}) {
	return (
		<label className="grid gap-2">
			<span className="section-caption">Title</span>
			<input
				type="text"
				required
				className="w-full rounded-control border border-line bg-surface px-2.5 py-1.5 text-ink placeholder:text-ink-3 focus-ring record-title"
				placeholder={placeholder}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
		</label>
	);
}
