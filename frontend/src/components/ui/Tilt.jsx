import { useRef } from 'react'
import { cx } from '../../lib/cx'

/* A pointer-driven 3D tilt for clickable cards. The card leans towards the cursor inside a
   shallow perspective, rises a little and catches the hover shadow; on touch and under reduced
   motion it stays flat and only the usual lift applies. No gradients, no blur. */
export default function Tilt({ children, className, max = 5, as: Tag = 'div', ...rest }) {
  const ref = useRef(null)

  const set = (vars) => {
    const el = ref.current
    if (!el) return
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
  }

  const onMove = (e) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    set({ '--ry': `${(px * max).toFixed(2)}deg`, '--rx': `${(-py * max).toFixed(2)}deg`, '--tz': '4px' })
  }

  const onLeave = () => set({ '--ry': '0deg', '--rx': '0deg', '--tz': '0px' })

  return (
    <Tag ref={ref} className={cx('tilt', className)} onPointerMove={onMove} onPointerLeave={onLeave} {...rest}>
      {children}
    </Tag>
  )
}
