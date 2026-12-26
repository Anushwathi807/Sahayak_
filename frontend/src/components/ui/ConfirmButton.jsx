import { useEffect, useRef, useState } from 'react'
import Button from './Button'

// Two-step destructive action: the first click asks, the second does it. No browser dialogs.
export default function ConfirmButton({ label, confirmLabel, question, onConfirm, size = 'sm', disabled, 'aria-label': ariaLabel }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const confirmRef = useRef(null)

  useEffect(() => {
    if (asking) confirmRef.current?.focus()
  }, [asking])

  if (!asking) {
    return (
      <Button variant="danger" size={size} disabled={disabled} aria-label={ariaLabel} onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  }

  const confirm = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2" role="group" aria-label={question || confirmLabel}>
      {question && <span className="text-sm font-semibold text-attention-ink">{question}</span>}
      <Button ref={confirmRef} variant="danger" size={size} onClick={confirm} loading={busy} loadingLabel="Deleting">
        {confirmLabel}
      </Button>
      <Button variant="quiet" size={size} onClick={() => setAsking(false)} disabled={busy}>
        Keep it
      </Button>
    </span>
  )
}
