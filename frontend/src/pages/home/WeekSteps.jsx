import { Link } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import Sheet from '../../components/ui/Sheet'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { useClassProgress } from '../../hooks/useClassProgress'
import { cx } from '../../lib/cx'

// The week in order: plan, prepare, assess, record. Done steps carry a filled check.
export default function WeekSteps() {
  const { lessonPlan } = useTeacher()
  const { history } = useContent()
  const progress = useClassProgress()

  const students = progress.data?.rows.length ?? 0
  const assessed = progress.data?.assessedCount ?? 0

  const steps = [
    {
      title: 'Plan the week',
      to: '/lesson-planner',
      done: Boolean(lessonPlan),
      status: lessonPlan
        ? `Plan saved for ${lessonPlan.result.days.map((d) => d.day.slice(0, 3)).join(', ')}`
        : 'No plan yet',
    },
    {
      title: 'Prepare material',
      to: '/library',
      done: history.length > 0,
      status: history.length > 0 ? `${history.length} ${history.length === 1 ? 'item' : 'items'} in your library` : 'Ask Sahayak or scan a textbook page',
    },
    {
      title: 'Make worksheets',
      to: '/worksheets',
      done: false,
      status: 'Questions for each grade, ready to print',
    },
    {
      title: 'Enter marks',
      to: '/students',
      done: assessed > 0,
      status:
        progress.status === 'ready'
          ? students === 0
            ? 'No students yet'
            : `${assessed} of ${students} students have marks`
          : 'Roster, quizzes and marks',
    },
  ]

  return (
    <Sheet title="This week" bodyClassName="px-2 pt-2 pb-2">
      <ol className="flex flex-col gap-0.5">
        {steps.map((step, i) => (
          <li key={step.title}>
            <Link to={step.to} className="group flex items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-ink transition-colors duration-150 hover:bg-surface-2">
              <span
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                  step.done ? 'border-accent bg-accent text-white' : 'border-brand text-ink'
                )}
              >
                {step.done ? <Icon name="check" size={16} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-ink">{step.title}</span>
                <span className="block text-sm text-ink-2">{step.status}</span>
              </span>
              <Icon name="chevron_right" size={20} className="text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ol>
    </Sheet>
  )
}
