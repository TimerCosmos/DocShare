import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import type { DocumentFont } from '../types/api'

export interface DocumentFonts {
  uploaded: DocumentFont[]
  error: string | null
  upload: (file: File) => Promise<DocumentFont | null>
  clearError: () => void
}

/** Loads the fonts uploaded to a document, so its text shows them for every reader. */
export function useDocumentFonts(documentId: string): DocumentFonts {
  const [uploaded, setUploaded] = useState<DocumentFont[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api
      .listFonts(documentId)
      .then((fonts) => {
        if (active) setUploaded(fonts)
      })
      .catch(() => {
        // The text stays readable in a fallback font.
      })
    return () => {
      active = false
    }
  }, [documentId])

  useEffect(() => {
    const faces = uploaded.map(
      (font) => new FontFace(font.name, `url(/api/documents/${documentId}/fonts/${font.id})`),
    )
    for (const face of faces) {
      document.fonts.add(face)
      face.load().catch(() => setError('One of the uploaded fonts could not be displayed.'))
    }
    return () => faces.forEach((face) => document.fonts.delete(face))
  }, [documentId, uploaded])

  const upload = useCallback(
    async (file: File) => {
      setError(null)
      try {
        const font = await api.uploadFont(documentId, file)
        setUploaded((fonts) => [...fonts, font])
        return font
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not upload the font.')
        return null
      }
    },
    [documentId],
  )

  const clearError = useCallback(() => setError(null), [])

  return { uploaded, error, upload, clearError }
}
