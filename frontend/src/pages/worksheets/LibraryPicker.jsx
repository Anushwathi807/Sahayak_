import { useEffect, useState } from 'react'
import Button, { ButtonLink } from '../../components/ui/Button'
import { EmptyState, Notice, SkeletonRows } from '../../components/ui/Feedback'
import Icon from '../../components/ui/Icon'
import { useAuth } from '../../contexts/AuthContext'
import { cx } from '../../lib/cx'

// "Choose from Library": pick a whole folder or individual materials; the worksheet's subject,
// topics and lesson text are filled in from them.
export default function LibraryPicker({ onPicked, onClose }) {
  const { api } = useAuth()
  const [folders, setFolders] = useState(null)
  const [materials, setMaterials] = useState(null)
  const [open, setOpen] = useState(null)
  const [checked, setChecked] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.get('/library/folders'), api.get('/library/materials')])
      .then(([f, m]) => {
        setFolders(f)
        setMaterials(m)
      })
      .catch((err) => {
        setError(err.message)
        setFolders([])
        setMaterials([])
      })
  }, [api])

  const use = async (body) => {
    setBusy(true)
    setError('')
    try {
      onPicked(await api.post('/library/worksheet-source', body))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  const toggle = (id) => {
    const next = new Set(checked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChecked(next)
  }

  const groups = folders && materials ? [...folders.map((f) => ({ ...f, items: materials.filter((m) => m.folder_id === f.id) })), { id: '', name: 'Not in a folder', items: materials.filter((m) => !m.folder_id) }].filter((g) => g.items.length) : null

  return (
    <div className="sheet-rise rounded-md border border-line bg-sheet p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Choose from your Library</h3>
          <p className="text-xs text-ink-2">Use a whole folder, or tick the materials you want.</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="press rounded-full p-1 text-ink-2 hover:bg-surface-2">
          <Icon name="close" size={20} />
        </button>
      </div>
      {error && <Notice tone="error" className="mb-2">{error}</Notice>}
      {groups === null ? (
        <SkeletonRows rows={3} />
      ) : groups.length === 0 ? (
        <EmptyState icon="folder_open" title="No materials yet" action={<ButtonLink to="/library" size="sm" variant="secondary">Open the Library</ButtonLink>}>
          Add textbook pages or notes to your Library first.
        </EmptyState>
      ) : (
        <ul className="flex max-h-[360px] flex-col gap-1 overflow-y-auto">
          {groups.map((g) => (
            <li key={g.id || 'unfiled'} className="rounded-[12px] border border-rule">
              <div className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpen(open === g.id ? null : g.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open === g.id}>
                  <Icon name={open === g.id ? 'folder_open' : 'folder'} size={20} className="text-[var(--page-accent)]" />
                  <span className="truncate font-medium">{g.name}</span>
                  <span className="text-xs text-ink-2">{g.items.length}</span>
                </button>
                {g.id && (
                  <Button size="sm" variant="secondary" onClick={() => use({ folder_id: g.id })} disabled={busy}>
                    Use folder
                  </Button>
                )}
              </div>
              {open === g.id && (
                <ul className="border-t border-rule px-3 py-1">
                  {g.items.map((m) => (
                    <li key={m.id}>
                      <label className={cx('flex cursor-pointer items-center gap-2.5 rounded-[8px] px-1 py-1.5 hover:bg-surface')}>
                        <input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={checked.has(m.id)} onChange={() => toggle(m.id)} />
                        <span className="min-w-0 truncate text-sm">{m.title}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {checked.size > 0 && (
        <div className="mt-3 border-t border-rule pt-3">
          <Button size="sm" icon="check" onClick={() => use({ material_ids: [...checked] })} loading={busy} loadingLabel="Filling in">
            Use {checked.size} selected
          </Button>
        </div>
      )}
    </div>
  )
}
