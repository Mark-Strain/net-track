import React, { useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Home,
  Landmark,
  LifeBuoy,
  PiggyBank,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Target,
  TrendingUp,
  Users
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AppSettings,
  Milestone,
  MonthlySnapshot,
  MonthlySummary,
  OwnerFilter,
  PeriodComparison,
  Property,
  TaxYearAllowance,
  WealthLens
} from '@shared/types'
import { formatGBP, formatMonthLabel, formatPercent, shiftMonth } from '@shared/currency'
import {
  applyScopeFilters,
  buildCategoryBreakdown,
  buildMonthlySummaries,
  buildTaxWrapperBreakdown,
  calculatePercentChange,
  computeEmergencyFundRunway,
  computeFscsExposure,
  computeMilestoneStatuses,
  computePeriodComparisons,
  computePropertyPortfolioSummary,
  computeTaxYearAllowanceSummary,
  formatInterestRate,
  formatIsoDateUK,
  getUkTaxYearStartMonth
} from '@shared/calculations'
import { DeltaBadge } from '../components/DeltaBadge'
import { ProviderLogo } from '../components/ProviderLogo'

interface DashboardPageProps {
  accounts: Account[]
  properties: Property[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  ownerTotalSummaries?: MonthlySummary[]
  milestones: Milestone[]
  taxYearAllowances: TaxYearAllowance[]
  wealthLens: WealthLens
  onChangeWealthLens: (lens: WealthLens) => void
  ownerFilter: OwnerFilter
  onChangeOwnerFilter: (owner: OwnerFilter) => void
  currentMonthKey: string
  isCurrentMonthLogged: boolean
  settings: AppSettings
  onGoToCheckIn: (monthKey?: string) => void
  onGoToAccounts: (focusAccountId?: string) => void
  onGoToProperties: (focusPropertyId?: string) => void
  onGoToHealth: () => void
  onGoToGoals: () => void
  onGoToMatrix: () => void
  onLoadDemoData: () => void
}

type RangeFilter = '6m' | 'ty' | 'ytd' | '1y' | 'all'
type AccountTableFilter = 'all' | 'asset' | 'liability'
type AllocationTab = 'wrapper' | 'asset' | 'liability'
type AccountPanelView = 'movers' | 'all'

const WEALTH_LENS_OPTIONS: Array<{
  id: WealthLens
  shortLabel: string
  label: string
  hint: string
}> = [
  {
    id: 'total',
    shortLabel: 'Total',
    label: 'Total Net Worth',
    hint: 'All UK assets & liabilities'
  },
  {
    id: 'liquid',
    shortLabel: 'Liquid',
    label: 'Liquid / Accessible',
    hint: 'Excludes locked Pensions, Property & Mortgage'
  },
  {
    id: 'ex_property',
    shortLabel: 'Ex-Property',
    label: 'Ex-Property',
    hint: 'Includes Pensions + Liquid; excludes Property & Mortgage'
  }
]

const RANGE_OPTIONS: Array<{ id: RangeFilter; label: string; kpiLabel: string }> = [
  { id: '6m', label: '6M', kpiLabel: '6-Month Change' },
  { id: 'ty', label: 'Tax Yr', kpiLabel: 'UK Tax Year' },
  { id: 'ytd', label: 'YTD', kpiLabel: 'Year to Date' },
  { id: '1y', label: '1Y', kpiLabel: '12-Month Change' },
  { id: 'all', label: 'All', kpiLabel: 'All-Time Change' }
]

export const DashboardPage: React.FC<DashboardPageProps> = ({
  accounts,
  properties,
  snapshots,
  balances,
  ownerTotalSummaries: precomputedOwnerTotalSummaries,
  milestones,
  taxYearAllowances,
  wealthLens,
  onChangeWealthLens,
  ownerFilter,
  onChangeOwnerFilter,
  currentMonthKey,
  isCurrentMonthLogged,
  settings,
  onGoToCheckIn,
  onGoToAccounts,
  onGoToProperties,
  onGoToHealth,
  onGoToGoals,
  onGoToMatrix,
  onLoadDemoData
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('1y')
  const [chartOverlay, setChartOverlay] = useState<'networth' | 'split'>('networth')
  const [accountPanelView, setAccountPanelView] = useState<AccountPanelView>('movers')
  const [tableFilter, setTableFilter] = useState<AccountTableFilter>('all')
  const [allocationTab, setAllocationTab] = useState<AllocationTab>('wrapper')

  const hasMultiOwnerAccounts = useMemo(
    () =>
      accounts.some(
        (a) => !a.excludeFromDashboard && (a.owner === 'joint' || a.owner === 'partner')
      ),
    [accounts]
  )

  const hasPartnerAccounts = useMemo(
    () => accounts.some((a) => !a.excludeFromDashboard && a.owner === 'partner'),
    [accounts]
  )

  // Scoped summaries for active Wealth Lens + Household Owner filter
  const summaries = useMemo(() => {
    if (wealthLens === 'total' && precomputedOwnerTotalSummaries) {
      return precomputedOwnerTotalSummaries
    }
    const scopedData = applyScopeFilters(accounts, balances, { wealthLens, ownerFilter })
    return buildMonthlySummaries(scopedData.accounts, snapshots, scopedData.balances)
  }, [accounts, balances, snapshots, wealthLens, ownerFilter, precomputedOwnerTotalSummaries])

  // Owner-scoped accounts & balances (used for owner-filtered milestones and total summaries fallback)
  const ownerScoped = useMemo(
    () => applyScopeFilters(accounts, balances, { wealthLens: 'total', ownerFilter }),
    [accounts, balances, ownerFilter]
  )

  // Owner-scoped total summaries (so Home Equity, Allowances, Runway & FSCS stay accurate under Liquid lens)
  const ownerTotalSummaries = useMemo(() => {
    if (precomputedOwnerTotalSummaries) return precomputedOwnerTotalSummaries
    if (wealthLens === 'total') return summaries
    return buildMonthlySummaries(ownerScoped.accounts, snapshots, ownerScoped.balances)
  }, [
    ownerScoped,
    snapshots,
    wealthLens,
    summaries,
    precomputedOwnerTotalSummaries
  ])

  const activeSummary = useMemo(() => {
    if (summaries.length === 0) return null
    if (selectedMonth) {
      const match = summaries.find((s) => s.month === selectedMonth)
      if (match) return match
    }
    return summaries[summaries.length - 1]
  }, [summaries, selectedMonth])

  const activeOwnerTotalSummary = useMemo(() => {
    if (!activeSummary) return null
    return ownerTotalSummaries.find((s) => s.month === activeSummary.month) ?? null
  }, [ownerTotalSummaries, activeSummary])

  const propertyPortfolio = useMemo(
    () =>
      computePropertyPortfolioSummary(properties, activeOwnerTotalSummary, {
        ownerFilter
      }),
    [properties, activeOwnerTotalSummary, ownerFilter]
  )

  const periodComparisons = useMemo(
    () => computePeriodComparisons(summaries, activeSummary?.month),
    [summaries, activeSummary?.month]
  )

  // Unified Period Comparison synced with chart rangeFilter (including 6M)
  const activePeriod = useMemo<PeriodComparison>(() => {
    if (rangeFilter !== '6m') {
      return periodComparisons[rangeFilter]
    }
    if (!activeSummary) {
      return {
        label: 'Last 6 Months',
        startMonth: null,
        endMonth: null,
        deltaPence: null,
        deltaPercent: null
      }
    }
    const endIdx = summaries.findIndex((s) => s.month === activeSummary.month)
    const earlierSummaries = endIdx >= 0 ? summaries.slice(0, endIdx + 1) : summaries
    const sixMonthsAgoKey = shiftMonth(activeSummary.month, -6)
    const baseline =
      earlierSummaries.find((s) => s.month === sixMonthsAgoKey) ??
      earlierSummaries.find((s) => s.month >= sixMonthsAgoKey)

    if (!baseline || baseline.month === activeSummary.month) {
      return {
        label: 'Last 6 Months',
        startMonth: activeSummary.month,
        endMonth: activeSummary.month,
        deltaPence: null,
        deltaPercent: null
      }
    }

    return {
      label: 'Last 6 Months',
      startMonth: baseline.month,
      endMonth: activeSummary.month,
      deltaPence: activeSummary.netWorthPence - baseline.netWorthPence,
      deltaPercent: calculatePercentChange(activeSummary.netWorthPence, baseline.netWorthPence)
    }
  }, [rangeFilter, periodComparisons, summaries, activeSummary])

  const milestoneStatuses = useMemo(
    () =>
      computeMilestoneStatuses(
        milestones,
        ownerScoped.accounts,
        snapshots,
        ownerScoped.balances
      ),
    [milestones, ownerScoped, snapshots]
  )

  // Compact UK Health Summary metrics (for status strip & attention alerts)
  const allowanceSummary = useMemo(
    () =>
      computeTaxYearAllowanceSummary(taxYearAllowances, activeOwnerTotalSummary, {
        ownerFilter,
        isMultiPersonHousehold: hasPartnerAccounts
      }),
    [taxYearAllowances, activeOwnerTotalSummary, ownerFilter, hasPartnerAccounts]
  )

  const fscs = useMemo(
    () => computeFscsExposure(activeOwnerTotalSummary, ownerFilter),
    [activeOwnerTotalSummary, ownerFilter]
  )

  const runway = useMemo(
    () =>
      computeEmergencyFundRunway(
        activeOwnerTotalSummary,
        settings.monthlyEssentialExpensesPence
      ),
    [activeOwnerTotalSummary, settings.monthlyEssentialExpensesPence]
  )

  const filteredChartSummaries = useMemo(() => {
    if (summaries.length === 0) return []
    const endIdx = activeSummary
      ? summaries.findIndex((s) => s.month === activeSummary.month)
      : summaries.length - 1
    const upToActive = endIdx >= 0 ? summaries.slice(0, endIdx + 1) : summaries
    if (upToActive.length === 0) return []

    const latestMonth = upToActive[upToActive.length - 1].month
    if (rangeFilter === '6m') {
      const sixMonthsAgo = shiftMonth(latestMonth, -6)
      return upToActive.filter((s) => s.month >= sixMonthsAgo)
    }
    if (rangeFilter === '1y') {
      const twelveMonthsAgo = shiftMonth(latestMonth, -12)
      return upToActive.filter((s) => s.month >= twelveMonthsAgo)
    }
    if (rangeFilter === 'ytd') {
      const latestYear = latestMonth.slice(0, 4)
      const prevDec = `${Number(latestYear) - 1}-12-01`
      return upToActive.filter((s) => s.month === prevDec || s.month.startsWith(latestYear))
    }
    if (rangeFilter === 'ty') {
      const tyStart = getUkTaxYearStartMonth(latestMonth)
      return upToActive.filter((s) => s.month >= tyStart)
    }
    return upToActive
  }, [summaries, activeSummary, rangeFilter])

  const chartData = useMemo(
    () =>
      filteredChartSummaries.map((s) => ({
        month: s.month,
        label: formatMonthLabel(s.month, 'short'),
        notes: s.notes,
        netWorthPounds: s.netWorthPence / 100,
        assetsPounds: s.totalAssetsPence / 100,
        liabilitiesPounds: s.totalLiabilitiesPence / 100,
        deltaPounds: (s.netWorthDeltaPence ?? 0) / 100,
        netWorthPence: s.netWorthPence,
        totalAssetsPence: s.totalAssetsPence,
        totalLiabilitiesPence: s.totalLiabilitiesPence,
        netWorthDeltaPence: s.netWorthDeltaPence,
        netWorthDeltaPercent: s.netWorthDeltaPercent
      })),
    [filteredChartSummaries]
  )

  const barChartData = useMemo(
    () => chartData.filter((d) => d.netWorthDeltaPence !== null),
    [chartData]
  )

  // Relevant milestone reference lines that fit cleanly within the chart's scale
  const chartMilestoneLines = useMemo(() => {
    if (chartOverlay !== 'networth' || chartData.length === 0 || ownerFilter !== 'household') {
      return []
    }
    const targetType =
      wealthLens === 'liquid' ? 'liquid_net_worth' : wealthLens === 'total' ? 'net_worth' : null
    if (!targetType) return []

    const maxPounds = Math.max(...chartData.map((d) => d.netWorthPounds), 1)
    const minPounds = Math.min(...chartData.map((d) => d.netWorthPounds), 0)

    return milestones
      .filter((m) => m.targetType === targetType)
      .map((m) => ({
        id: m.id,
        title: m.title,
        pounds: m.targetPence / 100,
        color: m.color
      }))
      .filter((m) => m.pounds >= minPounds * 0.7 && m.pounds <= maxPounds * 1.35)
      .slice(0, 2)
  }, [chartOverlay, chartData, milestones, wealthLens, ownerFilter])

  const assetAllocation = useMemo(
    () => buildCategoryBreakdown(activeSummary, 'asset'),
    [activeSummary]
  )

  const wrapperAllocation = useMemo(
    () => buildTaxWrapperBreakdown(activeSummary),
    [activeSummary]
  )

  const liabilityAllocation = useMemo(
    () => buildCategoryBreakdown(activeSummary, 'liability'),
    [activeSummary]
  )

  // Top 5 monthly movers (sorted by largest absolute net-worth impact, falling back to largest balance)
  const topMovers = useMemo(() => {
    if (!activeSummary) return []
    const rows = [...activeSummary.accountRows]
    const hasAnyDelta = rows.some((r) => r.netWorthImpactPence !== null && r.netWorthImpactPence !== 0)
    rows.sort((a, b) => {
      if (hasAnyDelta) {
        const aImpact = Math.abs(a.netWorthImpactPence ?? 0)
        const bImpact = Math.abs(b.netWorthImpactPence ?? 0)
        if (bImpact !== aImpact) return bImpact - aImpact
      }
      return b.effectiveCurrentPence - a.effectiveCurrentPence
    })
    return rows.slice(0, 5)
  }, [activeSummary])

  // Empty State Onboarding
  if (accounts.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-xl w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-5">
            <Landmark className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Welcome to NetTrack
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
            Track your UK Net Worth on the <strong>1st of every month</strong>. Add your asset and
            liability accounts once, enter their £ balances each month, and see both overall and
            account-by-account gains and losses automatically.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => onGoToAccounts()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add Your First Account</span>
            </button>
            <button
              onClick={onLoadDemoData}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Preview with 12-Month UK Demo Data</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Accounts exist, but zero snapshots logged yet
  if (!activeSummary) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
            <CalendarPlus className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Accounts Ready ({accounts.length})
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
            Log your first monthly £ snapshot for{' '}
            <strong>{formatMonthLabel(currentMonthKey, 'firstOfMonth')}</strong> to populate your
            Net Worth dashboard and month-over-month tracking.
          </p>
          <button
            onClick={() => onGoToCheckIn(currentMonthKey)}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
          >
            <span>Enter {formatMonthLabel(currentMonthKey, 'firstOfMonth')} Balances</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    )
  }

  const visibleAccountRows = activeSummary.accountRows.filter((row) =>
    tableFilter === 'all' ? true : row.account.type === tableFilter
  )
  const activeLensMeta =
    WEALTH_LENS_OPTIONS.find((l) => l.id === wealthLens) ?? WEALTH_LENS_OPTIONS[0]
  const activeRangeMeta = RANGE_OPTIONS.find((r) => r.id === rangeFilter) ?? RANGE_OPTIONS[3]

  // Unified actionable alerts (compact single strip instead of stacked banners)
  const attentionItems: Array<{
    id: string
    tone: 'rose' | 'amber'
    icon: React.FC<{ className?: string }>
    text: string
    actionLabel: string
    onAction: () => void
  }> = []

  if (propertyPortfolio && propertyPortfolio.remortgageAlerts.length > 0) {
    for (const alert of propertyPortfolio.remortgageAlerts) {
      const isExpired = alert.dealStatus.status === 'expired'
      attentionItems.push({
        id: `remortgage-${alert.property.id}`,
        tone: isExpired ? 'rose' : 'amber',
        icon: isExpired ? AlertTriangle : CalendarClock,
        text: isExpired
          ? `${alert.property.name}: Mortgage deal ended ${formatIsoDateUK(alert.property.dealEndDate)} — review to avoid SVR`
          : `${alert.property.name}: Mortgage deal ends ${formatIsoDateUK(alert.property.dealEndDate)} (${alert.dealStatus.countdownLabel})`,
        actionLabel: 'View Property',
        onAction: () => onGoToProperties(alert.property.id)
      })
    }
  }

  if (fscs.exceededCount > 0) {
    attentionItems.push({
      id: 'fscs-exceeded',
      tone: 'rose',
      icon: ShieldAlert,
      text: `${formatGBP(fscs.totalAtRiskPence, { showPence: false, privacyMode: settings.privacyMode })} above FSCS £120k deposit protection across ${fscs.exceededCount} ${fscs.exceededCount === 1 ? 'institution' : 'institutions'}`,
      actionLabel: 'Review FSCS',
      onAction: onGoToHealth
    })
  }

  // Next unachieved milestone (for compact Goals snapshot)
  const achievedMilestoneCount = milestoneStatuses.filter((m) => m.isAchieved).length
  const nextMilestone =
    milestoneStatuses.find((m) => !m.isAchieved) ??
    (milestoneStatuses.length > 0 ? milestoneStatuses[milestoneStatuses.length - 1] : null)

  // Next upcoming mortgage deal across portfolio (for compact Property footer)
  const nextPropertyDeal =
    propertyPortfolio?.items
      .filter((i) => i.property.hasMortgage && i.dealStatus.hasDealDates)
      .sort((a, b) => (a.dealStatus.daysRemaining ?? 99999) - (b.dealStatus.daysRemaining ?? 99999))[0] ??
    null

  const runwayStatusMeta =
    runway.status === 'unconfigured'
      ? {
          value: 'Not set',
          badge: 'Configure',
          badgeCls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
        }
      : runway.status === 'low'
        ? {
            value: settings.privacyMode ? '•• mo' : `${(runway.runwayMonths ?? 0).toFixed(1)} mo`,
            badge: 'Below 3m',
            badgeCls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
          }
        : runway.status === 'building'
          ? {
              value: settings.privacyMode ? '•• mo' : `${(runway.runwayMonths ?? 0).toFixed(1)} mo`,
              badge: 'Building',
              badgeCls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
            }
          : runway.status === 'healthy'
            ? {
                value: settings.privacyMode
                  ? '•• mo'
                  : `${(runway.runwayMonths ?? 0).toFixed(1)} mo`,
                badge: 'Healthy',
                badgeCls:
                  'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              }
            : {
                value: settings.privacyMode
                  ? '•• mo'
                  : `${(runway.runwayMonths ?? 0).toFixed(1)} mo`,
                badge: 'Strong 12m+',
                badgeCls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
              }

  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-7xl mx-auto">
      {/* Unified Compact Header & Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              {activeLensMeta.label}
            </h2>
            {wealthLens !== 'total' && (
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium">
                {activeLensMeta.hint}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {formatMonthLabel(activeSummary.month, 'firstOfMonth')}
            {activeSummary.previousMonth && (
              <> · vs {formatMonthLabel(activeSummary.previousMonth, 'firstOfMonth')}</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Wealth Lens Switcher */}
          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-xs font-semibold">
            {WEALTH_LENS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.hint}
                onClick={() => onChangeWealthLens(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg transition ${
                  wealthLens === opt.id
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {/* Household Owner Switcher */}
          {hasMultiOwnerAccounts && (
            <div className="inline-flex items-center gap-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-xs font-semibold">
              <span className="px-1.5 text-slate-400" title="Owner filter">
                <Users className="w-3.5 h-3.5" />
              </span>
              {(
                [
                  { id: 'household', label: 'Household' },
                  { id: 'me', label: 'Me' },
                  { id: 'partner', label: 'Partner' }
                ] as Array<{ id: OwnerFilter; label: string }>
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onChangeOwnerFilter(o.id)}
                  className={`px-2 py-1.5 rounded-lg transition ${
                    ownerFilter === o.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}

          {/* Month Selector */}
          <select
            aria-label="Viewing month"
            value={activeSummary.month}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {[...summaries].reverse().map((s) => (
              <option key={s.month} value={s.month}>
                {formatMonthLabel(s.month, 'firstOfMonth')}
              </option>
            ))}
          </select>

          {!isCurrentMonthLogged ? (
            <button
              onClick={() => onGoToCheckIn(currentMonthKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Log {formatMonthLabel(currentMonthKey, 'short')}</span>
            </button>
          ) : (
            <button
              onClick={() => onGoToCheckIn(activeSummary.month)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Unified Compact "Attention Needed" Strip (only when actionable warnings exist) */}
      {attentionItems.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 dark:bg-amber-500/10 divide-y divide-amber-500/15 overflow-hidden">
          {attentionItems.map((item) => {
            const Icon = item.icon
            const isRose = item.tone === 'rose'
            return (
              <div
                key={item.id}
                className={`px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  isRose ? 'bg-rose-500/8' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isRose
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {item.text}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={item.onAction}
                  className={`inline-flex items-center gap-1 font-bold shrink-0 hover:underline ${
                    isRose
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* 4 Hero KPI Cards (Card 4 synced to Chart Range) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Net Worth */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{activeLensMeta.label}</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
            {formatGBP(activeSummary.netWorthPence, {
              showPence: settings.showPence,
              privacyMode: settings.privacyMode
            })}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <DeltaBadge
              deltaPence={activeSummary.netWorthDeltaPence}
              percentChange={activeSummary.netWorthDeltaPercent}
              showPence={settings.showPence}
              privacyMode={settings.privacyMode}
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">vs prev month</span>
          </div>
        </div>

        {/* Card 2: Assets */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{wealthLens === 'total' ? 'Total Assets' : 'Included Assets'}</span>
            <Landmark className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
            {formatGBP(activeSummary.totalAssetsPence, {
              showPence: settings.showPence,
              privacyMode: settings.privacyMode
            })}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <DeltaBadge
              deltaPence={activeSummary.assetsDeltaPence}
              percentChange={activeSummary.assetsDeltaPercent}
              showPence={settings.showPence}
              privacyMode={settings.privacyMode}
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">MoM</span>
          </div>
        </div>

        {/* Card 3: Liabilities */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{wealthLens === 'total' ? 'Total Liabilities' : 'Included Liabilities'}</span>
            <CreditCard className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
            {formatGBP(activeSummary.totalLiabilitiesPence, {
              showPence: settings.showPence,
              privacyMode: settings.privacyMode
            })}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <DeltaBadge
              deltaPence={activeSummary.liabilitiesDeltaPence}
              impactPence={
                activeSummary.liabilitiesDeltaPence !== null
                  ? -activeSummary.liabilitiesDeltaPence
                  : null
              }
              percentChange={activeSummary.liabilitiesDeltaPercent}
              showPence={settings.showPence}
              privacyMode={settings.privacyMode}
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">debt MoM</span>
          </div>
        </div>

        {/* Card 4: Synced Period Gain / Loss */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{activeRangeMeta.kpiLabel}</span>
            <Award className="w-4 h-4 text-purple-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
            {activePeriod.deltaPence !== null
              ? formatGBP(activePeriod.deltaPence, {
                  showPence: settings.showPence,
                  signed: true,
                  privacyMode: settings.privacyMode
                })
              : '—'}
          </div>
          <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {activePeriod.deltaPercent !== null && !settings.privacyMode && (
              <span
                className={`font-semibold shrink-0 ${
                  (activePeriod.deltaPence ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatPercent(activePeriod.deltaPercent)}
              </span>
            )}
            <span className="truncate" title={activePeriod.label}>
              {activePeriod.startMonth && activePeriod.endMonth && activePeriod.deltaPence !== null
                ? `${formatMonthLabel(activePeriod.startMonth)} → ${formatMonthLabel(activePeriod.endMonth)}`
                : 'Log 2+ months in range'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row: Net Worth Trajectory + Monthly Gain/Loss Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Net Worth History Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {activeLensMeta.label} Progression
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                1st-of-the-month £ trajectory
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-medium">
                <button
                  onClick={() => setChartOverlay('networth')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    chartOverlay === 'networth'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Net Worth
                </button>
                <button
                  onClick={() => setChartOverlay('split')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    chartOverlay === 'split'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Assets vs Debt
                </button>
              </div>

              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
                {RANGE_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRangeFilter(r.id)}
                    className={`px-2 py-1 rounded-md transition ${
                      rangeFilter === r.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="assetGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="liabGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={settings.theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: settings.theme === 'dark' ? '#94a3b8' : '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: settings.theme === 'dark' ? '#94a3b8' : '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tickFormatter={(val: number) =>
                    settings.privacyMode
                      ? '£•••'
                      : formatGBP(Math.round(val * 100), { compact: true })
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null
                    const d = payload[0].payload as (typeof chartData)[number]
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg text-xs space-y-1.5 max-w-xs">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatMonthLabel(d.month, 'firstOfMonth')}
                        </p>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Net Worth:</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatGBP(d.netWorthPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Assets:</span>
                          <span className="font-medium text-sky-500 tabular-nums">
                            {formatGBP(d.totalAssetsPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Liabilities:</span>
                          <span className="font-medium text-rose-500 tabular-nums">
                            {formatGBP(d.totalLiabilitiesPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        {d.netWorthDeltaPence !== null && (
                          <div className="pt-1 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                            <span className="text-slate-500">MoM Change:</span>
                            <span
                              className={`font-semibold tabular-nums ${
                                d.netWorthDeltaPence >= 0 ? 'text-emerald-500' : 'text-rose-500'
                              }`}
                            >
                              {formatGBP(d.netWorthDeltaPence, {
                                showPence: settings.showPence,
                                signed: true,
                                privacyMode: settings.privacyMode
                              })}{' '}
                              ({formatPercent(d.netWorthDeltaPercent)})
                            </span>
                          </div>
                        )}
                        {d.notes && (
                          <p className="pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px] text-amber-600 dark:text-amber-300 italic">
                            &ldquo;{d.notes}&rdquo;
                          </p>
                        )}
                      </div>
                    )
                  }}
                />
                {!settings.privacyMode &&
                  chartMilestoneLines.map((ms) => (
                    <ReferenceLine
                      key={ms.id}
                      y={ms.pounds}
                      stroke={ms.color}
                      strokeDasharray="4 4"
                      strokeOpacity={0.75}
                      label={{
                        value: ms.title,
                        position: 'insideTopLeft',
                        fill: ms.color,
                        fontSize: 10
                      }}
                    />
                  ))}
                {chartOverlay === 'networth' && (
                  <Area
                    type="monotone"
                    dataKey="netWorthPounds"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#nwGrad)"
                    dot={{ r: 3, fill: '#10b981' }}
                    activeDot={{ r: 5 }}
                  />
                )}
                {chartOverlay === 'split' && (
                  <Area
                    type="monotone"
                    dataKey="assetsPounds"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                    fill="url(#assetGrad)"
                  />
                )}
                {chartOverlay === 'split' && (
                  <Area
                    type="monotone"
                    dataKey="liabilitiesPounds"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    fill="url(#liabGrad)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Monthly Gains & Losses Bar Chart */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Monthly Gains &amp; Losses
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Month-over-month £ change
            </p>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barChartData}
                margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={settings.theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(val: number) =>
                    settings.privacyMode
                      ? '£••'
                      : formatGBP(Math.round(val * 100), { compact: true, signed: true })
                  }
                />
                <ReferenceLine y={0} stroke="#64748b" strokeOpacity={0.5} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null
                    const d = payload[0].payload as (typeof chartData)[number]
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 shadow-lg text-xs">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatMonthLabel(d.month, 'firstOfMonth')}
                        </p>
                        <p
                          className={`mt-1 font-semibold tabular-nums ${
                            (d.netWorthDeltaPence ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {formatGBP(d.netWorthDeltaPence ?? 0, {
                            showPence: settings.showPence,
                            signed: true,
                            privacyMode: settings.privacyMode
                          })}{' '}
                          ({formatPercent(d.netWorthDeltaPercent)})
                        </p>
                      </div>
                    )
                  }}
                />
                <Bar dataKey="deltaPounds" radius={[6, 6, 0, 0]}>
                  {barChartData.map((entry) => (
                      <Cell
                        key={entry.month}
                        fill={(entry.netWorthDeltaPence ?? 0) >= 0 ? '#10b981' : '#f43f5e'}
                      />
                    ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Compact UK Financial Health Status Strip (Click-through to UK Tax & Health Page) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Pill 1: UK Tax-Year ISA Allowance */}
        <button
          type="button"
          onClick={onGoToHealth}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500/40 px-4 py-3 transition group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <PiggyBank className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                ISA ({allowanceSummary.info.taxYear})
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {formatGBP(allowanceSummary.isaTotalUsedPence, {
                showPence: false,
                privacyMode: settings.privacyMode
              })}{' '}
              <span className="font-normal text-slate-500 dark:text-slate-400">
                /{' '}
                {formatGBP(allowanceSummary.isaLimitPence, {
                  showPence: false,
                  privacyMode: settings.privacyMode
                })}
              </span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {allowanceSummary.info.daysRemaining}d left
            </span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                allowanceSummary.isaOverLimitPence > 0 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, allowanceSummary.isaPercent)}%` }}
            />
          </div>
        </button>

        {/* Pill 2: Emergency Fund Runway */}
        <button
          type="button"
          onClick={onGoToHealth}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-500/40 px-4 py-3 transition group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <LifeBuoy className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                Emergency Runway
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition shrink-0" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              {runwayStatusMeta.value}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${runwayStatusMeta.badgeCls}`}
            >
              {runwayStatusMeta.badge}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
            Liquid cash:{' '}
            {formatGBP(runway.liquidCashPence, {
              showPence: false,
              privacyMode: settings.privacyMode
            })}
          </p>
        </button>

        {/* Pill 3: FSCS £120k Deposit Protection */}
        <button
          type="button"
          onClick={onGoToHealth}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500/40 px-4 py-3 transition group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  fscs.exceededCount > 0
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : fscs.approachingCount > 0
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {fscs.exceededCount > 0 ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : fscs.approachingCount > 0 ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </div>
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                FSCS £120k Protection
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition shrink-0" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">
              {fscs.exceededCount > 0
                ? `${formatGBP(fscs.totalAtRiskPence, { showPence: false, privacyMode: settings.privacyMode })} at risk`
                : fscs.institutions.length === 0
                  ? 'No cash banks'
                  : `${fscs.institutions.length} ${fscs.institutions.length === 1 ? 'bank' : 'banks'} checked`}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                fscs.exceededCount > 0
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  : fscs.approachingCount > 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              }`}
            >
              {fscs.exceededCount > 0
                ? `${fscs.exceededCount} Over`
                : fscs.approachingCount > 0
                  ? `${fscs.approachingCount} Near`
                  : 'Protected'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            View allowances, runway &amp; full FSCS details
          </p>
        </button>
      </div>

      {/* Slim Property Equity & Next Milestone Row */}
      {(propertyPortfolio || nextMilestone) && (
        <div
          className={`grid grid-cols-1 ${
            propertyPortfolio && nextMilestone ? 'lg:grid-cols-2' : ''
          } gap-5`}
        >
          {/* Compact Home Equity & LTV Card */}
          {propertyPortfolio && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Home className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {propertyPortfolio.items.length > 1
                        ? `Property Portfolio (${propertyPortfolio.items.length})`
                        : propertyPortfolio.items.length === 1
                          ? propertyPortfolio.items[0].property.name
                          : 'Home Equity & LTV'}
                    </h3>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                    {settings.privacyMode ? 'LTV Hidden' : propertyPortfolio.currentBandLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onGoToProperties()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <span>Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                    Net Equity
                  </p>
                  <p className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatGBP(propertyPortfolio.totalEquityPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                    Value / Debt
                  </p>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums mt-1">
                    {formatGBP(propertyPortfolio.totalPropertyValuePence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatGBP(propertyPortfolio.totalMortgageBalancePence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}{' '}
                    debt
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                    Blended LTV
                  </p>
                  <p className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {settings.privacyMode
                      ? '••.%'
                      : propertyPortfolio.weightedLtvPercent !== null
                        ? `${propertyPortfolio.weightedLtvPercent.toFixed(1)}%`
                        : '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="h-2 rounded-full bg-rose-500/20 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, propertyPortfolio.equitySharePercent))}%`
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 gap-2">
                  <span>
                    {settings.privacyMode
                      ? 'Equity / LTV masked'
                      : `${propertyPortfolio.equitySharePercent.toFixed(1)}% owned equity`}
                  </span>
                  {nextPropertyDeal ? (
                    <button
                      type="button"
                      onClick={() => onGoToProperties(nextPropertyDeal.property.id)}
                      className="truncate hover:underline font-medium text-slate-600 dark:text-slate-300"
                    >
                      Deal ends {formatIsoDateUK(nextPropertyDeal.property.dealEndDate)} (
                      {nextPropertyDeal.dealStatus.countdownLabel})
                    </button>
                  ) : (
                    propertyPortfolio.nextBandTargetPercent !== null &&
                    propertyPortfolio.penceToNextBand !== null &&
                    propertyPortfolio.penceToNextBand > 0 && (
                      <span className="truncate tabular-nums">
                        {formatGBP(propertyPortfolio.penceToNextBand, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}{' '}
                        to ≤{propertyPortfolio.nextBandTargetPercent}% LTV
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Compact Next Milestone Card */}
          {nextMilestone && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {nextMilestone.isAchieved ? 'All Milestones Achieved' : 'Next Milestone'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {achievedMilestoneCount} of {milestoneStatuses.length} achieved
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToGoals}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
                >
                  <span>Goals &amp; Forecast</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {nextMilestone.milestone.title}
                  </span>
                  <span className="text-[11px] tabular-nums shrink-0 text-slate-500 dark:text-slate-400">
                    {nextMilestone.isAchieved ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          Achieved{' '}
                          {nextMilestone.achievedMonth
                            ? formatMonthLabel(nextMilestone.achievedMonth)
                            : ''}
                        </span>
                      </span>
                    ) : nextMilestone.estimatedMonth ? (
                      <span>Est. {formatMonthLabel(nextMilestone.estimatedMonth)}</span>
                    ) : (
                      <span>{nextMilestone.progressPercent.toFixed(0)}%</span>
                    )}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(2, nextMilestone.progressPercent)}%`,
                      backgroundColor: nextMilestone.milestone.color
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {formatGBP(nextMilestone.currentPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}{' '}
                    /{' '}
                    {formatGBP(nextMilestone.milestone.targetPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </span>
                  <span>
                    {settings.privacyMode
                      ? '••%'
                      : `${Math.min(100, nextMilestone.progressPercent).toFixed(1)}%`}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Analytical Section: Top Movers (expandable to All Accounts) + Unified Tabbed Allocation */}
      <div
        className={`grid grid-cols-1 ${
          accountPanelView === 'movers' ? 'lg:grid-cols-12' : ''
        } gap-5`}
      >
        {/* Top Movers / Expandable Full Account Breakdown */}
        <div
          className={`${
            accountPanelView === 'movers' ? 'lg:col-span-7' : ''
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col`}
        >
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {accountPanelView === 'movers'
                  ? 'Top Monthly Movers'
                  : 'Account-by-Account Breakdown'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {accountPanelView === 'movers'
                  ? `Largest £ impacts in ${formatMonthLabel(activeSummary.month, 'short')}`
                  : `All balances & MoM changes for ${formatMonthLabel(activeSummary.month, 'firstOfMonth')}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {accountPanelView === 'all' && (
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
                  {(['all', 'asset', 'liability'] as AccountTableFilter[]).map((f) => (
                    <button
                      key={f}
                      onClick={() => setTableFilter(f)}
                      className={`px-2.5 py-1 rounded-md transition ${
                        tableFilter === f
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {f === 'all' ? 'All' : f === 'asset' ? 'Assets' : 'Debt'}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setAccountPanelView('movers')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    accountPanelView === 'movers'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Top 5
                </button>
                <button
                  type="button"
                  onClick={() => setAccountPanelView('all')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    accountPanelView === 'all'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  All ({activeSummary.accountRows.length})
                </button>
              </div>

              <button
                type="button"
                onClick={onGoToMatrix}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Matrix →
              </button>
            </div>
          </div>

          {accountPanelView === 'movers' ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 flex-1">
              {topMovers.map((row) => (
                <div
                  key={row.account.id}
                  onClick={() => onGoToAccounts(row.account.id)}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {row.account.institution ? (
                      <div className="relative shrink-0">
                        <ProviderLogo
                          provider={row.account.institution}
                          size="sm"
                          fallbackColor={row.account.color}
                        />
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900"
                          style={{ backgroundColor: row.account.color }}
                        />
                      </div>
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.account.color }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                        <span className="truncate">{row.account.name}</span>
                        <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-70 transition text-slate-400 shrink-0" />
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {row.account.category}
                        {row.account.institution ? ` · ${row.account.institution}` : ''}
                        {row.account.type === 'liability' &&
                        row.account.interestRatePercent !== null
                          ? ` · ${formatInterestRate(row.account.interestRatePercent)}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {row.currentPence !== null
                          ? formatGBP(row.currentPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })
                          : '—'}
                      </div>
                      <div className="mt-0.5 flex justify-end">
                        <DeltaBadge
                          deltaPence={row.balanceDeltaPence}
                          impactPence={row.netWorthImpactPence}
                          percentChange={row.percentChange}
                          showPence={settings.showPence}
                          privacyMode={settings.privacyMode}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {activeSummary.accountRows.length > 5 && (
                <button
                  type="button"
                  onClick={() => setAccountPanelView('all')}
                  className="w-full px-5 py-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-center"
                >
                  Show all {activeSummary.accountRows.length} accounts
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-950/40">
                    <th className="text-left px-5 py-3">Account</th>
                    <th className="text-left px-3 py-3">Category</th>
                    <th className="text-right px-3 py-3">
                      {activeSummary.previousMonth
                        ? formatMonthLabel(activeSummary.previousMonth, 'short')
                        : 'Prev Month'}
                    </th>
                    <th className="text-right px-3 py-3">
                      {formatMonthLabel(activeSummary.month, 'short')}
                    </th>
                    <th className="text-right px-3 py-3">MoM Change (£ &amp; %)</th>
                    <th className="text-right px-5 py-3">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {visibleAccountRows.map((row) => (
                    <tr
                      key={row.account.id}
                      onClick={() => onGoToAccounts(row.account.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition group"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          {row.account.institution ? (
                            <div className="relative shrink-0">
                              <ProviderLogo
                                provider={row.account.institution}
                                size="sm"
                                fallbackColor={row.account.color}
                              />
                              <span
                                className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900"
                                style={{ backgroundColor: row.account.color }}
                              />
                            </div>
                          ) : (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.account.color }}
                            />
                          )}
                          <div>
                            <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                              <span>{row.account.name}</span>
                              {row.account.type === 'liability' &&
                                row.account.interestRatePercent !== null && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
                                    {formatInterestRate(row.account.interestRatePercent)}
                                  </span>
                                )}
                              {row.account.owner !== 'me' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                                  {row.account.owner === 'joint'
                                    ? `Joint ${row.account.ownershipShare}%`
                                    : 'Partner'}
                                </span>
                              )}
                              <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-70 transition text-slate-400" />
                            </div>
                            {row.account.institution && (
                              <div className="text-xs text-slate-400">{row.account.institution}</div>
                            )}
                            {row.note && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md">
                                <StickyNote className="w-3 h-3 shrink-0" />
                                <span>{row.note}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            row.account.type === 'asset'
                              ? 'bg-sky-500/10 text-sky-600 dark:text-sky-300'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {row.account.category}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {row.previousPence !== null
                          ? formatGBP(row.previousPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">
                        {row.currentPence !== null ? (
                          formatGBP(row.currentPence, {
                            showPence: settings.showPence,
                            privacyMode: settings.privacyMode
                          })
                        ) : (
                          <span className="text-xs italic text-amber-500">Not entered</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <DeltaBadge
                          deltaPence={row.balanceDeltaPence}
                          impactPence={row.netWorthImpactPence}
                          percentChange={row.percentChange}
                          showPence={settings.showPence}
                          privacyMode={settings.privacyMode}
                        />
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {settings.privacyMode ? '••%' : `${row.shareOfTypePercent.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeSummary.notes && (
            <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Note:</span>{' '}
              {activeSummary.notes}
            </div>
          )}
        </div>

        {/* Single Unified Tabbed Allocation Card (Wrappers | Assets | Liabilities) */}
        <div
          className={`${
            accountPanelView === 'movers' ? 'lg:col-span-5' : ''
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Allocation</span>
            </h3>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
              {(
                [
                  { id: 'wrapper', label: 'Wrappers' },
                  { id: 'asset', label: 'Assets' },
                  { id: 'liability', label: 'Liabilities' }
                ] as Array<{ id: AllocationTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAllocationTab(tab.id)}
                  className={`px-2.5 py-0.5 rounded-md transition ${
                    allocationTab === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {allocationTab === 'wrapper' &&
            (wrapperAllocation.length === 0 ? (
              <p className="text-xs text-slate-400">No positive asset balances in this month.</p>
            ) : (
              <div className="space-y-3.5">
                {wrapperAllocation.map((slice) => (
                  <div key={slice.id}>
                    <div className="flex items-center justify-between text-xs mb-0.5 gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {slice.label}{' '}
                        <span className="text-slate-400 font-normal">({slice.accountCount})</span>
                      </span>
                      <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                        {formatGBP(slice.amountPence, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}{' '}
                        {!settings.privacyMode && (
                          <span className="text-slate-400 font-normal">
                            ({slice.percent.toFixed(1)}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5 truncate">{slice.subtitle}</p>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, slice.percent)}%`,
                          backgroundColor: slice.color
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))}

          {allocationTab === 'asset' &&
            (assetAllocation.length === 0 ? (
              <p className="text-xs text-slate-400">No positive asset balances in this month.</p>
            ) : (
              <div className="space-y-3">
                {assetAllocation.map((slice) => (
                  <div key={slice.category}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                        {slice.category}{' '}
                        <span className="text-slate-400">({slice.accountCount})</span>
                      </span>
                      <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                        {formatGBP(slice.amountPence, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}{' '}
                        {!settings.privacyMode && (
                          <span className="text-slate-400 font-normal">
                            ({slice.percent.toFixed(1)}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, slice.percent)}%`,
                          backgroundColor: slice.color
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))}

          {allocationTab === 'liability' &&
            (liabilityAllocation.length === 0 ? (
              <p className="text-xs text-emerald-500 font-medium">
                £0 liabilities recorded for this month — debt-free!
              </p>
            ) : (
              <div className="space-y-3">
                {liabilityAllocation.map((slice) => (
                  <div key={slice.category}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                        {slice.category}{' '}
                        <span className="text-slate-400">({slice.accountCount})</span>
                      </span>
                      <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                        {formatGBP(slice.amountPence, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}{' '}
                        {!settings.privacyMode && (
                          <span className="text-slate-400 font-normal">
                            ({slice.percent.toFixed(1)}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, slice.percent)}%`,
                          backgroundColor: slice.color
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}
