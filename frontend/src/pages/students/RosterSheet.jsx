import { Fragment, useState } from 'react'
import { BandChip } from '../../components/ui/Band'
import Button from '../../components/ui/Button'
import ConfirmBar from '../../components/ui/ConfirmBar'
import { EmptyState, Notice } from '../../components/ui/Feedback'
import { Field, Input, Select } from '../../components/ui/Field'
import IconButton from '../../components/ui/IconButton'
import Sheet from '../../components/ui/Sheet'
import { useAuth } from '../../contexts/AuthContext'
import { invalidateClassProgress } from '../../hooks/useClassProgress'
import { GRADES } from '../../lib/constants'
import { ATTENTION_BELOW } from '../../lib/grades'
import StudentHistory from './StudentHistory'

export default function RosterSheet({ rows, quizzes }) {
  const { api } = useAuth()
  const [name, setName] = useState('')
  const [grade, setGrade] = useState(1)
  const [filter, setFilter] = useState('all')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState(null)
  const [editing, setEditing] = useState(null) // { id, name, grade }
  const [savingEdit, setSavingEdit] = useState(false)
  const [listError, setListError] = useState('')
  const [confirmingId, setConfirmingId] = useState(null)

  const startEdit = (student) => {
    setListError('')
    setOpenId(null)
    setConfirmingId(null)
    setEditing({ id: student.id, name: student.name, grade: student.grade })
  }

  const saveEdit = async () => {
    if (!editing.name.trim()) {
      setListError("Enter the student's name.")
      return
    }
    setSavingEdit(true)
    setListError('')
    try {
      await api.patch(`/students/${editing.id}`, { name: editing.name.trim(), grade: Number(editing.grade) })
      setEditing(null)
      invalidateClassProgress()
    } catch (err) {
      setListError(err.message)
    } finally {
      setSavingEdit(false)
    }
  }

  const remove = async (student) => {
    setListError('')
    try {
      await api.del(`/students/${student.id}`)
      setConfirmingId(null)
      if (openId === student.id) setOpenId(null)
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
    if (!name.trim()) {
      setError("Enter the student's name.")
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.post('/students', { name: name.trim(), grade: Number(grade) })
      setName('')
      invalidateClassProgress()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const shown = (filter === 'all' ? [...rows] : rows.filter((r) => r.student.grade === Number(filter))).sort(
    (a, b) => a.student.grade - b.student.grade || a.student.name.localeCompare(b.student.name)
  )

  return (
    <Sheet title="1. Roster" description="Everyone you teach, across all grades.">
      <form onSubmit={add} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_140px_auto]">
        <Field label="Student name">
          {({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Priya Desai" />}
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
        <Button type="submit" icon="person_add" loading={saving} loadingLabel="Adding">
          Add
        </Button>
      </form>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}

      {rows.length === 0 ? (
        <EmptyState title="No students yet">Add each student once. You will enter their quiz marks in step 3.</EmptyState>
      ) : (
        <>
          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">
              {shown.length} of {rows.length} {rows.length === 1 ? 'student' : 'students'}
            </p>
            <label className="flex items-center gap-2 text-sm">
              <span className="font-semibold">Show</span>
              <div className="w-36">
                <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9 text-sm">
                  <option value="all">All grades</option>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      Grade {g}
                    </option>
                  ))}
                </Select>
              </div>
            </label>
          </div>
          {listError && <Notice tone="error" className="mt-3">{listError}</Notice>}
          <table className="mt-3 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-2">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3 text-right max-sm:hidden">Grade</th>
                <th className="py-2 pr-3 text-right max-sm:hidden">Average</th>
                <th className="py-2 pr-3">Band</th>
                <th className="w-px py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="rows-hover">
              {shown.map((row) => {
                const { student, average, band } = row
                const open = openId === student.id
                const isEditing = editing?.id === student.id
                const low = average != null && Math.round(average) < ATTENTION_BELOW
                return (
                  <Fragment key={student.id}>
                    <tr className={`border-b border-rule ${open ? 'bg-brand-tint' : ''}`}>
                      <td className="py-2.5 pr-3 font-medium">
                        {isEditing ? (
                          <Input
                            autoFocus
                            aria-label="Student name"
                            value={editing.name}
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            onKeyDown={onEditKey}
                            className="h-9"
                          />
                        ) : (
                          <>
                            {student.name}
                            {/* Phones: the grade sits under the name, leaving room for the name itself. */}
                            <span className="block text-sm font-normal text-ink-2 sm:hidden">
                              Grade {student.grade}
                              {average != null && <span className={low ? 'font-semibold text-attention' : ''}> · {Math.round(average)}%</span>}
                            </span>
                          </>
                        )}
                        {isEditing && (
                          <Select
                            aria-label="Grade"
                            value={editing.grade}
                            onChange={(e) => setEditing({ ...editing, grade: e.target.value })}
                            onKeyDown={onEditKey}
                            className="mt-2 h-9 w-24 sm:hidden"
                          >
                            {GRADES.map((g) => (
                              <option key={g} value={g}>
                                Grade {g}
                              </option>
                            ))}
                          </Select>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums max-sm:hidden">
                        {isEditing ? (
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
                        ) : (
                          student.grade
                        )}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-semibold tabular-nums max-sm:hidden ${
                          low ? 'text-attention underline decoration-2 underline-offset-4' : 'text-ink'
                        }`}
                      >
                        {average == null ? '' : `${Math.round(average)}%`}
                      </td>
                      <td className="py-2.5 pr-3">
                        <BandChip band={band} />
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {isEditing ? (
                          <span className="inline-flex items-center justify-end gap-1">
                            <Button size="sm" icon="check" onClick={saveEdit} loading={savingEdit} loadingLabel="Saving">
                              Save
                            </Button>
                            <IconButton icon="close" label="Cancel" onClick={() => setEditing(null)} disabled={savingEdit} />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-end gap-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={open ? 'expand_less' : 'expand_more'}
                              aria-expanded={open}
                              aria-label={`${open ? 'Hide' : 'Show'} marks for ${student.name}`}
                              onClick={() => {
                                setConfirmingId(null)
                                setOpenId(open ? null : student.id)
                              }}
                              // Phones show only the arrow, so edit and delete stay on screen.
                              className="mr-1 max-sm:w-9 max-sm:border-transparent max-sm:bg-transparent max-sm:px-0"
                            >
                              <span className="max-sm:sr-only">Marks</span>
                            </Button>
                            <IconButton icon="edit" label={`Edit ${student.name}`} onClick={() => startEdit(student)} />
                            <IconButton
                              icon="delete"
                              tone="danger"
                              label={`Delete ${student.name}`}
                              onClick={() => {
                                setListError('')
                                setOpenId(null)
                                setConfirmingId(student.id)
                              }}
                            />
                          </span>
                        )}
                      </td>
                    </tr>
                    {confirmingId === student.id && (
                      <tr className="border-b border-rule">
                        <td colSpan={5} className="py-2">
                          <ConfirmBar
                            message={
                              row.attempts.length
                                ? `Delete ${student.name}? Their ${row.attempts.length} ${row.attempts.length === 1 ? 'mark' : 'marks'} will be removed too.`
                                : `Delete ${student.name}?`
                            }
                            onConfirm={() => remove(student)}
                            onCancel={() => setConfirmingId(null)}
                          />
                        </td>
                      </tr>
                    )}
                    {open && (
                      <tr className="border-b border-rule">
                        <td colSpan={5} className="py-2">
                          <StudentHistory row={row} quizzes={quizzes} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </>
      )}
    </Sheet>
  )
}
