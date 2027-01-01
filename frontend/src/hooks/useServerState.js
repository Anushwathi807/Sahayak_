import { useEffect, useSyncExternalStore } from 'react'
import { checkServer, getServerState, subscribeServerState } from '../lib/serverStatus'

// 'unknown' | 'online' | 'waking' | 'down', shared with every request (see lib/serverStatus.js).
export function useServerState() {
  const state = useSyncExternalStore(subscribeServerState, getServerState)
  useEffect(() => {
    checkServer()
    window.addEventListener('focus', checkServer)
    return () => window.removeEventListener('focus', checkServer)
  }, [])
  return state
}

// true / false / null (not checked yet), for places that only need a yes or no.
export function useServerOnline() {
  const state = useServerState()
  return state === 'online' ? true : state === 'unknown' ? null : false
}
