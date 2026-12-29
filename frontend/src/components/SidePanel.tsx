import { useState, type ReactNode } from 'react'
import type { Autosave } from '../hooks/useAutosave'
import type { DocumentDetail } from '../types/api'
import { CommentsTab, type Annotations } from './CommentsTab'
import { HistoryTab } from './HistoryTab'

const TABS = ['Comments', 'History', 'Details'] as const
type Tab = (typeof TABS)[number]

interface SidePanelProps {
  doc: DocumentDetail
  autosave: Autosave
  annotations: Annotations
  details: ReactNode
  onReloadRequested: () => Promise<void>
}

export function SidePanel({
  doc,
  autosave,
  annotations,
  details,
  onReloadRequested,
}: SidePanelProps) {
  const [tab, setTab] = useState<Tab>('Comments')

  return (
    <aside
      aria-label="Comments, history and details"
      className="absolute inset-y-0 right-0 z-30 flex w-80 max-w-full shrink-0 flex-col border-l border-sage-200 bg-sage-100 print:hidden xl:static dark:border-sage-800 dark:bg-sage-950"
    >
      <div
        role="tablist"
        className="flex shrink-0 border-b border-sage-200 px-3 dark:border-sage-800"
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium cursor-pointer ${
              tab === name
                ? 'border-brand-600 text-sage-900 dark:border-brand-400 dark:text-sage-50'
                : 'border-transparent text-sage-600 hover:text-sage-900 dark:text-sage-400 dark:hover:text-sage-100'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tab} className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === 'Comments' && (
          <CommentsTab
            role={doc.current_user_role}
            annotations={annotations}
            onSave={autosave.flush}
          />
        )}
        {tab === 'History' && (
          <HistoryTab doc={doc} autosave={autosave} onRestored={onReloadRequested} />
        )}
        {tab === 'Details' && details}
      </div>
    </aside>
  )
}
