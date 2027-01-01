import { cx } from '../../lib/cx'

// A white card on the mist canvas with one hairline, like Apple's utility cards. Structure comes
// from the canvas-to-white step, not from shadows or coloured edges.
export default function Sheet({ title, description, action, children, className, bodyClassName, as: Tag = 'section' }) {
  return (
    <Tag className={cx('rounded-md border border-line bg-sheet print:mb-5 print:break-inside-auto print:rounded-none print:border-0 print:bg-transparent', className)}>
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5 md:px-6 md:pt-6 print:border-b print:border-[#999] print:px-0 print:pt-0 print:pb-1">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-[-0.018em]">{title}</h2>
            {description && <p className="mt-1 text-sm leading-[1.5] text-ink-2 md:text-base print:hidden">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={bodyClassName ?? (title ? 'px-5 pt-4 pb-5 md:px-6 md:pb-6 print:px-0 print:pt-2 print:pb-0' : 'p-5 md:p-6 print:p-0')}>{children}</div>
    </Tag>
  )
}
