import { useState } from "react";
import { useI18n } from "../contexts/I18nContext";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./ui/controls";

interface EmptyProjectBannerProps {
	onCreateTask?: () => void;
}

/**
 * First-run starter card shown above an empty unfiltered Tasks / Board view so a person who just initialized
 * Backlog.md can either create their first task immediately or copy a ready-to-paste prompt for their AI agent.
 */
export default function EmptyProjectBanner({ onCreateTask }: EmptyProjectBannerProps) {
	const { t } = useI18n();
	const [copied, setCopied] = useState(false);
	const promptText = t("onboarding.agentPrompt");

	const handleCopyPrompt = async () => {
		try {
			await navigator.clipboard?.writeText(promptText);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			// Clipboard may be unavailable in restricted contexts; ignore quietly.
		}
	};

	return (
		<div className="panel-gutter pt-3 pb-1">
			<div className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0 space-y-1">
					<h2 className="text-sm font-semibold text-ink">{t("onboarding.emptyTitle")}</h2>
					<p className="text-[13px] text-ink-2">{t("onboarding.emptyBody")}</p>
					<p className="truncate font-mono text-xs text-ink-3" title={promptText}>
						“{promptText}”
					</p>
				</div>
				<div className="flex shrink-0 flex-wrap items-center gap-2">
					<button type="button" onClick={() => void handleCopyPrompt()} className={SECONDARY_BUTTON}>
						<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
							{copied ? (
								<path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
							) : (
								<>
									<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.25" />
									<path d="M3 10.5V4.25A1.25 1.25 0 0 1 4.25 3H10.5" strokeLinecap="round" />
								</>
							)}
						</svg>
						{copied ? t("onboarding.copiedPrompt") : t("onboarding.copyPrompt")}
					</button>
					{onCreateTask && (
						<button type="button" onClick={onCreateTask} className={PRIMARY_BUTTON}>
							<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
								<path d="M8 3.5v9M3.5 8h9" />
							</svg>
							{t("onboarding.createFirstTask")}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
