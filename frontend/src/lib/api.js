import { wakeServer } from './serverStatus'

export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000'

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

function detailText(payload) {
  const detail = payload?.detail
  if (typeof detail === 'string') return detail
  // Pydantic prefixes custom validator messages with "Value error, ".
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, '')
  return null
}

async function toError(res) {
  const payload = await res.json().catch(() => null)
  const detail = detailText(payload)
  if (res.status === 503) {
    return new ApiError("Sahayak's AI service is busy right now. Wait a few seconds and try again.", 503)
  }
  if (res.status === 401 || res.status === 403) {
    return new ApiError('Your sign-in has expired. Sign out and sign in again.', res.status)
  }
  if (res.status === 413) {
    return new ApiError('That file is too large. Use a file under 50 MB.', 413)
  }
  return new ApiError(detail || `The server could not complete this (error ${res.status}).`, res.status)
}

const UNREACHABLE = 'The Sahayak server is not responding. Check your internet connection and try again in a minute.'
const OFFLINE = 'You are offline. Saved items you opened before still work; making something new needs the internet.'

// Sahayak's own errors are JSON. A 502/503/504 that is not JSON comes from the host's gateway
// while the backend is asleep or restarting after a deploy.
function isHostWaking(res) {
  return [502, 503, 504].includes(res.status) && !(res.headers.get('content-type') || '').includes('application/json')
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

export function createApi(getToken) {
  async function send(path, init = {}) {
    let token = null
    try {
      token = await getToken()
    } catch (err) {
      // Offline with an expired sign-in: saved answers can still come from the offline copy.
      if (!isOffline() || (init.method && init.method !== 'GET')) throw err
    }
    const request = () =>
      fetch(`${API_BASE}${path}`, {
        ...init,
        headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
    let res
    try {
      res = await request()
    } catch {
      if (isOffline()) throw new ApiError(OFFLINE, 0)
      res = null
    }
    // No answer at all, or the host's own "starting up" page: the backend is asleep or starting.
    // Wait for it, then send the request once more. The first try never reached Sahayak, so
    // sending it again cannot make anything twice.
    if (res === null || isHostWaking(res)) {
      if (!(await wakeServer())) throw new ApiError(UNREACHABLE, 0)
      try {
        res = await request()
      } catch {
        throw new ApiError(isOffline() ? OFFLINE : UNREACHABLE, 0)
      }
    }
    if (!res.ok) throw await toError(res)
    return res
  }

  return {
    async get(path) {
      return (await send(path)).json()
    },
    async post(path, body) {
      const res = await send(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return res.json()
    },
    async patch(path, body) {
      const res = await send(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return res.json()
    },
    async put(path, body) {
      const res = await send(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return res.json()
    },
    // DELETE endpoints answer 204 with no body.
    async del(path) {
      await send(path, { method: 'DELETE' })
    },
    async upload(path, formData) {
      return (await send(path, { method: 'POST', body: formData })).json()
    },
    async getBlob(path) {
      return (await send(path)).blob()
    },
    async download(path, body) {
      const res = await send(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return res.blob()
    },
  }
}

export async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`)
    return res.ok
  } catch {
    return false
  }
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
