import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../../components/ui/Button'
import ConfirmBar from '../../components/ui/ConfirmBar'
import { EmptyState, Notice, SkeletonRows } from '../../components/ui/Feedback'
import { Input, Select, TextArea } from '../../components/ui/Field'
import Icon from '../../components/ui/Icon'
import IconButton from '../../components/ui/IconButton'
import { useAuth } from '../../contexts/AuthContext'
import { cx } from '../../lib/cx'
import AddMaterial from './AddMaterial'

const ALL = '__all'
const UNFILED = '__unfiled'
const SOURCE_ICONS = { scan: 'image', pdf: 'picture_as_pdf', word: 'description', excel: 'table_chart', text: 'notes' }
const when = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

// The teacher's original upload: photos and PDFs show here; other files can be opened or saved.
function OriginalFile({ material }) {
  const { api } = useAuth()
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const isImage = material.file_type.startsWith('image/')
  const isPdf = material.file_type === 'application/pdf'

  useEffect(() => {
    let made = ''
    let off = false
    api
      .getBlob(`/library/materials/${material.id}/file`)
      .then((blob) => {
        if (off) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      })
      .catch((err) => !off && setError(err.message))
    return () => {
      off = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [api, material.id, attempt])

  const save = () => {
    const a = document.createElement('a')
    a.href = url
    a.download = material.file_name || material.title
    a.click()
  }

  if (error) {
    // The daily allowance message already says when it comes back; retrying would not help.
    const allowance = /allowance/i.test(error)
    return (
      <Notice
        tone="caution"
        action={
          allowance ? null : (
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={() => {
                setError('')
                setAttempt((a) => a + 1)
              }}
            >
              Try again
            </Button>
          )
        }
      >
        {allowance ? error : `The original file could not be opened. ${error}`}
      </Notice>
    )
  }
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-[12px] border border-line bg-sheet">
        {!url ? (
          <SkeletonRows rows={3} className="w-full p-4" />
        ) : isImage ? (
          <img src={url} alt={`Uploaded file: ${material.title}`} className="max-h-[560px] w-full object-contain" />
        ) : isPdf ? (
          <iframe src={url} title={`Uploaded PDF: ${material.title}`} className="h-[560px] w-full border-0" />
        ) : (
          <span className="flex flex-col items-center gap-2 p-6 text-center text-sm text-ink-2">
            <Icon name={SOURCE_ICONS[material.source] ?? 'description'} size={40} className="text-[var(--page-accent)]" />
            {material.file_name}
          </span>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
        <span className="min-w-0 truncate">
          {material.file_name} · {sizeLabel(material.file_size)}
        </span>
        {url && (
          <span className="flex gap-1">
            {(isImage || isPdf) && (
              <Button size="sm" variant="quiet" icon="open_in_new" onClick={() => window.open(url, '_blank')}>
                Open full size
              </Button>
            )}
            <Button size="sm" variant="quiet" icon="download" onClick={save}>
              Save a copy
            </Button>
          </span>
        )}
      </figcaption>
    </figure>
  )
}

// Opens a material: the uploaded file, a short description of what it contains, and the text
// Sahayak read from it, which the teacher can correct. Rename and move live here too.
function MaterialDetail({ id, folders, onChanged, onClose }) {
  const { api } = useAuth()
  const [m, setM] = useState(null)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let off = false
    api
      .get(`/library/materials/${id}`)
      .then((data) => {
        if (off) return
        setM(data)
        setDraft({ title: data.title, text: data.text, folder: data.folder_id ?? '' })
      })
      .catch((err) => !off && setError(err.message))
    return () => {
      off = true
    }
  }, [api, id])

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const body = { title: draft.title.trim(), text: draft.text }
      if ((draft.folder || null) !== (m.folder_id || null)) Object.assign(body, { folder_id: draft.folder || null, move: true })
      const saved = await api.patch(`/library/materials/${id}`, body)
      setM(saved)
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !m) return <Notice tone="error">{error}</Notice>
  if (!m || !draft) return <SkeletonRows rows={4} />
  const dirty = draft.title !== m.title || draft.text !== m.text || (draft.folder || null) !== (m.folder_id || null)
  const hasFile = Boolean(m.file_type)
  return (
    <div className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4">
      <div className={cx('grid grid-cols-1 gap-4', hasFile && 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
        {hasFile && <OriginalFile material={m} />}
        <div className="flex flex-col gap-3">
          <div className="rounded-[12px] bg-sheet p-4">
            <h4 className="text-xs font-semibold tracking-[0.02em] text-ink-2 uppercase">What is in it</h4>
            <p className="mt-1.5 text-base leading-relaxed">{m.summary || 'No description yet. It is added to new uploads automatically.'}</p>
            {(m.subject || m.topics.length > 0) && (
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Subject and topics">
                {m.subject && <li className="rounded-full bg-[var(--page-tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--page-deep)]">{m.subject}</li>}
                {m.topics.map((t) => (
                  <li key={t} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs">
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Input aria-label="Name" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <Select aria-label="Folder" value={draft.folder} onChange={(e) => setDraft({ ...draft, folder: e.target.value })}>
            <option value="">Not in a folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <details className="rounded-[12px] bg-sheet px-4 py-3" open={!hasFile}>
        <summary className="cursor-pointer text-sm font-semibold">Text Sahayak read from it ({Math.max(1, Math.round(m.characters / 1000))}k characters)</summary>
        <p className="mt-1 mb-2 text-xs text-ink-2">Worksheets and answers use this text. Correct any misread words here.</p>
        <TextArea aria-label="Text" rows={10} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className="font-[inherit] leading-relaxed" />
      </details>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon="save" onClick={save} loading={busy} loadingLabel="Saving" disabled={!dirty || !draft.title.trim() || !draft.text.trim()}>
          Save changes
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  )
}

function FolderButton({ id, name, count, icon, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-current={selected === id ? 'true' : undefined}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[0.9375rem] transition-colors',
        selected === id ? 'bg-[var(--page-tint)] font-semibold text-[var(--page-deep)]' : 'text-ink hover:bg-surface-2'
      )}
    >
      <Icon name={icon} size={20} filled={selected === id} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="text-xs text-ink-2 tabular-nums">{count}</span>
    </button>
  )
}

export default function MaterialsLibrary() {
  const { api } = useAuth()
  const navigate = useNavigate()
  const [folders, setFolders] = useState(null)
  const [materials, setMaterials] = useState(null)
  const [selected, setSelected] = useState(ALL)
  const [checked, setChecked] = useState(new Set())
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [newFolder, setNewFolder] = useState('')
  const [renaming, setRenaming] = useState(null) // { id, name }
  const [confirm, setConfirm] = useState(null) // { type: 'folder' | 'material', id, name }
  const [error, setError] = useState('')
  const [makingSheet, setMakingSheet] = useState(false)
  const [warning, setWarning] = useState('')

  const load = useCallback(async () => {
    try {
      const [f, m] = await Promise.all([api.get('/library/folders'), api.get('/library/materials')])
      setFolders(f)
      setMaterials(m)
    } catch (err) {
      setError(err.message)
      setFolders((x) => x ?? [])
      setMaterials((x) => x ?? [])
    }
  }, [api])

  useEffect(() => {
    load()
  }, [load])

  const folder = folders?.find((f) => f.id === selected) ?? null
  const shown = useMemo(() => {
    if (!materials) return null
    if (selected === ALL) return materials
    if (selected === UNFILED) return materials.filter((m) => !m.folder_id)
    return materials.filter((m) => m.folder_id === selected)
  }, [materials, selected])
  const folderName = (id) => folders?.find((f) => f.id === id)?.name

  const createFolder = async (e) => {
    e.preventDefault()
    if (!newFolder.trim()) return
    setError('')
    try {
      const f = await api.post('/library/folders', { name: newFolder.trim() })
      setNewFolder('')
      await load()
      setSelected(f.id)
    } catch (err) {
      setError(err.message)
    }
  }

  const renameFolder = async () => {
    if (!renaming.name.trim()) return
    setError('')
    try {
      await api.patch(`/library/folders/${renaming.id}`, { name: renaming.name.trim() })
      setRenaming(null)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const remove = async (withMaterials = false) => {
    setError('')
    try {
      if (confirm.type === 'folder') {
        await api.del(`/library/folders/${confirm.id}${withMaterials ? '?delete_materials=true' : ''}`)
        if (selected === confirm.id) setSelected(ALL)
      } else {
        await api.del(`/library/materials/${confirm.id}`)
        if (openId === confirm.id) setOpenId(null)
      }
      setConfirm(null)
      setChecked(new Set())
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  // Builds the worksheet source on the server and opens the worksheet page already filled in.
  const makeWorksheet = async (body) => {
    setMakingSheet(true)
    setError('')
    try {
      const src = await api.post('/library/worksheet-source', body)
      navigate('/worksheets', {
        state: {
          prefill: { subject: src.subject, topics: src.topics, summary: src.summary },
          notice: `Filled in from your Library: ${src.materials.slice(0, 3).join(', ')}${src.materials.length > 3 ? ` and ${src.materials.length - 3} more` : ''}.${src.trimmed ? ' Long materials were shortened to fit.' : ''} Choose the grades next.`,
        },
      })
    } catch (err) {
      setError(err.message)
      setMakingSheet(false)
    }
  }

  const toggle = (id) => {
    const next = new Set(checked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChecked(next)
  }

  const select = (id) => {
    setSelected(id)
    setChecked(new Set())
    setOpenId(null)
  }
  const folderProps = { selected, onSelect: select }


  return (
    <section aria-labelledby="materials-title" className="rounded-md border border-line bg-sheet">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 md:px-6 md:pt-6">
        <div>
          <h2 id="materials-title" className="text-xl font-semibold tracking-[-0.018em]">
            My materials
          </h2>
          <p className="mt-1 text-sm text-ink-2 md:text-base">Textbook pages, notes and question banks, sorted into folders by subject.</p>
        </div>
        <Button icon="add" onClick={() => setAdding(true)} disabled={adding}>
          Add material
        </Button>
      </div>

      {error && <Notice tone="error" className="mx-5 mt-4 md:mx-6">{error}</Notice>}

      <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-[240px_minmax(0,1fr)] md:p-6">
        {/* Folders */}
        <nav aria-label="Folders" className="flex flex-col gap-1 md:border-r md:border-rule md:pr-4">
          {folders === null ? (
            <SkeletonRows rows={3} />
          ) : (
            <>
              <FolderButton id={ALL} name="All materials" count={materials?.length ?? 0} icon="folder_copy" {...folderProps} />
              {folders.map((f) =>
                renaming?.id === f.id ? (
                  <form
                    key={f.id}
                    onSubmit={(e) => {
                      e.preventDefault()
                      renameFolder()
                    }}
                    className="flex items-center gap-1"
                  >
                    <Input autoFocus aria-label="Folder name" value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} className="h-9" onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)} />
                    <IconButton icon="check" label="Save name" type="submit" />
                  </form>
                ) : (
                  <FolderButton key={f.id} id={f.id} name={f.name} count={f.materials} icon="folder" {...folderProps} />
                )
              )}
              {materials?.some((m) => !m.folder_id) && (
                <FolderButton id={UNFILED} name="Not in a folder" count={materials.filter((m) => !m.folder_id).length} icon="folder_off" {...folderProps} />
              )}
              <form onSubmit={createFolder} className="mt-2 flex items-center gap-1">
                <Input aria-label="New folder name" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="New folder, e.g. Science" className="h-10" maxLength={60} />
                <IconButton icon="create_new_folder" label="Create folder" type="submit" disabled={!newFolder.trim()} />
              </form>
            </>
          )}
        </nav>

        {/* Materials */}
        <div className="flex min-w-0 flex-col gap-3">
          {folder && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Icon name="folder_open" size={22} className="text-[var(--page-accent)]" />
                {folder.name}
              </h3>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="secondary" icon="assignment" onClick={() => makeWorksheet({ folder_id: folder.id })} disabled={!shown?.length} loading={makingSheet} loadingLabel="Opening">
                  Worksheet from this folder
                </Button>
                <IconButton icon="edit" label={`Rename ${folder.name}`} onClick={() => setRenaming({ id: folder.id, name: folder.name })} />
                <IconButton icon="delete" tone="danger" label={`Delete ${folder.name}`} onClick={() => setConfirm({ type: 'folder', id: folder.id, name: folder.name })} />
              </div>
            </div>
          )}
          {confirm?.type === 'folder' && (
            <div className="flex flex-col gap-2">
              <ConfirmBar
                message={`Delete the folder "${confirm.name}"? Its materials move to "Not in a folder".`}
                confirmLabel="Delete folder"
                onConfirm={() => remove(false)}
                onCancel={() => setConfirm(null)}
              />
              {folder?.materials > 0 && (
                <button type="button" onClick={() => remove(true)} className="self-start text-sm text-attention underline">
                  Delete the folder and its {folder.materials} materials instead
                </button>
              )}
            </div>
          )}

          {adding && (
            <AddMaterial
              folder={folder}
              onCancel={() => setAdding(false)}
              onAdded={(m) => {
                setAdding(false)
                setWarning(m.file_warning ?? '')
                load()
                setOpenId(m.id)
              }}
            />
          )}

          {warning && (
            <Notice
              tone="caution"
              action={
                <Button size="sm" variant="quiet" onClick={() => setWarning('')}>
                  Dismiss
                </Button>
              }
            >
              {warning}
            </Notice>
          )}

          {checked.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-brand-tint px-4 py-2.5">
              <span className="text-sm font-medium">{checked.size} selected</span>
              <div className="flex gap-2">
                <Button size="sm" icon="assignment" onClick={() => makeWorksheet({ material_ids: [...checked] })} loading={makingSheet} loadingLabel="Opening">
                  Make a worksheet
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setChecked(new Set())}>
                  Clear
                </Button>
              </div>
            </div>
          )}

          {shown === null ? (
            <SkeletonRows rows={4} />
          ) : shown.length === 0 ? (
            <EmptyState icon="folder_open" title={folder ? `${folder.name} is empty` : 'No materials yet'}>
              Add a photo of a textbook page, a Word file or your own notes. You can then make worksheets from it.
            </EmptyState>
          ) : (
            <ul className="flex flex-col divide-y divide-rule">
              {shown.map((m) => (
                <li key={m.id} className="py-2.5">
                  {/* Phones: the actions drop to their own line so the title and summary get the full width. */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
                    <label className="-m-2 flex shrink-0 cursor-pointer p-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${m.title}`}
                        className="h-5 w-5 accent-[var(--color-brand)] sm:h-4 sm:w-4"
                        checked={checked.has(m.id)}
                        onChange={() => toggle(m.id)}
                      />
                    </label>
                    <Icon name={SOURCE_ICONS[m.source] ?? 'notes'} size={22} className="shrink-0 text-[var(--page-accent)] max-sm:hidden" />
                    <button type="button" onClick={() => setOpenId(openId === m.id ? null : m.id)} className="min-w-0 flex-1 text-left">
                      <span className="block text-base font-medium hover:underline max-sm:line-clamp-2 sm:truncate">{m.title}</span>
                      <span className="block truncate text-xs text-ink-2">
                        {[selected === ALL && folderName(m.folder_id), m.subject, when(m.updated_at || m.created_at), m.file_size ? sizeLabel(m.file_size) : 'Typed notes']
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {m.summary && <span className="mt-0.5 line-clamp-2 text-sm text-ink-2">{m.summary}</span>}
                    </button>
                    <span className="flex shrink-0 items-center gap-0.5 max-sm:w-full max-sm:justify-end max-sm:border-t max-sm:border-rule max-sm:pt-1">
                      <IconButton icon="assignment" label={`Make a worksheet from ${m.title}`} onClick={() => makeWorksheet({ material_ids: [m.id] })} />
                      <IconButton icon={openId === m.id ? 'expand_less' : 'edit'} label={openId === m.id ? 'Close' : `Open ${m.title}`} onClick={() => setOpenId(openId === m.id ? null : m.id)} />
                      <IconButton icon="delete" tone="danger" label={`Delete ${m.title}`} onClick={() => setConfirm({ type: 'material', id: m.id, name: m.title })} />
                    </span>
                  </div>
                  {confirm?.type === 'material' && confirm.id === m.id && (
                    <div className="mt-2">
                      <ConfirmBar message={`Delete "${m.title}"? This cannot be undone.`} onConfirm={() => remove()} onCancel={() => setConfirm(null)} />
                    </div>
                  )}
                  {openId === m.id && (
                    <div className="mt-3">
                      <MaterialDetail id={m.id} folders={folders ?? []} onChanged={load} onClose={() => setOpenId(null)} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
