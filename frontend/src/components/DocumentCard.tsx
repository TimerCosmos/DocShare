import { Link } from 'react-router-dom'
import { formatDateTime } from '../lib/formatDate'
import { canEdit } from '../lib/roles'
import type { DocumentSummary } from '../types/api'
import { KindIcon } from './KindIcon'
import { Menu, MenuItem } from './Menu'
import { RoleBadge } from './RoleBadge'
import { SheetPreview } from './SheetPreview'

interface DocumentCardProps {
  doc: DocumentSummary
  onRename: () => void
  onShare: () => void
  onDelete: () => void
}

function hasVisibleText(html: string): boolean {
  return html.replace(/<[^>]*>|&nbsp;/g, '').trim().length > 0
}

export function DocumentCard({ doc, onRename, onShare, onDelete }: DocumentCardProps) {
  const role = doc.current_user_role
  const isOwner = role === 'owner'
  const canManageShares = isOwner || role === 'manager'

  return (
    <li className="relative flex flex-col rounded-xl border border-sage-200 bg-white hover:border-brand-400 focus-within:border-brand-500 dark:border-sage-800 dark:bg-sage-900 dark:hover:border-brand-500">
      <div
        inert
        className="relative h-40 overflow-hidden rounded-t-xl border-b border-sage-200 bg-sage-100 px-5 pt-4 dark:border-sage-800 dark:bg-sage-950"
      >
        <div className="h-full overflow-hidden rounded-t-md bg-white px-4 pt-3 dark:bg-sage-900">
          {doc.sheet_data ? (
            <SheetPreview sheet={doc.sheet_data} />
          ) : hasVisibleText(doc.preview_html) ? (
            // Sanitized by the server on save and again when the preview is cut.
            <div
              className="doc-preview-page"
              dangerouslySetInnerHTML={{ __html: doc.preview_html }}
            />
          ) : (
            <p className="text-xs text-sage-500 dark:text-sage-400">Empty document</p>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 p-4">
        <span className="mt-1">
          <KindIcon kind={doc.kind} />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/documents/${doc.id}`}
            title={doc.title}
            className="block truncate font-medium text-sage-900 after:absolute after:inset-0 after:rounded-xl focus:outline-none dark:text-sage-100"
          >
            {doc.title}
          </Link>
          <p className="mt-0.5 truncate text-xs text-sage-500 dark:text-sage-400">
            {isOwner ? 'Updated' : `Shared by ${doc.owner_name} ·`} {formatDateTime(doc.updated_at)}
          </p>
          <div className="mt-2.5">
            <RoleBadge role={role} />
          </div>
        </div>

        {canEdit(role) && (
          <div className="relative z-10 has-[[role=menu]]:z-30">
            <Menu
              label={`Actions for ${doc.title}`}
              triggerClassName="flex h-8 w-8 items-center justify-center rounded-lg text-sage-500 hover:bg-sage-100 hover:text-sage-900 cursor-pointer dark:text-sage-400 dark:hover:bg-sage-800 dark:hover:text-sage-100"
              trigger={
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <circle cx="10" cy="4.25" r="1.5" />
                  <circle cx="10" cy="10" r="1.5" />
                  <circle cx="10" cy="15.75" r="1.5" />
                </svg>
              }
            >
              {(close) => {
                const select = (action: () => void) => () => {
                  close()
                  action()
                }
                return (
                  <>
                    <MenuItem onSelect={select(onRename)}>Rename</MenuItem>
                    {canManageShares && <MenuItem onSelect={select(onShare)}>Share</MenuItem>}
                    {isOwner && (
                      <MenuItem danger onSelect={select(onDelete)}>
                        Delete
                      </MenuItem>
                    )}
                  </>
                )
              }}
            </Menu>
          </div>
        )}
      </div>
    </li>
  )
}
