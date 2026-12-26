import { useEffect, useState } from 'react'
import Icon from '../ui/Icon'

// Shown while the device has no internet: what still works, and what has to wait.
export default function OfflineBanner() {
  const [offline, setOffline] = useState(() => navigator.onLine === false)
  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  if (!offline) return null
  return (
    <p role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-[#fde68a] bg-caution-tint px-3.5 py-2.5 text-sm font-medium text-caution print:hidden">
      <Icon name="cloud_off" size={20} className="mt-px shrink-0" />
      You are offline. Your weekly plan and the saved items you opened before still work. Making something new needs the internet.
    </p>
  )
}
