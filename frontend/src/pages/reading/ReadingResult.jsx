import Icon from '../../components/ui/Icon'

export const LEVELS = {
  independent: { label: 'Reads this level on their own', tone: 'text-success', icon: 'check_circle', note: '95% or more of the words read correctly.' },
  instructional: { label: 'Ready with some help', tone: 'text-caution', icon: 'support', note: '90 to 94% read correctly: right for teaching, with support.' },
  frustration: { label: 'Too hard for now', tone: 'text-attention', icon: 'trending_down', note: 'Under 90% read correctly: try an easier passage next time.' },
}

const KIND_LABELS = { substituted: 'Said instead', skipped: 'Skipped', added: 'Added' }

export default function ReadingResult({ result }) {
  const level = LEVELS[result.level]
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-[14px] bg-sheet px-4 py-3">
          <dt className="text-xs font-medium text-ink-2">Accuracy</dt>
          <dd className="text-2xl font-semibold tabular-nums">{Math.round(result.accuracy)}%</dd>
          <dd className="text-xs text-ink-2">
            {result.words_correct} of {result.words_in_passage} words
          </dd>
        </div>
        <div className="rounded-[14px] bg-sheet px-4 py-3">
          <dt className="text-xs font-medium text-ink-2">Correct words per minute</dt>
          <dd className="text-2xl font-semibold tabular-nums">{Math.round(result.words_correct_per_minute)}</dd>
          <dd className="text-xs text-ink-2">in {Math.round(result.duration_seconds)} seconds</dd>
        </div>
        <div className="col-span-2 rounded-[14px] bg-sheet px-4 py-3 sm:col-span-1">
          <dt className="text-xs font-medium text-ink-2">Level for this passage</dt>
          <dd className={`flex items-center gap-1.5 text-base font-semibold ${level.tone}`}>
            <Icon name={level.icon} size={20} filled />
            {level.label}
          </dd>
          <dd className="text-xs text-ink-2">{level.note}</dd>
        </div>
      </dl>

      {result.miscues.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Words to practise</h3>
          <ul className="flex flex-wrap gap-2">
            {result.miscues.map((m, i) => (
              <li key={i} className="rounded-full border border-line bg-sheet px-3 py-1 text-sm">
                <span className="text-xs text-ink-2">{KIND_LABELS[m.kind] ?? m.kind}: </span>
                {m.kind === 'substituted' ? (
                  <>
                    <strong>{m.expected}</strong> → {m.said}
                  </>
                ) : (
                  <strong>{m.expected || m.said}</strong>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ink-2">What Sahayak heard</summary>
        <p className="mt-2 leading-relaxed">{result.transcript || 'Nothing was heard. Check the microphone and record again.'}</p>
      </details>
    </div>
  )
}
