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
      <div className="flex shrink-0 items-center border-b border-sage-200 pl-3 pr-2 dark:border-sage-800">
        <div role="tablist" className="flex flex-1">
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
        <button
          type="button"
          aria-label="Close panel"
          title="Close panel"
          onClick={annotations.panel.close}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-sage-600 hover:bg-sage-200 cursor-pointer dark:text-sage-300 dark:hover:bg-sage-800"
        >
          ✕
        </button>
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

/** Sits at the far end of the toolbar row, where the open panel has its close button. */
export function PanelButton({ count, onClick }: { count: number; onClick: () => void }) {
  const label = count === 0 ? 'Comments' : `Comments (${count})`
  return (
    <button
      type="button"
      aria-label={label}
      title="Comments, history and details"
      onClick={onClick}
      className="absolute right-3 top-1.5 z-20 flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-sage-700 hover:bg-sage-100 cursor-pointer print:hidden dark:text-sage-200 dark:hover:bg-sage-800"
    >
      <svg
        className="h-5 w-5"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3.5 4h13v9.5H9L5.5 16.5v-3h-2z" />
      </svg>
      {count > 0 && <span className="tabular-nums">{count}</span>}
    </button>
  )
}
