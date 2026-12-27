import { Link } from 'react-router-dom'
import GoogleSignInButton from '../../components/auth/GoogleSignInButton'
import PublicMasthead from '../../components/layout/PublicMasthead'
import BrandMark from '../../components/ui/BrandMark'

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-chrome">
      <PublicMasthead />
      <main className="flex flex-1 items-start justify-center px-4 pt-12 pb-16 sm:pt-20">
        <section aria-labelledby="login-title" className="sheet-rise flex w-full max-w-[480px] flex-col items-center text-center">
          <BrandMark large />
          <h1 id="login-title" className="mt-6 text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.032em] md:text-[3rem]">
            Sign in to Sahayak
          </h1>
          <p className="mt-3 max-w-[40ch] text-lg leading-[1.5] text-ink-2">
            Use the Google account you teach with. Your students, quizzes, marks and saved plan stay with this account.
          </p>
          <div className="mt-8 flex min-h-12 w-full max-w-[340px] justify-center [&>div]:w-full [&>div]:items-center">
            <GoogleSignInButton className="w-full" />
          </div>
          <dl className="mt-10 grid w-full grid-cols-2 gap-3 text-left">
            <div className="rounded-md border border-line bg-sheet px-5 py-4">
              <dt className="text-sm text-ink-2">Languages</dt>
              <dd className="mt-1 text-base font-medium">हिन्दी · English · मराठी · தமிழ்</dd>
            </div>
            <div className="rounded-md border border-line bg-sheet px-5 py-4">
              <dt className="text-sm text-ink-2">Grades</dt>
              <dd className="mt-1 text-base font-medium">1 to 8, several in one room</dd>
            </div>
          </dl>
          <Link to="/" className="mt-8 text-[1.0625rem] text-brand hover:underline">
            What is Sahayak?
          </Link>
        </section>
      </main>
    </div>
  )
}
