// Apple-style page opening: a large, tight headline and one calm line under it. The area's colour
// lives in the strip above, so the title keeps the plain voice teachers read.
// `icon` is accepted for compatibility; the headline no longer needs a badge beside it.
// eslint-disable-next-line no-unused-vars
export default function PageHeader({ title, description, actions, icon }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 md:mb-10 print:mb-4">
      <div className="max-w-[760px]">
        <h1 className="text-[2rem] leading-[1.08] font-semibold tracking-[-0.028em] md:text-[2.75rem] print:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-3 text-lg leading-[1.5] text-ink-2 md:text-xl md:leading-[1.45] print:hidden">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </header>
  )
}
