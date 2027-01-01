import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import Icon from '../../components/ui/Icon'
import { useAuth } from '../../contexts/AuthContext'

const fmt = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

// Fills the holiday list from the Central Government (DoPT) calendar for the term's dates.
// Closed (gazetted) holidays start ticked; restricted ones (regional festivals such as Pongal,
// Onam, Ganesh Chaturthi) start unticked so each school picks its own.
export default function HolidayPicker({ start, end, existing, onAdd }) {
  const { api } = useAuth()
  const [state, setState] = useState('idle') // idle | loading | open
  const [data, setData] = useState(null)
  const [picked, setPicked] = useState(new Set())
  const [error, setError] = useState('')
  const [showRestricted, setShowRestricted] = useState(false)

  const key = (h) => `${h.date}|${h.name}`
  const already = new Set(existing.map((r) => `${r.start}|${r.name}`))

  const load = async () => {
    if (!start || !end) {
      setError('Choose when the term starts and ends first.')
      return
    }
    setError('')
    setState('loading')
    try {
      const res = await api.get(`/calendar/holidays?start=${start}&end=${end}`)
      setData(res)
      setPicked(new Set(res.holidays.filter((h) => h.kind === 'gazetted' && !already.has(key(h))).map(key)))
      setState('open')
    } catch (err) {
      setError(err.message)
      setState('idle')
    }
  }

  const toggle = (h) => {
    const next = new Set(picked)
    if (next.has(key(h))) next.delete(key(h))
    else next.add(key(h))
    setPicked(next)
  }

  const add = () => {
    const rows = data.holidays
      .filter((h) => picked.has(key(h)) && !already.has(key(h)))
      .map((h) => ({ name: h.name, start: h.date, end: '' }))
    onAdd(rows)
    setState('idle')
  }

  if (state !== 'open') {
    return (
      <div className="flex flex-col gap-2">
        <div>
          <Button variant="secondary" size="sm" icon="event_available" onClick={load} loading={state === 'loading'} loadingLabel="Finding holidays">
            Fill in government holidays
          </Button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    )
  }

  const gazetted = data.holidays.filter((h) => h.kind === 'gazetted')
  const restricted = data.holidays.filter((h) => h.kind === 'restricted')
  const Row = (h) => {
    const added = already.has(key(h))
    return (
      <li key={key(h)}>
        <label className="flex cursor-pointer items-start gap-3 rounded-[10px] px-2 py-2 hover:bg-surface">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[var(--color-brand)]"
            checked={added || picked.has(key(h))}
            disabled={added}
            onChange={() => toggle(h)}
          />
          <span className="min-w-0">
            <span className="block text-base">{h.name}</span>
            <span className="block text-xs text-ink-2">
              {fmt(h.date)}
              {h.lunar && ' · may shift by a day with the moon sighting'}
              {added && ' · already in your list'}
            </span>
          </span>
        </label>
      </li>
    )
  }

  return (
    <div className="rounded-md border border-line bg-sheet p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Government holidays in this term</h3>
          <p className="text-xs text-ink-2">From the Government of India (DoPT) holiday list. Untick any your school does not observe.</p>
        </div>
        <button type="button" aria-label="Close" onClick={() => setState('idle')} className="press rounded-full p-1 text-ink-2 hover:bg-surface-2">
          <Icon name="close" size={20} />
        </button>
      </div>
      {data.missing_years.length > 0 && (
        <Notice tone="caution" className="mb-2">
          The {data.missing_years.join(' and ')} holiday list is not published yet. Add those holidays yourself when your school announces them.
        </Notice>
      )}
      {gazetted.length === 0 && restricted.length === 0 ? (
        <p className="py-2 text-sm text-ink-2">No government holidays fall on these dates.</p>
      ) : (
        <>
          <p className="mt-2 text-xs font-medium text-ink-2">Closed holidays ({gazetted.length})</p>
          <ul>{gazetted.map(Row)}</ul>
          {restricted.length > 0 && (
            <div className="mt-2">
              <button type="button" onClick={() => setShowRestricted((v) => !v)} className="flex items-center gap-1 text-sm text-brand hover:underline">
                <Icon name={showRestricted ? 'expand_less' : 'expand_more'} size={18} />
                Regional and optional festivals ({restricted.length})
              </button>
              {showRestricted && <ul className="mt-1">{restricted.map(Row)}</ul>}
            </div>
          )}
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-rule pt-3">
        <Button size="sm" icon="add" onClick={add} disabled={![...picked].some((k) => !already.has(k))}>
          Add {[...picked].filter((k) => !already.has(k)).length} holidays
        </Button>
        {data.sources[0] && (
          <a href={data.sources[0]} target="_blank" rel="noreferrer" className="text-xs text-ink-2 underline">
            Source
          </a>
        )}
      </div>
    </div>
  )
}
