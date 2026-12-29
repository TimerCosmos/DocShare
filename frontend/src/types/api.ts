export interface HealthResponse {
  status: string
  database: string
}

export interface User {
  id: number
  email: string
  name: string
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  name: string
  email: string
  password: string
}

export interface AuthSessionResponse {
  user: User
  csrf_token: string
}

export type ShareRole = 'viewer' | 'commenter' | 'editor' | 'manager'
export type DocumentRole = 'owner' | ShareRole

export type DocumentKind = 'document' | 'sheet'

export interface SheetData {
  rows: number
  /** Filled cells only, keyed by name, holding the text as typed. */
  cells: Record<string, string>
}

export interface DocumentSummary {
  id: string
  kind: DocumentKind
  title: string
  owner_id: number
  owner_name: string
  owner_email: string
  current_user_role: DocumentRole
  preview_html: string
  sheet_data: SheetData | null
  version: number
  created_at: string
  updated_at: string
}

export interface DocumentDetail extends DocumentSummary {
  content_html: string
}

export interface DocumentListResponse {
  owned: DocumentSummary[]
  shared: DocumentSummary[]
}

export interface DocumentCreateInput {
  kind?: DocumentKind
  title?: string
  content_html?: string
  sheet_data?: SheetData
}

export interface DocumentUpdateInput {
  title?: string
  content_html?: string
  sheet_data?: SheetData
  version: number
}

export type CommentKind = 'comment' | 'suggestion' | 'note'
export type CommentStatus = 'open' | 'resolved' | 'accepted' | 'rejected'

export interface Comment {
  id: string
  parent_id: string | null
  author_id: number
  author_name: string
  kind: CommentKind
  status: CommentStatus
  body: string
  quote: string
  /** A position in a document or a cell name in a sheet. */
  anchor: string | null
  replacement: string | null
  closed_by_name: string | null
  created_at: string
}

export interface CommentCreateInput {
  kind: CommentKind
  body: string
  parent_id?: string
  quote?: string
  anchor?: string | null
  replacement?: string | null
}

export interface DocumentVersion {
  id: string
  title: string
  author_name: string
  updated_at: string
}

export interface DocumentVersionDetail extends DocumentVersion {
  content_html: string
  sheet_data: SheetData | null
}

export interface DocumentFont {
  id: string
  name: string
}

export interface DocumentShare {
  user_id: number
  email: string
  name: string
  role: ShareRole
}

export interface NotificationItem {
  id: string
  type: string
  document_id: string | null
  document_title: string
  actor_name: string | null
  message: string
  is_read: boolean
  created_at: string
}

export interface NotificationListResponse {
  unread_count: number
  items: NotificationItem[]
}
