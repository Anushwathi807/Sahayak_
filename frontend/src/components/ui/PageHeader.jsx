import Icon from './Icon'

// The page's own accent colours the mark beside the title and the hairline under it; the title
// itself keeps the plain voice teachers read. Icons arrive per page from pageTheme.
export default function PageHeader({ title, description, actions, icon }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="max-w-3xl">
        <span className="flex items-center gap-3">
          {icon && (
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] print:hidden"
              style={{ background: 'var(--page-tint)', color: 'var(--page-accent)' }}
            >
              <Icon name={icon} size={22} />
            </span>
          )}
          <span>
            <h1 className="text-3xl font-semibold tracking-[-0.01em]">{title}</h1>
          </span>
        </span>
        <span
          aria-hidden="true"
          className="mt-2 block h-[3px] w-11 rounded-full print:hidden"
          style={{ background: 'var(--page-accent)' }}
        />
        {description && <p className="mt-2 text-base text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </header>
  )
}
