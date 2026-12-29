import type {
  AuthSessionResponse,
  Comment,
  CommentCreateInput,
  CommentStatus,
  DocumentCreateInput,
  DocumentDetail,
  DocumentFont,
  DocumentListResponse,
  DocumentShare,
  DocumentUpdateInput,
  DocumentVersion,
  DocumentVersionDetail,
  HealthResponse,
  LoginInput,
  NotificationItem,
  NotificationListResponse,
  RegisterInput,
  ShareRole,
  User,
} from '../types/api'

const CSRF_COOKIE_NAME = 'docshare_csrf'
const KEEPALIVE_MAX_BYTES = 60_000
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let cachedCsrfToken: string | null = null
let unauthorizedHandler: (() => void) | null = null

export function setCsrfToken(token: string | null): void {
  cachedCsrfToken = token
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function readCookie(name: string): string | null {
  const prefix = `${name}=`
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

function getCsrfToken(): string | null {
  return readCookie(CSRF_COOKIE_NAME) ?? cachedCsrfToken
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown }
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
  } catch {
    // Response body is not JSON
  }
  return `Request failed (${response.status})`
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; csrf?: boolean } = {},
): Promise<T> {
  const { auth = true, csrf, headers: extraHeaders, ...init } = options
  const headers = new Headers(extraHeaders)
  const method = (init.method ?? 'GET').toUpperCase()
  const needsCsrf = csrf ?? (auth && STATE_CHANGING_METHODS.has(method))

  if (needsCsrf) {
    const token = getCsrfToken()
    if (token) {
      headers.set('X-CSRF-Token', token)
    }
  }

  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers,
      credentials: 'include',
    })
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new ApiError(0, 'Unable to connect to the server. Please check your connection.')
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response)
    if (response.status === 401 && auth && unauthorizedHandler) {
      unauthorizedHandler()
    }
    throw new ApiError(response.status, message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const api = {
  health(): Promise<HealthResponse> {
    return request<HealthResponse>('/health', { auth: false })
  },

  me(): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/me', { auth: false })
  },

  register(input: RegisterInput): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/register', {
      method: 'POST',
      auth: false,
      csrf: false,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },

  login(input: LoginInput): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/login', {
      method: 'POST',
      auth: false,
      csrf: false,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },

  logout(): Promise<void> {
    return request<void>('/logout', {
      method: 'POST',
      auth: false,
      csrf: true,
    })
  },

  searchUsers(query: string, documentId?: string, signal?: AbortSignal): Promise<User[]> {
    const params = new URLSearchParams({ q: query })
    if (documentId) {
      params.set('document_id', documentId)
    }
    return request<User[]>(`/users/search?${params.toString()}`, { signal })
  },

  listDocuments(): Promise<DocumentListResponse> {
    return request<DocumentListResponse>('/documents')
  },

  createDocument(input: DocumentCreateInput = {}): Promise<DocumentDetail> {
    return request<DocumentDetail>('/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },

  getDocument(id: string): Promise<DocumentDetail> {
    return request<DocumentDetail>(`/documents/${encodeURIComponent(id)}`)
  },

  updateDocument(id: string, input: DocumentUpdateInput): Promise<DocumentDetail> {
    const body = JSON.stringify(input)
    return request<DocumentDetail>(`/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
      // Lets the save finish if the tab closes. Browsers reject keepalive bodies over 64 KB.
      keepalive: new Blob([body]).size < KEEPALIVE_MAX_BYTES,
    })
  },

  deleteDocument(id: string): Promise<void> {
    return request<void>(`/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  importDocument(file: File): Promise<DocumentDetail> {
    const formData = new FormData()
    formData.append('file', file)
    return request<DocumentDetail>('/documents/import', {
      method: 'POST',
      body: formData,
    })
  },

  listComments(documentId: string): Promise<Comment[]> {
    return request<Comment[]>(`/documents/${encodeURIComponent(documentId)}/comments`)
  },

  addComment(documentId: string, input: CommentCreateInput): Promise<Comment> {
    return request<Comment>(`/documents/${encodeURIComponent(documentId)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },

  setCommentStatus(documentId: string, id: string, status: CommentStatus): Promise<Comment> {
    return request<Comment>(
      `/documents/${encodeURIComponent(documentId)}/comments/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      },
    )
  },

  deleteComment(documentId: string, id: string): Promise<void> {
    return request<void>(
      `/documents/${encodeURIComponent(documentId)}/comments/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    )
  },

  listVersions(documentId: string): Promise<DocumentVersion[]> {
    return request<DocumentVersion[]>(`/documents/${encodeURIComponent(documentId)}/versions`)
  },

  getVersion(documentId: string, id: string): Promise<DocumentVersionDetail> {
    return request<DocumentVersionDetail>(
      `/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(id)}`,
    )
  },

  restoreVersion(documentId: string, id: string, version: number): Promise<{ version: number }> {
    return request<{ version: number }>(
      `/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(id)}/restore`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      },
    )
  },

  listFonts(documentId: string): Promise<DocumentFont[]> {
    return request<DocumentFont[]>(`/documents/${encodeURIComponent(documentId)}/fonts`)
  },

  uploadFont(documentId: string, file: File): Promise<DocumentFont> {
    const formData = new FormData()
    formData.append('file', file)
    return request<DocumentFont>(`/documents/${encodeURIComponent(documentId)}/fonts`, {
      method: 'POST',
      body: formData,
    })
  },

  listShares(documentId: string): Promise<DocumentShare[]> {
    return request<DocumentShare[]>(`/documents/${encodeURIComponent(documentId)}/shares`)
  },

  addShare(documentId: string, email: string, role: ShareRole): Promise<DocumentShare> {
    return request<DocumentShare>(`/documents/${encodeURIComponent(documentId)}/shares`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role }),
    })
  },

  updateShareRole(documentId: string, userId: number, role: ShareRole): Promise<DocumentShare> {
    return request<DocumentShare>(
      `/documents/${encodeURIComponent(documentId)}/shares/${userId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      },
    )
  },

  removeShare(documentId: string, userId: number): Promise<void> {
    return request<void>(
      `/documents/${encodeURIComponent(documentId)}/shares/${userId}`,
      { method: 'DELETE' },
    )
  },

  /** Resolves to the newest saved version number. */
  reportPresence(
    documentId: string,
    tabId: string,
    position: string | null,
  ): Promise<{ version: number }> {
    return request<{ version: number }>(
      `/documents/${encodeURIComponent(documentId)}/presence/${tabId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position }),
      },
    )
  },

  leaveDocument(documentId: string, tabId: string): Promise<void> {
    return request<void>(`/documents/${encodeURIComponent(documentId)}/presence/${tabId}`, {
      method: 'DELETE',
    })
  },

  listNotifications(): Promise<NotificationListResponse> {
    return request<NotificationListResponse>('/notifications')
  },

  markNotificationRead(notificationId: string): Promise<NotificationItem> {
    return request<NotificationItem>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' },
    )
  },

  markAllNotificationsRead(): Promise<void> {
    return request<void>('/notifications/read-all', { method: 'POST' })
  },
}
