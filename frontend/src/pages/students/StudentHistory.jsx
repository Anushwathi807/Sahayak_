import { Fragment, useEffect, useRef } from 'react'
import { BandChip } from '../../components/ui/Band'
import ConfirmBar from '../../components/ui/ConfirmBar'
import { Notice } from '../../components/ui/Feedback'
import SubjectInk from '../../components/ui/SubjectInk'
import { bandFor, percentOf } from '../../lib/grades'
import { MarkActions, MarkInput } from './MarkControls'
import ParentMessage from './ParentMessage'
import { useMarkEditing } from './useMarkEditing'

// Opens inside the roster, directly under the student's row. Each mark can be corrected or removed.
export default function StudentHistory({ row, quizzes }) {
  const { student, attempts, average } = row
  const quizById = Object.fromEntries(quizzes.map((q) => [q.id, q]))
  const marks = useMarkEditing()
  const ref = useRef(null)

  useEffect(() => {
    ref.current?.focus()
  }, [student.id])

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label={`Marks for ${student.name}`}
      className="sheet-rise rounded-[14px] border border-line bg-sheet py-3 pr-3 pl-4 focus:outline-none"
    >
      <p className="mb-2 text-sm font-semibold">
        {average == null
          ? `${student.name} has no marks yet. Enter them in step 3.`
          : `${student.name}: average ${Math.round(average)}% across ${attempts.length} ${attempts.length === 1 ? 'quiz' : 'quizzes'}`}
      </p>
      {marks.error && <Notice tone="error" className="mb-2">{marks.error}</Notice>}
      {attempts.length > 0 && (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs font-medium text-ink-2">
              <th className="py-1.5 pr-3">Quiz</th>
              <th className="py-1.5 pr-3 max-sm:hidden">Subject</th>
              <th className="py-1.5 pr-3 text-right">Marks</th>
              <th className="py-1.5 pr-3">Band</th>
              <th className="w-px py-1.5" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {attempts.map((a) => {
              const quiz = quizById[a.quiz_id]
              const isEditing = marks.editing?.id === a.id
              const typed = isEditing && marks.editing.score !== '' ? Number(marks.editing.score) : null
              return (
                <Fragment key={a.id}>
                  <tr className={`border-b border-rule last:border-b-0 ${isEditing ? 'bg-brand-tint' : ''}`}>
                    <td className="py-1.5 pr-3">{quiz?.title ?? 'Deleted quiz'}</td>
                    <td className="py-1.5 pr-3 max-sm:hidden">{quiz ? <SubjectInk subject={quiz.subject} /> : ''}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-entry">
                      {isEditing ? (
                        <span className="flex justify-end">
                          <MarkInput marks={marks} studentName={student.name} />
                        </span>
                      ) : (
                        `${a.score} / ${a.max_score}`
                      )}
                    </td>
                    <td className="py-1.5 pr-3">
                      <BandChip band={bandFor(percentOf(typed ?? a.score, a.max_score))} />
                    </td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      <MarkActions marks={marks} attempt={a} studentName={student.name} />
                    </td>
                  </tr>
                  {marks.confirmingId === a.id && (
                    <tr>
                      <td colSpan={5} className="py-2">
                        <ConfirmBar
                          message={`Remove ${student.name}'s mark for ${quiz?.title ?? 'this quiz'}?`}
                          confirmLabel="Yes, remove"
                          onConfirm={() => marks.remove(a)}
                          onCancel={marks.cancelRemove}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      )}
      <ParentMessage student={student} />
    </div>
  )
}
