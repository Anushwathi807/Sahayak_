import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import BrandMark, { Wordmark } from '../ui/BrandMark'

const SECTIONS = [
  ['Plan', '#plan'],
  ['Prepare', '#prepare'],
  ['Assess', '#assess'],
  ['Track', '#track'],
]

// The public bar: the same thin solid navy as inside the app, with the landing's sections.
export default function PublicMasthead({ sections = false }) {
  const { user, loading } = useAuth()
  return (
    <header className="sticky top-0 z-40 bg-navy text-white">
      <div className="mx-auto flex h-12 max-w-[1100px] items-center gap-4 px-4 lg:px-8">
        <Link to="/" className="inline-flex items-center gap-2 text-white" aria-label="Sahayak home">
          <BrandMark small />
          <Wordmark />
        </Link>
        {sections && (
          <nav aria-label="Sections" className="mx-auto hidden md:block">
            <ul className="flex items-center gap-1">
              {SECTIONS.map(([label, href]) => (
                <li key={href}>
                  <a href={href} className="px-3.5 text-[0.8125rem] text-white/75 transition-colors hover:text-white">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {!loading && (
          <Link
            to={user ? '/home' : '/login'}
            className="press ml-auto flex h-8 items-center rounded-full bg-white px-4 text-[0.8125rem] font-medium text-navy hover:bg-mist md:ml-0"
          >
            {user ? 'Open Sahayak' : 'Sign in'}
          </Link>
        )}
      </div>
    </header>
  )
}
