import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { areaFor } from '../../lib/nav'
import { readJSON, writeJSON } from '../../lib/storage'
import AtAGlanceDialog from '../glance/AtAGlanceDialog'
import { isLocalServer, wakeServer } from '../../lib/serverStatus'
import Button from '../ui/Button'
import { Notice } from '../ui/Feedback'
import { useServerState } from '../../hooks/useServerState'
import GlobalNav, { SectionNav } from './GlobalNav'
import OfflineBanner from './OfflineBanner'
import TabBar from './TabBar'

function ServerBanner() {
  const state = useServerState()
  if (navigator.onLine === false || state === 'online' || state === 'unknown') return null
  if (state === 'waking') {
    return (
      <Notice tone="info" className="mb-6">
        Sahayak is starting up. After a quiet spell this takes about a minute; anything you asked for
        carries on by itself.
      </Notice>
    )
  }
  return (
    <Notice
      tone="error"
      className="mb-6"
      action={
        <Button size="sm" variant="secondary" icon="refresh" onClick={() => wakeServer()}>
          Try again
        </Button>
      }
    >
      {isLocalServer
        ? 'The Sahayak server is not reachable. Start the backend, then try again.'
        : 'The Sahayak server is not responding. Check your internet connection, then try again.'}
    </Notice>
  )
}

// The signed-in frame, Apple-style: a solid navy bar with drop-down areas, a white strip naming
// the area you are in, and the page on a calm mist canvas. Phones add a tab bar at the bottom.
export default function AppShell() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [glanceOpen, setGlanceOpen] = useState(false)
  const area = areaFor(pathname)

  // The first visit to Home in a browser session opens At a glance.
  useEffect(() => {
    if (!user || pathname !== '/home') return
    const key = `sahayak.glanceSeen.${user.uid}`
    if (!readJSON(sessionStorage, key, false)) {
      writeJSON(sessionStorage, key, true)
      setGlanceOpen(true)
    }
  }, [user, pathname])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const openGlance = useCallback(() => setGlanceOpen(true), [])

  return (
    <div
      className="min-h-screen bg-chrome"
      style={{ '--page-accent': area.theme.accent, '--page-deep': area.theme.deep, '--page-tint': area.theme.tint }}
    >
      <a
        href="#main"
        className="fixed top-2 left-2 z-[60] -translate-y-[200%] rounded-full bg-brand px-4 py-2 font-semibold text-white focus:translate-y-0"
      >
        Skip to content
      </a>
      <GlobalNav onOpenGlance={openGlance} />
      <SectionNav area={area} />
      <main
        id="main"
        className="px-4 pt-7 pb-[calc(env(safe-area-inset-bottom)+96px)] md:px-8 md:pt-10 lg:pb-20 print:p-0"
      >
        <div key={pathname} className="page-enter mx-auto max-w-[1100px]">
          <p className="mb-3 hidden border-b border-[#999] pb-1 text-[0.8rem] text-[#444] print:flex print:justify-between">
            <span>Sahayak</span>
            <span>{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </p>
          <OfflineBanner />
          <ServerBanner />
          <Outlet context={{ openGlance }} />
        </div>
      </main>
      <TabBar />
      <AtAGlanceDialog open={glanceOpen} onClose={() => setGlanceOpen(false)} />
    </div>
  )
}
