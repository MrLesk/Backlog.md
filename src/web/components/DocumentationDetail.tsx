import {useState, useEffect, memo, useCallback, useRef} from 'react';
import {Navigate, useParams, useNavigate, useSearchParams} from 'react-router-dom';
import {apiClient, isAmbiguousIdConflict} from '../lib/api';
import MDEditor from '@uiw/react-md-editor';
import MermaidMarkdown from './MermaidMarkdown';
import RecordIndex from './RecordIndex';
import {type Document} from '../../types';
import AmbiguousIdNotice from './AmbiguousIdNotice';
import ErrorBoundary from '../components/ErrorBoundary';
import {SuccessToast} from './SuccessToast';
import { useTheme } from '../contexts/ThemeContext';
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { sanitizeUrlTitle } from '../utils/urlHelpers';
import StoredDate from './StoredDate';
import { documentIdKey } from '../../utils/document-id';
import { ArchiveButton, ArchivedLabel, ArchiveRefusal, useRecordArchive } from './RecordArchive';

// Custom MDEditor wrapper for proper height handling
const MarkdownEditor = memo(function MarkdownEditor({
	value,
	onChange,
	onToggleCheckbox,
	isEditing
}: {
    value: string;
    onChange?: (val: string | undefined) => void;
    /** Saves the document when a task-list checkbox is clicked in preview; without it the checkboxes are disabled. */
    onToggleCheckbox?: (value: string) => void;
    isEditing: boolean;
    isReadonly?: boolean;
}) {
    const { theme } = useTheme();
    if (!isEditing) {
        // Preview mode - just show the rendered markdown without editor UI
        return (
            <div
                className="prose prose-sm !max-w-none w-full p-3 sm:p-6 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-x-auto wrap-anywhere"
                data-color-mode={theme}>
                <MermaidMarkdown source={value} onSourceChange={onToggleCheckbox} />
            </div>
        );
    }

    // Edit mode - show full editor that fills the available space
    return (
        <div className="h-full w-full flex flex-col">
            <div className="flex-1 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden bg-white dark:bg-gray-800">
                <MDEditor
                    value={value}
                    onChange={onChange}
                    preview="edit"
                    height="100%"
                    hideToolbar={false}
                    data-color-mode={theme}
                    textareaProps={{
                        placeholder: 'Write your documentation here...',
                        style: {
                            fontSize: '14px',
                            resize: 'none'
                        }
                    }}
                />
            </div>
        </div>
    );
});

// Utility function to add doc prefix for API calls
const addDocPrefix = (id: string): string => {
    return id.startsWith('doc-') ? id : `doc-${id}`;
};

const getDocumentDirectory = (path?: string): string => {
    if (!path) return '';
    return path.split(/[\\/]+/).slice(0, -1).join('/');
};

interface DocumentationDetailProps {
    docs: Document[];
    onRefreshData: () => Promise<void>;
    dateFormat?: string;
}

export default function DocumentationDetail({docs, onRefreshData, dateFormat}: DocumentationDetailProps) {
    const {id, title} = useParams<{ id: string; title: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { canWrite } = useBrowserAccess();
    const isNewDocument = id === "new";
    const [document, setDocument] = useState<Document | null>(null);
    const [content, setContent] = useState<string>('');
    const [originalContent, setOriginalContent] = useState<string>('');
    const [docTitle, setDocTitle] = useState<string>('');
    const [originalDocTitle, setOriginalDocTitle] = useState<string>('');
    const [docPath, setDocPath] = useState<string>('');
    const [originalDocPath, setOriginalDocPath] = useState<string>('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [editRequested, setEditRequested] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const [saveError, setSaveError] = useState<Error | null>(null);
    const [showSaveSuccess, setShowSaveSuccess] = useState(false);
    // The document the page last loaded. Reloading that same document, as every data refresh does, keeps it on
    // screen instead of showing Loading, so a checkbox click keeps its focus and the page keeps its scroll position.
    const loadedIdentityRef = useRef<string | null>(null);
    // An archived document is read-only: it shows the Archived label and neither Edit nor Archive.
    const routeIdentity = id && !isNewDocument ? documentIdKey(id) : null;
    const currentDocument = document && routeIdentity && documentIdKey(document.id) === routeIdentity ? document : null;
    const isArchived = currentDocument?.archived === true;
    const canEdit = canWrite && !isArchived;
    const isEditing = canEdit && editRequested;
    const showEditAction = canEdit && !isEditing;
    const archiveRecord = showEditAction && !isLoading ? currentDocument : null;
    const {archive, isArchiving, archiveError, dismissArchiveError} = useRecordArchive(
        'document',
        archiveRecord,
        routeIdentity,
        onRefreshData,
    );

    useEffect(() => {
        let active = true;
        if (isNewDocument) {
            if (!canWrite) return;
            // Handle new document creation
            loadedIdentityRef.current = null;
            setEditRequested(true);
            setIsLoading(false);
            // Creating is unrelated to whatever failed to load before, so clear any load error.
            // Otherwise a previous ambiguity notice keeps rendering instead of the create editor.
            setError(null);
            setDocument(null);
            setDocTitle('');
            setOriginalDocTitle('');
            setDocPath('');
            setOriginalDocPath('');
            setContent('');
            setOriginalContent('');
        } else if (id) {
            setEditRequested(false); // Ensure we start in preview mode for existing documents
            void loadDocContent(() => active, loadedIdentityRef.current === routeIdentity);
        }
        return () => { active = false; };
    }, [id, docs, isNewDocument, canWrite]);

    // Check for edit query parameter to start in edit mode
    useEffect(() => {
        if (searchParams.get('edit') === 'true') {
            setEditRequested(canWrite);
            // Remove the edit parameter from URL
            setSearchParams(params => {
                params.delete('edit');
                return params;
            });
        }
    }, [searchParams, setSearchParams, canWrite]);

    const loadDocContent = useCallback(async (isCurrent: () => boolean, isReload: boolean) => {
        try {
            setError(null);
            if (!isReload) {
                setIsLoading(true);
                setDocument(null);
                setContent('');
                setOriginalContent('');
            }
            if (!routeIdentity) {
                setDocTitle('');
                setOriginalDocTitle('');
                setDocPath('');
                setOriginalDocPath('');
                return;
            }
            // Find document from props using the same identity as the route.
            const prefixedId = routeIdentity;
            const doc = docs.find(d => documentIdKey(d.id) === routeIdentity);
            
            // Always try to fetch the document from API, whether we found it in docs or not
            // This ensures deep linking works even before the parent component loads the docs array
            try {
                const fullDoc = await apiClient.fetchDoc(prefixedId);
                if (!isCurrent()) return;
                setContent(fullDoc.rawContent || '');
                setOriginalContent(fullDoc.rawContent || '');
                setDocTitle(fullDoc.title || '');
                setOriginalDocTitle(fullDoc.title || '');
                setDocPath(getDocumentDirectory(fullDoc.path));
                setOriginalDocPath(getDocumentDirectory(fullDoc.path));
                // Update document state with full data
                setDocument(fullDoc);
                loadedIdentityRef.current = routeIdentity;
            } catch (fetchError) {
                if (!isCurrent()) return;
                // Never fall back to the cached list entry when the ID is ambiguous: that entry is
                // one of the candidates, and showing it would silently pick a winner.
                if (isAmbiguousIdConflict(fetchError)) {
                    setDocument(null);
                    setError(fetchError);
                    console.error('Failed to load document:', fetchError);
                } else if (!doc) {
                    // If fetch fails and we don't have the doc in props, show error
                    setError(new Error(`Document with ID "${prefixedId}" not found`));
                    console.error('Failed to load document:', fetchError);
                } else {
                    // We have basic info from props even if fetch failed
                    setDocument(doc);
                    setDocTitle(doc.title || '');
                    setOriginalDocTitle(doc.title || '');
                    setDocPath(getDocumentDirectory(doc.path));
                    setOriginalDocPath(getDocumentDirectory(doc.path));
                }
            }
        } catch (err) {
            if (!isCurrent()) return;
            const error = err instanceof Error ? err : new Error('Failed to load document');
            setError(error);
            console.error('Failed to load document:', error);
        } finally {
            if (isCurrent()) setIsLoading(false);
        }
    }, [routeIdentity, docs]);

    const handleSave = useCallback(async () => {
        if (!docTitle.trim()) {
            setSaveError(new Error('Document title is required'));
            return;
        }

        try {
            setIsSaving(true);
            setSaveError(null);
            const normalizedTitle = docTitle.trim();
            const normalizedPath = docPath.trim();

            if (isNewDocument) {
                // Create new document
                const result = await apiClient.createDoc(normalizedTitle, content, normalizedPath);
                // Refresh data and navigate to the new document
                await onRefreshData();
                // Show success toast
                setShowSaveSuccess(true);
                setTimeout(() => setShowSaveSuccess(false), 4000);
                // Exit edit mode and navigate to the new document
                setEditRequested(false);
                setDocTitle(normalizedTitle);
                setOriginalDocTitle(normalizedTitle);
                setDocPath(getDocumentDirectory(result.path) || normalizedPath);
                setOriginalDocPath(getDocumentDirectory(result.path) || normalizedPath);
                // Use the returned document ID for navigation
                const documentId = result.id.replace('doc-', ''); // Remove prefix for URL
                navigate(`/documentation/${documentId}/${sanitizeUrlTitle(normalizedTitle)}`);
            } else {
                // Update existing document
                if (!id) return;

                // Check if title has changed
                const titleChanged = normalizedTitle !== originalDocTitle;
                const pathChanged = normalizedPath !== originalDocPath;

                // Pass title only if it has changed
                const updatedDocument = await apiClient.updateDoc(
                    addDocPrefix(id),
                    content,
                    titleChanged ? normalizedTitle : undefined,
                    pathChanged ? normalizedPath : undefined
                );

                // Update original title to the new value
                if (titleChanged) {
                    setDocTitle(normalizedTitle);
                    setOriginalDocTitle(normalizedTitle);
                }
                if (pathChanged) {
                    const updatedPath = getDocumentDirectory(updatedDocument.path) || normalizedPath;
                    setDocPath(updatedPath);
                    setOriginalDocPath(updatedPath);
                }

                // Refresh data from parent
                await onRefreshData();
                // Show success toast
                setShowSaveSuccess(true);
                setTimeout(() => setShowSaveSuccess(false), 4000);
                // Exit edit mode and navigate to document detail page (this will load in preview mode)
                setEditRequested(false);
                navigate(`/documentation/${id}/${sanitizeUrlTitle(normalizedTitle)}`);
            }
        } catch (err) {
            const error = err instanceof Error ? err : new Error('Failed to save document');
            setSaveError(error);
            console.error('Failed to save document:', error);
        } finally {
            setIsSaving(false);
        }
    }, [id, docTitle, docPath, originalDocPath, content, isNewDocument, onRefreshData, navigate, loadDocContent]);

    /** Saves the document after a task-list checkbox was clicked in preview. */
    const saveContentCheckbox = async (next: string) => {
        // One save at a time: a second click would be computed from content the server has not stored yet.
        if (!id || isSaving) return;
        const previous = content;
        setContent(next);
        setIsSaving(true);
        setSaveError(null);
        try {
            await apiClient.updateDoc(addDocPrefix(id), next);
            setOriginalContent(next);
        } catch (err) {
            setContent(previous);
            setSaveError(err instanceof Error ? err : new Error('Failed to save document'));
            console.error('Failed to save document:', err);
        } finally {
            setIsSaving(false);
        }
    };

    const handleEdit = () => {
        setEditRequested(true);
    };

    const handleCancelEdit = () => {
        if (isNewDocument) {
            // Navigate back for new documents
            navigate('/documentation');
        } else {
            // Revert changes for existing documents
            setContent(originalContent);
            setDocTitle(originalDocTitle);
            setDocPath(originalDocPath);
            setEditRequested(false);
        }
    };

    const hasChanges = content !== originalContent || docTitle !== originalDocTitle || docPath !== originalDocPath;

    if (isNewDocument && !canWrite) return <Navigate to="/documentation" replace />;

    if (!routeIdentity && !isNewDocument) {
        return (
            <RecordIndex
                title="Documentation"
                path="/documentation"
                records={id ? [] : docs}
                emptyMessage={id ? "No document selected" : "No documents"}
            />
        );
    }

    if (isLoading) {
        return (
            <div className="flex-1 flex items-center justify-center">
                <div className="text-gray-500">Loading...</div>
            </div>
        );
    }

    if (isAmbiguousIdConflict(error)) {
        return <AmbiguousIdNotice message={error.message} />;
    }

    return (
        <ErrorBoundary>
            <div className="h-full bg-white dark:bg-gray-900 flex flex-col transition-colors duration-200">
                {/* Header Section - Confluence/Linear Style */}
                <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 transition-colors duration-200">
                    <div className="max-w-4xl mx-auto px-4 py-4 sm:px-8 sm:py-6">
                        {/* The header and its metadata row wrap, so on a narrow window the buttons stay on the page. */}
                        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 mb-6">
                            <div className="min-w-0 flex-1">
                                {isEditing ? (
                                    <div className="space-y-3 mb-2">
                                        <input
                                            type="text"
                                            value={docTitle}
                                            onChange={(e) => setDocTitle(e.target.value)}
                                            className="text-3xl font-bold text-gray-900 dark:text-gray-100 w-full bg-transparent border border-gray-300 dark:border-gray-600 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-transparent transition-colors duration-200"
                                            placeholder="Document title"
                                        />
                                        <input
                                            type="text"
                                            value={docPath}
                                            onChange={(e) => setDocPath(e.target.value)}
                                            className="w-full max-w-md bg-transparent border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-transparent transition-colors duration-200"
                                            placeholder="guides/setup"
                                        />
                                    </div>
                                ) : (
                                    <h1 className="wrap-anywhere text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2 transition-colors duration-200">
                                        {docTitle || document?.title || (title ? decodeURIComponent(title) : `Document ${id}`)}
                                    </h1>
                                )}
                                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-500 dark:text-gray-400 transition-colors duration-200">
                                    {isArchived && <ArchivedLabel />}
                                    <div className="flex items-center space-x-2">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                  d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a.997.997 0 01-1.414 0l-7-7A1.997 1.997 0 013 12V7a4 4 0 014-4z"/>
                                        </svg>
                                        <span>ID: {document?.id || `doc-${id}`}</span>
                                    </div>
                                    <div className="flex items-center space-x-2">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                  d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/>
                                        </svg>
                                        <span>Documentation</span>
                                    </div>
                                    {document?.path && (
                                        <div className="flex items-center space-x-2">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                      d="M3 7h5l2 2h11v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
                                            </svg>
                                            <span className="min-w-0 wrap-anywhere">{document.path}</span>
                                        </div>
                                    )}
                                    {document?.createdDate && (
                                        <div className="flex items-center space-x-2">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor"
                                                 viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                                            </svg>
                                            <span>Created: <StoredDate value={document.createdDate} dateFormat={dateFormat} /></span>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="flex items-center space-x-3">
                                {showEditAction && (
                                    <button
                                        onClick={handleEdit}
                                        className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:ring-offset-2 dark:focus:ring-offset-gray-900 transition-colors duration-200"
                                    >
                                        <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor"
                                             viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
                                        </svg>
                                        Edit
                                    </button>
                                )}
                                {archiveRecord && <ArchiveButton onClick={archive} disabled={isArchiving} />}
                                {isEditing && (
                                    <div className="flex items-center space-x-2">
	                                        <button
	                                            onClick={handleCancelEdit}
	                                            className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 dark:focus:ring-gray-400 focus:ring-offset-2 dark:focus:ring-offset-gray-900 transition-colors duration-200"
	                                        >
	                                            Cancel
	                                        </button>
                                        <button
                                            onClick={handleSave}
                                            disabled={!hasChanges || isSaving}
	                                            className={`inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-gray-900 transition-colors duration-200 ${
	                                                hasChanges && !isSaving
	                                                    ? 'bg-blue-600 dark:bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-700 focus:ring-blue-500 dark:focus:ring-blue-400'
	                                                    : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
	                                            }`}
	                                        >
                                            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor"
                                                 viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                                      d="M5 13l4 4L19 7"/>
                                            </svg>
                                            {isSaving ? 'Saving...' : 'Save'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    {archiveError && <ArchiveRefusal message={archiveError} onDismiss={dismissArchiveError} />}
                </div>

                {/* Content Section */}
                <div className="flex-1 bg-gray-50 dark:bg-gray-800 transition-colors duration-200 flex flex-col">
                    <div className="flex-1 p-4 sm:p-8 flex flex-col min-h-0">
                        <MarkdownEditor
                            value={content}
                            onChange={(val) => setContent(val || '')}
                            onToggleCheckbox={showEditAction ? (next) => void saveContentCheckbox(next) : undefined}
                            isEditing={isEditing}
                        />
                    </div>
                </div>

                {/* Save Error Alert */}
                {saveError && (
                    <div className="border-t border-red-200 bg-red-50 px-8 py-3">
                        <div className="flex items-center space-x-3">
                            <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z"/>
                            </svg>
                            <span className="text-sm text-red-700">Failed to save: {saveError.message}</span>
                            <button
                                onClick={() => setSaveError(null)}
                                className="ml-auto text-red-700 hover:text-red-900"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                          d="M6 18L18 6M6 6l12 12"/>
                                </svg>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Save Success Toast */}
            {showSaveSuccess && (
                <SuccessToast
                    message={`Document "${docTitle}" saved successfully!`}
                    onDismiss={() => setShowSaveSuccess(false)}
                    icon={
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
                        </svg>
                    }
                />
            )}
        </ErrorBoundary>
    );
}
