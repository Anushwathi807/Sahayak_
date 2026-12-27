import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { cx } from '../../lib/cx'
import { AREAS, SETTINGS, isCurrent } from '../../lib/nav'
import { readJSON, writeJSON } from '../../lib/storage'
import Icon from '../ui/Icon'

const LAST_KEY = 'sahayak.lastInArea'
const TABS = [...AREAS, { id: 'account', label: 'Settings', icon: 'settings', items: [SETTINGS] }]

// Phones and tablets: an iOS-style tab bar within thumb reach. Each tab returns to the page you
// last had open in that area, the way native apps keep their place.
export default function TabBar() {
  const { pathname } = useLocation()
  const current = TABS.find((t) => t.items.some((i) => isCurrent(i, pathname)))

  useEffect(() => {
    if (!current) return
    writeJSON(sessionStorage, LAST_KEY, { ...readJSON(sessionStorage, LAST_KEY, {}), [current.id]: pathname })
  }, [current, pathname])

  const last = readJSON(sessionStorage, LAST_KEY, {})
  return (
    <nav
      aria-label="Areas"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-[560px] grid-cols-5">
        {TABS.map((tab) => {
          const active = tab === current
          const color = tab.theme?.deep ?? '#2c3844'
          return (
            <li key={tab.id}>
              <Link
                to={last[tab.id] || tab.items[0].to}
                aria-current={active ? 'page' : undefined}
                className={cx('press flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium', active ? '' : 'text-ink-3')}
                style={active ? { color } : undefined}
              >
                <Icon name={tab.icon} size={24} filled={active} />
                {tab.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
