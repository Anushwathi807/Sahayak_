import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Notice } from '../../components/ui/Feedback'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import ProjectForm from './ProjectForm'
import ProjectResults from './ProjectResults'

function initialForm(preferences) {
  return { topic: '', subject: '', grades: preferences.grades?.length ? preferences.grades : [], language: preferences.language, ideasPerGrade: 3, notes: '' }
}

export default function ProjectsPage() {
  const { api } = useAuth()
  const { preferences, loaded } = useTeacher()
  const { current, addContent, saveError } = useContent()
  const location = useLocation()
  const navigate = useNavigate()

  const saved = location.state?.openSaved && current?.kind === 'project' ? current : null
  const [form, setForm] = useState(() => initialForm(preferences))
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shown, setShown] = useState(saved ? { request: saved.request, result: saved.result } : null)
  const shownId = useRef(saved?.id ?? null)
  const touched = useRef(false)

  // Preferences arrive from the account after first render; fill grades and language if untouched.
  useEffect(() => {
    if (!loaded || touched.current) return
    setForm((f) => ({ ...f, grades: f.grades.length ? f.grades : preferences.grades || [], language: preferences.language }))
  }, [loaded, preferences.grades, preferences.language])

  // Reopened from the Library (or restored after a reload): show the saved ideas.
  useEffect(() => {
    if (!location.state?.openSaved || current?.kind !== 'project' || current.pending || shownId.current === current.id) return
    shownId.current = current.id
    setShown({ request: current.request, result: current.result })
  }, [current, location.state])

  const update = (patch) => {
    touched.current = true
    setForm((f) => ({ ...f, ...patch }))
  }

  const submit = async (fresh = false) => {
    setBusy(true)
    setError('')
    try {
      const data = new FormData()
      data.append('topic', form.topic.trim())
      data.append('subject', form.subject.trim())
      data.append('grades', form.grades.join(','))
      data.append('language', form.language)
      data.append('ideas_per_grade', String(form.ideasPerGrade))
      data.append('notes', form.notes.trim())
      if (file) data.append('file', file)
      if (fresh === true) data.append('fresh', 'true')
      const result = await api.upload('/generate/project-ideas', data)
      // The library keeps what was asked, not the uploaded file itself.
      const request = {
        topic: form.topic.trim(),
        subject: form.subject.trim(),
        grades: form.grades,
        language: form.language,
        ideas_per_grade: form.ideasPerGrade,
        notes: form.notes.trim(),
        fileName: file?.name ?? null,
      }
      setShown({ request, result, fromForm: true })
      shownId.current = addContent('project', request, result).id
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const startOver = () => {
    setShown(null)
    setFile(null)
    setForm(initialForm(preferences))
    navigate('/projects', { replace: true, state: null })
  }

  return (
    <>
      <PageHeader
        title="Project ideas"
        icon="science"
        description="Give Sahayak a topic or a textbook page and it suggests projects for each grade you teach, with steps, grading points and the materials sorted by where they come from."
      />
      {saveError && shown && <Notice tone="error" className="mb-4">{saveError}</Notice>}
      {shown ? (
        <Reveal>
          <ProjectResults
            result={shown.result}
            request={shown.request}
            onStartOver={startOver}
            onRegenerate={shown.fromForm ? () => submit(true) : null}
            regenerating={busy}
          />
        </Reveal>
      ) : (
        <Reveal>
          <div className="max-w-3xl">
            <ProjectForm form={form} update={update} file={file} setFile={setFile} onSubmit={submit} busy={busy} error={error} />
          </div>
        </Reveal>
      )}
    </>
  )
}
