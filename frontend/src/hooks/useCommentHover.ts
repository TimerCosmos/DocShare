import { useCallback, useState, type SyntheticEvent } from 'react'
import type { Comment } from '../types/api'

export interface CommentHover {
  comments: Comment[]
  anchor: DOMRect
}

/** Finds the comments for the element under the pointer, given a way to look them up. */
export function useCommentHover(
  lookUp: (target: Element) => { element: Element; comments: Comment[] } | null,
) {
  const [hover, setHover] = useState<CommentHover | null>(null)
  const clear = useCallback(() => setHover(null), [])

  function handleOver(event: SyntheticEvent) {
    const found = event.target instanceof Element ? lookUp(event.target) : null
    if (found && found.comments.length > 0) {
      setHover({ comments: found.comments, anchor: found.element.getBoundingClientRect() })
    } else if (hover) {
      clear()
    }
  }

  return {
    hover,
    /** For the element around everything that can have comments. */
    hoverHandlers: {
      onMouseOver: handleOver,
      onMouseLeave: clear,
      onFocus: handleOver,
      onBlur: clear,
      onScrollCapture: clear,
      onKeyDownCapture: clear,
      onMouseDownCapture: clear,
    },
  }
}
