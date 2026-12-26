import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button, { ButtonLink } from '../../components/ui/Button'
import ConfirmButton from '../../components/ui/ConfirmButton'
import { EmptyState, Notice, SkeletonRows } from '../../components/ui/Feedback'
import Sheet from '../../components/ui/Sheet'
import { useContent } from '../../contexts/ContentContext'
import { cx } from '../../lib/cx'

const KINDS = {
  hyperlocal: { label: 'Story', route: '/content' },
  knowledge_base: { label: 'Explanation', route: '/content' },
  visual_aid: { label: 'Visual aid', route: '/visual-aid' },
  worksheet: { label: 'Worksheet', route: '/worksheets' },
  project: { label: 'Project ideas', route: '/projects' },
  term_plan: { label: 'Term plan', route: '/term-planner' },
  reading_passage: { label: 'Reading passage', route: '/reading' },
}

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'hyperlocal', label: 'Stories' },
  { value: 'knowledge_base', label: 'Explanations' },
  { value: 'visual_aid', label: 'Visual aids' },
  { value: 'worksheet', label: 'Worksheets' },
  { value: 'project', label: 'Projects' },
  { value: 'term_plan', label: 'Term plans' },
  { value: 'reading_passage', label: 'Reading passages' },
]

export default function RecentList() {
  const { history, status, loadError, refreshHistory, openEntry, removeEntry } = useContent()
  const navigate = useNavigate()
  const [filter, setFilter] = useState('all')
  const [opening, setOpening] = useState(null)
  const [error, setError] = useState('')
  const rows = filter === 'all' ? history : history.filter((e) => e.kind === filter)

  const open = async (entry) => {
    setOpening(entry.id)
    setError('')
    try {
      await openEntry(entry)
      // Worksheets and project ideas show the saved item instead of starting a new one.
      navigate(KINDS[entry.kind].route, { state: ['worksheet', 'project', 'term_plan', 'reading_passage'].includes(entry.kind) ? { openSaved: true } : undefined })
    } catch (err) {
      setError(err.message)
      setOpening(null)
    }
  }

  const remove = async (entry) => {
    setError('')
    try {
      await removeEntry(entry.id)
    } catch (err) {
      setError(err.message)
    }
  }

  const body = () => {
    if (status === 'error') {
      return (
        <div className="px-5 py-4">
          <Notice tone="error" action={<Button size="sm" variant="secondary" onClick={refreshHistory}>Try again</Button>}>
            {loadError}
          </Notice>
        </div>
      )
    }
    if (status !== 'ready' && history.length === 0) {
      return (
        <div className="px-5 py-4">
          <SkeletonRows rows={4} />
        </div>
      )
    }
    if (history.length === 0) {
      return (
        <div className="px-5 py-2">
          <EmptyState title="Nothing made yet" action={<ButtonLink to="/home" size="sm">Go to Ask Sahayak</ButtonLink>}>
            Stories, explanations, diagrams and worksheets you make are saved here so you can reopen, revise or print them later.
          </EmptyState>
        </div>
      )
    }
    return (
      <>
        <div className="flex flex-wrap gap-2 border-b border-rule px-5 py-3" role="group" aria-label="Filter by type">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cx(
                'press h-8 rounded-full border px-3 text-sm font-medium transition-colors',
                filter === f.value ? 'border-brand bg-brand text-white' : 'border-field bg-sheet text-ink hover:border-[#a9aea6]'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {error && (
          <div className="border-b border-rule px-5 py-3">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full sm:min-w-[620px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-2">
                <th className="px-5 py-2">Type</th>
                <th className="py-2 pr-3">Title</th>
                <th className="py-2 pr-3 max-sm:hidden">Language</th>
                <th className="py-2 pr-3 max-sm:hidden">Made</th>
                <th className="py-2 pr-5" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="rows-hover">
              {rows.map((entry) => (
                <tr key={entry.id} className="border-b border-rule last:border-b-0">
                  <td className="px-5 py-3 text-sm font-semibold text-ink">{KINDS[entry.kind]?.label ?? entry.kind}</td>
                  <td className="max-w-[420px] py-3 pr-3">
                    <span className="line-clamp-2 text-base">{entry.title}</span>
                  </td>
                  <td className="py-3 pr-3 text-sm max-sm:hidden">{entry.language}</td>
                  <td className="py-3 pr-3 text-sm tabular-nums text-ink-2 max-sm:hidden">
                    {new Date(entry.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </td>
                  <td className="py-3 pr-5 text-right">
                    <span className="inline-flex flex-wrap items-center justify-end gap-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => open(entry)}
                        loading={opening === entry.id}
                        loadingLabel="Opening"
                        disabled={opening != null && opening !== entry.id}
                      >
                        Open
                      </Button>
                      <ConfirmButton
                        label="Remove"
                        aria-label={`Remove ${entry.title}`}
                        confirmLabel="Yes, remove"
                        onConfirm={() => remove(entry)}
                      />
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-4 text-sm text-ink-2">
                    Nothing of this type yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  return (
    <Sheet title="Made recently" description="Saved to your account, newest first." bodyClassName="py-2">
      {body()}
    </Sheet>
  )
}
