import { useEffect, useRef } from 'react'
import useSwipeClose from '../../hooks/useSwipeClose'

// Native <dialog>: focus is trapped and Escape closes it. The scrim is solid, never blurred.
// A quick swipe down dismisses it on touch screens.
export default function Dialog({ open, onClose, labelledBy, children }) {
  const ref = useRef(null)
  const swipe = useSwipeClose(onClose, { axis: 'y', towards: 1 })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onTouchStart={swipe.onTouchStart}
      onTouchEnd={swipe.onTouchEnd}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className="sheet-rise m-auto max-h-[calc(100vh_-_1.5rem)] w-[min(1080px,calc(100vw_-_1.5rem))] max-w-none overflow-hidden rounded-md bg-sheet p-0 text-ink shadow-[var(--shadow-float)]"
    >
      {open && (
        <div className="flex max-h-[calc(100vh_-_1.5rem)] flex-col">
          {children}
        </div>
      )}
    </dialog>
  )
}
