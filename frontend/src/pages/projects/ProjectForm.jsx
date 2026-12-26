import { useRef, useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice, Working } from '../../components/ui/Feedback'
import { Field, Input, Select, TextArea } from '../../components/ui/Field'
import GradePicker from '../../components/ui/GradePicker'
import Icon from '../../components/ui/Icon'
import LanguageSelect from '../../components/ui/LanguageSelect'
import Sheet from '../../components/ui/Sheet'

const ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,.docx,.txt'
const MAX_BYTES = 10 * 1024 * 1024

export default function ProjectForm({ form, update, file, setFile, onSubmit, busy, error }) {
  const inputRef = useRef(null)
  const [problems, setProblems] = useState({})

  const pick = (chosen) => {
    if (!chosen) return
    if (chosen.size > MAX_BYTES) {
      setProblems({ ...problems, file: 'That file is larger than 10 MB. Use a smaller photo or a single page.' })
      return
    }
    setProblems({ ...problems, file: '' })
    setFile(chosen)
  }

  const clearFile = () => {
    setFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const submit = (e) => {
    e.preventDefault()
    const found = {}
    if (!form.topic.trim() && !file) found.topic = 'Type a topic, or add a textbook page, PDF, document or photo.'
    if (form.grades.length === 0) found.grades = 'Choose the grades the project is for.'
    setProblems(found)
    if (!found.topic && !found.grades) onSubmit()
  }

  return (
    <Sheet title="What should the project be about?" description="Type the topic, or give Sahayak the textbook page, chapter PDF or a photo.">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Topic" error={problems.topic}>
            {({ id, invalid }) => (
              <Input
                id={id}
                invalid={invalid}
                value={form.topic}
                disabled={busy}
                onChange={(e) => update({ topic: e.target.value })}
                placeholder="For example: How plants make their food"
              />
            )}
          </Field>
          <Field label="Subject (optional)">
            {({ id }) => (
              <Input id={id} value={form.subject} disabled={busy} onChange={(e) => update({ subject: e.target.value })} placeholder="For example: Science" />
            )}
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-ink">Source material (optional)</span>
          {file ? (
            <div className="flex items-center gap-3 rounded-[14px] border border-line bg-sheet px-4 py-3">
              <Icon name={file.type.startsWith('image/') ? 'image' : 'description'} size={22} className="text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{file.name}</span>
                <span className="block text-xs text-ink-2">{(file.size / 1024 / 1024).toFixed(1)} MB · Sahayak reads it to ground the ideas</span>
              </span>
              <Button variant="quiet" size="sm" onClick={clearFile} disabled={busy}>
                Remove
              </Button>
            </div>
          ) : (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                pick(e.dataTransfer.files?.[0])
              }}
              className="lift flex cursor-pointer flex-col items-start gap-1.5 rounded-2xl border border-dashed border-field bg-transparent px-5 py-5 hover:border-ink"
            >
              <span className="flex items-center gap-2 text-base font-semibold text-ink">
                <Icon name="upload_file" size={22} className="text-accent" />
                Add a textbook page, chapter PDF, document or photo
              </span>
              <span className="text-xs text-ink-2">JPG, PNG, WEBP, PDF, Word (.docx) or text (.txt), up to 10 MB. You can also drop it here.</span>
              <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
            </label>
          )}
          {problems.file && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-attention">
              <Icon name="error" size={16} />
              {problems.file}
            </p>
          )}
        </div>

        <GradePicker label="Assign to grades" value={form.grades} onChange={(grades) => update({ grades })} error={problems.grades} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <LanguageSelect label="Write the ideas in" value={form.language} onChange={(language) => update({ language })} />
          <Field label="Ideas for each grade">
            {({ id }) => (
              <Select id={id} value={form.ideasPerGrade} onChange={(e) => update({ ideasPerGrade: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'idea' : 'ideas'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <Field label="Anything Sahayak should know (optional)" hint="For example: no money to spend, must finish in a week, done at home, groups of five.">
          {({ id, describedBy }) => (
            <TextArea
              id={id}
              aria-describedby={describedBy}
              rows={2}
              value={form.notes}
              disabled={busy}
              onChange={(e) => update({ notes: e.target.value })}
            />
          )}
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" icon="science" loading={busy} loadingLabel="Finding ideas">
            Suggest projects
          </Button>
        </div>
        {busy && <Working>Reading the topic and planning projects for each grade. This usually takes 10 to 30 seconds.</Working>}
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Sheet>
  )
}
