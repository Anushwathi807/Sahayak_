import { useRef, useState } from 'react'
import Button, { ButtonLink } from '../../components/ui/Button'
import { EmptyState, Notice, SkeletonRows, Working } from '../../components/ui/Feedback'
import { Field, Input, Select } from '../../components/ui/Field'
import Icon from '../../components/ui/Icon'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import Sheet from '../../components/ui/Sheet'
import { shrinkImage } from '../../lib/shrinkImage'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { invalidateClassProgress, useClassProgress } from '../../hooks/useClassProgress'
import { QUESTION_TYPE_LABELS } from '../../lib/constants'

const MAX_PAGES = 12
const MAX_BYTES = 40 * 1024 * 1024
const NEW_QUIZ = '__new__'

function ReviewTable({ result, marks, setMarks }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs font-medium text-ink-2">
            <th className="py-2 pr-3">Q</th>
            <th className="py-2 pr-3">Student wrote</th>
            <th className="py-2 pr-3">Correct answer</th>
            <th className="py-2 pr-3 text-right">Marks</th>
          </tr>
        </thead>
        <tbody>
          {result.questions.map((q, i) => (
            <tr key={q.number} className={`border-b border-rule align-top last:border-b-0 ${q.needs_review ? 'bg-caution-tint' : ''}`}>
              <td className="py-2.5 pr-3">
                <span className="font-semibold">{q.number}</span>
                <span className="block text-xs text-ink-2">{QUESTION_TYPE_LABELS[q.type]}</span>
              </td>
              <td className="py-2.5 pr-3">
                <span className="block">{q.student_answer || <span className="text-ink-3">Blank</span>}</span>
                <span className="mt-0.5 block text-xs text-ink-2">
                  {q.needs_review && <Icon name="visibility" size={14} className="mr-1 align-[-2px]" />}
                  {q.feedback}
                </span>
              </td>
              <td className="py-2.5 pr-3 text-ink-2">{q.correct_answer}</td>
              <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                <span className="inline-block w-20 align-middle">
                <Input
                  aria-label={`Marks for question ${q.number}, out of ${q.max_marks}`}
                  type="number"
                  min={0}
                  max={q.max_marks}
                  step={0.5}
                  className="h-9 text-right"
                  value={marks[i]}
                  onChange={(e) => setMarks(marks.map((m, j) => (j === i ? e.target.value : m)))}
                />
                </span>
                <span className="ml-1.5 text-ink-2">/ {q.max_marks}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function AnswerSheetPage() {
  const { api } = useAuth()
  const { history, status: historyStatus } = useContent()
  const progress = useClassProgress()
  const inputRef = useRef(null)

  const [entryId, setEntryId] = useState('')
  const [entry, setEntry] = useState(null) // the full saved worksheet set
  const [gradeIndex, setGradeIndex] = useState(0)
  const [studentId, setStudentId] = useState('')
  const [quizId, setQuizId] = useState(NEW_QUIZ)
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [marks, setMarks] = useState([])
  const [saving, setSaving] = useState(false)
  const [savedNote, setSavedNote] = useState('')

  const worksheetItems = history.filter((h) => h.kind === 'worksheet')
  const worksheet = entry?.result?.worksheets?.[gradeIndex] ?? null
  const rows = progress.data?.rows ?? []
  const students = rows.filter((r) => worksheet && r.student.grade === worksheet.grade)
  const quizzes = (progress.data?.quizzes ?? []).filter((q) => worksheet && q.grade === worksheet.grade)
  const studentRow = students.find((r) => r.student.id === studentId)
  const existing = quizId !== NEW_QUIZ ? studentRow?.attempts.find((a) => a.quiz_id === quizId) : null

  const chooseWorksheet = async (id) => {
    setEntryId(id)
    setEntry(null)
    setResult(null)
    setError('')
    setGradeIndex(0)
    setStudentId('')
    setQuizId(NEW_QUIZ)
    if (!id) return
    try {
      setEntry(await api.get(`/content/${id}`))
    } catch (err) {
      setError(err.message)
    }
  }

  const addFiles = async (list) => {
    const incoming = Array.from(list || [])
    if (inputRef.current) inputRef.current.value = ''
    if (files.length + incoming.length > MAX_PAGES) setError(`Up to ${MAX_PAGES} pages per answer sheet. The extra photos were left out.`)
    else setError('')
    const shrunk = await Promise.all(incoming.slice(0, MAX_PAGES - files.length).map((f) => shrinkImage(f)))
    const picked = [...files, ...shrunk]
    if (picked.reduce((n, f) => n + f.size, 0) > MAX_BYTES) {
      setError('The photos are too large together. Remove a page or use smaller photos.')
      return
    }
    setFiles(picked)
  }

  const mark = async () => {
    if (!files.length) {
      setError('Add a photo of the answer sheet.')
      return
    }
    setBusy(true)
    setError('')
    setSavedNote('')
    try {
      const data = new FormData()
      data.append('worksheet', JSON.stringify(worksheet))
      files.forEach((f) => data.append('files', f))
      const res = await api.upload('/answer-sheet/mark', data)
      setResult(res)
      setMarks(res.questions.map((q) => String(q.marks_awarded)))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const total = marks.reduce((n, m) => n + (Number(m) || 0), 0)
  const invalid = result?.questions.some((q, i) => {
    const n = Number(marks[i])
    return marks[i] === '' || Number.isNaN(n) || n < 0 || n > q.max_marks
  })

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      let targetQuiz = quizId
      if (quizId === NEW_QUIZ) {
        const quiz = await api.post('/quizzes', {
          title: worksheet.title.slice(0, 120),
          subject: (entry.request?.subject || 'General').slice(0, 60),
          grade: worksheet.grade,
        })
        targetQuiz = quiz.id
        setQuizId(quiz.id)
      }
      const body = { score: total, max_score: result.max_total }
      if (existing) await api.patch(`/attempts/${existing.id}`, body)
      else await api.post('/attempts', { ...body, quiz_id: targetQuiz, student_id: studentId })
      invalidateClassProgress()
      setSavedNote(`Saved ${total} / ${result.max_total} for ${studentRow.student.name}.`)
      setResult(null)
      setFiles([])
      setStudentId('')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Check answer sheets"
        icon="fact_check"
        description="Photograph a student's completed worksheet. Sahayak reads the answers and suggests marks against the answer key; you check them and save the mark to the student."
      />
      <Reveal>
        <div className="flex max-w-4xl flex-col gap-6">
          <Sheet title="1. Which worksheet?" description="Worksheets you made in Sahayak, with their answer keys.">
            {historyStatus === 'loading' ? (
              <SkeletonRows rows={2} />
            ) : worksheetItems.length === 0 ? (
              <EmptyState icon="assignment" title="No worksheets yet" action={<ButtonLink to="/worksheets" size="sm" variant="secondary">Make a worksheet</ButtonLink>}>
                Make a worksheet first; its answer key is used to check the sheets.
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Field label="Worksheet">
                  {({ id }) => (
                    <Select id={id} value={entryId} onChange={(e) => chooseWorksheet(e.target.value)}>
                      <option value="">Choose a worksheet</option>
                      {worksheetItems.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.title} · {new Date(w.created_at).toLocaleDateString('en-IN')}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {entry && (
                  <Field label="Grade">
                    {({ id }) => (
                      <Select
                        id={id}
                        value={gradeIndex}
                        onChange={(e) => {
                          setGradeIndex(Number(e.target.value))
                          setStudentId('')
                          setQuizId(NEW_QUIZ)
                          setResult(null)
                        }}
                      >
                        {entry.result.worksheets.map((w, i) => (
                          <option key={w.grade} value={i}>
                            Grade {w.grade} · {w.questions.length} questions
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                )}
              </div>
            )}
          </Sheet>

          {worksheet && (
            <Sheet title="2. Whose sheet?" description={`Students in Grade ${worksheet.grade}, and the quiz the mark is saved under.`}>
              {students.length === 0 ? (
                <EmptyState icon="groups" title={`No Grade ${worksheet.grade} students yet`} action={<ButtonLink to="/students" size="sm" variant="secondary">Add students</ButtonLink>} />
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Student">
                    {({ id }) => (
                      <Select id={id} value={studentId} onChange={(e) => { setStudentId(e.target.value); setResult(null); setSavedNote('') }}>
                        <option value="">Choose a student</option>
                        {students.map((r) => (
                          <option key={r.student.id} value={r.student.id}>
                            {r.student.name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Save the mark under">
                    {({ id }) => (
                      <Select id={id} value={quizId} onChange={(e) => setQuizId(e.target.value)}>
                        <option value={NEW_QUIZ}>New quiz: {worksheet.title}</option>
                        {quizzes.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.title} ({q.subject})
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </div>
              )}
              {savedNote && <Notice tone="success" className="mt-4">{savedNote} Choose the next student to continue.</Notice>}
            </Sheet>
          )}

          {worksheet && studentId && !result && (
            <Sheet title="3. Photos of the answer sheet" description={`Up to ${MAX_PAGES} pages. Lay the sheet flat in good light, and keep the whole page in the photo.`}>
              <div className="flex flex-col gap-3">
                {files.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-[14px] border border-line bg-sheet px-4 py-2.5">
                    <Icon name="image" size={20} className="text-accent" />
                    <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                    <Button variant="quiet" size="sm" onClick={() => setFiles(files.filter((_, j) => j !== i))} disabled={busy}>
                      Remove
                    </Button>
                  </div>
                ))}
                {files.length < MAX_PAGES && (
                  <label className="lift flex cursor-pointer items-center gap-2 rounded-2xl border border-dashed border-field px-5 py-4 text-base font-semibold hover:border-ink">
                    <Icon name="photo_camera" size={22} className="text-accent" />
                    {files.length ? 'Add another page' : 'Take or choose a photo'}
                    <input
                      ref={inputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      capture="environment"
                      multiple
                      className="sr-only"
                      disabled={busy}
                      onChange={(e) => addFiles(e.target.files)}
                    />
                  </label>
                )}
                <div>
                  <Button size="lg" icon="fact_check" onClick={mark} loading={busy} loadingLabel="Checking" disabled={!files.length}>
                    Check the answers
                  </Button>
                </div>
                {busy && <Working>Reading the handwriting and comparing with the answer key. Short sheets take about 20 seconds; long papers are checked in parts and can take a minute or two.</Working>}
              </div>
            </Sheet>
          )}

          {result && (
            <Sheet
              title={`4. Check and save: ${studentRow?.student.name ?? ''}`}
              description="Change any mark you disagree with. Highlighted rows need your eye: hard-to-read writing, or written answers."
              action={<span className="text-lg font-semibold tabular-nums">{total} / {result.max_total}</span>}
            >
              <ReviewTable result={result} marks={marks} setMarks={setMarks} />
              {existing && (
                <Notice tone="caution" className="mt-4">
                  {studentRow.student.name} already has {existing.score} / {existing.max_score} for this quiz. Saving replaces it.
                </Notice>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <Button icon="save" onClick={save} loading={saving} loadingLabel="Saving" disabled={invalid}>
                  Save mark
                </Button>
                <Button variant="secondary" onClick={() => setResult(null)} disabled={saving}>
                  Back to photos
                </Button>
              </div>
              {invalid && <p className="mt-2 text-xs font-medium text-attention">Each mark must be between 0 and the question's marks.</p>}
            </Sheet>
          )}

          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </Reveal>
    </>
  )
}
