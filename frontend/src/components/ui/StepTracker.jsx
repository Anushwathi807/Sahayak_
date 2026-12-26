import { cx } from '../../lib/cx'
import Icon from './Icon'

// State is carried by the mark as well as colour: done = teal check, current = filled number,
// upcoming = outlined number.
export default function StepTracker({ steps, current, completed = [], onSelect }) {
  return (
    <nav aria-label="Steps" className="mb-6 print:hidden">
      <ol className="flex flex-wrap items-center gap-2">
        {steps.map((step, index) => {
          const isCurrent = step.id === current
          const isDone = completed.includes(step.id) && !isCurrent
          const reachable = isDone || isCurrent
          const mark = (
            <span
              className={cx(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                isDone && 'border-accent bg-accent text-white',
                isCurrent && 'border-transparent bg-brand text-white shadow-[0_0_0_3px_var(--page-tint)]',
                !isDone && !isCurrent && 'border-field bg-sheet text-ink-2'
              )}
            >
              {isDone ? <Icon name="check" size={16} /> : index + 1}
            </span>
          )
          const label = (
            <span className={cx('text-base', isCurrent ? 'font-semibold text-ink' : isDone ? 'text-ink' : 'text-ink-2')}>
              {step.label}
            </span>
          )
          const pill = cx('flex items-center gap-2 rounded-full py-1 pr-3 pl-1', isCurrent && 'bg-surface')
          return (
            <li key={step.id} className="flex items-center gap-2">
              {index > 0 && <span aria-hidden="true" className="h-px w-5 bg-field max-sm:hidden" />}
              {reachable && onSelect && !isCurrent ? (
                <button type="button" onClick={() => onSelect(step.id)} className={cx(pill, 'press transition-colors hover:bg-surface-2')}>
                  {mark}
                  {label}
                </button>
              ) : (
                <span className={pill} aria-current={isCurrent ? 'step' : undefined}>
                  {mark}
                  {label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
