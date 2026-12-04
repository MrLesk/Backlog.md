import ActionsMenu, { type MenuAction } from "./ActionsMenu";
import { RecordEditorButton } from "./OpenInEditor";
import { SECONDARY_BUTTON } from "./TaskPageLayout";

interface RecordReadActionsProps {
	onEdit: () => void;
	extraAction?: MenuAction;
	onOpenInEditor: () => void;
	openingEditor: boolean;
	onArchive?: () => void;
	archiveDisabled: boolean;
}

/** The writable document and decision readers offer the same actions in the same order. */
export default function RecordReadActions({
	onEdit,
	extraAction,
	onOpenInEditor,
	openingEditor,
	onArchive,
	archiveDisabled,
}: RecordReadActionsProps) {
	return (
		<>
			<button type="button" className={SECONDARY_BUTTON} onClick={onEdit}>
				<svg
					viewBox="0 0 16 16"
					className="size-3.5"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
					aria-hidden="true"
				>
					<path d="m10.8 2.8 2.4 2.4-7.7 7.7-3 .6.6-3zM9.4 4.2l2.4 2.4" />
				</svg>
				Edit
			</button>
			<RecordEditorButton onClick={onOpenInEditor} disabled={openingEditor} />
			{(onArchive || extraAction) && <div className="relative">
				<ActionsMenu
					label="More actions"
					disabled={archiveDisabled}
					menuClassName="absolute right-0 top-full mt-1 w-max min-w-40"
					actions={[...(extraAction ? [extraAction] : []), ...(onArchive ? [{ label: "Archive", onSelect: onArchive }] : [])]}
				/>
			</div>}
		</>
	);
}
