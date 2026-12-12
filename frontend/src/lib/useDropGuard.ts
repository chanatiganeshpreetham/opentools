import { useEffect } from 'react'

/** Elements that handle file drops themselves. */
const DROP_TARGETS = '[data-dropzone], input[type="file"]'

/** True when the drag carries files (not text or a link being dragged inside the page). */
function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files')
}

/** True when `target` is, or is inside, an element that accepts file drops. */
export function isInsideDropTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(DROP_TARGETS) !== null
}

/**
 * Stops the browser from opening a file that is dropped outside a drop zone (which would navigate
 * away and discard the user's work). Drops inside a `[data-dropzone]` or a native file input are
 * left alone so the tools receive them.
 */
export function useDropGuard(): void {
  useEffect(() => {
    const guard = (e: DragEvent) => {
      if (!hasFiles(e) || isInsideDropTarget(e.target)) return
      e.preventDefault()
      if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', guard)
    window.addEventListener('drop', guard)
    return () => {
      window.removeEventListener('dragover', guard)
      window.removeEventListener('drop', guard)
    }
  }, [])
}
