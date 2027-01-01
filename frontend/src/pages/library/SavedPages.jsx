import { useCallback, useEffect, useState } from 'react'
import Button from '../../components/ui/Button'
import ConfirmButton from '../../components/ui/ConfirmButton'
import { EmptyState, Notice, SkeletonRows } from '../../components/ui/Feedback'
import Sheet from '../../components/ui/Sheet'
import SubjectInk from '../../components/ui/SubjectInk'
import { useAuth } from '../../contexts/AuthContext'

// Textbook pages saved to the teacher's curriculum. Only their own pages ground their answers.
export default function SavedPages({ version }) {
  const { api } = useAuth()
  const [pages, setPages] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const list = await api.get('/curriculum/sources')
      setPages(list)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [api])

  useEffect(() => {
    load()
  }, [load, version])

  const remove = async (page) => {
    setError('')
    try {
      await api.del(`/curriculum/sources/${page.id}`)
      setPages((list) => list.filter((p) => p.id !== page.id))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <Sheet title="Used in Ask Sahayak answers" description="Pages and materials Ask Sahayak follows when it answers. Removing one here keeps it in your folders." bodyClassName="py-2">
      {error && (
        <div className="px-5 py-3">
          <Notice tone="error" action={!pages && <Button size="sm" variant="secondary" onClick={load}>Try again</Button>}>
            {error}
          </Notice>
        </div>
      )}
      {!pages && !error && (
        <div className="px-5 py-4">
          <SkeletonRows rows={3} />
        </div>
      )}
      {pages && pages.length === 0 && (
        <div className="px-5 py-2">
          <EmptyState title="No pages saved yet">Add a material above with \u201cUse it in Ask Sahayak answers\u201d ticked.</EmptyState>
        </div>
      )}
      {pages && pages.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full sm:min-w-[620px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-2">
                <th className="px-5 py-2">Subject</th>
                <th className="py-2 pr-3">Page</th>
                <th className="py-2 pr-3 max-sm:hidden">Language</th>
                <th className="py-2 pr-3 text-right max-sm:hidden">Passages</th>
                <th className="py-2 pr-3 max-sm:hidden">Saved</th>
                <th className="py-2 pr-5" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="rows-hover">
              {pages.map((page) => (
                <tr key={page.id} className="border-b border-rule last:border-b-0">
                  <td className="px-5 py-3">
                    <SubjectInk subject={page.subject} />
                  </td>
                  <td className="max-w-[360px] py-3 pr-3">
                    <span className="line-clamp-2 text-base">{page.title || 'Untitled page'}</span>
                  </td>
                  <td className="py-3 pr-3 text-sm max-sm:hidden">{page.language}</td>
                  <td className="py-3 pr-3 text-right text-sm tabular-nums max-sm:hidden">{page.passages}</td>
                  <td className="py-3 pr-3 text-sm tabular-nums text-ink-2 max-sm:hidden">
                    {page.saved_at ? new Date(page.saved_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}
                  </td>
                  <td className="py-3 pr-5 text-right">
                    <ConfirmButton
                      label="Delete"
                      aria-label={`Delete ${page.title || page.subject}`}
                      question="Answers will stop using it."
                      confirmLabel="Yes, delete"
                      onConfirm={() => remove(page)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Sheet>
  )
}
