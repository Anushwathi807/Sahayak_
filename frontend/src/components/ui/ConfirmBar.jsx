import { useEffect, useRef, useState } from 'react'
import Button from './Button'

// A full-width "are you sure?" strip, shown in its own row under the item it is about, so the
// question never has to squeeze into a narrow actions column. Escape cancels.
export default function ConfirmBar({ message, confirmLabel = 'Yes, delete', onConfirm, onCancel }) {
  const [busy, setBusy] = useState(false)
  const confirmRef = useRef(null)

  useEffect(() => {
    confirmRef.current?.focus()
  }, [])

  const confirm = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="group"
      aria-label={message}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) onCancel()
      }}
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-attention-tint py-2 pr-2 pl-3.5"
    >
      <p className="text-sm font-semibold text-attention-ink">{message}</p>
      <span className="flex items-center gap-3">
        <Button ref={confirmRef} variant="danger" size="sm" onClick={confirm} loading={busy} loadingLabel="Deleting">
          {confirmLabel}
        </Button>
        <Button variant="quiet" size="sm" onClick={onCancel} disabled={busy}>
          Keep it
        </Button>
      </span>
    </div>
  )
}
