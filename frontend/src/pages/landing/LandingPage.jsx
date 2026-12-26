import GoogleSignInButton from '../../components/auth/GoogleSignInButton'
import PublicMasthead from '../../components/layout/PublicMasthead'
import { BandChip } from '../../components/ui/Band'
import { ButtonLink } from '../../components/ui/Button'
import Magnetic from '../../components/ui/Magnetic'
import Reveal from '../../components/ui/Reveal'
import Tilt from '../../components/ui/Tilt'
import { useAuth } from '../../contexts/AuthContext'
import { BANDS } from '../../lib/grades'
import GlanceExcerpt from './GlanceExcerpt'
import WeekTable from './WeekTable'

const PARTICULARS = [
  ['Made for', 'Teachers of multi-grade classes, grades 1 to 8'],
  ['Languages', 'हिन्दी · English · मराठी · தமிழ்'],
  ['Sign in', 'With your Google account'],
  ['Makes', 'Stories, explanations, blackboard diagrams, worksheets, weekly plans, project ideas'],
  ['Keeps', 'Your roster, quizzes and marks, in CBSE grade bands'],
  ['Prints', 'Worksheets and answer keys as PDF or Word'],
]

function PrimaryAction() {
  const { user, loading } = useAuth()
  if (loading) return <div className="h-12" />
  return user ? (
    <ButtonLink to="/home" size="lg" icon="arrow_forward">
      Open Sahayak
    </ButtonLink>
  ) : (
    <GoogleSignInButton />
  )
}

const H2 = 'font-serif text-[2rem] leading-[1.1] font-normal tracking-[-0.01em] md:text-[2.75rem]'
const INTRO = 'mt-3 max-w-[62ch] text-lg leading-[1.6] text-ink-2'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-sheet">
      <PublicMasthead />
      <main className="mx-auto max-w-[1180px] px-5">
        <section aria-labelledby="landing-title" className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 pt-6 pb-12 lg:grid-cols-2 lg:gap-12 lg:pt-14 lg:pb-20">
          <div>
            <h1 id="landing-title" className="font-serif text-4xl font-normal tracking-[-0.015em] md:text-5xl">
              A week of lessons for every grade in your room.
            </h1>
            <p className="mt-5 max-w-[54ch] text-[1.125rem] leading-[1.6] text-ink-2">
              Sahayak writes stories, explanations, blackboard diagrams, worksheets and weekly plans in Hindi, English, Marathi or Tamil,
              then keeps your class's marks in grade bands so you see who needs help first.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="min-h-12">
                <Magnetic>
                  <PrimaryAction />
                </Magnetic>
              </div>
              <a href="#what-it-makes" className="text-base font-semibold text-accent hover:underline">
                See what it makes
              </a>
            </div>
          </div>
          <Reveal delay={140}>
            <Tilt max={4} className="h-full">
              <GlanceExcerpt />
            </Tilt>
          </Reveal>
        </section>

        <section aria-label="Particulars">
          <dl className="grid grid-cols-1 border-t border-line md:grid-cols-2 md:gap-x-8 lg:grid-cols-3">
            {PARTICULARS.map(([label, value]) => (
              <div key={label} className="border-b border-line py-4">
                <dt className="text-sm text-ink-2">{label}</dt>
                <dd className="mt-0.5 text-[1rem]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="what-it-makes" aria-labelledby="makes-title" className="scroll-mt-6 pt-[72px]">
          <h2 id="makes-title" className={H2}>
            What it makes in a week
          </h2>
          <p className={INTRO}>Each row is one request and what comes back. The samples are illustrations.</p>
          <div className="mt-4">
            <WeekTable />
          </div>
        </section>

        <section aria-labelledby="bands-title" className="pt-[72px]">
          <div className="rounded-md bg-surface px-6 py-7 md:p-10">
            <h2 id="bands-title" className={H2}>
              Marks you enter land in grade bands
            </h2>
            <p className={INTRO}>
              The eight-point CBSE scale. After you sign in, At a glance opens with your class sorted weakest first, next to today's periods
              from your plan.
            </p>
            <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              {BANDS.map((band) => (
                <li key={band.id} className="lift flex flex-col items-start gap-1.5 rounded-[14px] bg-sheet p-3">
                  <BandChip band={band} />
                  <span className="text-sm tabular-nums">{band.range}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="remarks-title" className="grid grid-cols-[minmax(0,1fr)] items-end gap-6 pt-[72px] pb-[72px] lg:grid-cols-[7fr_5fr]">
          <div>
            <h2 id="remarks-title" className={H2}>
              Remarks
            </h2>
            <p className={INTRO}>
              Sahayak is a final-year engineering project. It runs on the free tiers of Google Gemini and Firebase, so each request takes a few
              seconds, and everything it writes can be printed for the classroom.
            </p>
          </div>
          <div className="flex lg:justify-end">
            <PrimaryAction />
          </div>
        </section>

        <footer className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-rule pt-6 pb-10 text-sm text-ink-2">
          <span>Sahayak · Teaching assistant for multi-grade classrooms</span>
        </footer>
      </main>
    </div>
  )
}
