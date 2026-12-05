import React, { useMemo, useState } from 'react'
import {
  ArrowRight,
  CalendarPlus,
  Landmark,
  Layers,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Users
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AppSettings,
  MonthlySnapshot,
  OwnerFilter,
  TaxYearAllowance,
  UpsertTaxYearAllowanceInput
} from '@shared/types'
import { formatGBP, formatMonthLabel } from '@shared/currency'
import {
  applyScopeFilters,
  buildMonthlySummaries,
  buildTaxWrapperBreakdown,
  getCategoryTaxWrapper
} from '@shared/calculations'
import { UkHealthSection } from '../components/UkHealthSection'

interface UkHealthPageProps {
  accounts: Account[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  taxYearAllowances: TaxYearAllowance[]
  ownerFilter: OwnerFilter
  onChangeOwnerFilter: (owner: OwnerFilter) => void
  currentMonthKey: string
  settings: AppSettings
  onUpsertTaxYearAllowance: (input: UpsertTaxYearAllowanceInput) => Promise<void>
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>
  onGoToCheckIn: (monthKey?: string) => void
  onGoToAccounts: (focusAccountId?: string) => void
  onLoadDemoData: () => void
}

interface LiquidityTier {
  id: 'cash' | 'invested' | 'pension' | 'property'
  label: string
  subtitle: string
  amountPence: number
  percent: number
  color: string
  accountCount: number
}

const CASH_CATEGORIES = new Set(['Current Account', 'Savings Account', 'Cash ISA', 'Premium Bonds'])
const PENSION_CATEGORIES = new Set(['Workplace Pension', 'SIPP / Personal Pension'])

export const UkHealthPage: React.FC<UkHealthPageProps> = ({
  accounts,
  snapshots,
  balances,
  taxYearAllowances,
  ownerFilter,
  onChangeOwnerFilter,
  currentMonthKey,
  settings,
  onUpsertTaxYearAllowance,
  onUpdateSettings,
  onGoToCheckIn,
  onGoToAccounts,
  onLoadDemoData
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)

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

  const ownerScoped = useMemo(
    () => applyScopeFilters(accounts, balances, { wealthLens: 'total', ownerFilter }),
    [accounts, balances, ownerFilter]
  )

  const summaries = useMemo(
    () => buildMonthlySummaries(ownerScoped.accounts, snapshots, ownerScoped.balances),
    [ownerScoped, snapshots]
  )

  const activeSummary = useMemo(() => {
    if (summaries.length === 0) return null
    if (selectedMonth) {
      const match = summaries.find((s) => s.month === selectedMonth)
      if (match) return match
    }
    return summaries[summaries.length - 1]
  }, [summaries, selectedMonth])

  const wrapperAllocation = useMemo(
    () => buildTaxWrapperBreakdown(activeSummary),
    [activeSummary]
  )

  const liquidityTiers = useMemo<LiquidityTier[]>(() => {
    if (!activeSummary || activeSummary.totalAssetsPence <= 0) return []
    const buckets: Record<LiquidityTier['id'], { amountPence: number; count: number }> = {
      cash: { amountPence: 0, count: 0 },
      invested: { amountPence: 0, count: 0 },
      pension: { amountPence: 0, count: 0 },
      property: { amountPence: 0, count: 0 }
    }

    for (const row of activeSummary.accountRows) {
      if (row.account.type !== 'asset' || row.effectiveCurrentPence <= 0) continue
      const cat = row.account.category
      let tier: LiquidityTier['id'] = 'invested'
      if (CASH_CATEGORIES.has(cat)) tier = 'cash'
      else if (PENSION_CATEGORIES.has(cat)) tier = 'pension'
      else if (cat === 'Property') tier = 'property'

      buckets[tier].amountPence += row.effectiveCurrentPence
      buckets[tier].count += 1
    }

    const meta: Array<{
      id: LiquidityTier['id']
      label: string
      subtitle: string
      color: string
    }> = [
      {
        id: 'cash',
        label: 'Liquid Cash & Buffers',
        subtitle: 'Current, Savings, Cash ISA & Premium Bonds',
        color: '#0ea5e9'
      },
      {
        id: 'invested',
        label: 'Accessible Investments',
        subtitle: 'S&S ISA, LISA, GIA, Crypto & Other Assets',
        color: '#10b981'
      },
      {
        id: 'pension',
        label: 'Locked Pensions',
        subtitle: 'Accessible at UK Normal Minimum Pension Age (55/57+)',
        color: '#8b5cf6'
      },
      {
        id: 'property',
        label: 'Illiquid Property',
        subtitle: 'Gross property value before mortgage debt',
        color: '#f59e0b'
      }
    ]

    return meta
      .filter((m) => buckets[m.id].amountPence > 0)
      .map((m) => ({
        ...m,
        amountPence: buckets[m.id].amountPence,
        percent: (buckets[m.id].amountPence / activeSummary.totalAssetsPence) * 100,
        accountCount: buckets[m.id].count
      }))
  }, [activeSummary])

  // Tax-sheltered share of non-property assets (ISAs + PB + Pensions)
  const taxEfficiencyStats = useMemo(() => {
    if (!activeSummary) return null
    let shelteredPence = 0
    let taxablePence = 0
    for (const row of activeSummary.accountRows) {
      if (row.account.type !== 'asset' || row.effectiveCurrentPence <= 0) continue
      const wrapper = getCategoryTaxWrapper(row.account.category)
      if (wrapper === 'tax_free' || wrapper === 'pension') {
        shelteredPence += row.effectiveCurrentPence
      } else if (wrapper === 'taxable') {
        taxablePence += row.effectiveCurrentPence
      }
    }
    const financialTotal = shelteredPence + taxablePence
    const shelteredPercent = financialTotal > 0 ? (shelteredPence / financialTotal) * 100 : null
    return { shelteredPence, taxablePence, financialTotal, shelteredPercent }
  }, [activeSummary])

  if (accounts.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-xl w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-5">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            UK Tax &amp; Financial Health
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
            Add your UK accounts to track ISA, LISA &amp; Pension annual allowances, monitor your
            Emergency Fund runway, and check FSCS £85k deposit protection limits.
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
              <span>Preview with UK Demo Data</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!activeSummary) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
            <CalendarPlus className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Log a Monthly Snapshot First
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
            Enter your {formatMonthLabel(currentMonthKey, 'firstOfMonth')} balances to calculate
            Emergency Fund runway, FSCS exposure, and UK tax-wrapper allocation.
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

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Page Header + Owner / Month Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            UK Tax &amp; Health
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Annual allowances, emergency cash runway, FSCS protection &amp; tax wrappers as of{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {formatMonthLabel(activeSummary.month, 'firstOfMonth')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasMultiOwnerAccounts && (
            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs font-semibold">
              <span className="px-1.5 text-slate-500 dark:text-slate-400 inline-flex items-center">
                <Users className="w-3.5 h-3.5" />
              </span>
              {(
                [
                  { id: 'household', label: 'Household' },
                  { id: 'me', label: 'My Share' },
                  { id: 'partner', label: 'Partner' }
                ] as Array<{ id: OwnerFilter; label: string }>
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onChangeOwnerFilter(o.id)}
                  className={`px-2.5 py-1 rounded-lg transition ${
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

          <select
            aria-label="Viewing month"
            value={activeSummary.month}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {[...summaries].reverse().map((s) => (
              <option key={s.month} value={s.month}>
                {formatMonthLabel(s.month, 'firstOfMonth')}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Core 3-Card UK Health Suite: Allowances, Emergency Runway, FSCS Protection */}
      <UkHealthSection
        activeOwnerTotalSummary={activeSummary}
        taxYearAllowances={taxYearAllowances}
        ownerFilter={ownerFilter}
        hasMultiOwnerAccounts={hasMultiOwnerAccounts}
        hasPartnerAccounts={hasPartnerAccounts}
        settings={settings}
        onUpsertTaxYearAllowance={onUpsertTaxYearAllowance}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Tax-Wrapper & Liquidity Analysis Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* UK Tax-Wrapper Breakdown */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  UK Tax-Wrapper Split
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  How your assets sit across tax-free, pension &amp; taxable wrappers
                </p>
              </div>
            </div>

            {taxEfficiencyStats && taxEfficiencyStats.shelteredPercent !== null && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0 tabular-nums">
                {settings.privacyMode
                  ? '••% sheltered'
                  : `${taxEfficiencyStats.shelteredPercent.toFixed(0)}% ex-property sheltered`}
              </span>
            )}
          </div>

          {wrapperAllocation.length === 0 ? (
            <p className="text-xs text-slate-400">No positive asset balances in this month.</p>
          ) : (
            <div className="space-y-3.5">
              {wrapperAllocation.map((slice) => (
                <div key={slice.id}>
                  <div className="flex items-center justify-between text-xs mb-0.5 gap-2">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {slice.label}
                      </span>{' '}
                      <span className="text-slate-400">({slice.accountCount})</span>
                    </div>
                    <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                      {formatGBP(slice.amountPence, {
                        showPence: settings.showPence,
                        privacyMode: settings.privacyMode
                      })}{' '}
                      {!settings.privacyMode && (
                        <span className="text-slate-400 font-normal">
                          ({slice.percent.toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">{slice.subtitle}</p>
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
          )}
        </div>

        {/* Liquidity & Accessibility Breakdown */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Asset Liquidity Tiers
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Accessible cash &amp; investments vs locked pensions &amp; property
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToAccounts()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Accounts</span>
            </button>
          </div>

          {liquidityTiers.length === 0 ? (
            <p className="text-xs text-slate-400">No positive asset balances in this month.</p>
          ) : (
            <div className="space-y-3.5">
              {liquidityTiers.map((tier) => (
                <div key={tier.id}>
                  <div className="flex items-center justify-between text-xs mb-0.5 gap-2">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {tier.label}
                      </span>{' '}
                      <span className="text-slate-400">({tier.accountCount})</span>
                    </div>
                    <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                      {formatGBP(tier.amountPence, {
                        showPence: settings.showPence,
                        privacyMode: settings.privacyMode
                      })}{' '}
                      {!settings.privacyMode && (
                        <span className="text-slate-400 font-normal">
                          ({tier.percent.toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">{tier.subtitle}</p>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(2, tier.percent)}%`,
                        backgroundColor: tier.color
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
