import { useEffect, type RefObject } from 'react'

/** Calls onDismiss on Escape or on a press outside the container, while active. */
export function useDismiss(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss: () => void,
): void {
  useEffect(() => {
    if (!active) return
    const handlePress = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) onDismiss()
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss()
    }
    document.addEventListener('mousedown', handlePress)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePress)
      window.removeEventListener('keydown', handleKey)
    }
  }, [active, containerRef, onDismiss])
}
