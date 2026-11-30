import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";

const DRAWER_MEDIA_QUERY = "(width < 64rem)";

export default function BrowserFrame({
	navigation,
	header,
	children,
}: {
	navigation: (drawer: { onOpenDrawer?: () => void; onCloseDrawer?: () => void }) => ReactNode;
	header: (openMenu?: () => void) => ReactNode;
	children: ReactNode;
}) {
	// The address bar, not the page on screen: opening a task from the drawer, or another task from an open one, closes it.
	const addressBarLocation = useAddressBarLocation();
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

	const sidebar = navigation(useDrawer ? { onOpenDrawer: openDrawer, onCloseDrawer: closeDrawer } : {});
	return (
		<div className="h-dvh flex gap-2 overflow-hidden p-2">
			{useDrawer ? (
				<dialog
					ref={drawer}
					id="backlog-navigation"
					aria-label="Navigation menu"
					className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-80 max-w-full overflow-hidden border-r border-line bg-paper p-0 text-ink backdrop:bg-black/40"
					onClick={(event) => {
						if (event.target === event.currentTarget) closeDrawer();
					}}
				>
					{sidebar}
				</dialog>
			) : (
				sidebar
			)}
			<div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden rounded-panel border border-line bg-surface transition-colors duration-200">
				{header(useDrawer ? openDrawer : undefined)}
				{children}
			</div>
		</div>
	);
}
