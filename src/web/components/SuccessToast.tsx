import type React from "react";
import { useI18n } from "../contexts/I18nContext";

interface SuccessToastProps {
	message: string;
	onDismiss: () => void;
	icon?: React.ReactNode;
}

export function SuccessToast({ message, onDismiss, icon }: SuccessToastProps) {
	const { t } = useI18n();
	return (
		<div className="fixed top-4 right-4 z-50 flex items-center gap-2.5 rounded-control border border-ink bg-ink px-3.5 py-2.5 text-[13px] text-on-ink shadow-lg animate-slide-in-right transition-colors duration-200">
			{icon || <span className="size-1.5 shrink-0 rounded-circle bg-on-ink" />}
			{/* pre-line keeps a multi-line message, such as a cleanup result, on separate lines. */}
			<span className="font-medium whitespace-pre-line">{message}</span>
			<button
				type="button"
				onClick={onDismiss}
				className="ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-[5px] text-on-ink/80 transition-colors duration-150 hover:bg-on-ink/15 hover:text-on-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink"
				aria-label={t("common.dismiss")}
			>
				<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</div>
	);
}
