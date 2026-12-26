import { Link } from 'react-router-dom'
import GoogleSignInButton from '../../components/auth/GoogleSignInButton'
import PublicMasthead from '../../components/layout/PublicMasthead'

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-chrome">
      <PublicMasthead />
      <main className="flex flex-1 items-start justify-center px-4 pt-8 pb-16 sm:pt-[72px]">
        <section
          aria-labelledby="login-title"
          className="sheet-rise flex w-full max-w-[460px] flex-col gap-5 rounded-md border border-line bg-sheet px-6 py-8 sm:p-10"
        >
          <div>
            <h1 id="login-title" className="font-serif text-[2.125rem] leading-[1.1] font-normal md:text-5xl">
              Sign in
            </h1>
            <p className="mt-2 text-base text-ink-2">
              Use the Google account you teach with. Your students, quizzes, marks and saved plan stay with this account.
            </p>
          </div>
          <div className="min-h-12">
            <GoogleSignInButton className="w-full" />
          </div>
          <dl className="grid grid-cols-[100px_1fr] gap-y-2 border-t border-rule pt-5 text-sm">
            <dt className="text-ink-2">Languages</dt>
            <dd>हिन्दी · English · मराठी · தமிழ்</dd>
            <dt className="text-ink-2">Grades</dt>
            <dd>1 to 8, several in one room</dd>
          </dl>
          <Link to="/" className="text-sm font-semibold text-accent hover:underline">
            What is Sahayak?
          </Link>
        </section>
      </main>
    </div>
  )
}
