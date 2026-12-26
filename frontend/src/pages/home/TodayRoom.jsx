import { ButtonLink } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import Sheet from '../../components/ui/Sheet'
import SubjectInk from '../../components/ui/SubjectInk'
import { useTeacher } from '../../contexts/TeacherContext'
import { ACTIVITY_LABELS, todayWeekday } from '../../lib/constants'
import { cx } from '../../lib/cx'

// The multi-grade room today: one lane per grade, each lane that grade's periods in order. It shows
// at a glance that while one grade is taught directly, the others are working on their own.
function lanes(plan, day) {
  const entries = plan?.result?.days?.find((d) => d.day === day)?.entries ?? []
  const byGrade = new Map()
  for (const e of entries) {
    if (!byGrade.has(e.grade)) byGrade.set(e.grade, [])
    byGrade.get(e.grade).push(e)
  }
  return [...byGrade.entries()].sort((a, b) => a[0] - b[0])
}

export default function TodayRoom() {
  const { lessonPlan, loaded } = useTeacher()
  const day = todayWeekday()

  let body = null
  if (!loaded) {
    body = null
  } else if (!lessonPlan) {
    body = (
      <EmptyState title="No week planned yet" action={<ButtonLink to="/lesson-planner" size="sm">Plan the week</ButtonLink>}>
        Plan the week once and each grade's periods for the day appear here.
      </EmptyState>
    )
  } else {
    const rows = lanes(lessonPlan, day)
    body =
      rows.length === 0 ? (
        <EmptyState
          title={`Nothing planned for ${day}`}
          action={<ButtonLink to="/lesson-planner" size="sm" variant="secondary">Open the plan</ButtonLink>}
        >
          Your plan covers {lessonPlan.result.days.map((d) => d.day).join(', ')}.
        </EmptyState>
      ) : (
        <>
          <ol className="flex flex-col gap-2.5">
            {rows.map(([grade, entries]) => (
              <li key={grade} className="grid grid-cols-[56px_minmax(0,1fr)] items-start gap-3">
                <span className="flex flex-col pt-0.5 leading-[1.1]">
                  <span className="text-xs text-ink-2">Grade</span>
                  <span className="text-2xl tabular-nums">{grade}</span>
                </span>
                <ol className="flex flex-wrap gap-1.5">
                  {entries.map((e, i) => (
                    <li
                      key={`${e.subject}-${i}`}
                      className={cx(
                        'lift flex min-w-[132px] flex-col gap-0.5 rounded-xl bg-sheet px-3 py-2',
                        e.activity_type === 'direct_teaching' && 'shadow-[inset_0_0_0_1.5px_var(--color-accent)]'
                      )}
                    >
                      <SubjectInk subject={e.subject} className="text-sm font-semibold" />
                      <span className="text-xs text-ink-2">{ACTIVITY_LABELS[e.activity_type] ?? e.activity_type}</span>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-ink-2">Outlined periods are the ones you teach directly.</p>
        </>
      )
  }

  return (
    <Sheet title="Today's room" description="What each grade is doing, period by period.">
      {body}
    </Sheet>
  )
}
