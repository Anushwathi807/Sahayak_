import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { Field, Input, TextArea } from '../../components/ui/Field'
import Sheet from '../../components/ui/Sheet'
import TopicInput from '../../components/ui/TopicInput'
import LibraryPicker from './LibraryPicker'

export default function TopicStep({ form, update, onNext }) {
  const [errors, setErrors] = useState({})
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState('')

  const next = (e) => {
    e.preventDefault()
    const found = {}
    if (!form.subject.trim()) found.subject = 'Enter the subject, for example Science or Maths.'
    if (form.topics.length === 0 && !form.summary.trim()) found.topics = 'Add at least one topic, or describe what the page covers.'
    setErrors(found)
    if (Object.keys(found).length === 0) onNext()
  }

  return (
    <Sheet title="What is the worksheet about?" description="Type the topic, or fill it in from the textbook pages and notes in your Library.">
      <form onSubmit={next} className="flex max-w-2xl flex-col gap-5">
        {picking ? (
          <LibraryPicker
            onClose={() => setPicking(false)}
            onPicked={(src) => {
              update({ subject: src.subject, topics: src.topics, summary: src.summary })
              setPicked(`Filled in from ${src.materials.slice(0, 3).join(', ')}${src.materials.length > 3 ? ` and ${src.materials.length - 3} more` : ''}.${src.trimmed ? ' Long materials were shortened to fit.' : ''}`)
              setPicking(false)
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" icon="folder_open" onClick={() => setPicking(true)}>
              Choose material from Library
            </Button>
          </div>
        )}
        {picked && <Notice tone="success">{picked} Check the details below, then continue.</Notice>}
        <Field label="Subject" error={errors.subject}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              value={form.subject}
              onChange={(e) => update({ subject: e.target.value })}
              placeholder="For example: Science"
            />
          )}
        </Field>
        <TopicInput label="Topics" value={form.topics} onChange={(topics) => update({ topics })} error={errors.topics} />
        <Field label="What the lesson covers (optional)" hint="A few lines from the textbook help Sahayak match its questions to your lesson.">
          {({ id, describedBy }) => (
            <TextArea
              id={id}
              aria-describedby={describedBy}
              rows={form.summary.length > 400 ? 10 : 4}
              value={form.summary}
              onChange={(e) => update({ summary: e.target.value })}
              placeholder="For example: Plants make their food in the leaves using sunlight, water and air."
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" icon="arrow_forward">
            Next: grades and language
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
