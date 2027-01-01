import { useEffect, useState } from 'react'
import Button from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import Icon from '../../components/ui/Icon'
import { useAuth } from '../../contexts/AuthContext'
import { readAloud, stopReading } from '../../lib/speech'

export const LEVELS = {
  independent: { label: 'Reads this level on their own', tone: 'text-success', icon: 'check_circle', note: '95% or more of the words read correctly.' },
  instructional: { label: 'Ready with some help', tone: 'text-caution', icon: 'support', note: '90 to 94% read correctly: right for teaching, with support.' },
  frustration: { label: 'Too hard for now', tone: 'text-attention', icon: 'trending_down', note: 'Under 90% read correctly: try an easier passage next time.' },
}

// What the teacher can do next, by level. Running-record practice used in Indian classrooms.
const NEXT_STEPS = {
  independent: [
    'Praise one thing the child did well, for example reading with expression.',
    'Ask two questions about the passage to check they understood, not just read.',
    'Next time, give a passage one level harder.',
  ],
  instructional: [
    'Read the passage aloud once while the child follows with a finger (use Listen below).',
    'Practise the words below: say each, the child repeats, then reads it in its sentence.',
    'Let the child read the same passage again tomorrow and compare the result.',
  ],
  frustration: [
    'Do not ask the child to struggle through it again today.',
    'Teach the words below first, one at a time, with a picture or action.',
    'Read together (you read a line, the child repeats), then try a passage one level easier.',
  ],
}

const STATUS_STYLES = {
  substituted: 'bg-caution-tint text-caution underline decoration-2 underline-offset-4',
  skipped: 'bg-attention-tint text-attention line-through decoration-2',
}

function Listen({ text, language, label, size = 'sm', variant = 'secondary' }) {
  const { api } = useAuth()
  const [state, setState] = useState('idle') // idle | preparing | playing
  const [error, setError] = useState('')
  useEffect(() => () => stopReading(), [])
  const toggle = () => {
    if (state !== 'idle') {
      stopReading()
      setState('idle')
      return
    }
    setError('')
    setState('playing')
    readAloud(text, language, {
      api,
      onLoading: (on) => setState(on ? 'preparing' : 'playing'),
      onEnd: () => setState('idle'),
      onError: (msg) => {
        setError(msg)
        setState('idle')
      },
    })
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <Button size={size} variant={variant} icon={state === 'idle' ? 'volume_up' : 'stop_circle'} onClick={toggle}>
        {state === 'preparing' ? 'Preparing audio' : state === 'playing' ? 'Stop' : label}
      </Button>
      {error && <span className="text-xs text-attention">{error}</span>}
    </span>
  )
}

export default function ReadingResult({ result, language, grade, busy, onPractiseAgain, onChangeLevel }) {
  const level = LEVELS[result.level]
  const practise = [...new Set(result.miscues.filter((m) => m.expected).map((m) => m.expected))].slice(0, 12)
  const passageText = (result.marked || []).map((w) => w.word).join(' ')
  const easier = result.level === 'frustration' && grade > 1
  const harder = result.level === 'independent' && grade < 8

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-[14px] bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-ink-2">Accuracy</dt>
          <dd className="text-2xl font-semibold tabular-nums">{Math.round(result.accuracy)}%</dd>
          <dd className="text-xs text-ink-2">
            {result.words_correct} of {result.words_in_passage} words
          </dd>
        </div>
        <div className="rounded-[14px] bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-ink-2">Correct words per minute</dt>
          <dd className="text-2xl font-semibold tabular-nums">{Math.round(result.words_correct_per_minute)}</dd>
          <dd className="text-xs text-ink-2">in {Math.round(result.duration_seconds)} seconds</dd>
        </div>
        <div className="col-span-2 rounded-[14px] bg-surface px-4 py-3 sm:col-span-1">
          <dt className="text-xs font-medium text-ink-2">Level for this passage</dt>
          <dd className={`flex items-center gap-1.5 text-base font-semibold ${level.tone}`}>
            <Icon name={level.icon} size={20} filled />
            {level.label}
          </dd>
          <dd className="text-xs text-ink-2">{level.note}</dd>
        </div>
      </dl>

      {result.marked?.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">How the child read it</h3>
            <Listen text={passageText} language={language} label="Listen to the passage" />
          </div>
          <p className="rounded-sm border border-line bg-sheet px-4 py-4 text-xl leading-[2.1]">
            {result.marked.map((w, i) => (
              <span key={i}>
                {w.status === 'correct' ? (
                  w.word
                ) : (
                  <span
                    className={`rounded px-1 ${STATUS_STYLES[w.status]}`}
                    title={w.status === 'substituted' ? `Read as "${w.said}"` : 'Skipped'}
                  >
                    {w.word}
                    {w.status === 'substituted' && <sup className="ml-0.5 text-xs no-underline">{w.said}</sup>}
                  </span>
                )}{' '}
              </span>
            ))}
          </p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
            <span>
              <span className="rounded bg-caution-tint px-1 text-caution underline">word</span> said differently (what was said is shown small)
            </span>
            <span>
              <span className="rounded bg-attention-tint px-1 text-attention line-through">word</span> skipped
            </span>
          </p>
        </section>
      )}

      {practise.length > 0 && (
        <section>
          <h3 className="mb-1 text-base font-semibold">Words to practise</h3>
          <p className="mb-3 text-sm text-ink-2">Tap a word to hear it. Say it, let the child repeat, then find it in the passage.</p>
          <ul className="flex flex-wrap gap-2">
            {practise.map((word) => (
              <li key={word}>
                <Listen text={word} language={language} label={word} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-md bg-[var(--page-tint)] px-5 py-4">
        <h3 className="text-base font-semibold text-[var(--page-deep)]">What to do next</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-base">
          {NEXT_STEPS[result.level].map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" icon="replay" onClick={onPractiseAgain}>
            Practise this passage again
          </Button>
          {easier && (
            <Button size="sm" variant="secondary" icon="south" onClick={() => onChangeLevel(grade - 1)} loading={busy} loadingLabel="Writing">
              Easier passage (Grade {grade - 1} level)
            </Button>
          )}
          {harder && (
            <Button size="sm" variant="secondary" icon="north" onClick={() => onChangeLevel(grade + 1)} loading={busy} loadingLabel="Writing">
              Harder passage (Grade {grade + 1} level)
            </Button>
          )}
        </div>
      </section>

      {result.accuracy === 0 && <Notice tone="caution">Nothing matched the passage. Check the microphone, keep it close to the child and record again.</Notice>}

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ink-2">What Sahayak heard</summary>
        <p className="mt-2 leading-relaxed">{result.transcript || 'Nothing was heard. Check the microphone and record again.'}</p>
      </details>
    </div>
  )
}
