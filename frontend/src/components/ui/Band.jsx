import { BANDS } from '../../lib/grades'
import { cx } from '../../lib/cx'

export function BandChip({ band, className, title }) {
  if (!band) return <span className="text-xs whitespace-nowrap text-ink-3">Not assessed</span>
  return (
    <span
      title={title ?? `Band ${band.id}: ${band.range} percent`}
      className={cx(
        'inline-flex min-w-9 flex-none items-center justify-center rounded-full px-2 py-px text-xs leading-[1.4] font-semibold whitespace-nowrap',
        className
      )}
      style={{ background: band.color, color: band.light ? 'var(--color-ink)' : '#fff' }}
    >
      {band.id}
    </span>
  )
}

// The class laid out on the eight-band scale; the legend under it carries the counts as text.
// Each segment names its band under the pointer, and the tall strip swells on hover.
export function BandStrip({ counts, total, tall = false }) {
  const summary = BANDS.map((b) => `${b.id} ${counts[b.id]}`).join(', ')
  return (
    <div>
      <div
        role="img"
        aria-label={`Students per grade band: ${summary}`}
        className={cx('flex gap-0.5 overflow-hidden rounded-full bg-surface-2', tall ? 'h-6' : 'h-3.5')}
      >
        {total > 0 &&
          BANDS.map((b) =>
            counts[b.id] > 0 ? (
              <span
                key={b.id}
                title={`${b.id}: ${b.range} percent, ${counts[b.id]} student${counts[b.id] === 1 ? '' : 's'}`}
                className={cx('band-seg', tall && 'band-seg-tall')}
                style={{ flex: counts[b.id], background: b.color }}
              />
            ) : null
          )}
      </div>
      <dl className="mt-2 grid grid-cols-8 text-center">
        {BANDS.map((b) => (
          <div key={b.id}>
            <dt className="text-xs font-semibold text-ink-2">{b.id}</dt>
            <dd className="text-sm tabular-nums text-ink">{counts[b.id]}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
