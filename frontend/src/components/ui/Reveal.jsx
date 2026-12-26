import { useEffect, useRef, useState } from 'react'
import { cx } from '../../lib/cx'

/* Panels rise into place as they enter the viewport, staggered by `delay` so a page settles in
   sequence instead of all at once. Falls back to plain content when observers are unavailable,
   and the shared reduced-motion rule collapses the animation. */
export default function Reveal({ children, delay = 0, className, as: Tag = 'div' }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Tag ref={ref} className={cx('reveal', shown && 'reveal-in', className)} style={{ '--d': `${delay}ms` }}>
      {children}
    </Tag>
  )
}
