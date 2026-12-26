import { cx } from '../../lib/cx'
import Icon from './Icon'

const TONES = {
  default: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'text-ink-2 hover:bg-attention-tint hover:text-attention',
}

// Square icon-only button for table rows. The label is both the accessible name and the tooltip.
export default function IconButton({ icon, label, tone = 'default', className, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        'press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        TONES[tone],
        className
      )}
      {...rest}
    >
      <Icon name={icon} size={20} />
    </button>
  )
}
