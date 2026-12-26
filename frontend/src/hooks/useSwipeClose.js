import { useRef } from 'react'

/* A flick gesture closes an overlay: a short, quick swipe along one axis. Teachers on phones use
   this naturally for the navigation drawer and dialogs, matching how every native sheet behaves. */
export default function useSwipeClose(onClose, { axis = 'x', towards = -1, distance = 56, maxTime = 500 } = {}) {
  const start = useRef(null)

  const onTouchStart = (e) => {
    const t = e.touches[0]
    start.current = { x: t.clientX, y: t.clientY, time: Date.now() }
  }

  const onTouchEnd = (e) => {
    const s = start.current
    start.current = null
    if (!s) return
    const t = e.changedTouches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    if (Date.now() - s.time > maxTime) return
    if (axis === 'x') {
      if (Math.abs(dx) >= distance && Math.abs(dy) < distance / 2 && Math.sign(dx) === towards) onClose()
    } else if (Math.abs(dy) >= distance && Math.abs(dx) < distance / 2 && Math.sign(dy) === towards) onClose()
  }

  return { onTouchStart, onTouchEnd }
}
