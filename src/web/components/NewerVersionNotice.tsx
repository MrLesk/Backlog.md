import { useI18n } from "../contexts/I18nContext";
import { SpinnerIcon } from "./ui";

interface NewerVersionNoticeProps {
	message: string;
	refreshing?: boolean;
	onRefresh: () => void;
}

/** Shown when the file is newer than the version being edited. The page keeps the edits and turns Save off. */
export default function NewerVersionNotice({ message, refreshing = false, onRefresh }: NewerVersionNoticeProps) {
	const { t } = useI18n();
	return (
		<div
			role="alert"
			className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-you-bg px-3 py-2.5 text-sm text-you"
		>
			<span>{message}</span>
			<button
				type="button"
				onClick={onRefresh}
				disabled={refreshing}
				aria-busy={refreshing || undefined}
				className="inline-flex items-center gap-1.5 rounded-control border border-you px-3 py-1.5 font-medium transition-opacity duration-200 hover:opacity-80 focus-ring disabled:opacity-50"
			>
				{refreshing && <SpinnerIcon className="size-3.5 shrink-0" />}
				{refreshing ? t("taskDetails.refreshing") : t("taskDetails.refreshAndDiscard")}
			</button>
		</div>
	);
}
