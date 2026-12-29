import { useCallback, useState } from 'react'
import type { CommentKind } from '../types/api'

export interface SidePanelState {
  isOpen: boolean
  /** What the composer in the panel is set to write. */
  kind: CommentKind
  setKind: (kind: CommentKind) => void
  open: (kind?: CommentKind) => void
  close: () => void
}

export function useSidePanel(): SidePanelState {
  const [isOpen, setIsOpen] = useState(false)
  const [kind, setKind] = useState<CommentKind>('comment')

  const open = useCallback((nextKind?: CommentKind) => {
    if (nextKind) setKind(nextKind)
    setIsOpen(true)
  }, [])
  const close = useCallback(() => setIsOpen(false), [])

  return { isOpen, kind, setKind, open, close }
}
