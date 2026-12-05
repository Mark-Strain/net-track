import React from 'react'
import { TrendingDown, TrendingUp, Minus } from 'lucide-react'
import { formatGBP, formatPercent } from '@shared/currency'

interface DeltaBadgeProps {
  /** Raw balance delta in pence (shown as the £ figure) */
  deltaPence: number | null
  /** Semantic Net Worth impact in pence (controls green vs red color; defaults to deltaPence) */
  impactPence?: number | null
  percentChange?: number | null
  showPence?: boolean
  privacyMode?: boolean
  size?: 'sm' | 'md'
  showIcon?: boolean
}

export const DeltaBadge: React.FC<DeltaBadgeProps> = ({
  deltaPence,
  impactPence,
  percentChange = null,
  showPence = true,
  privacyMode = false,
  size = 'sm',
  showIcon = true
}) => {
  if (deltaPence === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
        —
      </span>
    )
  }

  const effectiveImpact = impactPence !== undefined && impactPence !== null ? impactPence : deltaPence

  const isPositive = effectiveImpact > 0
  const isNegative = effectiveImpact < 0

  const colorClasses = isPositive
    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 ring-emerald-500/25'
    : isNegative
      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 ring-rose-500/25'
      : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 ring-slate-500/20'

  const sizeClasses =
    size === 'md' ? 'px-2.5 py-1 text-xs font-semibold' : 'px-2 py-0.5 text-xs font-medium'

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full ring-1 tabular-nums whitespace-nowrap ${colorClasses} ${sizeClasses}`}
    >
      {showIcon &&
        (isPositive ? (
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
        ) : isNegative ? (
          <TrendingDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Minus className="w-3 h-3 shrink-0" />
        ))}
      <span>{formatGBP(deltaPence, { showPence, signed: true, privacyMode })}</span>
      {percentChange !== null && !privacyMode && (
        <span className="opacity-80">({formatPercent(percentChange)})</span>
      )}
    </span>
  )
}
