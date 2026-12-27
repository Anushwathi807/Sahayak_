import { Link, useOutletContext } from 'react-router-dom'
import Button from '../../components/ui/Button'
import CountUp from '../../components/ui/CountUp'
import Reveal from '../../components/ui/Reveal'
import Tilt from '../../components/ui/Tilt'
import { useAuth } from '../../contexts/AuthContext'
import { useContent } from '../../contexts/ContentContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { useClassProgress } from '../../hooks/useClassProgress'
import { todayWeekday } from '../../lib/constants'
import { cx } from '../../lib/cx'
import { ATTENTION_BELOW } from '../../lib/grades'
import { periodsForDay } from '../../lib/schedule'
import AskPanel from './AskPanel'
import DailyNugget from './DailyNugget'
import TodayRoom from './TodayRoom'
import WeekSteps from './WeekSteps'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const list = (names) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// Everything Home counts, read from the plan, the class and the library.
function useFacts() {
  const { lessonPlan } = useTeacher()
  const progress = useClassProgress()
  const { history, status } = useContent()
  const periods = lessonPlan ? periodsForDay(lessonPlan, todayWeekday()) : []
  const rows = progress.data?.rows ?? null
  const low = rows
    ? rows.filter((r) => r.average != null && Math.round(r.average) < ATTENTION_BELOW).sort((a, b) => a.average - b.average)
    : null
  return {
    lessonPlan,
    periods,
    subjects: [...new Set(periods.map((p) => p.subject))],
    rows,
    assessed: rows ? rows.filter((r) => r.average != null).length : null,
    low,
    library: status === 'ready' || history.length ? history.length : null,
  }
}

// The line under the greeting: today's one finding, in words.
function findingLine(f) {
  const parts = []
  if (f.periods.length) parts.push(`${list(f.subjects)} today`)
  else if (f.lessonPlan) parts.push(`nothing planned for ${todayWeekday()}`)
  if (f.low?.length) parts.push(`${plural(f.low.length, 'student', 'students')} below 33%: ${list(f.low.map((r) => r.student.name))}`)
  else if (f.assessed) parts.push('no student below 33%')
  if (!parts.length) return 'Ask for a story, a diagram or a worksheet, or plan the week.'
  const line = parts.join(' · ')
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`
}

function CountTile({ to, label, value, caption, alert }) {
  return (
    <Tilt
      as={Link}
      to={to}
      max={4}
      className="flex h-full min-h-36 flex-col gap-1.5 rounded-md border border-line bg-sheet px-5 py-[18px] text-ink"
    >
      <span className="text-sm text-ink-2">{label}</span>
      {value == null ? (
        <span aria-hidden="true" className="skeleton h-8 w-12" />
      ) : (
        <span className={cx('text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.03em] tabular-nums', alert && 'text-attention')}>
          <CountUp value={value} />
        </span>
      )}
      <span className="mt-auto truncate text-xs text-ink-2">{caption}</span>
    </Tilt>
  )
}

export default function HomePage() {
  const { user } = useAuth()
  const { openGlance } = useOutletContext()
  const firstName = user?.displayName?.split(' ')[0]
  const f = useFacts()
  const day = todayWeekday()

  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-12">
        <div>
          <h1 className="text-[2.25rem] leading-[1.05] font-semibold tracking-[-0.03em] md:text-[3.5rem]">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}.
          </h1>
          <p className="mt-3 max-w-[60ch] text-lg leading-[1.5] text-ink-2 md:text-[1.3125rem]">{findingLine(f)}</p>
        </div>
        {/* Phones have no At a glance button in the top bar. */}
        <Button variant="secondary" icon="fact_check" onClick={openGlance} className="sm:hidden">
          At a glance
        </Button>
      </header>

      <Reveal>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <CountTile
            to="/lesson-planner"
            label="Periods today"
            value={f.periods.length}
            caption={f.periods.length ? list(f.subjects) : f.lessonPlan ? `None on ${day}` : 'No week planned'}
          />
          <CountTile to="/students" label="Students" value={f.rows?.length} caption={f.rows ? `${f.assessed} with marks` : 'Roster and marks'} />
          <CountTile
            to="/analytics"
            label="Below 33%"
            value={f.low?.length}
            alert={f.low?.length > 0}
            caption={f.low ? (f.low.length ? list(f.low.slice(0, 3).map((r) => r.student.name)) : 'Nobody right now') : 'Weakest first'}
          />
          <CountTile to="/library" label="In your library" value={f.library} caption="Stories, diagrams, worksheets" />
        </div>
      </Reveal>

      <Reveal delay={90}>
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <AskPanel />
          <div className="flex flex-col gap-5">
            <WeekSteps />
            <DailyNugget />
          </div>
        </div>
      </Reveal>

      <Reveal delay={180}>
        <div className="mt-5">
          <TodayRoom />
        </div>
      </Reveal>
    </>
  )
}
