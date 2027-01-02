import { Fragment, useState } from 'react'
import Button from '../../components/ui/Button'
import ConfirmBar from '../../components/ui/ConfirmBar'
import { EmptyState, Notice } from '../../components/ui/Feedback'
import { Field, Input, Select } from '../../components/ui/Field'
import IconButton from '../../components/ui/IconButton'
import Sheet from '../../components/ui/Sheet'
import SubjectInk from '../../components/ui/SubjectInk'
import { useAuth } from '../../contexts/AuthContext'
import { invalidateClassProgress } from '../../hooks/useClassProgress'
import { GRADES } from '../../lib/constants'

export default function QuizzesSheet({ quizzes, rows }) {
  const { api } = useAuth()
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [grade, setGrade] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null) // { id, title, subject, grade }
  const [savingEdit, setSavingEdit] = useState(false)
  const [listError, setListError] = useState('')
  const [confirmingId, setConfirmingId] = useState(null)

  const marksCount = {}
  for (const row of rows) for (const a of row.attempts) marksCount[a.quiz_id] = (marksCount[a.quiz_id] || 0) + 1

  const startEdit = (q) => {
    setListError('')
    setConfirmingId(null)
    setEditing({ id: q.id, title: q.title, subject: q.subject, grade: q.grade })
  }

  const saveEdit = async () => {
    if (!editing.title.trim() || !editing.subject.trim()) {
      setListError('Enter both a quiz title and a subject.')
      return
    }
    setSavingEdit(true)
    setListError('')
    try {
      await api.patch(`/quizzes/${editing.id}`, {
        title: editing.title.trim(),
        subject: editing.subject.trim(),
        grade: Number(editing.grade),
      })
      setEditing(null)
      invalidateClassProgress()
    } catch (err) {
      setListError(err.message)
    } finally {
      setSavingEdit(false)
    }
  }

  const remove = async (q) => {
    setListError('')
    try {
      await api.del(`/quizzes/${q.id}`)
      setConfirmingId(null)
      invalidateClassProgress()
    } catch (err) {
      setListError(err.message)
    }
  }

  const onEditKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      saveEdit()
    }
    if (e.key === 'Escape') setEditing(null)
  }

  const add = async (e) => {
    e.preventDefault()
    if (!title.trim() || !subject.trim()) {
      setError('Enter both a quiz title and a subject.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.post('/quizzes', { title: title.trim(), subject: subject.trim(), grade: Number(grade) })
      setTitle('')
      invalidateClassProgress()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const sorted = [...quizzes].sort((a, b) => a.grade - b.grade || a.title.localeCompare(b.title))

  return (
    <Sheet title="2. Quizzes" description="Each quiz belongs to one grade.">
      <form onSubmit={add} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
        <Field label="Quiz title">
          {({ id }) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Water cycle check" />}
        </Field>
        <Field label="Subject">
          {({ id }) => <Input id={id} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="For example: Science" />}
        </Field>
        <Field label="Grade">
          {({ id }) => (
            <Select id={id} value={grade} onChange={(e) => setGrade(e.target.value)}>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  Grade {g}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" icon="add" loading={saving} loadingLabel="Adding">
          Add quiz
        </Button>
      </form>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
      {quizzes.length === 0 ? (
        <EmptyState title="No quizzes yet">Add a quiz for each test you give. You will enter its marks in step 3.</EmptyState>
      ) : (
        <div className="mt-5">
          {listError && <Notice tone="error" className="mb-3">{listError}</Notice>}
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-2">
                <th className="py-2 pr-3">Quiz</th>
                <th className="py-2 pr-3 max-sm:hidden">Subject</th>
                <th className="py-2 pr-3 max-sm:hidden">Grade</th>
                <th className="w-px py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="rows-hover">
              {sorted.map((q) => {
                const marked = marksCount[q.id] || 0
                if (editing?.id === q.id) {
                  return (
                    <Fragment key={q.id}>
                    <tr className="border-b border-rule bg-brand-tint">
                      <td className="py-2.5 pr-3">
                        <Input
                          autoFocus
                          aria-label="Quiz title"
                          value={editing.title}
                          onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                          onKeyDown={onEditKey}
                          className="h-9"
                        />
                        {/* Phones: subject and grade sit under the title instead of in narrow columns. */}
                        <div className="mt-2 flex gap-2 sm:hidden">
                          <Input
                            aria-label="Subject"
                            value={editing.subject}
                            onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                            onKeyDown={onEditKey}
                            className="h-9 min-w-0 flex-1"
                          />
                          <Select
                            aria-label="Grade"
                            value={editing.grade}
                            onChange={(e) => setEditing({ ...editing, grade: e.target.value })}
                            onKeyDown={onEditKey}
                            className="h-9 w-20"
                          >
                            {GRADES.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 max-sm:hidden">
                        <Input
                          aria-label="Subject"
                          value={editing.subject}
                          onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                          onKeyDown={onEditKey}
                          className="h-9"
                        />
                      </td>
                      <td className="py-2.5 pr-3 max-sm:hidden">
                        <Select
                          aria-label="Grade"
                          value={editing.grade}
                          onChange={(e) => setEditing({ ...editing, grade: e.target.value })}
                          onKeyDown={onEditKey}
                          className="h-9 w-20"
                        >
                          {GRADES.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <span className="inline-flex items-center justify-end gap-1">
                          <Button size="sm" icon="check" onClick={saveEdit} loading={savingEdit} loadingLabel="Saving">
                            Save
                          </Button>
                          <IconButton icon="close" label="Cancel" onClick={() => setEditing(null)} disabled={savingEdit} />
                        </span>
                      </td>
                    </tr>
                    {marked > 0 && Number(editing.grade) !== q.grade && (
                      <tr className="bg-brand-tint">
                        <td colSpan={4} className="px-1 pb-3 text-sm text-ink-2">
                          The {marked} {marked === 1 ? 'mark' : 'marks'} already entered stay saved with each student. After saving, Enter marks lists
                          Grade {editing.grade} students and anyone already marked, so you can check them.
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                }
                return (
                  <Fragment key={q.id}>
                  <tr className="border-b border-rule">
                    <td className="py-2.5 pr-3">
                      <span className="font-medium">{q.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-2 sm:hidden">
                        <SubjectInk subject={q.subject} />
                        <span>Grade {q.grade}</span>
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 max-sm:hidden">
                      <SubjectInk subject={q.subject} />
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums max-sm:hidden">{q.grade}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center justify-end gap-1">
                        <IconButton icon="edit" label={`Edit ${q.title}`} onClick={() => startEdit(q)} />
                        <IconButton
                          icon="delete"
                          tone="danger"
                          label={`Delete ${q.title}`}
                          onClick={() => {
                            setListError('')
                            setEditing(null)
                            setConfirmingId(q.id)
                          }}
                        />
                      </span>
                    </td>
                  </tr>
                  {confirmingId === q.id && (
                    <tr className="border-b border-rule">
                      <td colSpan={4} className="py-2">
                        <ConfirmBar
                          message={
                            marked
                              ? `Delete ${q.title}? Its ${marked} ${marked === 1 ? 'mark' : 'marks'} will be removed too.`
                              : `Delete ${q.title}?`
                          }
                          onConfirm={() => remove(q)}
                          onCancel={() => setConfirmingId(null)}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Sheet>
  )
}
