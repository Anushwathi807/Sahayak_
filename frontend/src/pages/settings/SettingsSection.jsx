// Settings in two columns: each section's title and description beside its panel, sections divided
// by a rule. Stacked on phones and tablets.
export default function SettingsSection({ title, description, children }) {
  return (
    <section className="grid grid-cols-1 items-start gap-3 border-t border-rule py-7 first:border-t-0 first:pt-1 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8">
      <div className="lg:pt-2">
        <h2 className="text-[1rem] font-medium">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
      </div>
      <div className="rounded-2xl bg-surface p-5">{children}</div>
    </section>
  )
}
