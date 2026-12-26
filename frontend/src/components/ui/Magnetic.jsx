import { useRef } from 'react'

/* The one playful flourish: primary calls to action lean a few pixels toward the cursor, as if
   the button reaches for the teacher's hand. Fine pointers only, and it springs back on leave. */
export default function Magnetic({ children, pull = 4, className, as: Tag = 'div' }) {
  const ref = useRef(null)

  const onMove = (e) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
    const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)
    el.style.setProperty('--mx', `${(dx * pull).toFixed(1)}px`)
    el.style.setProperty('--my', `${(dy * pull).toFixed(1)}px`)
  }

  const onLeave = () => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--mx', '0px')
    el.style.setProperty('--my', '0px')
  }

  return (
    <Tag ref={ref} className={className ?? 'mag inline-block'} onPointerMove={onMove} onPointerLeave={onLeave}>
      {children}
    </Tag>
  )
}
