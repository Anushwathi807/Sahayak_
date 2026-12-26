import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useTeacher } from '../../contexts/TeacherContext'
import { checkHealth } from '../../lib/api'
import { formatGrades } from '../../lib/constants'
import { cx } from '../../lib/cx'
import { pageAccentFor } from '../../lib/pageTheme'
import BrandMark, { Wordmark } from '../ui/BrandMark'
import Icon from '../ui/Icon'

export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/home', label: 'Home', icon: 'home', also: ['/content'] },
      { to: '/analytics', label: 'Analytics', icon: 'monitoring' },
    ],
  },
  {
    label: 'Plan',
    items: [
      { to: '/lesson-planner', label: 'Lesson planner', icon: 'calendar_view_week' },
      { to: '/term-planner', label: 'Term planner', icon: 'event_note' },
    ],
  },
  {
    label: 'Prepare',
    items: [
      { to: '/library', label: 'Library', icon: 'menu_book' },
      { to: '/visual-aid', label: 'Visual aids', icon: 'schema' },
      { to: '/projects', label: 'Project ideas', icon: 'science' },
    ],
  },
  {
    label: 'Assess',
    items: [
      { to: '/worksheets', label: 'Worksheets', icon: 'assignment' },
      { to: '/answer-sheets', label: 'Check answer sheets', icon: 'fact_check' },
      { to: '/reading', label: 'Reading check', icon: 'record_voice_over' },
      { to: '/students', label: 'Students and marks', icon: 'groups' },
    ],
  },
  { label: 'Account', items: [{ to: '/settings', label: 'Settings', icon: 'settings' }] },
]

function ServerStatus() {
  const [online, setOnline] = useState(null)
  useEffect(() => {
    const check = () => checkHealth().then(setOnline)
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])
  if (online === null) return null
  return (
    <p className="flex items-start gap-2 px-2.5 text-xs text-ink-2">
      <Icon
        name={online ? 'check_circle' : 'cancel'}
        filled
        size={16}
        className={online ? 'text-success' : 'text-attention'}
      />
      <span>{online ? 'Server online' : 'Server not reachable. Start the backend, then refresh.'}</span>
    </p>
  )
}

// Whose classroom this is: the grades and language from the teacher's preferences.
function Scope({ onNavigate }) {
  const { preferences } = useTeacher()
  return (
    <Link
      to="/settings"
      onClick={onNavigate}
      className="lift mx-0.5 mt-3.5 block rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink-2 hover:bg-nav-active"
    >
      <strong className="block text-sm font-semibold text-ink">
        {preferences.grades?.length ? formatGrades(preferences.grades) : 'All grades'}
      </strong>
      Teaching in {preferences.language}
    </Link>
  )
}

export default function SideNav({ onNavigate, showBrand = true }) {
  const { pathname } = useLocation()
  return (
    <nav aria-label="Main" className="flex min-h-full flex-col px-3 py-4">
      {showBrand && (
        <Link to="/home" onClick={onNavigate} className="inline-flex items-center gap-2.5 px-2 py-1 text-ink">
          <BrandMark />
          <Wordmark />
        </Link>
      )}
      <Scope onNavigate={onNavigate} />
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="mt-[18px]">
          <p className="px-2.5 pb-1.5 text-xs text-ink-3">{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const extra = item.also?.some((p) => pathname.startsWith(p))
              // The nav previews the destination page's own accent on the active item and on hover.
              const preview = pageAccentFor(item.to)
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={onNavigate}
                    style={{ '--nav-accent': preview }}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex min-h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-base text-ink transition-colors duration-150',
                        isActive || extra ? 'bg-nav-active font-semibold' : 'hover:bg-surface-2'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          aria-hidden="true"
                          className={cx(
                            'absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full transition-opacity duration-150',
                            isActive || extra ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
                          )}
                          style={{ background: 'var(--nav-accent)' }}
                        />
                        <Icon
                          name={item.icon}
                          size={19}
                          filled={isActive || extra}
                          className={cx(
                            'transition-transform duration-150 group-hover:translate-x-px',
                            isActive || extra ? 'text-ink' : 'text-ink-2 group-hover:text-[var(--nav-accent)]'
                          )}
                        />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      <div className="mt-auto pt-5">
        <ServerStatus />
      </div>
    </nav>
  )
}
