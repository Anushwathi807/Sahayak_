import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { Field, Input, TextArea } from '../../components/ui/Field'
import LanguageSelect from '../../components/ui/LanguageSelect'
import { useAuth } from '../../contexts/AuthContext'
import { useTeacher } from '../../contexts/TeacherContext'

// A short progress note for the student's parents, written from their recorded marks. The teacher
// can edit it, then copy it, open it in WhatsApp to pick the parent, or print it as a slip.
export default function ParentMessage({ student }) {
  const { api, user } = useAuth()
  const { preferences } = useTeacher()
  const [language, setLanguage] = useState(preferences.language)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const write = async () => {
    setBusy(true)
    setError('')
    setCopied(false)
    try {
      const res = await api.post('/parent-message', {
        student_id: student.id,
        language,
        teacher_note: note.trim(),
        teacher_name: user?.displayName || '',
      })
      setMessage(res.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
    } catch {
      setError('Copying is blocked in this browser. Select the text and copy it yourself.')
    }
  }

  const print = () => {
    const slip = window.open('', '_blank', 'width=600,height=700')
    if (!slip) return
    const doc = slip.document
    doc.title = `Message for ${student.name}'s parents`
    const heading = doc.createElement('h2')
    heading.textContent = `${student.name} · Grade ${student.grade}`
    const body = doc.createElement('p')
    body.textContent = message
    body.style.cssText = 'white-space:pre-wrap;font-size:18px;line-height:1.7'
    doc.body.style.cssText = 'font-family:system-ui,sans-serif;padding:32px'
    doc.body.append(heading, body)
    slip.focus()
    slip.print()
  }

  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
      <p className="text-sm font-semibold">Message to {student.name}&apos;s parents</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <LanguageSelect label="Parents read" value={language} onChange={setLanguage} />
        <Field label="Anything to add (optional)">
          {({ id }) => <Input id={id} value={note} maxLength={500} placeholder="For example: absent often this month" onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
      <div>
        <Button size="sm" variant="secondary" icon="edit_note" onClick={write} loading={busy} loadingLabel="Writing">
          {message ? 'Write again' : 'Write message'}
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {message && (
        <>
          <Field label="Message (you can edit it)">
            {({ id }) => <TextArea id={id} rows={6} value={message} onChange={(e) => { setMessage(e.target.value); setCopied(false) }} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={copied ? 'check' : 'content_copy'} onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noreferrer"
              className="press inline-flex h-[34px] items-center gap-1.5 rounded-full border border-field bg-sheet px-3.5 text-sm font-medium text-ink hover:bg-surface-2"
            >
              Open in WhatsApp
            </a>
            <Button size="sm" variant="secondary" icon="print" onClick={print}>
              Print slip
            </Button>
          </div>
          <p className="text-xs text-ink-2">WhatsApp opens with the message filled in; you choose the parent and press send yourself.</p>
        </>
      )}
    </div>
  )
}
