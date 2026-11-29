import React, { useState, useEffect } from 'react';
import { type Task } from '../../types';
import StoredDate from './StoredDate';
import TaskLink from './TaskLink';
import { formatPriorityLabel } from '../../utils/priority-config';

interface DraftsListProps {
  onNewDraft: () => void;
  dateFormat?: string;
}

const DraftsList: React.FC<DraftsListProps> = ({ onNewDraft, dateFormat }) => {
  const [drafts, setDrafts] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDrafts();
    
    // Listen for draft updates
    const handleDraftsUpdated = () => {
      loadDrafts();
    };
    
    window.addEventListener('drafts-updated', handleDraftsUpdated);
    return () => {
      window.removeEventListener('drafts-updated', handleDraftsUpdated);
    };
  }, []);

  const loadDrafts = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/drafts');
      if (!response.ok) {
        throw new Error(`Failed to load drafts: ${response.statusText}`);
      }
      const draftsData = await response.json();
      // Sort drafts by ID descending (newest first) - same as TaskList
      const sortedDrafts = [...draftsData].sort((a, b) => {
        // Extract numeric part from task IDs (task-1, task-2, etc.)
        const idA = parseInt(a.id.replace('task-', ''), 10);
        const idB = parseInt(b.id.replace('task-', ''), 10);
        return idB - idA; // Highest ID first (newest)
      });
      setDrafts(sortedDrafts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load drafts');
    } finally {
      setLoading(false);
    }
  };

  const handlePromoteDraft = async (draftId: string) => {
    try {
      const response = await fetch(`/api/drafts/${draftId}/promote`, {
        method: 'POST',
      });
      
      if (!response.ok) {
        throw new Error(`Failed to promote draft: ${response.statusText}`);
      }
      
      // Reload drafts after successful promotion
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to promote draft');
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-ink-3">Loading drafts...</div>
      </div>
    );
  }

	  if (error) {
	    return (
	      <div className="flex-1 flex items-center justify-center">
	        <div className="text-blocked">Error: {error}</div>
	        <button 
	          onClick={loadDrafts}
	          className="ml-4 inline-flex items-center px-4 py-2 bg-ink text-on-ink text-sm font-medium rounded-control hover:opacity-90 focus-ring transition-colors"
	        >
	          Retry
	        </button>
	      </div>
    );
  }

  return (
    <div className="page-shell transition-colors duration-200">
      <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-ink">Draft Tasks</h1>
          <div className="flex items-center space-x-4">
            <div className="text-sm text-ink-2">
              {drafts.length} draft{drafts.length !== 1 ? 's' : ''}
            </div>
	            <button 
	              className="inline-flex items-center px-4 py-2 bg-ink text-on-ink text-sm font-medium rounded-control hover:opacity-90 focus-ring transition-colors duration-200"
	              onClick={onNewDraft}
	            >
	              + New Draft
            </button>
          </div>
        </div>

        {drafts.length === 0 ? (
          <div className="text-center py-12">
            <svg className="mx-auto h-12 w-12 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            <h3 className="mt-2 text-sm font-medium text-ink">No drafts</h3>
            <p className="mt-1 text-sm text-ink-3">Draft tasks will appear here before they're promoted to the main backlog.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {drafts.map((draft) => (
              <div 
                key={draft.id}
                className="bg-surface border border-line rounded-control p-4 hover:bg-hover transition-colors duration-200"
              >
                <div className="flex items-start justify-between">
                  {/* A link to the draft: drafts open through the task route, as tasks do. */}
                  <TaskLink task={draft} className="block min-w-0 flex-1 rounded-control focus-ring">
                    <div className="flex items-center space-x-3 mb-2">
                      <h3 className="text-lg font-medium text-ink">{draft.title}</h3>
                      {draft.priority && (
                        <span className="rounded-chip bg-surface-2 px-2 py-1 text-xs font-medium text-ink-2">
                          {formatPriorityLabel(draft.priority)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-4 text-sm text-ink-3 mb-2">
                      <span className="font-mono">{draft.id}</span>
                      <span>Created: <StoredDate value={draft.createdDate} dateFormat={dateFormat} /></span>
                      {draft.updatedDate && (
                        <span>Updated: <StoredDate value={draft.updatedDate} dateFormat={dateFormat} /></span>
                      )}
                    </div>
                    {draft.assignee && draft.assignee.length > 0 && (
                      <div className="flex items-center space-x-2 mb-2">
                        <span className="text-sm text-ink-3">Assigned to:</span>
                        <div className="flex flex-wrap gap-1">
                          {draft.assignee.map((person) => (
                            <span key={person} className="px-2 py-1 font-mono text-xs bg-surface-2 text-ink-2 rounded-chip">
                              {person}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {draft.labels && draft.labels.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {draft.labels.map((label) => (
                          <span key={label} className="px-2 py-1 text-xs bg-surface-2 text-ink rounded-chip">
                            {label}
                          </span>
                        ))}
                      </div>
                    )}
                  </TaskLink>
                  <div className="ml-4">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePromoteDraft(draft.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 bg-ink text-on-ink text-sm font-medium rounded-control hover:opacity-90 focus-ring transition-colors duration-200"
                    >
                      Promote to Task
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
    </div>
  );
};

export default DraftsList;
