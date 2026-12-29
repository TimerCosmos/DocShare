import { useEffect, useId, type ReactNode } from 'react'

interface ModalProps {
  title: string
  wide?: boolean
  onClose: () => void
  children: ReactNode
}

export function Modal({ title, wide = false, onClose, children }: ModalProps) {
  const titleId = useId()

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4 print:hidden dark:bg-black/70"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-sm'} rounded-xl border border-sage-200 bg-white p-6 shadow-xl dark:border-sage-700 dark:bg-sage-900`}
      >
        <h2 id={titleId} className="text-base font-semibold text-sage-900 dark:text-sage-50">
          {title}
        </h2>
        {children}
      </div>
    </div>
  )
}
