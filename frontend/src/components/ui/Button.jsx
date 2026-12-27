import { Link } from 'react-router-dom'
import { cx } from '../../lib/cx'
import Icon from './Icon'

const BASE =
  'press inline-flex items-center justify-center gap-2 rounded-full font-normal whitespace-nowrap select-none duration-150 disabled:cursor-not-allowed disabled:opacity-45'

const SIZES = {
  sm: 'h-9 px-4 text-sm gap-1.5',
  md: 'h-11 px-5 text-[1.0625rem]',
  lg: 'h-12 px-7 text-[1.0625rem]',
}

const VARIANTS = {
  // Apple's grammar: a filled blue pill for the action, a blue outline pill beside it.
  primary: 'bg-brand text-white hover:bg-brand-deep',
  secondary: 'border border-brand/80 bg-transparent text-brand hover:bg-brand-tint',
  danger: 'border border-[#e3b7b1] bg-sheet text-attention hover:border-attention hover:bg-attention-tint hover:text-attention-ink',
  // Kept for the public pages: on the light top bar these read as primary and secondary.
  onBrand: 'bg-white text-navy hover:bg-mist',
  outlineOnBrand: 'border border-white/70 bg-transparent text-white hover:bg-white/10',
  quiet: 'text-brand hover:text-brand-deep hover:underline underline-offset-4',
}

export function buttonClass({ variant = 'primary', size = 'md', className } = {}) {
  return cx(BASE, variant === 'quiet' ? 'h-auto px-0' : SIZES[size], VARIANTS[variant], className)
}

export default function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  loadingLabel,
  children,
  className,
  type = 'button',
  disabled,
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, className })}
      {...rest}
    >
      {loading ? (
        <Icon name="progress_activity" size={18} className="animate-spin" />
      ) : (
        icon && <Icon name={icon} size={size === 'sm' ? 18 : 20} />
      )}
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  )
}

export function ButtonLink({ to, variant = 'primary', size = 'md', icon, children, className, ...rest }) {
  return (
    <Link to={to} className={buttonClass({ variant, size, className })} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 18 : 20} />}
      {children}
    </Link>
  )
}
