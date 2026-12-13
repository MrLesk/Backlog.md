import { useI18n } from "../contexts/I18nContext";
import { BranchIcon } from "./ui/icons";

interface TaskBranchProps {
	branch: string;
}

/** The branch a task was read from, for tasks that live on another branch and are read-only here. */
export default function TaskBranch({ branch }: TaskBranchProps) {
	const { t } = useI18n();
	return (
		<span
			className="inline-flex min-w-0 items-center gap-1 font-mono text-[11.5px] font-medium text-ink-2"
			title={t("tasks.readOnlyBranch", { branch })}
		>
			<BranchIcon />
			<span className="sr-only">{t("common.branch")}: </span>
			<span className="truncate">{branch}</span>
		</span>
	);
}
