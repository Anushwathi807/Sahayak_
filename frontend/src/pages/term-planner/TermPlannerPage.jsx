import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Notice } from '../../components/ui/Feedback'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import TermPlannerForm, { emptySubject, parseChapters } from './TermPlannerForm'
import TermPlanView from './TermPlanView'

function initialForm(preferences) {
  return {
    title: '',
    start: '',
    end: '',
    schoolDays: [0, 1, 2, 3, 4, 5],
    saturdayRule: 'second',
    holidays: [],
    events: [],
    exams: [],
    revisionDays: 3,
    subjects: [{ ...emptySubject(), grades: preferences.grades || [] }],
  }
}

const toEvents = (rows) =>
  rows.filter((r) => r.name.trim() && r.start).map((r) => ({ name: r.name.trim(), start: r.start, end: r.end || null }))

export default function TermPlannerPage() {
  const { api } = useAuth()
  const { preferences } = useTeacher()
  const { current, addContent, saveError } = useContent()
  const location = useLocation()
  const navigate = useNavigate()

  const saved = location.state?.openSaved && current?.kind === 'term_plan' ? current : null
  const [form, setForm] = useState(() => initialForm(preferences))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shown, setShown] = useState(saved ? saved.result : null)
  const shownId = useRef(saved?.id ?? null)

  useEffect(() => {
    if (!location.state?.openSaved || current?.kind !== 'term_plan' || current.pending || shownId.current === current.id) return
    shownId.current = current.id
    setShown(current.result)
  }, [current, location.state])

  const update = (patch) => setForm((f) => ({ ...f, ...patch }))

  const submit = async () => {
    setBusy(true)
    setError('')
    const request = {
      title: form.title.trim(),
      start_date: form.start,
      end_date: form.end,
      school_days: form.schoolDays,
      saturday_rule: form.schoolDays.includes(5) ? form.saturdayRule : 'none',
      holidays: toEvents(form.holidays),
      events: form.events
        .filter((r) => r.name.trim() && r.start)
        .map((r) => ({ name: r.name.trim(), start: r.start, end: r.end || null, no_teaching: r.noTeaching !== false })),
      exams: toEvents(form.exams),
      revision_days: form.revisionDays,
      subjects: form.subjects.map((s) => ({
        name: s.name.trim(),
        grades: s.grades,
        periods_per_week: s.periodsPerWeek,
        chapters: parseChapters(s.chapters),
      })),
    }
    try {
      const result = await api.post('/term-plan', request)
      setShown(result)
      shownId.current = addContent('term_plan', request, result).id
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const startOver = () => {
    setShown(null)
    navigate('/term-planner', { replace: true, state: null })
  }

  return (
    <>
      <PageHeader
        title="Term and exam planner"
        icon="event_note"
        description="Spread each subject's chapters over the term, around holidays and exams, with revision days kept before every exam."
      />
      {saveError && shown && <Notice tone="error" className="mb-4">{saveError}</Notice>}
      <Reveal>
        {shown ? (
          <TermPlanView result={shown} onStartOver={startOver} />
        ) : (
          <div className="max-w-3xl">
            <TermPlannerForm form={form} update={update} onSubmit={submit} busy={busy} error={error} />
          </div>
        )}
      </Reveal>
    </>
  )
}
