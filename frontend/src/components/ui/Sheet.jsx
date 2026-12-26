import { cx } from '../../lib/cx'

// A tonal panel: one step off the white sheet, soft corners, no rules or shadows. Each titled
// panel carries a short tick in the page's accent, so a page's colour reads down its panels.
export default function Sheet({ title, description, action, children, className, bodyClassName, as: Tag = 'section' }) {
  return (
    <Tag className={cx('rounded-md bg-surface', className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-[18px]">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-[7px] h-[14px] w-[3px] shrink-0 rounded-full"
              style={{ background: 'var(--page-accent)' }}
            />
            <div>
              <h2 className="text-base font-semibold">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      <div className={bodyClassName ?? (title ? 'px-5 pt-3.5 pb-5' : 'p-5')}>{children}</div>
    </Tag>
  )
}
