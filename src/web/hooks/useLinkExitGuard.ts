import { type RefObject, useEffect } from "react";

/** Ask before the router, sidebar or search dialog follows a link away from the editor. */
export function useLinkExitGuard(mayLeaveEdits: () => boolean, editor?: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const askBeforeLeaving = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0 || editor?.current?.closest("[inert]")) return;
			// A link opened in another tab or window leaves nothing behind.
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
			if (!link) return;
			if (link.target && link.target !== "_self") return;
			const destination = new URL(link.href, window.location.href);
			if (destination.protocol !== "http:" && destination.protocol !== "https:") return;
			// Same-page anchors (markdown heading links) do not unload the form.
			if (destination.pathname === window.location.pathname && destination.search === window.location.search) return;
			if (mayLeaveEdits()) return;
			event.preventDefault();
			event.stopPropagation();
		};
		document.addEventListener("click", askBeforeLeaving, true);
		return () => document.removeEventListener("click", askBeforeLeaving, true);
	}, [mayLeaveEdits, editor]);
}
