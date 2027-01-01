import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { Field, Input, Select, TextArea } from '../../components/ui/Field'
import IconButton from '../../components/ui/IconButton'
import Sheet from '../../components/ui/Sheet'
import { GRADES } from '../../lib/constants'
import { cx } from '../../lib/cx'
import HolidayPicker from './HolidayPicker'

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const emptySubject = () => ({ name: '', grades: [], periodsPerWeek: 6, chapters: '' })
const emptyEvent = () => ({ name: '', start: '', end: '', noTeaching: true })

// "Plants | 6" means the chapter needs 6 periods; a bare line shares the remaining time evenly.
export function parseChapters(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title, periods] = line.split('|').map((part) => part.trim())
      const n = Number(periods)
      return { title: title.slice(0, 120), periods: periods && Number.isInteger(n) && n > 0 ? n : null }
    })
    .filter((c) => c.title)
}

function EventRows({ legend, hint, rows, onChange, placeholder, teachingToggle = false }) {
  const set = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      <p className="text-xs text-ink-2">{hint}</p>
      {rows.map((row, i) => (
        <div key={i} className="flex flex-col gap-1.5 border-b border-rule pb-2 last:border-b-0 sm:border-0 sm:pb-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <Input aria-label={`${legend} ${i + 1} name`} value={row.name} placeholder={placeholder} onChange={(e) => set(i, { name: e.target.value })} className="h-11" />
            <IconButton icon="delete" tone="danger" label={`Remove ${row.name || `row ${i + 1}`}`} onClick={() => onChange(rows.filter((_, j) => j !== i))} className="sm:order-last" />
            <Input aria-label={`${legend} ${i + 1} from`} type="date" value={row.start} onChange={(e) => set(i, { start: e.target.value })} className="h-11" />
            <Input aria-label={`${legend} ${i + 1} to (optional)`} type="date" value={row.end} min={row.start} onChange={(e) => set(i, { end: e.target.value })} className="h-11" />
          </div>
          {teachingToggle && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={row.noTeaching !== false} onChange={(e) => set(i, { noTeaching: e.target.checked })} />
              No classes that day
            </label>
          )}
        </div>
      ))}
      <div>
        <Button variant="secondary" size="sm" icon="add" onClick={() => onChange([...rows, emptyEvent()])}>
          Add
        </Button>
      </div>
    </fieldset>
  )
}

function SubjectCard({ subject, index, onChange, onRemove, canRemove, error }) {
  const toggleGrade = (g) =>
    onChange({ grades: subject.grades.includes(g) ? subject.grades.filter((x) => x !== g) : [...subject.grades, g].sort((a, b) => a - b) })
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-sheet p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
        <Field label={`Subject ${index + 1}`} error={error}>
          {({ id, invalid }) => (
            <Input id={id} invalid={invalid} value={subject.name} placeholder="For example: Science" onChange={(e) => onChange({ name: e.target.value })} />
          )}
        </Field>
        <Field label="Periods each week">
          {({ id }) => (
            <Select id={id} value={subject.periodsPerWeek} onChange={(e) => onChange({ periodsPerWeek: Number(e.target.value) })}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {canRemove && <IconButton icon="delete" tone="danger" label={`Remove subject ${subject.name || index + 1}`} onClick={onRemove} />}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Grades">
        <span className="mr-1 text-xs font-medium text-ink-2">Grades</span>
        {GRADES.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={subject.grades.includes(g)}
            onClick={() => toggleGrade(g)}
            className={cx(
              'press h-8 min-w-8 rounded-full border px-2 text-sm font-medium',
              subject.grades.includes(g) ? 'border-brand bg-brand text-white' : 'border-field bg-sheet text-ink hover:border-[#a9aea6]'
            )}
          >
            {g}
          </button>
        ))}
      </div>
      <Field label="Chapters, one per line" hint='Add "| periods" if you know how long a chapter takes, for example: Plants around us | 8'>
        {({ id, describedBy }) => (
          <TextArea id={id} aria-describedby={describedBy} rows={4} value={subject.chapters} onChange={(e) => onChange({ chapters: e.target.value })} placeholder={'Plants around us | 8\nAnimals and their homes\nWater'} />
        )}
      </Field>
    </div>
  )
}

export default function TermPlannerForm({ form, update, onSubmit, busy, error }) {
  const [problems, setProblems] = useState({})

  const setSubject = (i, patch) => update({ subjects: form.subjects.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const toggleDay = (d) =>
    update({ schoolDays: form.schoolDays.includes(d) ? form.schoolDays.filter((x) => x !== d) : [...form.schoolDays, d].sort() })

  const submit = (e) => {
    e.preventDefault()
    const found = {}
    if (!form.start || !form.end) found.dates = 'Choose when the term starts and ends.'
    else if (form.end < form.start) found.dates = 'The term ends before it starts.'
    if (!form.schoolDays.length) found.days = 'Choose at least one school day.'
    form.subjects.forEach((s, i) => {
      if (!s.name.trim()) found[`subject${i}`] = 'Name the subject.'
      else if (!parseChapters(s.chapters).length) found[`subject${i}`] = 'Add at least one chapter.'
    })
    setProblems(found)
    if (!Object.keys(found).length) onSubmit()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Sheet title="The term" description="Sahayak counts the school days between these dates, leaving out holidays, exams and revision.">
        <div className="flex flex-col gap-4">
          <Field label="Name (optional)">
            {({ id }) => <Input id={id} value={form.title} placeholder="For example: Term 1, 2027" onChange={(e) => update({ title: e.target.value })} />}
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Term starts" error={problems.dates}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="date" value={form.start} onChange={(e) => update({ start: e.target.value })} />}
            </Field>
            <Field label="Term ends">
              {({ id }) => <Input id={id} type="date" value={form.end} min={form.start} onChange={(e) => update({ end: e.target.value })} />}
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink">School days</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES.map((name, d) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={form.schoolDays.includes(d)}
                  onClick={() => toggleDay(d)}
                  className={cx(
                    'press h-9 rounded-full border px-3.5 text-sm font-medium',
                    form.schoolDays.includes(d) ? 'border-brand bg-brand text-white' : 'border-field bg-sheet text-ink hover:border-[#a9aea6]'
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
            {problems.days && <p className="mt-1.5 text-xs font-medium text-attention">{problems.days}</p>}
          </fieldset>
          {form.schoolDays.includes(5) && (
            <Field label="Saturdays off" hint="Many state boards and Kendriya Vidyalayas close on the second Saturday of each month.">
              {({ id, describedBy }) => (
                <Select id={id} aria-describedby={describedBy} value={form.saturdayRule} onChange={(e) => update({ saturdayRule: e.target.value })}>
                  <option value="none">Every Saturday is a school day</option>
                  <option value="second">Second Saturday off</option>
                  <option value="second_fourth">Second and fourth Saturday off</option>
                </Select>
              )}
            </Field>
          )}
        </div>
      </Sheet>

      <Sheet title="Holidays, events and exams" description="Use the second date for anything that lasts several days.">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <HolidayPicker
              start={form.start}
              end={form.end}
              existing={form.holidays}
              onAdd={(rows) => update({ holidays: [...form.holidays.filter((h) => h.name.trim() || h.start), ...rows].sort((a, b) => a.start.localeCompare(b.start)) })}
            />
            <EventRows legend="Holidays" hint="Government holidays, festivals and local holidays." rows={form.holidays} onChange={(holidays) => update({ holidays })} placeholder="For example: Diwali" />
          </div>
          <EventRows
            legend="School events"
            hint="Sports day, annual day, parents' meetings, health camps. Untick 'No classes' if teaching goes on."
            rows={form.events}
            onChange={(events) => update({ events })}
            placeholder="For example: Sports day"
            teachingToggle
          />
          <EventRows
            legend="Exams"
            hint="Unit tests, half-yearly or annual exams. Sahayak makes the exam timetable: one subject a day, in the order of your subjects."
            rows={form.exams}
            onChange={(exams) => update({ exams })}
            placeholder="For example: Unit test 1"
          />
          <Field label="School days for revision before each exam">
            {({ id }) => (
              <Select id={id} value={form.revisionDays} onChange={(e) => update({ revisionDays: Number(e.target.value) })}>
                {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'No revision days' : `${n} ${n === 1 ? 'day' : 'days'}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Sheet>

      <Sheet title="Subjects and chapters" description="Add each subject you teach this term with its chapters in order.">
        <div className="flex flex-col gap-3">
          {form.subjects.map((s, i) => (
            <SubjectCard
              key={i}
              index={i}
              subject={s}
              error={problems[`subject${i}`]}
              onChange={(patch) => setSubject(i, patch)}
              onRemove={() => update({ subjects: form.subjects.filter((_, j) => j !== i) })}
              canRemove={form.subjects.length > 1}
            />
          ))}
          <div>
            <Button variant="secondary" size="sm" icon="add" onClick={() => update({ subjects: [...form.subjects, emptySubject()] })} disabled={form.subjects.length >= 20}>
              Add subject
            </Button>
          </div>
        </div>
      </Sheet>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" icon="event_note" loading={busy} loadingLabel="Planning">
          Plan the term
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </form>
  )
}
