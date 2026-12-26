import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import BrandMark, { Wordmark } from '../ui/BrandMark'
import { ButtonLink } from '../ui/Button'

export default function PublicMasthead() {
  const { user, loading } = useAuth()
  return (
    <header>
      <div className="mx-auto flex h-[72px] max-w-[1180px] items-center justify-between gap-4 px-5">
        <Link to="/" className="inline-flex items-center gap-2.5 text-ink">
          <BrandMark />
          <Wordmark />
          <span className="hidden text-sm text-ink-2 md:inline">Teaching assistant for multi-grade classrooms</span>
        </Link>
        {!loading &&
          (user ? (
            <ButtonLink to="/home" size="sm" icon="arrow_forward">
              Open Sahayak
            </ButtonLink>
          ) : (
            <ButtonLink to="/login" variant="secondary" size="sm">
              Sign in
            </ButtonLink>
          ))}
      </div>
    </header>
  )
}
