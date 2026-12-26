import { useState } from 'react'
import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import RecentList from './RecentList'
import SavedPages from './SavedPages'
import TextbookScanner from './TextbookScanner'

export default function LibraryPage() {
  // Bumped when the scanner saves a page, so the saved-pages list reloads.
  const [pagesVersion, setPagesVersion] = useState(0)
  return (
    <>
      <PageHeader
        title="Library"
        icon="menu_book"
        description="Scan textbook pages so answers follow your book, and reopen what you have made."
      />
      <div className="flex flex-col gap-8">
        <Reveal>
          <TextbookScanner onSaved={() => setPagesVersion((v) => v + 1)} />
        </Reveal>
        <Reveal delay={90}>
          <SavedPages version={pagesVersion} />
        </Reveal>
        <Reveal delay={180}>
          <RecentList />
        </Reveal>
      </div>
    </>
  )
}
