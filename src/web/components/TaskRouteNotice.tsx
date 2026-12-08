import { useEffect, useRef } from "react";
import { useI18n } from "../contexts/I18nContext";

/** A task link can fail on any originating page, including the workspace Overview. */
export default function TaskRouteNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
	const { t } = useI18n();
	const alert = useRef<HTMLDivElement>(null);
	useEffect(() => { alert.current?.focus(); }, [message]);
	return (
		<div
			ref={alert}
			role="alert"
			tabIndex={-1}
			className="fixed left-1/2 top-4 z-[70] flex w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 items-start justify-between gap-4 rounded-control border border-blocked bg-blocked-bg px-4 py-3 text-sm text-blocked shadow-lg focus-ring"
		>
			<span>{message}</span>
			<button type="button" className="shrink-0 font-medium underline decoration-blocked underline-offset-2 hover:no-underline focus-ring" onClick={onDismiss}>
				{t("common.dismiss")}
			</button>
		</div>
	);
}
