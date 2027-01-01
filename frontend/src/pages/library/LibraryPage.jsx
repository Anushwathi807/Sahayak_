import PageHeader from '../../components/ui/PageHeader'
import Reveal from '../../components/ui/Reveal'
import MaterialsLibrary from './MaterialsLibrary'
import RecentList from './RecentList'
import SavedPages from './SavedPages'

export default function LibraryPage() {
  return (
    <>
      <PageHeader
        title="Library"
        icon="menu_book"
        description="Keep your textbook pages and notes in subject folders, make worksheets from them, and reopen everything Sahayak made for you."
      />
      <div className="flex flex-col gap-8">
        <Reveal>
          <MaterialsLibrary />
        </Reveal>
        <Reveal delay={90}>
          <RecentList />
        </Reveal>
        <Reveal delay={180}>
          <SavedPages />
        </Reveal>
      </div>
    </>
  )
}
