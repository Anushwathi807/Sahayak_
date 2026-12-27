import { cx } from '../../lib/cx'

// The Sahayak mark: an open book on the one brand gradient. The gradient appears nowhere else.
export default function BrandMark({ large = false, small = false }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'bg-brand-mark inline-flex shrink-0 items-center justify-center text-white',
        large ? 'h-11 w-11 rounded-[13px]' : small ? 'h-7 w-7 rounded-[8px]' : 'h-8 w-8 rounded-[10px]'
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={large ? 'h-[26px] w-[26px]' : small ? 'h-[18px] w-[18px]' : 'h-5 w-5'}
      >
        <path d="M12 6.6C10.1 5.3 7.5 4.7 4 4.9v12.6c3.5-.2 6.1.4 8 1.7 1.9-1.3 4.5-1.9 8-1.7V4.9c-3.5-.2-6.1.4-8 1.7z" />
        <path d="M12 6.6v12.6" />
      </svg>
    </span>
  )
}

export function Wordmark() {
  return <span className="text-[1.0625rem] leading-tight font-semibold tracking-[-0.02em]">Sahayak</span>
}
