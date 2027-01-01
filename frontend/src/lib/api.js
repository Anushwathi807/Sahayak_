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
    return new ApiError('That file is too large. Use a file under 10 MB.', 413)
  }
  return new ApiError(detail || `The server could not complete this (error ${res.status}).`, res.status)
}

const UNREACHABLE = 'The Sahayak server is not reachable. Check that the backend is running, then try again.'
const OFFLINE = 'You are offline. Saved items you opened before still work; making something new needs the internet.'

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
    let res
    try {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
    } catch {
      throw new ApiError(isOffline() ? OFFLINE : UNREACHABLE, 0)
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
