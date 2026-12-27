import { useId } from 'react'
import { cx } from '../../lib/cx'
import Icon from './Icon'

const CONTROL =
  'w-full rounded-sm border bg-sheet px-3.5 text-[1.0625rem] text-ink transition-[border-color,box-shadow] duration-150 hover:border-[#9fb4c0] focus:border-ocean focus:shadow-[0_0_0_4px_rgba(1,137,187,0.18)] focus:outline-none disabled:bg-surface-2 disabled:text-ink-2'

export function Field({ label, hint, error, children, className }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      {children({ id, describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-2">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-xs font-medium text-attention">
          <Icon name="error" size={16} />
          {error}
        </p>
      )}
    </div>
  )
}

// A page may size a control itself (e.g. "h-9" in a table row); otherwise it is 42px tall.
const height = (className) => (/(^|\s)h-/.test(className || '') ? null : 'h-12')

export function Input({ invalid, className, ...props }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cx(CONTROL, height(className), invalid ? 'border-attention' : 'border-field', className)}
      {...props}
    />
  )
}

export function TextArea({ invalid, className, rows = 4, ...props }) {
  return (
    <textarea
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cx(CONTROL, 'resize-y py-2.5 leading-[1.6]', invalid ? 'border-attention' : 'border-field', className)}
      {...props}
    />
  )
}

export function Select({ invalid, className, children, ...props }) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={cx(CONTROL, height(className), 'appearance-none pr-9', invalid ? 'border-attention' : 'border-field', className)}
        {...props}
      >
        {children}
      </select>
      <Icon name="expand_more" size={20} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-2" />
    </div>
  )
}
