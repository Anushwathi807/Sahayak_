import { useRef, useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice, Working } from '../../components/ui/Feedback'
import { Field, Input, TextArea } from '../../components/ui/Field'
import Icon from '../../components/ui/Icon'
import LanguageSelect from '../../components/ui/LanguageSelect'
import { useAuth } from '../../contexts/AuthContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { cx } from '../../lib/cx'
import { shrinkImage } from '../../lib/shrinkImage'

const ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,.docx,.xlsx,.txt'
const MAX_BYTES = 50 * 1024 * 1024

// Add a material to a folder: upload a photo or file (read into text), or type / paste text.
export default function AddMaterial({ folder, onAdded, onCancel }) {
  const { api } = useAuth()
  const { preferences } = useTeacher()
  const inputRef = useRef(null)
  const [mode, setMode] = useState('file') // file | text
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [language, setLanguage] = useState(preferences.language)
  const [useInAnswers, setUseInAnswers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const upload = async (file) => {
    if (!file) return
    setError('')
    const ready = await shrinkImage(file)
    if (ready.size > MAX_BYTES) {
      setError('That file is larger than 50 MB. Split the PDF into parts, or use a smaller file.')
      return
    }
    setBusy(true)
    try {
      const form = new FormData()
      form.append('file', ready)
      form.append('title', title.trim())
      form.append('folder_id', folder?.id ?? '')
      form.append('language', language)
      form.append('use_in_answers', String(useInAnswers))
      onAdded(await api.upload('/library/materials/upload', form))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const saveText = async (e) => {
    e.preventDefault()
    if (!title.trim() || !text.trim()) {
      setError('Give the material a name and some text.')
      return
    }
    setBusy(true)
    setError('')
    try {
      onAdded(
        await api.post('/library/materials', {
          title: title.trim(),
          text: text.trim(),
          folder_id: folder?.id ?? null,
          language,
          use_in_answers: useInAnswers,
        })
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-rise rounded-md border border-line bg-sheet p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-[-0.015em]">Add material{folder ? ` to ${folder.name}` : ''}</h3>
          <p className="text-sm text-ink-2">A textbook page, your notes, or a question bank. Sahayak keeps its text so you can reuse it.</p>
        </div>
        <button type="button" aria-label="Close" onClick={onCancel} className="press rounded-full p-1 text-ink-2 hover:bg-surface-2">
          <Icon name="close" size={22} />
        </button>
      </div>

      <div role="tablist" aria-label="How to add" className="mb-4 inline-flex rounded-full bg-surface p-1">
        {[
          ['file', 'upload_file', 'Photo or file'],
          ['text', 'edit_note', 'Type or paste'],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={cx('press flex h-9 items-center gap-1.5 rounded-full px-4 text-sm', mode === id ? 'bg-sheet font-semibold text-ink shadow-sm' : 'text-ink-2')}
          >
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={saveText} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={mode === 'file' ? 'Name (optional)' : 'Name'}>
            {({ id }) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Chapter 3, Food of plants" />}
          </Field>
          <LanguageSelect label="Language of the material" value={language} onChange={setLanguage} />
        </div>

        {mode === 'file' ? (
          <label
            className={cx(
              'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-field px-6 py-8 text-center hover:border-brand',
              busy && 'pointer-events-none opacity-60'
            )}
          >
            <Icon name="add_photo_alternate" size={32} className="text-brand" />
            <span className="text-base font-semibold text-brand">Choose a photo or file</span>
            <span className="text-xs text-ink-2">Photo of a page (JPG, PNG, WEBP), PDF, Word, Excel or text file, up to 50 MB</span>
            <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        ) : (
          <Field label="Text">
            {({ id }) => <TextArea id={id} rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the chapter text, your notes or a list of questions." />}
          </Field>
        )}

        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]" checked={useInAnswers} onChange={(e) => setUseInAnswers(e.target.checked)} />
          <span>
            Use it in Ask Sahayak answers
            <span className="block text-xs text-ink-2">Answers about this topic will follow your material.</span>
          </span>
        </label>

        {busy && <Working>{mode === 'file' ? 'Reading it and writing a short description. Photos take about 10 seconds; big PDFs can take up to a minute.' : 'Saving'}</Working>}
        {error && <Notice tone="error">{error}</Notice>}

        {mode === 'text' && (
          <div className="flex gap-2">
            <Button type="submit" icon="save" loading={busy} loadingLabel="Saving">
              Save material
            </Button>
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          </div>
        )}
      </form>
    </div>
  )
}
