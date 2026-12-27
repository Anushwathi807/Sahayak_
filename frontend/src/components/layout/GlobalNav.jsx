import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useTeacher } from '../../contexts/TeacherContext'
import { checkHealth } from '../../lib/api'
import { LANGUAGES, formatGrades } from '../../lib/constants'
import { cx } from '../../lib/cx'
import { AREAS, SETTINGS, isCurrent } from '../../lib/nav'
import BrandMark, { Wordmark } from '../ui/BrandMark'
import Icon from '../ui/Icon'

export function useServerOnline() {
  const [online, setOnline] = useState(null)
  useEffect(() => {
    const check = () => checkHealth().then(setOnline)
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])
  return online
}

function useDismiss(open, setOpen, ref) {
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
  }, [open, setOpen, ref])
}

function LanguagePill({ tone = 'dark' }) {
  const { preferences, savePreferences } = useTeacher()
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Default language</span>
      <select
        value={preferences.language}
        onChange={(e) => savePreferences({ language: e.target.value }).catch(() => {})}
        className={cx(
          'h-8 appearance-none rounded-full pr-7 pl-3 text-[0.8125rem] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ocean',
          tone === 'dark'
            ? 'border border-white/25 bg-navy text-white hover:border-white/60'
            : 'h-11 w-full border border-field bg-sheet text-base text-ink'
        )}
      >
        {LANGUAGES.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
      <Icon name="expand_more" size={16} className={cx('pointer-events-none absolute right-2.5', tone === 'dark' ? 'text-white/70' : 'text-ink-2')} />
    </label>
  )
}

function AccountMenu() {
  const { user, signOut } = useAuth()
  const { preferences } = useTeacher()
  const online = useServerOnline()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useDismiss(open, setOpen, ref)
  const firstName = user?.displayName?.split(' ')[0] || 'Teacher'

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${user?.displayName || firstName}`}
        onClick={() => setOpen((v) => !v)}
        className="press flex h-8 w-8 items-center justify-center rounded-full bg-sky text-sm font-semibold text-navy"
      >
        {firstName.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div role="menu" className="sheet-rise absolute top-11 right-0 z-50 w-72 rounded-md border border-line bg-sheet p-1.5 text-ink shadow-[var(--shadow-float)]">
          <div className="px-3 pt-2 pb-3">
            <p className="truncate text-base font-semibold">{user?.displayName}</p>
            <p className="truncate text-xs text-ink-2">{user?.email}</p>
            <p className="mt-2 text-xs text-ink-2">
              {preferences.grades?.length ? formatGrades(preferences.grades) : 'All grades'} · teaching in {preferences.language}
            </p>
            {online !== null && (
              <p className={cx('mt-2 flex items-center gap-1.5 text-xs font-medium', online ? 'text-success' : 'text-attention')}>
                <Icon name={online ? 'check_circle' : 'cancel'} filled size={15} />
                {online ? 'Server online' : 'Server not reachable'}
              </p>
            )}
          </div>
          <Link role="menuitem" to={SETTINGS.to} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-sm hover:bg-surface-2">
            <Icon name="settings" size={18} className="text-ink-2" />
            Settings
          </Link>
          <button role="menuitem" type="button" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-sm hover:bg-surface-2">
            <Icon name="logout" size={18} className="text-ink-2" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}

// The drop-down panel under the bar, Apple-style: the area's pages as large links, each with
// the one line that says what it is for. Solid navy, never translucent.
function AreaFlyout({ area, onNavigate }) {
  return (
    <div className="flyout-in absolute inset-x-0 top-12 z-40 bg-navy text-white shadow-[0_24px_40px_-24px_rgba(0,0,0,0.6)]">
      <div className="mx-auto grid max-w-[1100px] grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-12 px-8 pt-9 pb-12">
        <ul className="flex flex-col gap-4">
          {area.items.map((item, i) => (
            <li key={item.to} className="flyout-item" style={{ '--i': i }}>
              <Link to={item.to} onClick={onNavigate} className="group inline-flex flex-col focus-visible:outline-white">
                <span className="text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] text-white group-hover:text-sky">{item.label}</span>
                <span className="text-sm text-[#b9d6e2]">{item.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="max-w-[34ch] self-start pt-2 text-[1.3125rem] leading-snug font-semibold tracking-[-0.015em] text-[#b9d6e2]">{area.blurb}</p>
      </div>
    </div>
  )
}

function MobileMenu({ onClose }) {
  const { pathname } = useLocation()
  return (
    <div className="menu-in fixed inset-x-0 top-12 bottom-0 z-40 overflow-y-auto bg-navy px-6 pt-4 pb-[calc(env(safe-area-inset-bottom)+96px)] text-white lg:hidden">
      <nav aria-label="All pages" className="mx-auto flex max-w-[560px] flex-col gap-7">
        {AREAS.map((area, a) => (
          <section key={area.id} className="flyout-item" style={{ '--i': a }}>
            <h2 className="mb-1.5 text-sm font-medium tracking-normal text-[#b9d6e2]">{area.label === 'Home' ? 'Overview' : area.label}</h2>
            <ul>
              {area.items.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={onClose}
                    aria-current={isCurrent(item, pathname) ? 'page' : undefined}
                    className="block py-1.5 text-[1.625rem] leading-tight font-semibold tracking-[-0.02em] text-white aria-[current=page]:text-sky"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="flyout-item flex flex-col gap-3 border-t border-white/15 pt-6" style={{ '--i': AREAS.length }}>
          <Link to={SETTINGS.to} onClick={onClose} className="text-lg font-semibold text-white">
            Settings
          </Link>
          <LanguagePill />
        </section>
      </nav>
    </div>
  )
}

export default function GlobalNav({ onOpenGlance }) {
  const { pathname } = useLocation()
  const [openArea, setOpenArea] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const ref = useRef(null)
  const hoverTimer = useRef(null)

  useEffect(() => {
    setOpenArea(null)
    setMenuOpen(false)
  }, [pathname])
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [menuOpen])
  useDismiss(Boolean(openArea), () => setOpenArea(null), ref)

  // Hover opens a panel after a short pause so a pointer passing over the bar does not flash it.
  const hoverOpen = (id) => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => setOpenArea(id), openArea ? 0 : 140)
  }
  const hoverClose = () => {
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => setOpenArea(null), 180)
  }
  const area = AREAS.find((a) => a.id === openArea)

  return (
    <div ref={ref} onMouseLeave={hoverClose} onMouseEnter={() => clearTimeout(hoverTimer.current)} className="sticky top-0 z-40 print:hidden">
      <header className="relative z-50 bg-navy text-white">
        <div className="mx-auto flex h-12 max-w-[1100px] items-center gap-3 px-4 lg:px-8">
          <Link to="/home" className="inline-flex items-center gap-2 text-white" aria-label="Sahayak home">
            <BrandMark small />
            <Wordmark />
          </Link>

          <nav aria-label="Main" className="mx-auto hidden h-full lg:block">
            <ul className="flex h-full items-center gap-1">
              {AREAS.map((a) => {
                const here = a.items.some((item) => isCurrent(item, pathname))
                return (
                  <li key={a.id} className="h-full" onMouseEnter={() => hoverOpen(a.id)}>
                    <button
                      type="button"
                      aria-expanded={openArea === a.id}
                      onClick={() => setOpenArea(openArea === a.id ? null : a.id)}
                      className={cx(
                        'flex h-full items-center gap-1 px-3.5 text-[0.8125rem] transition-colors',
                        here || openArea === a.id ? 'text-white' : 'text-white/75 hover:text-white'
                      )}
                    >
                      {a.label}
                      {here && <span aria-hidden="true" className="ml-1 h-1 w-1 rounded-full bg-sky" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <button
              type="button"
              onClick={onOpenGlance}
              className="press flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] text-white/85 hover:bg-white/10 hover:text-white"
            >
              <Icon name="fact_check" size={18} />
              <span className="max-sm:sr-only">At a glance</span>
            </button>
            <span className="hidden lg:block">
              <LanguagePill />
            </span>
            <AccountMenu />
            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="press flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden"
            >
              <Icon name={menuOpen ? 'close' : 'menu'} size={24} />
            </button>
          </div>
        </div>
      </header>
      {area && (
        <>
          <AreaFlyout area={area} onNavigate={() => setOpenArea(null)} />
          <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setOpenArea(null)} className="scrim-in fixed inset-0 top-12 z-30 hidden cursor-default bg-navy/35 lg:block" />
        </>
      )}
      {menuOpen && <MobileMenu onClose={() => setMenuOpen(false)} />}
    </div>
  )
}

// The strip under the bar: where you are, and the other pages in this area (Apple's product
// sub-nav). On phones its links scroll sideways.
export function SectionNav({ area }) {
  const { pathname } = useLocation()
  return (
    <div className="sticky top-12 z-30 border-b border-line bg-sheet print:hidden">
      <div className="mx-auto flex h-[52px] max-w-[1100px] items-center gap-6 px-4 lg:px-8">
        <p className="flex shrink-0 items-center gap-2 text-[1.3125rem] font-semibold tracking-[-0.02em] text-ink max-sm:text-lg">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--page-accent)' }} />
          {area.id === 'overview' ? 'Overview' : area.label}
        </p>
        {area.items.length > 1 && (
          <nav aria-label={`${area.label} pages`} className="-mr-4 ml-auto min-w-0 overflow-x-auto [scrollbar-width:none] lg:mr-0">
            <ul className="flex items-center gap-1 pr-4 lg:pr-0">
              {area.items.map((item) => (
                <li key={item.to} className="shrink-0">
                  <Link
                    to={item.to}
                    aria-current={isCurrent(item, pathname) ? 'page' : undefined}
                    className={cx(
                      'flex h-8 items-center rounded-full px-3 text-[0.8125rem] whitespace-nowrap transition-colors',
                      isCurrent(item, pathname) ? 'bg-[var(--page-tint)] font-semibold text-[var(--page-deep)]' : 'text-ink-2 hover:text-ink'
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  )
}
