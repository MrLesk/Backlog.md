import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrowserAccess } from '../contexts/BrowserAccessContext';
import { useI18n } from '../contexts/I18nContext';
import { readMovedFailureState } from '../lib/api';
import { SECONDARY_BUTTON } from './TaskPageLayout';

/**
 * The Archive button of the document page and the decision page, and what it does. It extends the
 * Archive flow of the task details view: the same native confirmation, the request to the server,
 * and the same handling of a record that moved while only the commit failed (`archiveState`).
 *
 * The server decides whether the record can be archived. This code passes the ID, shows the
 * server's message when it refuses, and leaves the page when the record is archived.
 */

/** What differs between the two pages: the noun, the list page, the CLI restore command and the route. */
const ARCHIVABLE_PAGES = {
	document: {
		noun: 'document',
		listPath: '/documentation',
		restoreCommand: 'backlog doc restore',
		archive: 'archiveDoc',
		restore: 'restoreDoc',
		delete: 'deleteDoc',
	},
	decision: {
		noun: 'decision',
		listPath: '/decisions',
		restoreCommand: 'backlog decision restore',
		archive: 'archiveDecision',
		restore: 'restoreDecision',
		delete: 'deleteDecision',
	},
} as const;

export type ArchivablePageKind = keyof typeof ARCHIVABLE_PAGES;

/**
 * Archives the record a page shows. `archive` asks for confirmation, sends one request at a time,
 * and on success refreshes the app's data and goes to the list page of the kind. When the server
 * refuses, `archiveError` holds its message and the page stays on the record. When the record
 * moved and only the commit failed, the browser says so in the short sentence the task details view
 * uses for the same case and treats the record as archived, as that view does.
 */
export function useRecordArchive(
	kind: ArchivablePageKind,
	record: { id: string; title: string } | null,
	routeIdentity: string | null,
	onRefreshData: () => Promise<void>,
) {
	const { apiClient, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const navigate = useNavigate();
	const [isArchiving, setIsArchiving] = useState(false);
	const route = useMemo(() => ({ identity: routeIdentity }), [routeIdentity]);
	const currentRoute = useRef<typeof route | null>(route);
	const [refusal, setRefusal] = useState<{ route: typeof route; message: string } | null>(null);
	// A ref as well as the state: two clicks in one render both see the state as it was.
	const requestRunning = useRef(false);

	// Route ownership changes before async completions can act, and ends on unmount.
	useLayoutEffect(() => {
		currentRoute.current = route;
		return () => {
			currentRoute.current = null;
		};
	}, [route]);

	const archive = useCallback(async () => {
		if (!record || !route.identity || currentRoute.current !== route || requestRunning.current) return;
		const page = ARCHIVABLE_PAGES[kind];
		const restore = workspaceRecords
			? `backlog --project . ${kind === 'document' ? 'doc' : 'decision'} restore`
			: page.restoreCommand;
		const question = workspaceRecords
			? t('recordArchive.confirmWorkspace', { title: record.title, restore, id: record.id })
			: t('recordArchive.confirmProject', { title: record.title, restore, id: record.id });
		if (!window.confirm(question)) return;

		requestRunning.current = true;
		setIsArchiving(true);
		setRefusal(null);
		try {
			try {
				await apiClient[page.archive](record.id);
			} catch (error) {
				if (!readMovedFailureState(error, 'archiveState')) {
					// Refused: the record is where it was, and the server's message is the answer.
					if (currentRoute.current === route) {
						setRefusal({ route, message: error instanceof Error ? error.message : String(error) });
					}
					return;
				}
				// The record reached the archive and only the commit failed. Say so as the task details view
				// does, and leave the page: a page left open on an archived record invites a second archive.
				// The server logs the Git error.
				try {
					if (currentRoute.current === route) {
						window.alert(
							kind === 'document' ? t('recordArchive.commitFailedDoc') : t('recordArchive.commitFailedDecision'),
						);
					}
				} catch {
					// A blocked dialog must not keep the page on the archived record.
				}
			}
			await onRefreshData();
			if (currentRoute.current === route) navigate(page.listPath);
		} finally {
			requestRunning.current = false;
			setIsArchiving(false);
		}
	}, [apiClient, workspaceRecords, kind, record, route, onRefreshData, navigate, t]);

	return {
		archive,
		isArchiving,
		archiveError: refusal?.route === route ? refusal.message : null,
		dismissArchiveError: () => setRefusal(null),
	};
}

export function useArchivedRecordActions(
	kind: ArchivablePageKind,
	record: { id: string; title: string } | null,
	routeIdentity: string | null,
	onRefreshData: () => Promise<void>,
	onRestored?: () => void,
) {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const navigate = useNavigate();
	const [isMutating, setIsMutating] = useState(false);
	const route = useMemo(() => ({ identity: routeIdentity }), [routeIdentity]);
	const currentRoute = useRef<typeof route | null>(route);
	const [refusal, setRefusal] = useState<{ route: typeof route; message: string } | null>(null);
	const requestRunning = useRef(false);

	useLayoutEffect(() => {
		currentRoute.current = route;
		return () => {
			currentRoute.current = null;
		};
	}, [route]);

	const runLifecycle = useCallback(
		async (operation: 'restore' | 'delete') => {
			if (!record || !route.identity || currentRoute.current !== route || requestRunning.current) return;
			const page = ARCHIVABLE_PAGES[kind];
			const promptKey = operation === 'restore' ? 'recordArchive.confirmRestore' : 'recordArchive.confirmDelete';
			if (!window.confirm(t(promptKey, { title: record.title }))) return;

			requestRunning.current = true;
			setIsMutating(true);
			setRefusal(null);
			const stateKey = operation === 'restore' ? 'restoreState' : 'deleteState';
			try {
				try {
					await apiClient[page[operation]](record.id);
				} catch (error) {
					if (!readMovedFailureState(error, stateKey)) {
						if (currentRoute.current === route) {
							setRefusal({ route, message: error instanceof Error ? error.message : String(error) });
						}
						return;
					}
					try {
						if (currentRoute.current === route) {
							const alertKey =
								operation === 'restore'
									? kind === 'document'
										? 'recordArchive.commitFailedRestoreDoc'
										: 'recordArchive.commitFailedRestoreDecision'
									: kind === 'document'
										? 'recordArchive.commitFailedDeleteDoc'
										: 'recordArchive.commitFailedDeleteDecision';
							window.alert(t(alertKey));
						}
					} catch {
						// Ignore blocked dialog after move succeeded.
					}
				}
				await onRefreshData();
				if (currentRoute.current === route) {
					if (operation === 'restore' && onRestored) onRestored();
					else navigate(page.listPath);
				}
			} finally {
				requestRunning.current = false;
				setIsMutating(false);
			}
		},
		[apiClient, kind, navigate, onRefreshData, onRestored, record, route, t],
	);

	return {
		restore: useCallback(() => runLifecycle('restore'), [runLifecycle]),
		deleteRecord: useCallback(() => runLifecycle('delete'), [runLifecycle]),
		isMutating,
		lifecycleError: refusal?.route === route ? refusal.message : null,
		dismissLifecycleError: () => setRefusal(null),
	};
}

export function ArchivedRecordActions({
	canRestore,
	canDelete,
	disabled,
	onRestore,
	onDelete,
}: {
	canRestore: boolean;
	canDelete: boolean;
	disabled: boolean;
	onRestore: () => void;
	onDelete: () => void;
}) {
	const { t } = useI18n();
	if (!canRestore && !canDelete) return null;
	return (
		<>
			{canRestore && (
				<button type="button" className={SECONDARY_BUTTON} disabled={disabled} onClick={onRestore}>
					{t('common.restore')}
				</button>
			)}
			{canDelete && (
				<button
					type="button"
					className={`${SECONDARY_BUTTON} text-blocked hover:text-blocked`}
					disabled={disabled}
					onClick={onDelete}
				>
					{t('common.delete')}
				</button>
			)}
		</>
	);
}

/** Shown in the header of an archived record, which the page shows read-only. */
export function ArchivedLabel() {
	const { t } = useI18n();
	return (
		<span className="inline-flex items-center rounded-chip border border-you-line bg-you-bg px-2 py-1 text-xs font-medium text-you">
			{t('common.archived')}
		</span>
	);
}

/** The server's message when it refused the archive, under the header, until dismissed. */
export function ArchiveRefusal({ message, onDismiss }: { message: string; onDismiss: () => void }) {
	const { t } = useI18n();
	return (
		<div role="alert" className="w-full">
			<div className="flex items-start gap-3 rounded-control border border-blocked bg-blocked-bg px-4 py-3">
				<span className="flex-1 text-sm text-blocked break-words">{message}</span>
				<button
					type="button"
					onClick={onDismiss}
					aria-label={t('common.dismiss')}
					className="shrink-0 rounded-control text-blocked hover:bg-hover focus-ring"
				>
					<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
		</div>
	);
}
