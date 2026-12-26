import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Notice } from '../../components/ui/Feedback'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import StepTracker from '../../components/ui/StepTracker'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import GradesStep from './GradesStep'
import QuestionMixStep from './QuestionMixStep'
import TopicStep from './TopicStep'
import WorksheetPreview from './WorksheetPreview'

const STEPS = [
  { id: 'topic', label: 'Topic' },
  { id: 'grades', label: 'Grades and language' },
  { id: 'mix', label: 'Question mix' },
  { id: 'preview', label: 'Preview and print' },
]

const DEFAULT_SPEC = [
  { type: 'mcq', marks: 1, count: 5 },
  { type: 'short_answer', marks: 2, count: 3 },
]

function initialForm(preferences, prefill) {
  return {
    subject: prefill?.subject ?? '',
    topics: prefill?.topics ?? [],
    summary: prefill?.summary ?? '',
    grades: preferences.grades?.length ? preferences.grades : [],
    language: prefill?.language ?? preferences.language,
    spec: DEFAULT_SPEC,
  }
}

// A worksheet reopened from the Library: its saved request becomes the form again.
function formFromSaved(request, preferences) {
  return {
    subject: request.subject ?? '',
    topics: request.topics ?? [],
    summary: request.summary ?? '',
    grades: request.grades ?? [],
    language: request.language ?? preferences.language,
    spec: request.spec ?? DEFAULT_SPEC,
  }
}

const ALL_BEFORE_PREVIEW = ['topic', 'grades', 'mix']

export default function WorksheetsPage() {
  const { api } = useAuth()
  const { preferences } = useTeacher()
  const { current, addContent, saveError } = useContent()
  const location = useLocation()
  const navigate = useNavigate()
  const prefill = location.state?.prefill
  const [notice] = useState(location.state?.notice ?? '')
  const saved = location.state?.openSaved && current?.kind === 'worksheet' ? current : null

  const [step, setStep] = useState(saved ? 'preview' : 'topic')
  const [completed, setCompleted] = useState(saved ? ALL_BEFORE_PREVIEW : [])
  const [form, setForm] = useState(() => (saved ? formFromSaved(saved.request, preferences) : initialForm(preferences, prefill)))
  const [result, setResult] = useState(saved ? saved.result.worksheets : null)
  const shownId = useRef(saved?.id ?? null)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')

  // Preferences arrive from the account after first render; fill grades if still untouched.
  useEffect(() => {
    setForm((f) => (f.grades.length === 0 && preferences.grades?.length ? { ...f, grades: preferences.grades } : f))
  }, [preferences.grades])

  // After a reload the saved worksheet arrives from the account a moment after the page opens.
  useEffect(() => {
    if (!location.state?.openSaved || current?.kind !== 'worksheet' || current.pending || shownId.current === current.id) return
    shownId.current = current.id
    setForm(formFromSaved(current.request, preferences))
    setResult(current.result.worksheets)
    setCompleted(ALL_BEFORE_PREVIEW)
    setStep('preview')
  }, [current, location.state, preferences])

  const update = (patch) => setForm((f) => ({ ...f, ...patch }))
  const goTo = (id) => setStep(id)
  const advance = (from, to) => {
    setCompleted((c) => (c.includes(from) ? c : [...c, from]))
    setStep(to)
  }

  const generate = async (fresh = false) => {
    setGenerating(true)
    setError('')
    try {
      const request = {
        subject: form.subject.trim(),
        topics: form.topics,
        summary: form.summary.trim(),
        grades: form.grades,
        language: form.language,
        spec: form.spec.map((r) => ({ type: r.type, marks: Number(r.marks), count: Number(r.count) })),
      }
      const res = await api.post(`/generate/worksheets${fresh === true ? '?fresh=true' : ''}`, request)
      setResult(res.worksheets)
      shownId.current = addContent('worksheet', request, { worksheets: res.worksheets }).id
      advance('mix', 'preview')
    } catch (err) {
      setError(err.message)
    } finally {
      setGenerating(false)
    }
  }

  const startOver = () => {
    setForm(initialForm(preferences, null))
    setResult(null)
    setCompleted([])
    setStep('topic')
    // Drop "open the saved worksheet" so a reload starts fresh too.
    navigate('/worksheets', { replace: true, state: null })
  }

  return (
    <>
      <PageHeader
        title="Worksheets"
        icon="assignment"
        description="Differentiated worksheets for each grade in your room, with answer keys, ready for the school printer."
      />
      {notice && step === 'topic' && <Notice className="mb-6">{notice}</Notice>}
      <StepTracker steps={STEPS} current={step} completed={completed} onSelect={goTo} />
      <Reveal>
        {step === 'topic' && <TopicStep form={form} update={update} onNext={() => advance('topic', 'grades')} />}
        {step === 'grades' && (
          <GradesStep form={form} update={update} onBack={() => goTo('topic')} onNext={() => advance('grades', 'mix')} />
        )}
        {step === 'mix' && (
          <QuestionMixStep
            form={form}
            update={update}
            onBack={() => goTo('grades')}
            onGenerate={generate}
            generating={generating}
            error={error}
          />
        )}
        {step === 'preview' && saveError && <Notice tone="error" className="mb-6">{saveError}</Notice>}
        {step === 'preview' && result && (
          <WorksheetPreview worksheets={result} subject={form.subject} onEditMix={() => goTo('mix')} onStartOver={startOver} onRegenerate={() => generate(true)} regenerating={generating} />
        )}
      </Reveal>
    </>
  )
}
