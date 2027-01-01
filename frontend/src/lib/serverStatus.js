// Whether the Sahayak backend is answering, shared by the whole app.
// A free host (Render) puts the backend to sleep when nobody uses it; the first request then
// takes about a minute while it starts. Instead of failing, requests wait here: /health is asked
// every few seconds until the server answers, then the waiting request carries on by itself.

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000'
const PROBE_TIMEOUT_MS = 8000
const PROBE_EVERY_MS = 4000
const GIVE_UP_AFTER_MS = 3 * 60 * 1000

// 'unknown' before the first check, then 'online' | 'waking' | 'down'
let state = 'unknown'
const listeners = new Set()
let waking = null

function set(next) {
  if (next === state) return
  state = next
  listeners.forEach((fn) => fn())
}

export const getServerState = () => state

export function subscribeServerState(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function probe() {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), cache: 'no-store' })
    return res.ok
  } catch {
    return false
  }
}

// Resolves true once the server answers, false after about three minutes.
// Several callers share one wait, so the server is asked once every few seconds, not per request.
export function wakeServer() {
  if (waking) return waking
  waking = (async () => {
    set('waking')
    const until = Date.now() + GIVE_UP_AFTER_MS
    while (Date.now() < until) {
      if (navigator.onLine === false) break
      if (await probe()) {
        set('online')
        return true
      }
      await sleep(PROBE_EVERY_MS)
    }
    set('down')
    return false
  })().finally(() => {
    waking = null
  })
  return waking
}

// A quick look (on page load and when the tab comes back into focus). Starts waiting if needed.
export async function checkServer() {
  if (navigator.onLine === false) return
  if (await probe()) set('online')
  else wakeServer()
}

export const isLocalServer = /localhost|127\.0\.0\.1/.test(API_BASE)
