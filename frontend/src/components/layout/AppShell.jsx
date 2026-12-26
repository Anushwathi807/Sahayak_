import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { pageThemeFor } from '../../lib/pageTheme'
import { readJSON, writeJSON } from '../../lib/storage'
import useSwipeClose from '../../hooks/useSwipeClose'
import AtAGlanceDialog from '../glance/AtAGlanceDialog'
import Icon from '../ui/Icon'
import Masthead from './Masthead'
import OfflineBanner from './OfflineBanner'
import SideNav from './SideNav'

export default function AppShell() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [navOpen, setNavOpen] = useState(false)
  const [glanceOpen, setGlanceOpen] = useState(false)

  // Each page carries its own accent: the header mark, panel ticks and current step read these.
  const theme = pageThemeFor(pathname)

  // A flick to the left closes the phone drawer, like any native sheet.
  const drawerSwipe = useSwipeClose(() => setNavOpen(false), { axis: 'x', towards: -1 })

  // The first visit to Home in a browser session opens At a glance.
  useEffect(() => {
    if (!user || pathname !== '/home') return
    const key = `sahayak.glanceSeen.${user.uid}`
    if (!readJSON(sessionStorage, key, false)) {
      writeJSON(sessionStorage, key, true)
      setGlanceOpen(true)
    }
  }, [user, pathname])

  useEffect(() => setNavOpen(false), [pathname])

  useEffect(() => {
    if (!navOpen) return
    const onKey = (e) => e.key === 'Escape' && setNavOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navOpen])

  const openGlance = useCallback(() => setGlanceOpen(true), [])

  return (
    <div
      className="min-h-screen bg-chrome"
      style={{ '--page-accent': theme.accent, '--page-deep': theme.deep, '--page-tint': theme.tint }}
    >
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-[200%] rounded-full bg-brand px-4 py-2 font-semibold text-white focus:translate-y-0"
      >
        Skip to content
      </a>
      {/* The pale frame: a sidebar from 1024px, the top bar above the white sheet. */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[232px] overflow-y-auto bg-chrome lg:block print:hidden">
        <SideNav />
      </aside>
      {navOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" {...drawerSwipe}>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
            className="absolute inset-0 bg-ink/45"
          />
          <aside className="sheet-rise absolute inset-y-0 left-0 w-[300px] overflow-y-auto bg-chrome">
            <div className="flex justify-end px-3 pt-3">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setNavOpen(false)}
                className="press flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-surface-2"
              >
                <Icon name="close" size={24} />
              </button>
            </div>
            <SideNav onNavigate={() => setNavOpen(false)} />
          </aside>
        </div>
      )}
      <div className="lg:ml-[232px] print:ml-0">
        <Masthead onOpenNav={() => setNavOpen(true)} onOpenGlance={openGlance} />
        <main
          id="main"
          className="relative min-h-[calc(100vh_-_56px)] bg-sheet px-4 pt-5 pb-12 md:px-7 md:pt-7 md:pb-14 lg:mr-2 lg:mb-2 lg:min-h-[calc(100vh_-_72px)] lg:rounded-2xl lg:border lg:border-line lg:px-10 lg:pt-8 lg:pb-16 print:m-0 print:border-0 print:p-0"
        >
          {/* The sheet's hairline in this page's accent, then the page settling in on change. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 hidden h-[3px] rounded-t-2xl lg:block print:hidden"
            style={{ background: 'var(--page-accent)' }}
          />
          <div key={pathname} className="page-enter mx-auto max-w-[1100px]">
            <OfflineBanner />
            <Outlet context={{ openGlance }} />
          </div>
        </main>
      </div>
      <AtAGlanceDialog open={glanceOpen} onClose={() => setGlanceOpen(false)} />
    </div>
  )
}
