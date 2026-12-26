import { Link } from 'react-router-dom'
import { cx } from '../../lib/cx'
import Icon from './Icon'

const BASE =
  'press inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none transition-[background-color,border-color,color,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-50'

const SIZES = {
  sm: 'h-[34px] px-3.5 text-sm gap-1.5',
  md: 'h-10 px-[18px] text-base',
  lg: 'h-12 px-6 text-base',
}

const VARIANTS = {
  primary: 'bg-brand text-white hover:bg-brand-deep',
  secondary: 'border border-field bg-sheet text-ink hover:border-[#b9beb6] hover:bg-surface-2',
  danger: 'border border-[#e3b7b1] bg-sheet text-attention hover:border-attention hover:bg-attention-tint hover:text-attention-ink',
  // Kept for the public pages: on the light top bar these read as primary and secondary.
  onBrand: 'bg-brand text-white hover:bg-brand-deep',
  outlineOnBrand: 'border border-field bg-sheet text-ink hover:border-[#b9beb6] hover:bg-surface-2',
  quiet: 'font-semibold text-accent hover:text-accent-deep hover:underline underline-offset-4',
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
