import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { LANGUAGES, longDate } from '../../lib/constants'
import BrandMark, { Wordmark } from '../ui/BrandMark'
import Button from '../ui/Button'
import Icon from '../ui/Icon'

function AccountMenu() {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const firstName = user?.displayName?.split(' ')[0] || 'Teacher'

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="press flex h-10 items-center gap-2 rounded-full pr-2 pl-1 text-ink transition-colors hover:bg-surface-2 aria-expanded:bg-surface-2"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#dcebe8] text-sm font-semibold text-accent-deep">
          {firstName.charAt(0).toUpperCase()}
        </span>
        <span className="hidden text-sm font-medium sm:inline">{firstName}</span>
        <Icon name="expand_more" size={18} className="text-ink-2" />
      </button>
      {open && (
        <div
          role="menu"
          className="sheet-rise absolute top-12 right-0 z-50 w-64 rounded-[14px] border border-line bg-sheet py-1.5 text-ink shadow-[var(--shadow-float)]"
        >
          <div className="border-b border-rule px-3.5 pt-1 pb-2.5">
            <p className="truncate text-sm font-semibold">{user?.displayName}</p>
            <p className="truncate text-xs text-ink-2">{user?.email}</p>
          </div>
          <Link
            role="menuitem"
            to="/settings"
            onClick={() => setOpen(false)}
            className="mx-1.5 mt-1 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2"
          >
            <Icon name="settings" size={18} className="text-ink-2" />
            Settings
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={signOut}
            className="mx-1.5 flex w-[calc(100%-12px)] items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2"
          >
            <Icon name="logout" size={18} className="text-ink-2" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}

// The top bar sits on the pale frame, above the white sheet.
export default function Masthead({ onOpenNav, onOpenGlance }) {
  const { preferences, savePreferences } = useTeacher()
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-chrome px-3 lg:h-16 lg:pr-4 lg:pl-2 print:hidden">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="press flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-surface-2 lg:hidden"
      >
        <Icon name="menu" size={24} />
      </button>
      <Link to="/home" className="inline-flex items-center gap-2 text-ink lg:hidden">
        <BrandMark />
        <Wordmark />
      </Link>
      <p className="hidden text-sm text-ink-2 md:block lg:ml-0">{longDate()}</p>
      <div className="ml-auto flex items-center gap-2">
        <Button variant="secondary" size="sm" icon="fact_check" onClick={onOpenGlance} className="max-sm:hidden">
          At a glance
        </Button>
        <label className="relative flex items-center">
          <span className="sr-only">Default language</span>
          <select
            value={preferences.language}
            onChange={(e) => savePreferences({ language: e.target.value }).catch(() => {})}
            className="h-[34px] appearance-none rounded-full border border-field bg-sheet pr-8 pl-3.5 text-sm font-medium text-ink transition-colors hover:border-[#b9beb6] focus:border-accent"
          >
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <Icon name="expand_more" size={18} className="pointer-events-none absolute right-2.5 text-ink-2" />
        </label>
        <AccountMenu />
      </div>
    </header>
  )
}
