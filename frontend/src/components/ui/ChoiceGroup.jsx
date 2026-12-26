import { cx } from '../../lib/cx'
import Icon from './Icon'
import Tilt from './Tilt'

// Option tiles in a grid; the filled radio mark and a dark edge carry the selection. Each tile
// leans in 3D towards the pointer while choosing, which makes the step feel physical.
export default function ChoiceGroup({ legend, name, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const selected = option.value === value
          return (
            <Tilt
              key={option.value}
              as="label"
              max={3}
              className={cx(
                'lift flex cursor-pointer items-start gap-2.5 rounded-[14px] border bg-sheet px-3.5 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                selected ? 'border-brand shadow-[inset_0_0_0_1px_var(--color-brand)]' : 'border-line hover:border-[#b9beb6]'
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <Icon
                name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
                size={20}
                className={cx('mt-px shrink-0', selected ? 'text-ink' : 'text-ink-3')}
              />
              <span className="flex flex-col gap-px">
                <span className={cx('text-base text-ink', selected ? 'font-semibold' : 'font-medium')}>{option.label}</span>
                {option.hint && <span className="text-xs text-ink-2">{option.hint}</span>}
              </span>
            </Tilt>
          )
        })}
      </div>
    </fieldset>
  )
}
