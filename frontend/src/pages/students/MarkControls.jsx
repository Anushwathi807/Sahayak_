import Button from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import IconButton from '../../components/ui/IconButton'

// The marks cell while a recorded mark is being corrected. Enter saves, Escape cancels.
export function MarkInput({ marks, studentName }) {
  const { editing, setScore, save, cancel } = marks
  return (
    <span className="flex items-center gap-2">
      <Input
        autoFocus
        type="number"
        min={0}
        max={editing.max}
        aria-label={`New marks for ${studentName}`}
        value={editing.score}
        onChange={(e) => setScore(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save(studentName)
          if (e.key === 'Escape') cancel()
        }}
        className="h-9 w-20 tabular-nums"
      />
      <span className="text-sm text-ink-2 tabular-nums">/ {editing.max}</span>
    </span>
  )
}

// The actions cell for one recorded mark: edit and remove, or save and cancel while editing.
export function MarkActions({ marks, attempt, studentName }) {
  if (marks.editing?.id === attempt.id) {
    return (
      <span className="inline-flex items-center justify-end gap-1">
        <Button size="sm" icon="check" onClick={() => marks.save(studentName)} loading={marks.saving} loadingLabel="Saving">
          Save
        </Button>
        <IconButton icon="close" label="Cancel" onClick={marks.cancel} disabled={marks.saving} />
      </span>
    )
  }
  return (
    <span className="inline-flex items-center justify-end gap-1">
      <IconButton icon="edit" label={`Edit marks for ${studentName}`} onClick={() => marks.start(attempt)} />
      <IconButton icon="delete" tone="danger" label={`Remove marks for ${studentName}`} onClick={() => marks.askRemove(attempt)} />
    </span>
  )
}
