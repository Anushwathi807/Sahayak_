import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import Icon from '../../components/ui/Icon'
import Sheet from '../../components/ui/Sheet'

const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

const fmt = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—')

export default function TermPlanView({ result, onStartOver }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-ink-2">
          <strong className="text-ink">{result.title}</strong> · {result.teaching_days} teaching days
          {result.holidays_count ? ` · ${result.holidays_count} holidays` : ''}
          {result.events_count ? ` · ${result.events_count} event days` : ''} · saved to your Library
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" icon="print" onClick={() => window.print()}>
            Print
          </Button>
          <Button variant="secondary" size="sm" icon="restart_alt" onClick={onStartOver}>
            Plan another term
          </Button>
        </div>
      </div>
      <h2 className="hidden text-2xl font-semibold print:block">{result.title}</h2>

      {result.warnings.map((w) => (
        <Notice key={w} tone="caution">
          {w}
        </Notice>
      ))}

      {result.exam_timetables?.length > 0 && (
        <Sheet title="Exam timetable" description="One paper a day on the exam's school days, with revision days just before it." className="print:break-inside-avoid">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {result.exam_timetables.map((t) => (
              <div key={t.exam}>
                <h3 className="mb-2 text-base font-semibold">{t.exam}</h3>
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs font-medium text-ink-2">
                      <th className="py-1.5 pr-3">Day</th>
                      <th className="py-1.5">Paper</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.revision.map((r) => (
                      <tr key={`r-${r.day}`} className="border-b border-rule text-ink-2">
                        <td className="py-1.5 pr-3 whitespace-nowrap">{day(r.day)}</td>
                        <td className="py-1.5">Revise {r.subjects.join(', ')}</td>
                      </tr>
                    ))}
                    {t.papers.map((p) => (
                      <tr key={p.day} className="border-b border-rule last:border-b-0">
                        <td className="py-1.5 pr-3 font-medium whitespace-nowrap">{day(p.day)}</td>
                        <td className="py-1.5 font-medium">{p.subjects.join(' and ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </Sheet>
      )}

      <Sheet title="Week by week" description="What to teach each week. Holidays, exams and revision are shown beside the week.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-2">
                <th className="py-2 pr-3">Week</th>
                <th className="py-2 pr-3">Days</th>
                <th className="py-2 pr-3">What to teach</th>
                <th className="py-2">Events</th>
              </tr>
            </thead>
            <tbody>
              {result.weeks.map((week, i) => (
                <tr key={week.start} className="border-b border-rule align-top last:border-b-0 print:break-inside-avoid">
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span className="font-semibold">Week {i + 1}</span>
                    <span className="block text-xs text-ink-2">
                      {fmt(week.start)} – {fmt(week.end)}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums">{week.teaching_days}</td>
                  <td className="py-2.5 pr-3">
                    {week.subjects.length === 0 ? (
                      <span className="text-ink-3">No teaching</span>
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {week.subjects.map((s) => (
                          <li key={s.subject}>
                            <span className="font-medium">{s.subject}:</span>{' '}
                            {s.chapters.length ? s.chapters.join(', ') : ''}
                            {s.revision_for && (
                              <span className="text-ink-2">{s.chapters.length ? ' · ' : ''}revise for {s.revision_for}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-2.5 text-ink-2">
                    {week.events.map((e) => (
                      <span key={e} className="block">
                        {e}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Sheet>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {result.subjects.map((s) => (
          <Sheet
            key={s.subject}
            title={s.subject}
            description={`${Math.round(s.periods_needed)} periods needed, ${Math.round(s.periods_available)} available`}
            action={
              <span className={`flex items-center gap-1 text-xs font-semibold ${s.fits ? 'text-success' : 'text-attention'}`}>
                <Icon name={s.fits ? 'check_circle' : 'warning'} size={16} filled />
                {s.fits ? 'Fits the term' : 'Does not fit'}
              </span>
            }
            className="print:break-inside-avoid"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-ink-2">
                  <th className="py-1.5 pr-3">Chapter</th>
                  <th className="py-1.5 pr-3 text-right">Periods</th>
                  <th className="py-1.5">Dates</th>
                </tr>
              </thead>
              <tbody>
                {s.chapters.map((c) => (
                  <tr key={c.title} className="border-b border-rule last:border-b-0">
                    <td className="py-1.5 pr-3">{c.title}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{Math.round(c.periods * 10) / 10}</td>
                    <td className="py-1.5 whitespace-nowrap">
                      {c.starts ? `${fmt(c.starts)} – ${fmt(c.ends)}` : <span className="text-attention">No time left</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Sheet>
        ))}
      </div>
    </div>
  )
}
