import { useEffect, useRef, useState } from 'react'

/* Numbers count up to their value over half a second with tabular figures, so tiles feel alive
   when data arrives. Reduced motion and the first paint of null values stay instant. */
export default function CountUp({ value, duration = 600, className }) {
  const [display, setDisplay] = useState(value)
  const fromRef = useRef(0)
  const rafRef = useRef(null)

  useEffect(() => {
    if (value == null) {
      setDisplay(null)
      return
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof requestAnimationFrame === 'undefined') {
      setDisplay(value)
      return
    }
    const from = fromRef.current ?? 0
    const start = performance.now()
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(from + (value - from) * eased))
      if (t < 1) rafRef.current = requestAnimationFrame(tick)
      else fromRef.current = value
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => rafRef.current && cancelAnimationFrame(rafRef.current)
  }, [value, duration])

  if (display == null) return null
  return <span className={className}>{display}</span>
}
