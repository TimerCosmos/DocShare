/** A person who has the same file open. */
export interface PersonHere {
  user_id: number
  name: string
  /** A text offset in a document, or a cell name in a sheet. */
  position: string | null
}

export type LiveEvent =
  | { type: 'connected' }
  | { type: 'presence'; document_id: string; people: PersonHere[] }
  | { type: 'document_saved'; document_id: string; version: number }

/** Identifies this browser tab to the server. */
export const TAB_ID = crypto.randomUUID()

const listeners = new Set<(event: LiveEvent) => void>()

/** Kept outside React state, so that a moving cursor only updates the open editor. */
export function emitLiveEvent(event: LiveEvent): void {
  for (const listener of listeners) listener(event)
}

export function onLiveEvent(listener: (event: LiveEvent) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const COLORS = ['#b4532a', '#2563eb', '#7c3aed', '#be185d', '#0f766e', '#a16207']

export function personColor(userId: number): string {
  return COLORS[userId % COLORS.length]
}
