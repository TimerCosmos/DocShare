import type { DocumentRole } from '../types/api'

/** What each access level may do. The server enforces the same rules. */
export function canEdit(role: DocumentRole): boolean {
  return role === 'owner' || role === 'manager' || role === 'editor'
}

export function canComment(role: DocumentRole): boolean {
  return role !== 'viewer'
}
