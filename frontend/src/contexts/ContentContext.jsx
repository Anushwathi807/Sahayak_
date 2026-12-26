import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readJSON, removeKey, writeJSON } from '../lib/storage'
import { useAuth } from './AuthContext'

// Everything a teacher makes is saved to their account through the backend (/content), so it
// follows them to any device. The list holds summaries only; a full item loads when opened.
// Before this, items lived in this browser only; they are moved to the account on first load.
const legacyKey = (uid) => `sahayak.history.${uid}`
// The open item's id, kept for this tab, so reloading a page reopens what was on screen.
const OPEN_KEY = 'sahayak.open'

const toEntry = (item) => ({ id: item.id, kind: item.kind, request: item.request, result: item.result, createdAt: item.created_at })

async function moveBrowserHistoryToAccount(api, uid) {
  const local = readJSON(localStorage, legacyKey(uid), [])
  if (!local.length) return
  const kept = []
  // Oldest first, keeping each item's original date.
  for (const entry of [...local].reverse()) {
    try {
      await api.post('/content', { kind: entry.kind, request: entry.request, result: entry.result, created_at: entry.createdAt })
    } catch {
      kept.unshift(entry)
    }
  }
  if (kept.length) writeJSON(localStorage, legacyKey(uid), kept)
  else removeKey(localStorage, legacyKey(uid))
}

// Opening an item online keeps a copy for offline use (public/sw.js). The newest few are fetched
// quietly once per session too, so they open offline even if the teacher never opened them here.
const OFFLINE_WARM = 8
function warmOfflineCopies(api, list) {
  if (!import.meta.env.PROD || !navigator.serviceWorker?.controller || readJSON(sessionStorage, 'sahayak.warmed', false)) return
  writeJSON(sessionStorage, 'sahayak.warmed', true)
  setTimeout(() => {
    list.slice(0, OFFLINE_WARM).forEach((item) => api.get(`/content/${item.id}`).catch(() => {}))
  }, 4000)
}

const ContentContext = createContext(null)

export function ContentProvider({ children }) {
  const { user, loading: authLoading, api } = useAuth()
  const [current, setCurrentState] = useState(null) // { id, kind, request, result, createdAt, pending? }
  const [history, setHistory] = useState([]) // [{ id, kind, title, language, created_at }]
  const [status, setStatus] = useState('idle') // idle | loading | ready | error
  const [loadError, setLoadError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [saveError, setSaveError] = useState('')
  const currentRef = useRef(null)

  const setCurrent = useCallback((entry) => {
    currentRef.current = entry
    setCurrentState(entry)
    if (!entry) removeKey(sessionStorage, OPEN_KEY)
    else if (!entry.pending) writeJSON(sessionStorage, OPEN_KEY, entry.id)
  }, [])

  const refreshHistory = useCallback(async () => {
    setStatus('loading')
    setLoadError('')
    try {
      const list = await api.get('/content')
      setHistory(list)
      setStatus('ready')
      warmOfflineCopies(api, list)
    } catch (err) {
      setLoadError(err.message)
      setStatus('error')
    }
  }, [api])

  useEffect(() => {
    if (authLoading) return // keep the open-item id until we know who is signed in
    if (!user) {
      setCurrent(null)
      setHistory([])
      setStatus('idle')
      return
    }
    let cancelled = false
    const openId = readJSON(sessionStorage, OPEN_KEY, null)
    if (openId) {
      setRestoring(true)
      api
        .get(`/content/${openId}`)
        .then((item) => {
          if (!cancelled && !currentRef.current) setCurrent(toEntry(item))
        })
        .catch(() => removeKey(sessionStorage, OPEN_KEY))
        .finally(() => {
          if (!cancelled) setRestoring(false)
        })
    }
    moveBrowserHistoryToAccount(api, user.uid)
      .catch(() => {})
      .then(() => {
        if (!cancelled) refreshHistory()
      })
    return () => {
      cancelled = true
    }
  }, [user, authLoading, api, setCurrent, refreshHistory])

  // A new piece of content opens at once and is saved in the background.
  const addContent = useCallback(
    (kind, request, result) => {
      const entry = { id: `pending-${Date.now()}`, kind, request, result, createdAt: Date.now(), pending: true }
      setCurrent(entry)
      setSaveError('')
      api
        .post('/content', { kind, request, result })
        .then(async (summary) => {
          setHistory((list) => [summary, ...list.filter((e) => e.id !== summary.id)])
          const open = currentRef.current
          if (open?.id !== entry.id) return
          setCurrent({ ...open, id: summary.id, pending: false })
          // Revised while it was still saving: store the newest version too.
          if (open.result !== result) {
            const revised = await api.put(`/content/${summary.id}`, { result: open.result })
            setHistory((list) => list.map((e) => (e.id === revised.id ? revised : e)))
          }
        })
        .catch((err) => setSaveError(`This was not saved to your library: ${err.message}`))
      return entry
    },
    [api, setCurrent]
  )

  // A revision (simplify, translate, edit, regenerate) replaces the open item in place.
  const reviseCurrent = useCallback(
    (result) => {
      const open = currentRef.current
      if (!open) return
      setCurrent({ ...open, result })
      if (open.pending) return // addContent stores the newest version once its save finishes
      api
        .put(`/content/${open.id}`, { result })
        .then((summary) => setHistory((list) => list.map((e) => (e.id === summary.id ? summary : e))))
        .catch((err) => setSaveError(`Your change was not saved: ${err.message}`))
    },
    [api, setCurrent]
  )

  const openEntry = useCallback(
    async (entry) => {
      const full = entry.result ? entry : toEntry(await api.get(`/content/${entry.id}`))
      setCurrent(full)
      return full
    },
    [api, setCurrent]
  )

  const removeEntry = useCallback(
    async (id) => {
      await api.del(`/content/${id}`)
      setHistory((list) => list.filter((e) => e.id !== id))
      if (currentRef.current?.id === id) setCurrent(null)
    },
    [api, setCurrent]
  )

  const clearHistory = useCallback(async () => {
    await api.del('/content')
    setHistory([])
    setCurrent(null)
  }, [api, setCurrent])

  const value = useMemo(
    () => ({
      current,
      history,
      status,
      loadError,
      restoring,
      saveError,
      addContent,
      reviseCurrent,
      openEntry,
      removeEntry,
      clearHistory,
      refreshHistory,
    }),
    [current, history, status, loadError, restoring, saveError, addContent, reviseCurrent, openEntry, removeEntry, clearHistory, refreshHistory]
  )

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>
}

export function useContent() {
  const ctx = useContext(ContentContext)
  if (!ctx) throw new Error('useContent must be used within ContentProvider')
  return ctx
}
