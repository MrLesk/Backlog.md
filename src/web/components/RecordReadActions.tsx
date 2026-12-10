import { useI18n } from "../contexts/I18nContext";
import ActionsMenu, { type MenuAction } from "./ActionsMenu";
import { RecordEditorButton } from "./OpenInEditor";
import { Button, EditPencilIcon } from "./ui";

interface RecordReadActionsProps {
	onEdit?: () => void;
	extraAction?: MenuAction;
	extraActions?: MenuAction[];
	onOpenInEditor: () => void;
	openingEditor: boolean;
	onArchive?: () => void;
	archiveDisabled: boolean;
}

/** The writable document and decision readers offer the same actions in the same order. */
export default function RecordReadActions({
	onEdit,
	extraAction,
	extraActions,
	onOpenInEditor,
	openingEditor,
	onArchive,
	archiveDisabled,
}: RecordReadActionsProps) {
	const { t } = useI18n();
	const menuItems: MenuAction[] = [
		...(extraActions ?? []),
		...(extraAction ? [extraAction] : []),
		...(onArchive ? [{ label: t("common.archive"), onSelect: onArchive }] : []),
	];
	return (
		<>
			{onEdit && (
				<Button variant="secondary" leadingIcon={<EditPencilIcon />} onClick={onEdit}>
					{t("common.edit")}
				</Button>
			)}
			<RecordEditorButton onClick={onOpenInEditor} disabled={openingEditor} />
			{menuItems.length > 0 && (
				<div className="relative">
					<ActionsMenu
						label={t("common.moreActions")}
						size="md"
						disabled={archiveDisabled}
						menuClassName="absolute right-0 top-full mt-1 w-max min-w-40"
						actions={menuItems}
					/>
				</div>
			)}
		</>
	);
}
