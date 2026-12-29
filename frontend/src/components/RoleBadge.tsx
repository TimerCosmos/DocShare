import type { DocumentRole } from '../types/api'

export const ROLE_LABELS: Record<DocumentRole, string> = {
  owner: 'Owner',
  manager: 'Can manage',
  editor: 'Can edit',
  commenter: 'Can comment',
  viewer: 'View only',
}

const ROLE_STYLES: Record<DocumentRole, string> = {
  owner: 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100',
  manager: 'bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-100',
  editor: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  commenter: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  viewer: 'bg-sage-200 text-sage-700 dark:bg-sage-800 dark:text-sage-300',
}

export function RoleBadge({ role }: { role: DocumentRole }) {
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_STYLES[role]}`}
    >
      {ROLE_LABELS[role]}
    </span>
  )
}
