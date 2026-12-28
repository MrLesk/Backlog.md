import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../contexts/I18nContext";
import { CloseIcon, IconButton, onExitAnimation, supportsCssAnimationExit } from "./ui";

interface SuccessToastProps {
	message: string;
	onDismiss: () => void;
	icon?: React.ReactNode;
	duration?: number;
}

export function SuccessToast({ message, onDismiss, icon, duration }: SuccessToastProps) {
	const { t } = useI18n();
	const toast = useRef<HTMLDivElement>(null);
	const [closing, setClosing] = useState(false);
	const onDismissRef = useRef(onDismiss);
	onDismissRef.current = onDismiss;

	useEffect(() => {
		setClosing(false);
		if (!duration) return;
		const timer = setTimeout(() => {
			if (supportsCssAnimationExit()) setClosing(true);
			else onDismissRef.current();
		}, duration);
		return () => clearTimeout(timer);
	}, [message, duration]);

	useEffect(() => {
		if (!closing || !toast.current) return;
		return onExitAnimation(toast.current, () => onDismissRef.current(), 180);
	}, [closing]);

	const handleDismiss = () => {
		if (!supportsCssAnimationExit()) {
			onDismiss();
			return;
		}
		setClosing(true);
	};

	return (
		<div
			role="status"
			data-state={closing ? "closed" : "open"}
			ref={toast}
			className="ui-toast fixed top-4 right-4 z-50 flex items-center gap-2.5 rounded-control border border-ink bg-ink px-3.5 py-2.5 text-[13px] text-on-ink shadow-lg transition-colors duration-200"
		>
			{icon || <span className="size-1.5 shrink-0 rounded-circle bg-on-ink" />}
			{/* pre-line keeps a multi-line message, such as a cleanup result, on separate lines. */}
			<span className="font-medium whitespace-pre-line">{message}</span>
			<IconButton
				label={t("common.dismiss")}
				size="sm"
				onClick={handleDismiss}
				className="ml-1 text-on-ink/80 hover:bg-on-ink/15 hover:text-on-ink focus-visible:outline-on-ink"
			>
				<CloseIcon className="size-3.5 shrink-0" />
			</IconButton>
		</div>
	);
}
