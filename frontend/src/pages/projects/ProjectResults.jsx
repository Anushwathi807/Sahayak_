import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import Icon from '../../components/ui/Icon'
import Sheet from '../../components/ui/Sheet'
import Tilt from '../../components/ui/Tilt'
import { cx } from '../../lib/cx'

// Where a material comes from, in the order a teacher gathers them: what is already there first,
// what costs money last. The backend sorts in the same order.
const SOURCES = {
  classroom: { label: 'Already in the classroom', icon: 'inventory_2' },
  home_or_village: { label: 'Collect from home or the village', icon: 'cottage' },
  buy: { label: 'Buy, at low cost', icon: 'shopping_bag' },
}
const SOURCE_KEYS = Object.keys(SOURCES)

const rupees = (n) => `₹${n}`
const costLabel = (n) => (n ? `About ${rupees(n)} per group` : 'No cost')

function groupBySource(materials) {
  return SOURCE_KEYS.map((key) => [key, materials.filter((m) => m.source === key)]).filter(([, list]) => list.length)
}

function IdeaCard({ idea, index }) {
  const [open, setOpen] = useState(index === 0)
  return (
    <Tilt as="article" max={3} className="flex flex-col rounded-md bg-surface break-inside-avoid">
      <div className="flex flex-col gap-2 px-5 pt-[18px] pb-4">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-brand px-2.5 py-0.5 font-semibold text-white">Grade {idea.grade}</span>
          <span className="rounded-full bg-sheet px-2.5 py-0.5 font-medium text-ink">{idea.format}</span>
          <span className={cx('rounded-full px-2.5 py-0.5 font-medium', idea.estimated_cost_inr ? 'bg-caution-tint text-caution' : 'bg-success-tint text-success-ink')}>
            {costLabel(idea.estimated_cost_inr)}
          </span>
        </div>
        <h3 className="text-xl font-semibold">{idea.title}</h3>
        <p className="text-base text-ink">{idea.summary}</p>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-ink-2">Learns</dt>
          <dd>{idea.learning_goal}</dd>
          <dt className="text-ink-2">Who</dt>
          <dd>{idea.group_size}</dd>
          <dt className="text-ink-2">Time</dt>
          <dd>{idea.duration}</dd>
        </dl>
      </div>

      <div className="mt-auto border-t border-line px-5 py-3 print:hidden">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="press flex w-full items-center justify-between gap-2 rounded-lg text-left text-sm font-semibold text-accent"
        >
          {open ? 'Hide steps and materials' : 'Steps, materials and grading'}
          <Icon name={open ? 'expand_less' : 'expand_more'} size={20} />
        </button>
      </div>

      <div className={cx('flex flex-col gap-5 px-5 pb-5', !open && 'hidden print:flex')}>
        <section>
          <h4 className="mb-2 text-sm font-semibold">Steps</h4>
          <ol className="flex flex-col gap-1.5 text-sm">
            {idea.steps.map((step, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-ink-2">{i + 1}.</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h4 className="mb-2 text-sm font-semibold">Materials for one group</h4>
          <div className="flex flex-col gap-3">
            {groupBySource(idea.materials).map(([key, list]) => (
              <div key={key} className="rounded-[14px] bg-sheet px-3.5 py-2.5">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-2">
                  <Icon name={SOURCES[key].icon} size={16} />
                  {SOURCES[key].label}
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {list.map((m, i) => (
                    <li key={`${m.item}-${i}`} className="flex items-baseline justify-between gap-3">
                      <span>
                        {m.item} <span className="text-ink-2">· {m.quantity}</span>
                      </span>
                      {m.approx_cost_inr ? <span className="shrink-0 tabular-nums text-ink-2">{rupees(m.approx_cost_inr)}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {idea.safety_note && <Notice tone="caution">{idea.safety_note}</Notice>}

        <section>
          <h4 className="mb-2 text-sm font-semibold">What to check when grading</h4>
          <ul className="flex flex-col gap-1 text-sm">
            {idea.assessment.map((a, i) => (
              <li key={i} className="flex gap-2">
                <Icon name="check" size={16} className="mt-0.5 text-accent" />
                {a}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Tilt>
  )
}

function Checklist({ materials }) {
  const [got, setGot] = useState(() => new Set())
  const toggle = (key) =>
    setGot((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const total = materials.reduce((s, m) => s + (m.approx_cost_inr || 0), 0)

  return (
    <Sheet
      title="Materials checklist"
      description={`Everything for all the ideas above, merged so you gather each thing once.${total ? ` Bought items come to about ${rupees(total)} per group.` : ' Nothing needs to be bought.'}`}
      className="break-inside-avoid"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SOURCE_KEYS.map((key) => {
          const list = materials.filter((m) => m.source === key)
          return (
            <div key={key} className="rounded-[14px] bg-sheet px-4 py-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <Icon name={SOURCES[key].icon} size={18} className="text-ink-2" />
                {SOURCES[key].label}
              </p>
              {list.length === 0 ? (
                <p className="text-sm text-ink-2">Nothing here.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {list.map((m) => {
                    const id = `${key}|${m.item}`
                    const done = got.has(id)
                    return (
                      <li key={id}>
                        <label className="-mx-1.5 flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-2">
                          <input type="checkbox" checked={done} onChange={() => toggle(id)} className="mt-1 h-4 w-4 shrink-0 accent-[#1f201d]" />
                          <span className={cx('text-sm', done && 'text-ink-2 line-through')}>
                            {m.item}
                            {m.approx_cost_inr ? <span className="text-ink-2"> · {rupees(m.approx_cost_inr)}</span> : null}
                            <span className="block text-xs text-ink-2">For {m.used_by.join(', ')}</span>
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </Sheet>
  )
}

export default function ProjectResults({ result, request, onStartOver, onRegenerate, regenerating }) {
  const [grade, setGrade] = useState('all')
  const shown = grade === 'all' ? result.ideas : result.ideas.filter((i) => i.grade === grade)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-3xl">
          <p className="text-sm text-ink-2">
            {request.topic ? `"${request.topic}"` : request.fileName ? `From ${request.fileName}` : 'Project ideas'}
            {result.subject ? ` · ${result.subject}` : ''} · in {result.language}
          </p>
          <p className="mt-1 text-lg">{result.topic_summary}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {onRegenerate && (
            <Button variant="secondary" size="sm" icon="refresh" onClick={onRegenerate} loading={regenerating} loadingLabel="Thinking">
              Different ideas
            </Button>
          )}
          <Button variant="secondary" size="sm" icon="print" onClick={() => window.print()}>
            Print
          </Button>
          <Button variant="quiet" size="sm" onClick={onStartOver}>
            New project ideas
          </Button>
        </div>
      </div>

      {result.grades.length > 1 && (
        <div role="tablist" aria-label="Show ideas for" className="flex flex-wrap gap-2 print:hidden">
          {['all', ...result.grades].map((g) => (
            <button
              key={g}
              role="tab"
              type="button"
              aria-selected={grade === g}
              onClick={() => setGrade(g)}
              className={cx(
                'press h-[34px] rounded-full border px-3.5 text-sm font-medium transition-colors',
                grade === g ? 'border-brand bg-brand text-white' : 'border-field bg-sheet text-ink hover:border-[#a9aea6]'
              )}
            >
              {g === 'all' ? 'All grades' : `Grade ${g}`}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <Notice tone="info">No ideas came back for this grade. Try again, or change the topic.</Notice>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          {shown.map((idea, i) => (
            <IdeaCard key={`${idea.grade}-${idea.title}`} idea={idea} index={i} />
          ))}
        </div>
      )}

      {result.materials.length > 0 && <Checklist materials={result.materials} />}
    </div>
  )
}
