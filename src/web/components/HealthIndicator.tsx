import { useI18n } from "../contexts/I18nContext";
import { SECONDARY_BUTTON } from "./ui/controls";

export function HealthIndicator({ onRetry }: { onRetry: () => void }) {
	const { t } = useI18n();
	return (
		<div className="fixed top-0 right-0 left-0 z-50 flex items-center justify-between border-b border-blocked/40 bg-blocked-bg px-4 py-2 text-[13px] text-blocked shadow-sm animate-slide-in-down transition-colors duration-200">
			<div className="flex items-center gap-2.5">
				<span className="size-2 rounded-circle bg-blocked animate-pulse" />
				<span className="font-medium">{t("app.serverDisconnected")}</span>
			</div>
			<button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>
				{t("common.retry")}
			</button>
		</div>
	);
}
