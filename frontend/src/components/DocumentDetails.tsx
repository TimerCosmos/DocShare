import { useEditorState, type Editor } from '@tiptap/react'
import type { ReactNode } from 'react'
import { formatDateTime } from '../lib/formatDate'
import type { DocumentDetail, DocumentRole } from '../types/api'
import { RoleBadge } from './RoleBadge'

const WORDS_PER_MINUTE = 200

const ACCESS_NOTES: Record<DocumentRole, string> = {
  owner: 'You can edit, share and delete this file.',
  manager: 'You can edit this file and manage who has access.',
  editor: 'You can edit this file. Only the owner or a manager can share it.',
  commenter: 'You can comment and suggest changes, but not edit directly.',
  viewer: 'You can read and export this file. Ask the owner if you need to edit it.',
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <dt className="text-sage-500 dark:text-sage-400">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sage-800 dark:text-sage-200">{children}</dd>
    </div>
  )
}

export function DocumentDetails({ editor, doc }: { editor: Editor | null; doc: DocumentDetail }) {
  const text =
    useEditorState({
      editor,
      selector: ({ editor: current }) => current?.getText({ blockSeparator: ' ' }) ?? '',
    }) ?? ''
  const words = text.split(/\s+/).filter(Boolean).length

  return (
    <div className="space-y-6 text-sm">
      <section>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sage-700 dark:text-sage-300">Your access</h2>
          <RoleBadge role={doc.current_user_role} />
        </div>
        <p className="mt-2 text-sage-600 dark:text-sage-400">
          {ACCESS_NOTES[doc.current_user_role]}
        </p>
      </section>
      <section>
        <h2 className="font-semibold text-sage-700 dark:text-sage-300">Details</h2>
        <dl className="mt-1 divide-y divide-sage-200 dark:divide-sage-800">
          <Detail label="Owner">{doc.owner_name}</Detail>
          <Detail label="Created">{formatDateTime(doc.created_at)}</Detail>
          {editor && (
            <>
              <Detail label="Words">{words.toLocaleString()}</Detail>
              <Detail label="Characters">{text.length.toLocaleString()}</Detail>
              <Detail label="Reading time">
                {words === 0 ? 'None yet' : `${Math.ceil(words / WORDS_PER_MINUTE)} min`}
              </Detail>
            </>
          )}
        </dl>
      </section>
    </div>
  )
}
