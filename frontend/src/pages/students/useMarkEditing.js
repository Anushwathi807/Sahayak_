import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { invalidateClassProgress } from '../../hooks/useClassProgress'

// Correcting or removing a recorded mark. Shared by a student's marks list and Enter marks so both
// behave the same: one mark is edited at a time, and saving refreshes every view of the class.
export function useMarkEditing() {
  const { api } = useAuth()
  const [editing, setEditing] = useState(null) // { id, score, max }
  const [confirmingId, setConfirmingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const start = (attempt) => {
    setError('')
    setConfirmingId(null)
    setEditing({ id: attempt.id, score: String(attempt.score), max: attempt.max_score })
  }

  const cancel = () => setEditing(null)
  const setScore = (score) => setEditing((e) => ({ ...e, score }))

  const save = async (studentName) => {
    const score = Number(editing.score)
    if (editing.score === '' || Number.isNaN(score) || score < 0 || score > editing.max) {
      setError(`${studentName}'s mark must be between 0 and ${editing.max}.`)
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.patch(`/attempts/${editing.id}`, { score, max_score: editing.max })
      setEditing(null)
      invalidateClassProgress()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const askRemove = (attempt) => {
    setError('')
    setEditing(null)
    setConfirmingId(attempt.id)
  }

  const remove = async (attempt) => {
    setError('')
    try {
      await api.del(`/attempts/${attempt.id}`)
      setConfirmingId(null)
      invalidateClassProgress()
    } catch (err) {
      setError(err.message)
    }
  }

  return {
    editing,
    confirmingId,
    saving,
    error,
    start,
    cancel,
    setScore,
    save,
    askRemove,
    cancelRemove: () => setConfirmingId(null),
    remove,
  }
}
