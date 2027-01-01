import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Notice, Working } from '../../components/ui/Feedback'
import { Field, Input, Select, TextArea } from '../../components/ui/Field'
import LanguageSelect from '../../components/ui/LanguageSelect'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import Sheet from '../../components/ui/Sheet'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { useClassProgress } from '../../hooks/useClassProgress'
import { GRADES } from '../../lib/constants'
import { startRecording } from '../../lib/wavRecorder'
import ReadingResult, { LEVELS } from './ReadingResult'

const MAX_SECONDS = 180

function History({ studentId }) {
  const { api } = useAuth()
  const [checks, setChecks] = useState(null)
  useEffect(() => {
    let cancelled = false
    setChecks(null)
    api.get(`/students/${studentId}/reading-checks`).then(
      (list) => !cancelled && setChecks(list),
      () => !cancelled && setChecks([])
    )
    return () => {
      cancelled = true
    }
  }, [api, studentId])
  if (checks === null) return <p className="text-sm text-ink-2">Loading…</p>
  if (!checks.length) return <p className="text-sm text-ink-2">No reading checks yet.</p>
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-line text-xs font-medium text-ink-2">
          <th className="py-1.5 pr-3">Date</th>
          <th className="py-1.5 pr-3">Passage</th>
          <th className="py-1.5 pr-3 text-right">Accuracy</th>
          <th className="py-1.5 pr-3 text-right">Words/min</th>
          <th className="py-1.5">Level</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((c) => (
          <tr key={c.id} className="border-b border-rule last:border-b-0">
            <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(c.created_at).toLocaleDateString('en-IN')}</td>
            <td className="py-1.5 pr-3">{c.passage_title}</td>
            <td className="py-1.5 pr-3 text-right tabular-nums">{Math.round(c.accuracy)}%</td>
            <td className="py-1.5 pr-3 text-right tabular-nums">{Math.round(c.words_correct_per_minute)}</td>
            <td className={`py-1.5 ${LEVELS[c.level].tone}`}>{LEVELS[c.level].label}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function ReadingCheckPage() {
  const { api } = useAuth()
  const { preferences } = useTeacher()
  const { current, addContent } = useContent()
  const location = useLocation()
  const progress = useClassProgress()
  const students = progress.data?.students ?? []

  const savedPassage = location.state?.openSaved && current?.kind === 'reading_passage' ? current.result : null
  const [studentId, setStudentId] = useState('')
  const [grade, setGrade] = useState(savedPassage?.grade ?? preferences.grades?.[0] ?? 3)
  const [language, setLanguage] = useState(savedPassage?.language ?? preferences.language)
  const [topic, setTopic] = useState('')
  const [passage, setPassage] = useState(savedPassage ? { title: savedPassage.title, text: savedPassage.text } : { title: '', text: '' })
  const [making, setMaking] = useState(false)
  const [recorder, setRecorder] = useState(null)
  const [seconds, setSeconds] = useState(0)
  const [recording, setRecording] = useState(null) // { blob, seconds, url }
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [historyKey, setHistoryKey] = useState(0)
  const timer = useRef(null)

  useEffect(() => {
    if (!location.state?.openSaved || current?.kind !== 'reading_passage' || current.pending) return
    setPassage({ title: current.result.title, text: current.result.text })
    setGrade(current.result.grade)
    setLanguage(current.result.language)
  }, [current, location.state])

  const pickStudent = (id) => {
    setStudentId(id)
    const s = students.find((x) => x.id === id)
    if (s) setGrade(s.grade)
    setResult(null)
  }

  const makePassage = async (level = grade) => {
    setMaking(true)
    setError('')
    try {
      const res = await api.post('/reading/passage', { grade: level, language, topic: topic.trim() })
      setPassage({ title: res.title, text: res.text })
      setResult(null)
      addContent('reading_passage', { grade: level, language, topic: topic.trim() }, res)
    } catch (err) {
      setError(err.message)
    } finally {
      setMaking(false)
    }
  }

  const discardRecording = useCallback(() => {
    setRecording((r) => {
      if (r?.url) URL.revokeObjectURL(r.url)
      return null
    })
  }, [])

  const stop = useCallback(async () => {
    clearInterval(timer.current)
    if (!recorder) return
    const { blob, seconds: length } = await recorder.stop()
    setRecorder(null)
    setRecording({ blob, seconds: length, url: URL.createObjectURL(blob) })
  }, [recorder])

  useEffect(() => {
    if (recorder && seconds >= MAX_SECONDS) stop()
  }, [seconds, recorder, stop])

  useEffect(() => () => clearInterval(timer.current), [])

  const start = async () => {
    setError('')
    setResult(null)
    discardRecording()
    try {
      const rec = await startRecording()
      setRecorder(rec)
      setSeconds(0)
      const began = Date.now()
      timer.current = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 250)
    } catch (err) {
      setError(err.message)
    }
  }

  const check = async () => {
    if (recording.seconds < 1) {
      setError('That recording is too short. Record the child reading the whole passage.')
      return
    }
    setChecking(true)
    setError('')
    try {
      const data = new FormData()
      data.append('audio', recording.blob, 'reading.wav')
      data.append('passage', passage.text)
      data.append('passage_title', passage.title || 'Reading passage')
      data.append('language', language)
      data.append('duration_seconds', String(Math.round(recording.seconds * 10) / 10))
      if (studentId) data.append('student_id', studentId)
      setResult(await api.upload('/reading/check', data))
      setHistoryKey((k) => k + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setChecking(false)
    }
  }

  const student = students.find((s) => s.id === studentId)
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <>
      <PageHeader
        title="Reading check"
        icon="record_voice_over"
        description="A child reads a passage aloud while Sahayak listens. You get their accuracy, correct words per minute, the words to practise, and whether the level is right for them."
      />
      <Reveal>
        <div className="flex max-w-4xl flex-col gap-6">
          <Sheet title="1. Who is reading?">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Student (optional)" hint="Choose one to keep the result in their record.">
                {({ id, describedBy }) => (
                  <Select id={id} aria-describedby={describedBy} value={studentId} onChange={(e) => pickStudent(e.target.value)}>
                    <option value="">Just practice, don't save</option>
                    {[...students].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name)).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (Grade {s.grade})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Passage level">
                {({ id }) => (
                  <Select id={id} value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>
                        Grade {g}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <LanguageSelect label="Language" value={language} onChange={setLanguage} />
            </div>
          </Sheet>

          <Sheet title="2. The passage" description="Let Sahayak write one at the right level, or type one from the textbook.">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Topic (optional)" className="min-w-[220px] flex-1">
                  {({ id }) => <Input id={id} value={topic} placeholder="For example: the village market" onChange={(e) => setTopic(e.target.value)} />}
                </Field>
                <Button variant="secondary" icon="auto_awesome" onClick={() => makePassage()} loading={making} loadingLabel="Writing">
                  Write a passage
                </Button>
              </div>
              <Field label="Passage to read">
                {({ id }) => (
                  <TextArea
                    id={id}
                    rows={5}
                    lang={{ Hindi: 'hi', Marathi: 'mr', Tamil: 'ta', English: 'en' }[language]}
                    className="text-xl leading-[1.9]"
                    value={passage.text}
                    onChange={(e) => {
                      setPassage({ title: passage.title || 'Own passage', text: e.target.value })
                      setResult(null)
                    }}
                    placeholder="Type or paste the passage the child will read."
                  />
                )}
              </Field>
            </div>
          </Sheet>

          {passage.text.trim() && (
            <Sheet
              title={`3. Listen${student ? `: ${student.name}` : ''}`}
              description="Show the child the passage, press Start, and press Stop as soon as they finish. Keep the device close and the room quiet."
            >
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  {recorder ? (
                    <Button variant="danger" size="lg" icon="stop_circle" onClick={stop}>
                      Stop · {mmss(seconds)}
                    </Button>
                  ) : (
                    <Button size="lg" icon="mic" onClick={start} disabled={checking}>
                      {recording ? 'Record again' : 'Start'}
                    </Button>
                  )}
                  {recorder && (
                    <span className="flex items-center gap-2 text-sm font-medium text-attention" role="status">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-attention" /> Listening. It stops by itself after {MAX_SECONDS / 60} minutes.
                    </span>
                  )}
                </div>
                {recording && !recorder && (
                  <div className="flex flex-wrap items-center gap-3">
                    <audio controls src={recording.url} className="h-10" />
                    <Button icon="grading" onClick={check} loading={checking} loadingLabel="Checking">
                      Check reading
                    </Button>
                  </div>
                )}
                {checking && <Working>Listening to the recording and comparing it with the passage.</Working>}
              </div>
            </Sheet>
          )}

          {error && <Notice tone="error">{error}</Notice>}

          {result && (
            <Sheet title="Result" description={studentId ? `Saved to ${student?.name}'s record.` : 'Not saved: no student was chosen.'}>
              <ReadingResult
                result={result}
                language={language}
                grade={grade}
                busy={making}
                onPractiseAgain={() => {
                  setResult(null)
                  discardRecording()
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                onChangeLevel={(next) => {
                  setGrade(next)
                  discardRecording()
                  makePassage(next)
                }}
              />
            </Sheet>
          )}

          {studentId && (
            <Sheet title={`${student?.name ?? 'Student'}'s reading checks`} description="Earlier checks, newest first.">
              <History key={`${studentId}-${historyKey}`} studentId={studentId} />
            </Sheet>
          )}
        </div>
      </Reveal>
    </>
  )
}
