import { Link } from 'react-router-dom'
import GoogleSignInButton from '../../components/auth/GoogleSignInButton'
import PublicMasthead from '../../components/layout/PublicMasthead'
import { BandChip } from '../../components/ui/Band'
import { ButtonLink } from '../../components/ui/Button'
import Icon from '../../components/ui/Icon'
import Reveal from '../../components/ui/Reveal'
import { useAuth } from '../../contexts/AuthContext'
import { BANDS } from '../../lib/grades'
import GlanceExcerpt from './GlanceExcerpt'
import WeekTable from './WeekTable'

function PrimaryAction({ onDark = false }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="h-12" />
  if (user) {
    return (
      <ButtonLink to="/home" size="lg" variant={onDark ? 'onBrand' : 'primary'} icon="arrow_forward">
        Open Sahayak
      </ButtonLink>
    )
  }
  return <GoogleSignInButton variant={onDark ? 'onBrand' : 'primary'} />
}

// A tile's opening, Apple-style: one large tight headline and a single line beneath it.
function TileHead({ id, title, children, light = false }) {
  return (
    <div className="mx-auto max-w-[820px] text-center">
      <h2 id={id} className="text-[2.25rem] leading-[1.06] font-semibold tracking-[-0.032em] md:text-[3.5rem]">
        {title}
      </h2>
      <p className={`mx-auto mt-4 max-w-[52ch] text-lg leading-[1.5] md:text-[1.3125rem] ${light ? 'text-[#c4dde7]' : 'text-ink-2'}`}>{children}</p>
    </div>
  )
}

function TileLinks({ links, light = false }) {
  return (
    <p className="mt-6 flex flex-wrap justify-center gap-x-7 gap-y-2 text-[1.0625rem]">
      {links.map((label) => (
        <Link key={label} to="/login" className={`group inline-flex items-center gap-0.5 ${light ? 'text-sky' : 'text-brand'} hover:underline`}>
          {label}
          <Icon name="chevron_right" size={20} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      ))}
    </p>
  )
}

// Sample week for three grades: the rotation the lesson planner computes, so no grade waits.
const ACTIVITY = {
  T: { label: 'Teaching', bg: '#4fbfc6', ink: '#001b4a' },
  W: { label: 'Worksheet', bg: '#dad95f', ink: '#1e3700' },
  G: { label: 'Group work', bg: '#93cbdc', ink: '#001b4a' },
  P: { label: 'Peer reading', bg: '#79a10a', ink: '#ffffff' },
}
const WEEK = [
  ['Grade 3', 'TWGPT'],
  ['Grade 4', 'WGPTW'],
  ['Grade 5', 'GPTWG'],
]
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

function Period({ code, className = '' }) {
  const a = ACTIVITY[code]
  return (
    <td className={`rounded-[10px] font-semibold leading-tight ${className}`} style={{ background: a.bg, color: a.ink }}>
      {a.label}
    </td>
  )
}

// Phones: days down the side and three grade columns, so every label has room. Wider screens: grades down the side.
function SampleWeek() {
  return (
    <figure className="mx-auto mt-12 w-full max-w-[760px] rounded-[22px] bg-[#0a2a5c] p-3 text-left text-white sm:p-4 md:p-7">
      <table className="w-full table-fixed border-separate border-spacing-1.5 text-sm sm:hidden">
        <thead>
          <tr>
            <th className="w-[44px]" aria-label="Day" />
            {WEEK.map(([grade]) => (
              <th key={grade} className="pb-1 text-left text-xs font-semibold">
                {grade}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day, d) => (
            <tr key={day}>
              <th scope="row" className="text-left text-xs font-medium text-[#c4dde7]">
                {day}
              </th>
              {WEEK.map(([grade, row]) => (
                <Period key={grade} code={row[d]} className="px-2 py-2.5 text-[0.78rem] hyphens-auto [overflow-wrap:anywhere]" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <table className="hidden w-full table-fixed border-separate border-spacing-1.5 text-sm sm:table md:border-spacing-2">
        <thead>
          <tr>
            <th className="w-[84px] md:w-[100px]" aria-label="Grade" />
            {DAYS.map((d) => (
              <th key={d} className="pb-1 text-left text-xs font-medium text-[#c4dde7] md:text-sm">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEK.map(([grade, row]) => (
            <tr key={grade}>
              <th scope="row" className="pr-2 text-left text-sm font-semibold md:text-base">
                {grade}
              </th>
              {[...row].map((code, i) => (
                <Period key={i} code={code} className="px-2 py-3 text-[0.75rem] break-words hyphens-auto md:px-3 md:py-4 md:text-[0.8125rem]" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-3 px-1.5 text-xs text-[#c4dde7]">Sample week. Each grade gets every kind of period, in turn.</figcaption>
    </figure>
  )
}

const LANGUAGE_WORDS = [
  ['हिन्दी', 'Hindi'],
  ['English', 'English'],
  ['मराठी', 'Marathi'],
  ['தமிழ்', 'Tamil'],
]

function SampleReading() {
  return (
    <figure className="mx-auto mt-12 grid w-full max-w-[760px] grid-cols-1 gap-3 text-left sm:grid-cols-3">
      {[
        ['Accuracy', '94%', '47 of 50 words'],
        ['Correct words per minute', '52', 'in 54 seconds'],
        ['Level for this passage', 'Ready with help', '90 to 94% read correctly'],
      ].map(([label, value, note]) => (
        <div key={label} className="rounded-[18px] bg-[#245c66] px-5 py-5 text-white">
          <p className="text-sm text-[#cde8ea]">{label}</p>
          <p className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-[-0.025em]">{value}</p>
          <p className="mt-1 text-xs text-[#cde8ea]">{note}</p>
        </div>
      ))}
      <figcaption className="text-xs text-[#cde8ea] sm:col-span-3">Sample reading check for one child.</figcaption>
    </figure>
  )
}

// The 2 by 2 grid of smaller tiles, like Apple's homepage grid.
function GridTile({ title, children, className, light = false, visual }) {
  return (
    <Reveal className="h-full">
      <article className={`flex h-full flex-col items-center rounded-[28px] px-6 pt-10 pb-8 md:min-h-[420px] md:px-7 md:pt-12 md:pb-10 text-center md:px-10 ${className}`}>
        <h3 className="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.028em] md:text-[2.25rem]">{title}</h3>
        <p className={`mt-3 max-w-[40ch] text-[1.0625rem] leading-[1.5] ${light ? 'text-[#c4dde7]' : 'opacity-80'}`}>{children}</p>
        <div className="mt-auto w-full pt-8">{visual}</div>
      </article>
    </Reveal>
  )
}

const FOOTER = [
  ['Plan', ['Lesson planner', 'Term planner']],
  ['Prepare', ['Stories and explanations', 'Visual aids', 'Project ideas', 'Textbook pages']],
  ['Assess', ['Worksheets', 'Check answer sheets', 'Reading check']],
  ['Track', ['Students and marks', 'Analytics', 'Parent messages']],
]

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-sheet text-ink">
      <PublicMasthead sections />
      <main>
        {/* Hero: the product at work, framed like a product shot. */}
        <section aria-labelledby="landing-title" className="bg-chrome px-5 pt-16 pb-16 text-center md:pt-24 md:pb-24">
          <h1 id="landing-title" className="mx-auto max-w-[17ch] text-[2.75rem] leading-[1.03] font-semibold tracking-[-0.038em] md:text-[4.5rem]">
            A week of lessons for every grade in your room.
          </h1>
          <p className="mx-auto mt-5 max-w-[46ch] text-lg leading-[1.5] text-ink-2 md:text-[1.375rem]">
            Stories, diagrams, worksheets and weekly plans in Hindi, English, Marathi or Tamil, for multi-grade classes from grade 1 to 8.
          </p>
          <div className="mt-8 flex flex-wrap items-start justify-center gap-3">
            <PrimaryAction />
            <a href="#plan" className="inline-flex h-12 items-center gap-1 rounded-full border border-brand/80 px-7 text-[1.0625rem] text-brand hover:bg-brand-tint">
              See what it makes
            </a>
          </div>
          <div className="mx-auto mt-14 max-w-[620px] md:mt-16">
            <GlanceExcerpt />
          </div>
        </section>

        <section id="plan" aria-labelledby="plan-title" className="scroll-mt-12 bg-navy px-5 py-20 text-white md:py-28">
          <Reveal>
            <TileHead id="plan-title" title="A fair week for every grade." light>
              Teaching, worksheets, group work and peer reading rotate across your grades. The rotation is worked out by code, so no grade
              is left waiting.
            </TileHead>
            <TileLinks links={['Lesson planner', 'Term planner']} light />
            <SampleWeek />
          </Reveal>
        </section>

        <section id="prepare" aria-labelledby="prepare-title" className="scroll-mt-12 bg-[#e6f2f5] px-5 py-20 md:py-28">
          <Reveal>
            <TileHead id="prepare-title" title="In the language your class speaks.">
              Local stories, simple explanations with an analogy, blackboard diagrams and project ideas, written for the grade you choose.
            </TileHead>
            <TileLinks links={['Visual aids', 'Project ideas', 'Library']} />
            <ul className="mx-auto mt-12 grid max-w-[900px] grid-cols-2 gap-3 md:grid-cols-4">
              {LANGUAGE_WORDS.map(([word, name]) => (
                <li key={name} className="rounded-[22px] bg-sheet px-3 py-8 text-center min-[360px]:px-4">
                  <span lang={{ Hindi: 'hi', English: 'en', Marathi: 'mr', Tamil: 'ta' }[name]} className="block text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] text-dark-teal min-[360px]:text-[2.25rem] md:text-[2.75rem]">
                    {word}
                  </span>
                  <span className="mt-1 block text-sm text-ink-2">{name}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        <section id="assess" aria-labelledby="assess-title" className="scroll-mt-12 bg-dark-teal px-5 py-20 text-white md:py-28">
          <Reveal>
            <TileHead id="assess-title" title="Check the whole class, faster." light>
              Worksheets with answer keys for each grade. Photograph a finished sheet for suggested marks you review. Listen to a child read
              and see their accuracy and speed.
            </TileHead>
            <TileLinks links={['Worksheets', 'Check answer sheets', 'Reading check']} light />
            <SampleReading />
          </Reveal>
        </section>

        <section id="track" aria-labelledby="track-title" className="scroll-mt-12 bg-sheet px-3 py-3 md:px-3">
          <h2 id="track-title" className="sr-only">
            Track your class
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <GridTile
              title="Marks land in grade bands."
              className="bg-chrome"
              visual={
                <ol className="mx-auto grid max-w-[420px] grid-cols-4 gap-2">
                  {BANDS.map((band) => (
                    <li key={band.id} className="flex flex-col items-center gap-1 rounded-[14px] bg-sheet px-2 py-3">
                      <BandChip band={band} />
                      <span className="text-xs tabular-nums text-ink-2">{band.range}</span>
                    </li>
                  ))}
                </ol>
              }
            >
              The eight-point CBSE scale. At a glance opens with your class, weakest first.
            </GridTile>
            <GridTile
              title="A note home, in their language."
              className="bg-lime text-forest"
              visual={
                <blockquote className="mx-auto max-w-[400px] rounded-[18px] bg-[#f4f3c9] px-5 py-4 text-left text-[0.9375rem] leading-[1.55] text-forest">
                  Namaste. Meena scored 7 out of 10 in the fractions test and explains her answers clearly. At home, please ask her to tell
                  you one thing she learnt each day.
                  <footer className="mt-2 text-xs opacity-75">Sample message</footer>
                </blockquote>
              }
            >
              A short progress message from the marks you recorded, to copy, print or send on WhatsApp yourself.
            </GridTile>
            <GridTile
              title="Opens without internet."
              className="bg-mist text-navy"
              visual={
                <div className="mx-auto flex max-w-[360px] items-center gap-3 rounded-[18px] bg-sheet px-5 py-4 text-left text-sm text-ink">
                  <Icon name="cloud_off" size={26} className="text-deep-blue" />
                  Your weekly plan and the saved items you opened before still open offline.
                </div>
              }
            >
              Install it on a phone like an app. Making something new still needs the internet.
            </GridTile>
            <GridTile
              title="Ready for the school printer."
              className="bg-navy text-white"
              light
              visual={
                <div className="mx-auto flex max-w-[360px] justify-center gap-3">
                  {['Worksheet PDF', 'Answer key', 'Word file'].map((label) => (
                    <span key={label} className="flex aspect-[3/4] w-24 flex-col justify-end rounded-[10px] bg-white p-2.5 text-left text-xs font-semibold text-navy shadow-[var(--shadow-object)]">
                      <span className="mb-auto block space-y-1.5 pt-1" aria-hidden="true">
                        <span className="block h-1 w-12 rounded-full bg-[#cfdde4]" />
                        <span className="block h-1 w-16 rounded-full bg-[#cfdde4]" />
                        <span className="block h-1 w-10 rounded-full bg-[#cfdde4]" />
                      </span>
                      {label}
                    </span>
                  ))}
                </div>
              }
            >
              Worksheets and answer keys as PDF or Word, in clean black and white.
            </GridTile>
          </div>
        </section>

        <section aria-labelledby="what-title" className="bg-sheet px-5 py-20 md:py-28">
          <div className="mx-auto max-w-[1100px]">
            <TileHead id="what-title" title="What it makes in a week.">
              Each row is one request and what comes back. The samples are illustrations.
            </TileHead>
            <div className="mt-10">
              <WeekTable />
            </div>
          </div>
        </section>

        <section aria-labelledby="start-title" className="bg-chrome px-5 py-20 text-center md:py-24">
          <h2 id="start-title" className="text-[2rem] leading-[1.08] font-semibold tracking-[-0.03em] md:text-[2.75rem]">
            Start with your Google account.
          </h2>
          <p className="mx-auto mt-3 max-w-[56ch] text-lg text-ink-2">
            Sahayak is a final-year engineering project on the free tiers of Google Gemini and Firebase, so each request takes a few seconds.
          </p>
          <div className="mt-7 flex justify-center">
            <PrimaryAction />
          </div>
        </section>
      </main>

      <footer className="bg-chrome px-5 pb-10 text-ink-2">
        <div className="mx-auto max-w-[1100px] border-t border-line pt-8">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
            {FOOTER.map(([title, items]) => (
              <div key={title}>
                <h3 className="text-xs font-semibold tracking-normal text-ink">{title}</h3>
                <ul className="mt-2 text-xs leading-[2.2]">
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-8 border-t border-line pt-5 text-xs">Sahayak · Teaching assistant for multi-grade classrooms · हिन्दी · English · मराठी · தமிழ்</p>
        </div>
      </footer>
    </div>
  )
}
