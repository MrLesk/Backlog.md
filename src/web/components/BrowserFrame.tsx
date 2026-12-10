import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useI18n } from "../contexts/I18nContext";
import BrandMark from "./BrandMark";
import { IconButton, MenuIcon } from "./ui";

const DRAWER_MEDIA_QUERY = "(width < 64rem)";

/**
 * The frame of every page: the sidebar and the content panel, whose first row is the header of the page in it. On a
 * narrow screen the sidebar moves into a drawer, and a bar above the content panel holds the button that opens it and
 * the logo.
 */
export default function BrowserFrame({
	navigation,
	children,
}: {
	navigation: (drawer: { onCloseDrawer?: () => void }) => ReactNode;
	children: ReactNode;
}) {
	// The address bar, not the page on screen: opening a task from the drawer, or another task from an open one, closes it.
	const addressBarLocation = useAddressBarLocation();
	const { t } = useI18n();
	const drawer = useRef<HTMLDialogElement>(null);
	const [useDrawer, setUseDrawer] = useState(() => window.matchMedia?.(DRAWER_MEDIA_QUERY).matches ?? false);

	const openDrawer = useCallback(() => {
		const dialog = drawer.current;
		if (dialog && !dialog.open) dialog.showModal();
	}, []);

	const closeDrawer = useCallback(() => drawer.current?.close(), []);

	useEffect(() => {
		const query = window.matchMedia?.(DRAWER_MEDIA_QUERY);
		if (!query) return;

		const update = () => {
			if (!query.matches) closeDrawer();
			setUseDrawer(query.matches);
		};
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, [closeDrawer]);

	useEffect(() => {
		closeDrawer();
	}, [addressBarLocation.key, closeDrawer]);

	const sidebar = navigation(useDrawer ? { onCloseDrawer: closeDrawer } : {});
	return (
		<div className={`h-dvh flex gap-2 overflow-hidden p-2 ${useDrawer ? "flex-col" : ""}`}>
			{useDrawer ? (
				<>
					<dialog
						ref={drawer}
						id="backlog-navigation"
						aria-label={t("nav.menu")}
						className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-80 max-w-full overflow-hidden border-r border-line bg-paper p-0 text-ink backdrop:bg-black/40"
						onClick={(event) => {
							if (event.target === event.currentTarget) closeDrawer();
						}}
					>
						{sidebar}
					</dialog>
					<header className="flex min-h-10 shrink-0 items-center gap-2 px-1">
						<IconButton
							label={t("nav.openMenu")}
							touchTarget
							onClick={openDrawer}
							aria-haspopup="dialog"
							aria-controls="backlog-navigation"
						>
							<MenuIcon />
						</IconButton>
						<BrandMark href="/" label={t("nav.overview")} />
					</header>
				</>
			) : (
				sidebar
			)}
			<div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden rounded-panel border border-line bg-surface transition-colors duration-200">
				{children}
			</div>
		</div>
	);
}
