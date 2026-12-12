import {
  Account,
  AccountBalance,
  AccountHistoryPoint,
  AccountMoMRow,
  Milestone,
  MonthlySnapshot,
  MonthlySummary,
  MortgageDealType,
  OwnerFilter,
  PeriodComparison,
  Property,
  TaxYearAllowance,
  WealthLens
} from './types'
import { normalizeMonthKey, parseGBPToPence, shiftMonth } from './currency'
import { resolveFscsBankingGroup } from './providers'

export function monthDiff(startMonthKey: string, endMonthKey: string): number {
  const start = normalizeMonthKey(startMonthKey)
  const end = normalizeMonthKey(endMonthKey)
  const startYear = Number(start.slice(0, 4))
  const startMonth = Number(start.slice(5, 7))
  const endYear = Number(end.slice(0, 4))
  const endMonth = Number(end.slice(5, 7))
  return (endYear - startYear) * 12 + (endMonth - startMonth)
}

export function calculatePercentChange(
  currentPence: number,
  previousPence: number | null
): number | null {
  if (previousPence === null || previousPence === 0) {
    return null
  }
  return ((currentPence - previousPence) / Math.abs(previousPence)) * 100
}

const ILLIQUID_PENSION_CATEGORIES = new Set(['Workplace Pension', 'SIPP / Personal Pension'])
const PROPERTY_CATEGORIES = new Set(['Property', 'Mortgage'])

export function isAccountInWealthLens(account: Account, lens: WealthLens): boolean {
  if (lens === 'total') return true
  if (lens === 'ex_property') {
    return !PROPERTY_CATEGORIES.has(account.category)
  }
  // 'liquid': excludes locked pensions + property & mortgage
  return (
    !PROPERTY_CATEGORIES.has(account.category) && !ILLIQUID_PENSION_CATEGORIES.has(account.category)
  )
}

export function getAccountOwnerMultiplier(account: Account, ownerFilter: OwnerFilter): number {
  const owner = account.owner ?? 'me'
  const share = Math.min(100, Math.max(0, account.ownershipShare ?? (owner === 'joint' ? 50 : 100)))

  if (ownerFilter === 'household') return 1
  if (ownerFilter === 'me') {
    if (owner === 'me') return 1
    if (owner === 'joint') return share / 100
    return 0
  }
  // ownerFilter === 'partner'
  if (owner === 'partner') return 1
  if (owner === 'joint') return (100 - share) / 100
  return 0
}

export function formatInterestRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return ''
  return `${parseFloat(rate.toFixed(2))}%`
}

/**
 * Filters accounts and scales balances according to UK Wealth Lens, Household Ownership view,
 * and Dashboard/calculation inclusion (accounts with excludeFromDashboard are omitted by default).
 */
export function applyScopeFilters(
  accounts: Account[],
  balances: AccountBalance[],
  options: { wealthLens?: WealthLens; ownerFilter?: OwnerFilter; includeExcluded?: boolean } = {}
): { accounts: Account[]; balances: AccountBalance[] } {
  const { wealthLens = 'total', ownerFilter = 'household', includeExcluded = false } = options
  const hasExcluded = !includeExcluded && accounts.some((a) => a.excludeFromDashboard)
  if (wealthLens === 'total' && ownerFilter === 'household' && !hasExcluded) {
    return { accounts, balances }
  }

  const multiplierByAccountId = new Map<string, number>()
  const filteredAccounts: Account[] = []

  for (const acc of accounts) {
    if (!includeExcluded && acc.excludeFromDashboard) continue
    if (!isAccountInWealthLens(acc, wealthLens)) continue
    const mult = getAccountOwnerMultiplier(acc, ownerFilter)
    if (mult <= 0) continue
    filteredAccounts.push(acc)
    multiplierByAccountId.set(acc.id, mult)
  }

  const filteredBalances: AccountBalance[] = []
  for (const bal of balances) {
    const mult = multiplierByAccountId.get(bal.accountId)
    if (mult === undefined) continue
    filteredBalances.push(
      mult === 1
        ? bal
        : {
            ...bal,
            amountPence: Math.round(bal.amountPence * mult)
          }
    )
  }

  return { accounts: filteredAccounts, balances: filteredBalances }
}

/**
 * Computes full chronological MonthlySummary array across all recorded months,
 * including both Total Net Worth MoM gains/losses and Per-Account MoM changes.
 */
export function buildMonthlySummaries(
  accounts: Account[],
  snapshots: MonthlySnapshot[],
  balances: AccountBalance[]
): MonthlySummary[] {
  // Collect all unique months from snapshots & balances, sorted ascending
  const monthSet = new Set<string>()
  const snapshotMap = new Map<string, MonthlySnapshot>()

  for (const snap of snapshots) {
    monthSet.add(snap.month)
    snapshotMap.set(snap.month, snap)
  }
  for (const bal of balances) {
    monthSet.add(bal.month)
  }

  const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b))
  if (sortedMonths.length === 0) {
    return []
  }

  // Index balances by month -> accountId -> AccountBalance
  const balancesByMonth = new Map<string, Map<string, AccountBalance>>()
  for (const bal of balances) {
    let accMap = balancesByMonth.get(bal.month)
    if (!accMap) {
      accMap = new Map()
      balancesByMonth.set(bal.month, accMap)
    }
    accMap.set(bal.accountId, bal)
  }

  const orderedAccounts = [...accounts].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'asset' ? -1 : 1
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder
    return a.name.localeCompare(b.name)
  })

  const summaries: MonthlySummary[] = []

  for (let i = 0; i < sortedMonths.length; i++) {
    const month = sortedMonths[i]
    const prevSummary = i > 0 ? summaries[i - 1] : null
    const previousMonth = prevSummary ? prevSummary.month : null
    const currentBalances = balancesByMonth.get(month) ?? new Map<string, AccountBalance>()
    const previousBalances = previousMonth
      ? (balancesByMonth.get(previousMonth) ?? new Map<string, AccountBalance>())
      : null

    let totalAssetsPence = 0
    let totalLiabilitiesPence = 0
    let recordedAccountCount = 0

    for (const acc of orderedAccounts) {
      const entry = currentBalances.get(acc.id)
      if (entry !== undefined) {
        recordedAccountCount++
        if (acc.type === 'asset') {
          totalAssetsPence += entry.amountPence
        } else {
          totalLiabilitiesPence += entry.amountPence
        }
      }
    }

    const netWorthPence = totalAssetsPence - totalLiabilitiesPence

    const accountRows: AccountMoMRow[] = []
    for (const acc of orderedAccounts) {
      const curEntry = currentBalances.get(acc.id)
      const prevEntry = previousBalances ? previousBalances.get(acc.id) : undefined

      // Skip archived accounts that have neither current nor previous entry in this month
      if (acc.isArchived && curEntry === undefined && prevEntry === undefined) {
        continue
      }

      const currentPence = curEntry !== undefined ? curEntry.amountPence : null
      const effectiveCurrentPence = currentPence ?? 0
      const previousPence = prevEntry !== undefined ? prevEntry.amountPence : null

      let balanceDeltaPence: number | null = null
      let netWorthImpactPence: number | null = null
      let percentChange: number | null = null

      if (currentPence !== null && previousPence !== null) {
        balanceDeltaPence = currentPence - previousPence
        netWorthImpactPence = acc.type === 'asset' ? balanceDeltaPence : -balanceDeltaPence
        percentChange = calculatePercentChange(currentPence, previousPence)
      }

      const denominator = acc.type === 'asset' ? totalAssetsPence : totalLiabilitiesPence
      const shareOfTypePercent =
        denominator > 0 && effectiveCurrentPence > 0
          ? (effectiveCurrentPence / denominator) * 100
          : 0

      accountRows.push({
        account: acc,
        currentPence,
        effectiveCurrentPence,
        previousPence,
        balanceDeltaPence,
        netWorthImpactPence,
        percentChange,
        shareOfTypePercent,
        note: curEntry?.note ?? ''
      })
    }

    const prevNetWorthPence = prevSummary ? prevSummary.netWorthPence : null
    const prevTotalAssetsPence = prevSummary ? prevSummary.totalAssetsPence : null
    const prevTotalLiabilitiesPence = prevSummary ? prevSummary.totalLiabilitiesPence : null

    const netWorthDeltaPence = prevNetWorthPence !== null ? netWorthPence - prevNetWorthPence : null
    const netWorthDeltaPercent =
      prevNetWorthPence !== null ? calculatePercentChange(netWorthPence, prevNetWorthPence) : null

    const assetsDeltaPence =
      prevTotalAssetsPence !== null ? totalAssetsPence - prevTotalAssetsPence : null
    const assetsDeltaPercent =
      prevTotalAssetsPence !== null
        ? calculatePercentChange(totalAssetsPence, prevTotalAssetsPence)
        : null

    const liabilitiesDeltaPence =
      prevTotalLiabilitiesPence !== null ? totalLiabilitiesPence - prevTotalLiabilitiesPence : null
    const liabilitiesDeltaPercent =
      prevTotalLiabilitiesPence !== null
        ? calculatePercentChange(totalLiabilitiesPence, prevTotalLiabilitiesPence)
        : null

    summaries.push({
      month,
      previousMonth,
      notes: snapshotMap.get(month)?.notes ?? '',
      totalAssetsPence,
      totalLiabilitiesPence,
      netWorthPence,
      prevTotalAssetsPence,
      prevTotalLiabilitiesPence,
      prevNetWorthPence,
      netWorthDeltaPence,
      netWorthDeltaPercent,
      assetsDeltaPence,
      assetsDeltaPercent,
      liabilitiesDeltaPence,
      liabilitiesDeltaPercent,
      recordedAccountCount,
      accountRows
    })
  }

  return summaries
}

/**
 * Builds the chronological month-by-month ledger for a single account,
 * showing its £ balance and MoM £/% delta for every recorded month.
 */
export function buildAccountHistory(
  account: Account,
  balances: AccountBalance[]
): AccountHistoryPoint[] {
  const accountBalances = balances
    .filter((b) => b.accountId === account.id)
    .sort((a, b) => a.month.localeCompare(b.month))

  const points: AccountHistoryPoint[] = []
  for (let i = 0; i < accountBalances.length; i++) {
    const entry = accountBalances[i]
    const prev = i > 0 ? accountBalances[i - 1] : null
    const previousPence = prev ? prev.amountPence : null
    const balanceDeltaPence = previousPence !== null ? entry.amountPence - previousPence : null
    const netWorthImpactPence =
      balanceDeltaPence !== null
        ? account.type === 'asset'
          ? balanceDeltaPence
          : -balanceDeltaPence
        : null
    const percentChange = calculatePercentChange(entry.amountPence, previousPence)

    points.push({
      month: entry.month,
      amountPence: entry.amountPence,
      previousPence,
      balanceDeltaPence,
      netWorthImpactPence,
      percentChange,
      note: entry.note
    })
  }

  return points
}

/**
 * Returns the 1st-of-April baseline month key ('YYYY-04-01') for the UK Tax Year
 * (6 April – 5 April) containing the given 1st-of-month snapshot.
 * Note: 'YYYY-04-01' (1st April) falls just before 6th April, so:
 * - May..Dec of Y belong to the Y/(Y+1) tax year anchored at 'Y-04-01'.
 * - Jan..Apr of Y belong to the (Y-1)/Y tax year anchored at '(Y-1)-04-01'.
 */
export function getUkTaxYearStartMonth(monthKey: string): string {
  const year = Number(monthKey.slice(0, 4))
  const month = Number(monthKey.slice(5, 7))
  const startYear = month >= 5 ? year : year - 1
  return `${String(startYear).padStart(4, '0')}-04-01`
}

export function getUkTaxYearLabel(monthKey: string): string {
  const startKey = getUkTaxYearStartMonth(monthKey)
  const startYear = Number(startKey.slice(0, 4))
  return `${startYear}/${String(startYear + 1).slice(-2)} Tax Year`
}

/**
 * Computes period performance comparisons (YTD, UK Tax Year, Last 12 Months, All-Time)
 * anchored at a selected summary (defaulting to the latest month).
 */
export function computePeriodComparisons(
  summaries: MonthlySummary[],
  targetMonth?: string
): Record<'ytd' | 'ty' | '1y' | 'all', PeriodComparison> {
  const empty = (label: string): PeriodComparison => ({
    label,
    startMonth: null,
    endMonth: null,
    deltaPence: null,
    deltaPercent: null
  })

  if (summaries.length === 0) {
    return {
      ytd: empty('Year to Date'),
      ty: empty('UK Tax Year'),
      '1y': empty('12 Months'),
      all: empty('All-Time')
    }
  }

  const endSummary =
    (targetMonth ? summaries.find((s) => s.month === targetMonth) : undefined) ??
    summaries[summaries.length - 1]

  const endIdx = summaries.indexOf(endSummary)
  const earlierSummaries = summaries.slice(0, endIdx + 1)

  const makeComp = (label: string, baseline: MonthlySummary | undefined): PeriodComparison => {
    if (!baseline || baseline.month === endSummary.month) {
      return {
        label,
        startMonth: endSummary.month,
        endMonth: endSummary.month,
        deltaPence: null,
        deltaPercent: null
      }
    }
    const deltaPence = endSummary.netWorthPence - baseline.netWorthPence
    const deltaPercent = calculatePercentChange(endSummary.netWorthPence, baseline.netWorthPence)
    return {
      label,
      startMonth: baseline.month,
      endMonth: endSummary.month,
      deltaPence,
      deltaPercent
    }
  }

  // All-Time: first recorded month -> endSummary
  const firstSummary = earlierSummaries[0]

  // YTD: prefer Dec of previous year if recorded, otherwise earliest month in current year
  const yearPrefix = endSummary.month.slice(0, 4)
  const prevDec = `${Number(yearPrefix) - 1}-12-01`
  const ytdBaseline =
    earlierSummaries.find((s) => s.month === prevDec) ??
    earlierSummaries.find((s) => s.month.startsWith(yearPrefix))

  // UK Tax Year (6 Apr - 5 Apr): prefer exact YYYY-04-01 anchor, otherwise earliest month >= YYYY-04-01
  const tyStartKey = getUkTaxYearStartMonth(endSummary.month)
  const tyLabel = getUkTaxYearLabel(endSummary.month)
  const tyBaseline =
    earlierSummaries.find((s) => s.month === tyStartKey) ??
    earlierSummaries.find((s) => s.month >= tyStartKey)

  // 12M: prefer exact -12 months, otherwise closest month >= -12 months if >=2 points exist
  const twelveMonthsAgoKey = shiftMonth(endSummary.month, -12)
  const oneYearBaseline =
    earlierSummaries.find((s) => s.month === twelveMonthsAgoKey) ??
    earlierSummaries.find((s) => s.month >= twelveMonthsAgoKey)

  return {
    ytd: makeComp('Year to Date', ytdBaseline),
    ty: makeComp(tyLabel, tyBaseline),
    '1y': makeComp('Last 12 Months', oneYearBaseline),
    all: makeComp('All-Time', firstSummary)
  }
}

/**
 * Category aggregation for a given MonthlySummary.
 */
export interface CategorySlice {
  category: string
  type: 'asset' | 'liability'
  amountPence: number
  percent: number
  color: string
  accountCount: number
}

export function buildCategoryBreakdown(
  summary: MonthlySummary | null,
  type: 'asset' | 'liability'
): CategorySlice[] {
  if (!summary) return []
  const total = type === 'asset' ? summary.totalAssetsPence : summary.totalLiabilitiesPence
  const map = new Map<string, { amountPence: number; color: string; count: number }>()

  for (const row of summary.accountRows) {
    if (row.account.type !== type || row.effectiveCurrentPence <= 0) continue
    const existing = map.get(row.account.category)
    if (existing) {
      existing.amountPence += row.effectiveCurrentPence
      existing.count += 1
    } else {
      map.set(row.account.category, {
        amountPence: row.effectiveCurrentPence,
        color: row.account.color,
        count: 1
      })
    }
  }

  return Array.from(map.entries())
    .map(([category, data]) => ({
      category,
      type,
      amountPence: data.amountPence,
      percent: total > 0 ? (data.amountPence / total) * 100 : 0,
      color: data.color,
      accountCount: data.count
    }))
    .sort((a, b) => b.amountPence - a.amountPence)
}

/**
 * UK Tax-Wrapper Asset Allocation Breakdown.
 */
export interface TaxWrapperSlice {
  id: 'tax_free' | 'pension' | 'taxable' | 'property'
  label: string
  subtitle: string
  amountPence: number
  percent: number
  color: string
  accountCount: number
}

const WRAPPER_META: Record<
  TaxWrapperSlice['id'],
  { label: string; subtitle: string; color: string }
> = {
  tax_free: {
    label: 'Tax-Free (ISAs & PB)',
    subtitle: 'Cash ISA, S&S ISA, LISA & Premium Bonds',
    color: '#10b981'
  },
  pension: {
    label: 'Pensions (Tax-Deferred)',
    subtitle: 'Workplace Pension & SIPP',
    color: '#8b5cf6'
  },
  taxable: {
    label: 'Cash & Taxable (GIA)',
    subtitle: 'Current, Savings, GIA & Alternatives',
    color: '#0ea5e9'
  },
  property: {
    label: 'Property',
    subtitle: 'Residential & property value',
    color: '#f59e0b'
  }
}

export function getCategoryTaxWrapper(category: string): TaxWrapperSlice['id'] {
  if (
    category === 'Cash ISA' ||
    category === 'Stocks & Shares ISA' ||
    category === 'Lifetime ISA' ||
    category === 'Premium Bonds'
  ) {
    return 'tax_free'
  }
  if (category === 'Workplace Pension' || category === 'SIPP / Personal Pension') {
    return 'pension'
  }
  if (category === 'Property') {
    return 'property'
  }
  return 'taxable'
}

export function buildTaxWrapperBreakdown(summary: MonthlySummary | null): TaxWrapperSlice[] {
  if (!summary || summary.totalAssetsPence <= 0) return []
  const totals = new Map<TaxWrapperSlice['id'], { amountPence: number; count: number }>()

  for (const row of summary.accountRows) {
    if (row.account.type !== 'asset' || row.effectiveCurrentPence <= 0) continue
    const wrapper = getCategoryTaxWrapper(row.account.category)
    const existing = totals.get(wrapper)
    if (existing) {
      existing.amountPence += row.effectiveCurrentPence
      existing.count += 1
    } else {
      totals.set(wrapper, { amountPence: row.effectiveCurrentPence, count: 1 })
    }
  }

  return Array.from(totals.entries())
    .map(([id, data]) => ({
      id,
      label: WRAPPER_META[id].label,
      subtitle: WRAPPER_META[id].subtitle,
      color: WRAPPER_META[id].color,
      amountPence: data.amountPence,
      percent: (data.amountPence / summary.totalAssetsPence) * 100,
      accountCount: data.count
    }))
    .sort((a, b) => b.amountPence - a.amountPence)
}

/**
 * UK Home Equity & Mortgage Loan-to-Value (LTV) summary, including standard UK remortgage LTV bands.
 */
export interface PropertyEquitySummary {
  propertyValuePence: number
  mortgageBalancePence: number
  equityPence: number
  equityDeltaPence: number | null
  equitySharePercent: number
  ltvPercent: number | null
  prevLtvPercent: number | null
  ltvDeltaPoints: number | null
  currentBandLabel: string
  nextBandTargetPercent: number | null
  penceToNextBand: number | null
}

const UK_LTV_BANDS = [60, 75, 80, 85, 90, 95]

export function computePropertyEquitySummary(
  summary: MonthlySummary | null
): PropertyEquitySummary | null {
  if (!summary) return null

  let propertyValuePence = 0
  let mortgageBalancePence = 0
  let prevPropertyPence = 0
  let prevMortgagePence = 0
  let hasPrevProperty = false
  let hasPrevMortgage = false

  for (const row of summary.accountRows) {
    if (row.account.type === 'asset' && row.account.category === 'Property') {
      propertyValuePence += row.effectiveCurrentPence
      if (row.previousPence !== null) {
        prevPropertyPence += row.previousPence
        hasPrevProperty = true
      }
    } else if (row.account.type === 'liability' && row.account.category === 'Mortgage') {
      mortgageBalancePence += row.effectiveCurrentPence
      if (row.previousPence !== null) {
        prevMortgagePence += row.previousPence
        hasPrevMortgage = true
      }
    }
  }

  if (propertyValuePence <= 0 && mortgageBalancePence <= 0) {
    return null
  }

  const equityPence = propertyValuePence - mortgageBalancePence
  const hasPrev = summary.previousMonth !== null && (hasPrevProperty || hasPrevMortgage)
  const prevEquityPence = hasPrev ? prevPropertyPence - prevMortgagePence : null
  const equityDeltaPence = prevEquityPence !== null ? equityPence - prevEquityPence : null

  const ltvPercent =
    propertyValuePence > 0 ? (mortgageBalancePence / propertyValuePence) * 100 : null
  const prevLtvPercent =
    hasPrev && prevPropertyPence > 0 ? (prevMortgagePence / prevPropertyPence) * 100 : null
  const ltvDeltaPoints =
    ltvPercent !== null && prevLtvPercent !== null ? ltvPercent - prevLtvPercent : null

  const equitySharePercent =
    propertyValuePence > 0 ? Math.max(0, (equityPence / propertyValuePence) * 100) : 0

  let currentBandLabel = 'Mortgage-Free (0% LTV)'
  let nextBandTargetPercent: number | null = null
  let penceToNextBand: number | null = null

  if (ltvPercent !== null && mortgageBalancePence > 0) {
    const matchingBand = UK_LTV_BANDS.find((b) => ltvPercent <= b + 1e-6)
    if (matchingBand === 60) {
      currentBandLabel = '≤60% LTV (Best UK Tier)'
      nextBandTargetPercent = null
    } else if (matchingBand !== undefined) {
      currentBandLabel = `≤${matchingBand}% LTV Tier`
      const idx = UK_LTV_BANDS.indexOf(matchingBand)
      nextBandTargetPercent = idx > 0 ? UK_LTV_BANDS[idx - 1] : null
    } else {
      currentBandLabel = '>95% LTV'
      nextBandTargetPercent = 95
    }

    if (nextBandTargetPercent !== null) {
      const maxMortgageForNextBand = Math.floor(
        (propertyValuePence * nextBandTargetPercent) / 100
      )
      penceToNextBand = Math.max(0, mortgageBalancePence - maxMortgageForNextBand)
    }
  }

  return {
    propertyValuePence,
    mortgageBalancePence,
    equityPence,
    equityDeltaPence,
    equitySharePercent,
    ltvPercent,
    prevLtvPercent,
    ltvDeltaPoints,
    currentBandLabel,
    nextBandTargetPercent,
    penceToNextBand
  }
}

// ============================================================================
// Unified Multi-Property & Mortgage Deal Calculations
// ============================================================================

export function computeUkLtvBand(
  propertyValuePence: number,
  mortgageBalancePence: number
): {
  ltvPercent: number | null
  currentBandLabel: string
  nextBandTargetPercent: number | null
  penceToNextBand: number | null
} {
  const ltvPercent =
    propertyValuePence > 0 ? (mortgageBalancePence / propertyValuePence) * 100 : null

  let currentBandLabel = 'Mortgage-Free (0% LTV)'
  let nextBandTargetPercent: number | null = null
  let penceToNextBand: number | null = null

  if (ltvPercent !== null && mortgageBalancePence > 0) {
    const matchingBand = UK_LTV_BANDS.find((b) => ltvPercent <= b + 1e-6)
    if (matchingBand === 60) {
      currentBandLabel = '≤60% LTV (Best UK Tier)'
      nextBandTargetPercent = null
    } else if (matchingBand !== undefined) {
      currentBandLabel = `≤${matchingBand}% LTV Tier`
      const idx = UK_LTV_BANDS.indexOf(matchingBand)
      nextBandTargetPercent = idx > 0 ? UK_LTV_BANDS[idx - 1] : null
    } else {
      currentBandLabel = '>95% LTV'
      nextBandTargetPercent = 95
    }

    if (nextBandTargetPercent !== null) {
      const maxMortgageForNextBand = Math.floor(
        (propertyValuePence * nextBandTargetPercent) / 100
      )
      penceToNextBand = Math.max(0, mortgageBalancePence - maxMortgageForNextBand)
    }
  }

  return { ltvPercent, currentBandLabel, nextBandTargetPercent, penceToNextBand }
}

function parseIsoDateUtc(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null
  }
  return dt
}

/**
 * Adds a number of whole months to an ISO 'YYYY-MM-DD' date string, clamping day-of-month cleanly.
 */
export function computeDealEndDate(dealStartDate: string, dealLengthMonths: number): string {
  const start = parseIsoDateUtc(dealStartDate)
  if (!start || !Number.isFinite(dealLengthMonths) || dealLengthMonths <= 0) return ''

  const monthsToAdd = Math.round(dealLengthMonths)
  const targetTotalMonths = start.getUTCFullYear() * 12 + start.getUTCMonth() + monthsToAdd
  const targetYear = Math.floor(targetTotalMonths / 12)
  const targetMonth = targetTotalMonths % 12
  const maxDayInTarget = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const targetDay = Math.min(start.getUTCDate(), maxDayInTarget)

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

/**
 * Computes approximate deal length in whole months between start and end ISO dates.
 */
export function computeDealLengthMonths(dealStartDate: string, dealEndDate: string): number | null {
  const start = parseIsoDateUtc(dealStartDate)
  const end = parseIsoDateUtc(dealEndDate)
  if (!start || !end || end.getTime() <= start.getTime()) return null

  const yearDiff = end.getUTCFullYear() - start.getUTCFullYear()
  const monthDiff = end.getUTCMonth() - start.getUTCMonth()
  const dayDiff = end.getUTCDate() - start.getUTCDate()
  const approxMonths = yearDiff * 12 + monthDiff + (dayDiff >= 15 ? 1 : dayDiff <= -15 ? -1 : 0)
  return Math.max(1, approxMonths)
}

const isoDateUkFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

export function formatIsoDateUK(isoDate: string): string {
  const dt = parseIsoDateUtc(isoDate)
  if (!dt) return ''
  return isoDateUkFormatter.format(dt)
}

export function formatMonthsDuration(months: number | null | undefined): string {
  if (months === null || months === undefined || !Number.isFinite(months) || months <= 0) {
    return '—'
  }
  const rounded = Math.round(months)
  const years = Math.floor(rounded / 12)
  const remMonths = rounded % 12
  if (years > 0 && remMonths > 0) {
    return `${years} ${years === 1 ? 'yr' : 'yrs'} ${remMonths} ${remMonths === 1 ? 'mo' : 'mos'}`
  }
  if (years > 0) {
    return `${years} ${years === 1 ? 'year' : 'years'}`
  }
  return `${remMonths} ${remMonths === 1 ? 'month' : 'months'}`
}

export function getMortgageDealTypeLabel(dealType: MortgageDealType): string {
  switch (dealType) {
    case 'fixed':
      return 'Fixed'
    case 'tracker':
      return 'Tracker'
    case 'variable':
      return 'Variable / SVR'
    case 'discount':
      return 'Discount'
    case 'offset':
      return 'Offset'
    default:
      return ''
  }
}

export interface MortgageDealStatus {
  hasDealDates: boolean
  status: 'none' | 'active' | 'remortgage_window' | 'expiring_soon' | 'expired'
  daysRemaining: number | null
  monthsRemaining: number | null
  elapsedPercent: number | null
  effectiveDealLengthMonths: number | null
  countdownLabel: string
  dealTypeLabel: string
}

export function computeMortgageDealStatus(
  property: Property,
  now: Date = new Date()
): MortgageDealStatus {
  const dealTypeLabel = getMortgageDealTypeLabel(property.mortgageDealType)
  const effectiveDealLengthMonths =
    property.dealLengthMonths && property.dealLengthMonths > 0
      ? property.dealLengthMonths
      : computeDealLengthMonths(property.dealStartDate, property.dealEndDate)

  if (!property.hasMortgage || !property.dealEndDate) {
    return {
      hasDealDates: false,
      status: 'none',
      daysRemaining: null,
      monthsRemaining: null,
      elapsedPercent: null,
      effectiveDealLengthMonths,
      countdownLabel: '',
      dealTypeLabel
    }
  }

  const endDate = parseIsoDateUtc(property.dealEndDate)
  if (!endDate) {
    return {
      hasDealDates: false,
      status: 'none',
      daysRemaining: null,
      monthsRemaining: null,
      elapsedPercent: null,
      effectiveDealLengthMonths,
      countdownLabel: '',
      dealTypeLabel
    }
  }

  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const msPerDay = 86_400_000
  const daysRemaining = Math.round((endDate.getTime() - todayUtc) / msPerDay)
  const monthsRemaining = Math.round((daysRemaining / 30.4375) * 10) / 10

  let status: MortgageDealStatus['status'] = 'active'
  if (daysRemaining < 0) {
    status = 'expired'
  } else if (daysRemaining <= 60) {
    status = 'expiring_soon'
  } else if (daysRemaining <= 183) {
    status = 'remortgage_window'
  }

  let elapsedPercent: number | null = null
  const startDate = parseIsoDateUtc(property.dealStartDate)
  if (startDate && endDate.getTime() > startDate.getTime()) {
    const totalMs = endDate.getTime() - startDate.getTime()
    const elapsedMs = todayUtc - startDate.getTime()
    elapsedPercent = Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100))
  }

  let countdownLabel = ''
  if (daysRemaining < 0) {
    const absDays = Math.abs(daysRemaining)
    if (absDays < 45) {
      countdownLabel = `Expired ${absDays} ${absDays === 1 ? 'day' : 'days'} ago`
    } else {
      const absMonths = Math.max(1, Math.round(absDays / 30.4375))
      countdownLabel = `Expired ${absMonths} ${absMonths === 1 ? 'mo' : 'mos'} ago`
    }
  } else if (daysRemaining === 0) {
    countdownLabel = 'Ends today'
  } else if (daysRemaining <= 45) {
    countdownLabel = `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} left`
  } else {
    const wholeMonths = Math.max(1, Math.round(daysRemaining / 30.4375))
    countdownLabel = `${formatMonthsDuration(wholeMonths)} left`
  }

  return {
    hasDealDates: true,
    status,
    daysRemaining,
    monthsRemaining,
    elapsedPercent,
    effectiveDealLengthMonths,
    countdownLabel,
    dealTypeLabel
  }
}

export interface PropertyHistoryPoint {
  month: string
  propertyValuePence: number
  mortgageBalancePence: number
  equityPence: number
  equityDeltaPence: number | null
  valueDeltaPence: number | null
  mortgageDeltaPence: number | null
  ltvPercent: number | null
  propertyNote: string
  mortgageNote: string
}

/**
 * Builds the combined monthly Valuation + Mortgage + Equity + LTV ledger for a single Property.
 */
export function buildPropertyHistory(
  property: Property,
  balances: AccountBalance[]
): PropertyHistoryPoint[] {
  const valMap = new Map<string, AccountBalance>()
  const mortMap = new Map<string, AccountBalance>()
  const monthSet = new Set<string>()

  for (const b of balances) {
    if (b.accountId === property.assetAccountId) {
      valMap.set(b.month, b)
      monthSet.add(b.month)
    } else if (property.mortgageAccountId && b.accountId === property.mortgageAccountId) {
      mortMap.set(b.month, b)
      monthSet.add(b.month)
    }
  }

  const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b))
  const points: PropertyHistoryPoint[] = []

  for (let i = 0; i < sortedMonths.length; i++) {
    const month = sortedMonths[i]
    const valEntry = valMap.get(month)
    const mortEntry = mortMap.get(month)

    const propertyValuePence = valEntry?.amountPence ?? 0
    const mortgageBalancePence = mortEntry?.amountPence ?? 0
    const equityPence = propertyValuePence - mortgageBalancePence
    const ltvPercent =
      propertyValuePence > 0 ? (mortgageBalancePence / propertyValuePence) * 100 : null

    const prev = i > 0 ? points[i - 1] : null
    points.push({
      month,
      propertyValuePence,
      mortgageBalancePence,
      equityPence,
      equityDeltaPence: prev ? equityPence - prev.equityPence : null,
      valueDeltaPence: prev ? propertyValuePence - prev.propertyValuePence : null,
      mortgageDeltaPence: prev ? mortgageBalancePence - prev.mortgageBalancePence : null,
      ltvPercent,
      propertyNote: valEntry?.note ?? '',
      mortgageNote: mortEntry?.note ?? ''
    })
  }

  return points
}

export interface PropertyBreakdownItem {
  property: Property
  propertyValuePence: number
  mortgageBalancePence: number
  equityPence: number
  equityDeltaPence: number | null
  valueDeltaPence: number | null
  mortgageDeltaPence: number | null
  equitySharePercent: number
  ltvPercent: number | null
  prevLtvPercent: number | null
  ltvDeltaPoints: number | null
  currentBandLabel: string
  nextBandTargetPercent: number | null
  penceToNextBand: number | null
  dealStatus: MortgageDealStatus
  estimatedAnnualInterestPence: number | null
}

export interface PropertyPortfolioSummary {
  items: PropertyBreakdownItem[]
  totalPropertyValuePence: number
  totalMortgageBalancePence: number
  totalEquityPence: number
  totalEquityDeltaPence: number | null
  equitySharePercent: number
  weightedLtvPercent: number | null
  prevWeightedLtvPercent: number | null
  ltvDeltaPoints: number | null
  weightedInterestRatePercent: number | null
  totalMonthlyPaymentPence: number
  currentBandLabel: string
  nextBandTargetPercent: number | null
  penceToNextBand: number | null
  remortgageAlerts: PropertyBreakdownItem[]
}

/**
 * Computes per-property AND aggregate portfolio equity, LTV, weighted interest rate,
 * and UK 6-month remortgage alerts for the given monthly summary and properties list.
 */
export function computePropertyPortfolioSummary(
  properties: Property[],
  summary: MonthlySummary | null,
  options: { ownerFilter?: OwnerFilter; now?: Date; includeArchived?: boolean } = {}
): PropertyPortfolioSummary | null {
  const { ownerFilter = 'household', now = new Date(), includeArchived = false } = options
  if (!summary && properties.length === 0) return null

  const rowByAccountId = new Map<string, AccountMoMRow>()
  if (summary) {
    for (const row of summary.accountRows) {
      rowByAccountId.set(row.account.id, row)
    }
  }

  const items: PropertyBreakdownItem[] = []
  let totalPropertyValuePence = 0
  let totalMortgageBalancePence = 0
  let prevTotalPropertyPence = 0
  let prevTotalMortgagePence = 0
  let hasAnyPrev = false
  let totalEquityDeltaSum = 0
  let hasAnyEquityDelta = false
  let weightedRateNumerator = 0
  let weightedRateDenominator = 0
  let totalMonthlyPaymentPence = 0

  for (const prop of properties) {
    if (!includeArchived && prop.isArchived) continue

    // Check owner filter compatibility
    const fakeAcc = {
      owner: prop.owner,
      ownershipShare: prop.ownershipShare
    } as Account
    const ownerMult = getAccountOwnerMultiplier(fakeAcc, ownerFilter)
    if (ownerMult <= 0) continue

    const valRow = rowByAccountId.get(prop.assetAccountId)
    const mortRow = prop.mortgageAccountId ? rowByAccountId.get(prop.mortgageAccountId) : undefined

    const propertyValuePence = valRow ? valRow.effectiveCurrentPence : 0
    const mortgageBalancePence = mortRow ? mortRow.effectiveCurrentPence : 0
    const equityPence = propertyValuePence - mortgageBalancePence

    const prevVal = valRow?.previousPence ?? null
    const prevMort = mortRow?.previousPence ?? null
    const hasPrev = summary?.previousMonth !== null && (prevVal !== null || prevMort !== null)
    const prevEquity = hasPrev ? (prevVal ?? 0) - (prevMort ?? 0) : null

    const equityDeltaPence = prevEquity !== null ? equityPence - prevEquity : null
    const valueDeltaPence = valRow?.balanceDeltaPence ?? null
    const mortgageDeltaPence = mortRow?.balanceDeltaPence ?? null

    const { ltvPercent, currentBandLabel, nextBandTargetPercent, penceToNextBand } =
      computeUkLtvBand(propertyValuePence, mortgageBalancePence)
    const prevLtvPercent =
      hasPrev && (prevVal ?? 0) > 0 ? ((prevMort ?? 0) / (prevVal ?? 0)) * 100 : null
    const ltvDeltaPoints =
      ltvPercent !== null && prevLtvPercent !== null ? ltvPercent - prevLtvPercent : null

    const equitySharePercent =
      propertyValuePence > 0 ? Math.max(0, (equityPence / propertyValuePence) * 100) : 0

    const dealStatus = computeMortgageDealStatus(prop, now)
    const estimatedAnnualInterestPence =
      prop.hasMortgage &&
      mortgageBalancePence > 0 &&
      prop.interestRatePercent !== null &&
      prop.interestRatePercent >= 0
        ? Math.round(mortgageBalancePence * (prop.interestRatePercent / 100))
        : null

    items.push({
      property: prop,
      propertyValuePence,
      mortgageBalancePence,
      equityPence,
      equityDeltaPence,
      valueDeltaPence,
      mortgageDeltaPence,
      equitySharePercent,
      ltvPercent,
      prevLtvPercent,
      ltvDeltaPoints,
      currentBandLabel,
      nextBandTargetPercent,
      penceToNextBand,
      dealStatus,
      estimatedAnnualInterestPence
    })

    totalPropertyValuePence += propertyValuePence
    totalMortgageBalancePence += mortgageBalancePence
    if (equityDeltaPence !== null) {
      totalEquityDeltaSum += equityDeltaPence
      hasAnyEquityDelta = true
    }
    if (hasPrev) {
      prevTotalPropertyPence += prevVal ?? 0
      prevTotalMortgagePence += prevMort ?? 0
      hasAnyPrev = true
    }

    if (
      prop.hasMortgage &&
      mortgageBalancePence > 0 &&
      prop.interestRatePercent !== null &&
      prop.interestRatePercent >= 0
    ) {
      weightedRateNumerator += mortgageBalancePence * prop.interestRatePercent
      weightedRateDenominator += mortgageBalancePence
    }
    if (prop.hasMortgage && prop.monthlyPaymentPence && prop.monthlyPaymentPence > 0) {
      totalMonthlyPaymentPence += Math.round(prop.monthlyPaymentPence * ownerMult)
    }
  }

  // Fallback: if no Property entities exist yet, check legacy Property/Mortgage accounts in summary
  if (items.length === 0) {
    const legacy = computePropertyEquitySummary(summary)
    if (!legacy) return null
    return {
      items: [],
      totalPropertyValuePence: legacy.propertyValuePence,
      totalMortgageBalancePence: legacy.mortgageBalancePence,
      totalEquityPence: legacy.equityPence,
      totalEquityDeltaPence: legacy.equityDeltaPence,
      equitySharePercent: legacy.equitySharePercent,
      weightedLtvPercent: legacy.ltvPercent,
      prevWeightedLtvPercent: legacy.prevLtvPercent,
      ltvDeltaPoints: legacy.ltvDeltaPoints,
      weightedInterestRatePercent: null,
      totalMonthlyPaymentPence: 0,
      currentBandLabel: legacy.currentBandLabel,
      nextBandTargetPercent: legacy.nextBandTargetPercent,
      penceToNextBand: legacy.penceToNextBand,
      remortgageAlerts: []
    }
  }

  const totalEquityPence = totalPropertyValuePence - totalMortgageBalancePence
  const totalEquityDeltaPence = hasAnyEquityDelta ? totalEquityDeltaSum : null

  const {
    ltvPercent: weightedLtvPercent,
    currentBandLabel,
    nextBandTargetPercent,
    penceToNextBand
  } = computeUkLtvBand(totalPropertyValuePence, totalMortgageBalancePence)

  const prevWeightedLtvPercent =
    hasAnyPrev && prevTotalPropertyPence > 0
      ? (prevTotalMortgagePence / prevTotalPropertyPence) * 100
      : null
  const ltvDeltaPoints =
    weightedLtvPercent !== null && prevWeightedLtvPercent !== null
      ? weightedLtvPercent - prevWeightedLtvPercent
      : null
  const equitySharePercent =
    totalPropertyValuePence > 0
      ? Math.max(0, (totalEquityPence / totalPropertyValuePence) * 100)
      : 0
  const weightedInterestRatePercent =
    weightedRateDenominator > 0 ? weightedRateNumerator / weightedRateDenominator : null

  const remortgageAlerts = items
    .filter(
      (it) =>
        it.property.hasMortgage &&
        (it.dealStatus.status === 'expired' ||
          it.dealStatus.status === 'expiring_soon' ||
          it.dealStatus.status === 'remortgage_window')
    )
    .sort((a, b) => (a.dealStatus.daysRemaining ?? 0) - (b.dealStatus.daysRemaining ?? 0))

  return {
    items,
    totalPropertyValuePence,
    totalMortgageBalancePence,
    totalEquityPence,
    totalEquityDeltaPence,
    equitySharePercent,
    weightedLtvPercent,
    prevWeightedLtvPercent,
    ltvDeltaPoints,
    weightedInterestRatePercent,
    totalMonthlyPaymentPence,
    currentBandLabel,
    nextBandTargetPercent,
    penceToNextBand,
    remortgageAlerts
  }
}

/**
 * Milestones & ETA Predictor.
 */
export interface MilestoneStatus {
  milestone: Milestone
  targetLabel: string
  currentPence: number
  startPence: number
  remainingPence: number
  progressPercent: number
  isAchieved: boolean
  achievedMonth: string | null
  avgMonthlyGainPence: number | null
  estimatedMonth: string | null
  monthsRemaining: number | null
}

export function computeMilestoneStatuses(
  milestones: Milestone[],
  accounts: Account[],
  snapshots: MonthlySnapshot[],
  balances: AccountBalance[]
): MilestoneStatus[] {
  if (milestones.length === 0) return []

  const includedScope = applyScopeFilters(accounts, balances)
  const totalSummaries = buildMonthlySummaries(
    includedScope.accounts,
    snapshots,
    includedScope.balances
  )
  const liquidScope = applyScopeFilters(includedScope.accounts, includedScope.balances, {
    wealthLens: 'liquid'
  })
  const liquidSummaries = buildMonthlySummaries(
    liquidScope.accounts,
    snapshots,
    liquidScope.balances
  )
  const accountMap = new Map(includedScope.accounts.map((a) => [a.id, a]))
  const allAccountsById = new Map(accounts.map((a) => [a.id, a]))

  return milestones.map((milestone) => {
    let series: Array<{ month: string; valuePence: number }> = []
    let targetLabel = 'Total Net Worth'

    if (milestone.targetType === 'net_worth') {
      series = totalSummaries.map((s) => ({ month: s.month, valuePence: s.netWorthPence }))
      targetLabel = 'Total Net Worth'
    } else if (milestone.targetType === 'liquid_net_worth') {
      series = liquidSummaries.map((s) => ({ month: s.month, valuePence: s.netWorthPence }))
      targetLabel = 'Liquid / Accessible Net Worth'
    } else if (milestone.targetType === 'account') {
      const targetRef = milestone.targetRef.trim()
      const acc = targetRef ? accountMap.get(targetRef) : undefined
      if (acc) {
        targetLabel = acc.name
        series = buildAccountHistory(acc, includedScope.balances).map((p) => ({
          month: p.month,
          valuePence: p.amountPence
        }))
      } else if (targetRef) {
        const excludedAcc = allAccountsById.get(targetRef)
        targetLabel = excludedAcc ? `${excludedAcc.name} (Excluded)` : 'Removed Account'
      } else {
        targetLabel = 'Selected Account'
      }
    } else if (milestone.targetType === 'debt_payoff') {
      const targetRef = milestone.targetRef.trim()
      if (targetRef) {
        const acc = accountMap.get(targetRef)
        if (acc) {
          targetLabel = `Pay Off ${acc.name}`
          series = buildAccountHistory(acc, includedScope.balances).map((p) => ({
            month: p.month,
            valuePence: p.amountPence
          }))
        } else {
          const excludedAcc = allAccountsById.get(targetRef)
          targetLabel = excludedAcc ? `${excludedAcc.name} (Excluded)` : 'Removed Account'
        }
      } else {
        targetLabel = 'Debt-Free (All Liabilities)'
        series = totalSummaries.map((s) => ({
          month: s.month,
          valuePence: s.totalLiabilitiesPence
        }))
      }
    }

    if (series.length === 0) {
      return {
        milestone,
        targetLabel,
        currentPence: 0,
        startPence: 0,
        remainingPence: milestone.targetType === 'debt_payoff' ? 0 : milestone.targetPence,
        progressPercent: 0,
        isAchieved: false,
        achievedMonth: null,
        avgMonthlyGainPence: null,
        estimatedMonth: null,
        monthsRemaining: null
      }
    }

    const latest = series[series.length - 1]
    const currentPence = latest.valuePence

    if (milestone.targetType === 'debt_payoff') {
      const peakDebt = Math.max(...series.map((s) => s.valuePence), currentPence)
      const floorTarget = Math.max(0, milestone.targetPence)
      const isAchieved = currentPence <= floorTarget
      const achievedPoint = isAchieved
        ? (series.find((s) => s.valuePence <= floorTarget) ?? latest)
        : null

      const totalToPayOff = Math.max(1, peakDebt - floorTarget)
      const paidOffSoFar = Math.max(0, peakDebt - currentPence)
      const progressPercent = isAchieved
        ? 100
        : Math.min(99.9, Math.max(0, (paidOffSoFar / totalToPayOff) * 100))

      const remainingPence = Math.max(0, currentPence - floorTarget)

      // Trailing up to 6 monthly steps of debt reduction (positive = debt going down)
      const recentSlice = series.slice(-7)
      let avgMonthlyPaydown: number | null = null
      if (recentSlice.length >= 2) {
        const elapsedMonths = Math.max(
          1,
          monthDiff(recentSlice[0].month, recentSlice[recentSlice.length - 1].month)
        )
        const reduction = recentSlice[0].valuePence - recentSlice[recentSlice.length - 1].valuePence
        avgMonthlyPaydown = Math.round(reduction / elapsedMonths)
      }

      let monthsRemaining: number | null = null
      let estimatedMonth: string | null = null
      if (!isAchieved && avgMonthlyPaydown !== null && avgMonthlyPaydown > 0) {
        monthsRemaining = Math.ceil(remainingPence / avgMonthlyPaydown)
        if (monthsRemaining <= 600) {
          estimatedMonth = shiftMonth(latest.month, monthsRemaining)
        }
      }

      return {
        milestone,
        targetLabel,
        currentPence,
        startPence: peakDebt,
        remainingPence,
        progressPercent,
        isAchieved,
        achievedMonth: achievedPoint?.month ?? null,
        avgMonthlyGainPence: avgMonthlyPaydown,
        estimatedMonth,
        monthsRemaining
      }
    }

    // Standard upward wealth target ('net_worth' | 'liquid_net_worth' | 'account')
    const startPence = series[0].valuePence
    const isAchieved = currentPence >= milestone.targetPence
    const achievedPoint = isAchieved
      ? (series.find((s) => s.valuePence >= milestone.targetPence) ?? latest)
      : null

    const progressPercent =
      milestone.targetPence <= 0
        ? 100
        : isAchieved
          ? 100
          : Math.min(99.9, Math.max(0, (currentPence / milestone.targetPence) * 100))

    const remainingPence = Math.max(0, milestone.targetPence - currentPence)

    const recentSlice = series.slice(-7)
    let avgMonthlyGainPence: number | null = null
    if (recentSlice.length >= 2) {
      const elapsedMonths = Math.max(
        1,
        monthDiff(recentSlice[0].month, recentSlice[recentSlice.length - 1].month)
      )
      const gain = recentSlice[recentSlice.length - 1].valuePence - recentSlice[0].valuePence
      avgMonthlyGainPence = Math.round(gain / elapsedMonths)
    }

    let monthsRemaining: number | null = null
    let estimatedMonth: string | null = null
    if (!isAchieved && avgMonthlyGainPence !== null && avgMonthlyGainPence > 0) {
      monthsRemaining = Math.ceil(remainingPence / avgMonthlyGainPence)
      if (monthsRemaining <= 600) {
        estimatedMonth = shiftMonth(latest.month, monthsRemaining)
      }
    }

    return {
      milestone,
      targetLabel,
      currentPence,
      startPence,
      remainingPence,
      progressPercent,
      isAchieved,
      achievedMonth: achievedPoint?.month ?? null,
      avgMonthlyGainPence,
      estimatedMonth,
      monthsRemaining
    }
  })
}

/**
 * Projection & FIRE Forecasting Sandbox Engine.
 */
export interface WealthProjectionInput {
  startingPence: number
  startMonth: string
  monthlyContributionPence: number
  annualRealReturnPercent: number
  horizonYears: number
  swrPercent: number
  targetAnnualIncomePence: number
}

export interface ProjectionYearPoint {
  yearOffset: number
  month: string
  yearLabel: string
  projectedPence: number
  principalAndContributionsPence: number
  compoundGrowthPence: number
  coastPence: number
  projectedPounds: number
  principalPounds: number
  coastPounds: number
}

export interface WealthProjectionResult {
  points: ProjectionYearPoint[]
  finalPence: number
  totalContributionsPence: number
  totalGrowthPence: number
  coastFinalPence: number
  fireTargetPence: number
  coastFireTodayPence: number
  isCoastFireReached: boolean
  fireCrossedMonth: string | null
  yearsToFire: number | null
  sustainableAnnualIncomePence: number
  sustainableMonthlyIncomePence: number
}

export function computeWealthProjection(input: WealthProjectionInput): WealthProjectionResult {
  const horizonYears = Math.min(50, Math.max(1, Math.round(input.horizonYears)))
  const totalMonths = horizonYears * 12
  const annualRate = input.annualRealReturnPercent / 100
  const monthlyRate = annualRate === 0 ? 0 : Math.pow(1 + annualRate, 1 / 12) - 1

  const fireTargetPence =
    input.swrPercent > 0 && input.targetAnnualIncomePence > 0
      ? Math.round((input.targetAnnualIncomePence * 100) / input.swrPercent)
      : 0

  const coastDiscountFactor = annualRate > -0.99 ? Math.pow(1 + annualRate, horizonYears) : 1
  const coastFireTodayPence =
    fireTargetPence > 0 && coastDiscountFactor > 0
      ? Math.round(fireTargetPence / coastDiscountFactor)
      : 0

  let projected = input.startingPence
  let coast = input.startingPence
  let cumulativeContrib = 0
  let fireCrossedMonth: string | null =
    fireTargetPence > 0 && projected >= fireTargetPence ? input.startMonth : null
  let monthsToFire: number | null = fireCrossedMonth ? 0 : null

  const startYear = Number(input.startMonth.slice(0, 4))
  const points: ProjectionYearPoint[] = [
    {
      yearOffset: 0,
      month: input.startMonth,
      yearLabel: `${startYear}`,
      projectedPence: Math.round(projected),
      principalAndContributionsPence: Math.round(input.startingPence),
      compoundGrowthPence: 0,
      coastPence: Math.round(coast),
      projectedPounds: Math.round(projected) / 100,
      principalPounds: Math.round(input.startingPence) / 100,
      coastPounds: Math.round(coast) / 100
    }
  ]

  for (let m = 1; m <= totalMonths; m++) {
    projected = projected * (1 + monthlyRate) + input.monthlyContributionPence
    coast = coast * (1 + monthlyRate)
    cumulativeContrib += input.monthlyContributionPence

    if (fireTargetPence > 0 && fireCrossedMonth === null && projected >= fireTargetPence) {
      fireCrossedMonth = shiftMonth(input.startMonth, m)
      monthsToFire = m
    }

    if (m % 12 === 0) {
      const yearOffset = m / 12
      const month = shiftMonth(input.startMonth, m)
      const projPence = Math.round(projected)
      const coastPence = Math.round(coast)
      const principalPence = Math.round(input.startingPence + cumulativeContrib)
      const growthPence = projPence - principalPence

      points.push({
        yearOffset,
        month,
        yearLabel: `${startYear + yearOffset}`,
        projectedPence: projPence,
        principalAndContributionsPence: principalPence,
        compoundGrowthPence: growthPence,
        coastPence,
        projectedPounds: projPence / 100,
        principalPounds: principalPence / 100,
        coastPounds: coastPence / 100
      })
    }
  }

  const finalPence = Math.round(projected)
  const coastFinalPence = Math.round(coast)
  const totalContributionsPence = Math.round(cumulativeContrib)
  const totalGrowthPence = finalPence - input.startingPence - totalContributionsPence
  const sustainableAnnualIncomePence = Math.round(finalPence * (input.swrPercent / 100))
  const sustainableMonthlyIncomePence = Math.round(sustainableAnnualIncomePence / 12)

  return {
    points,
    finalPence,
    totalContributionsPence,
    totalGrowthPence,
    coastFinalPence,
    fireTargetPence,
    coastFireTodayPence,
    isCoastFireReached: fireTargetPence > 0 && coastFinalPence >= fireTargetPence,
    fireCrossedMonth,
    yearsToFire: monthsToFire !== null ? Number((monthsToFire / 12).toFixed(1)) : null,
    sustainableAnnualIncomePence,
    sustainableMonthlyIncomePence
  }
}

// ============================================================================
// UK Personal Finance: Tax-Year Allowances, FSCS Protection & Emergency Runway
// ============================================================================

export const UK_ISA_LIMIT_PENCE = 2_000_000 // £20,000
export const UK_LISA_LIMIT_PENCE = 400_000 // £4,000 (sub-limit of £20,000 ISA)
export const UK_LISA_MAX_BONUS_PENCE = 100_000 // £1,000 (25% govt bonus)
export const UK_DEFAULT_PENSION_LIMIT_PENCE = 6_000_000 // £60,000
export const UK_PREMIUM_BONDS_CAP_PENCE = 5_000_000 // £50,000 per person
export const UK_FSCS_SINGLE_LIMIT_PENCE = 12_000_000 // £120,000 per UK banking licence / group (effective 1 Dec 2025)
export const UK_FSCS_JOINT_LIMIT_PENCE = 24_000_000 // £240,000 for joint / two-person deposits (effective 1 Dec 2025)

export interface UkTaxYearInfo {
  taxYear: string // e.g. '2026/27'
  startDate: string // 'YYYY-04-06'
  endDate: string // 'YYYY-04-05'
  daysRemaining: number
}

/**
 * Returns the active UK tax year (6 April – 5 April) and calendar days remaining until 5 April.
 */
export function getUkTaxYearInfo(now: Date = new Date()): UkTaxYearInfo {
  const year = now.getFullYear()
  const month = now.getMonth() + 1 // 1..12
  const day = now.getDate()

  const startYear = month > 4 || (month === 4 && day >= 6) ? year : year - 1
  const endYear = startYear + 1
  const taxYear = `${startYear}/${String(endYear % 100).padStart(2, '0')}`

  const todayUtc = Date.UTC(year, month - 1, day)
  const endUtc = Date.UTC(endYear, 3, 5) // 5 April (month index 3)
  const daysRemaining = Math.max(0, Math.round((endUtc - todayUtc) / 86_400_000))

  return {
    taxYear,
    startDate: `${startYear}-04-06`,
    endDate: `${endYear}-04-05`,
    daysRemaining
  }
}

export interface TaxYearAllowanceSummary {
  info: UkTaxYearInfo
  personCount: 1 | 2
  isaUsedPence: number // Non-LISA ISA used
  lisaUsedPence: number // LISA used
  isaTotalUsedPence: number // ISA + LISA combined
  isaLimitPence: number
  isaRemainingPence: number
  isaOverLimitPence: number
  isaPercent: number
  lisaLimitPence: number
  lisaRemainingPence: number
  lisaOverLimitPence: number
  lisaPercent: number
  lisaBonusPence: number
  pensionUsedPence: number
  pensionLimitPence: number
  pensionRemainingPence: number
  pensionOverLimitPence: number
  pensionPercent: number
  premiumBondsBalancePence: number
  premiumBondsCapPence: number
  premiumBondsRemainingPence: number
  premiumBondsOverLimitPence: number
  premiumBondsPercent: number
  hasPremiumBondsAccount: boolean
}

export function computeTaxYearAllowanceSummary(
  allowances: TaxYearAllowance[],
  activeSummary: MonthlySummary | null,
  options: {
    ownerFilter?: OwnerFilter
    isMultiPersonHousehold?: boolean
    now?: Date
  } = {}
): TaxYearAllowanceSummary {
  const { ownerFilter = 'household', isMultiPersonHousehold = false, now = new Date() } = options
  const info = getUkTaxYearInfo(now)

  const meRow = allowances.find((a) => a.taxYear === info.taxYear && a.owner === 'me') ?? null
  const partnerRow =
    allowances.find((a) => a.taxYear === info.taxYear && a.owner === 'partner') ?? null

  const hasPartnerUsage = Boolean(
    partnerRow &&
      (partnerRow.isaUsedPence > 0 ||
        partnerRow.lisaUsedPence > 0 ||
        partnerRow.pensionUsedPence > 0)
  )

  const personCount: 1 | 2 =
    ownerFilter === 'household' && (isMultiPersonHousehold || hasPartnerUsage) ? 2 : 1

  let isaUsedPence = 0
  let lisaUsedPence = 0
  let pensionUsedPence = 0
  let pensionLimitPence = UK_DEFAULT_PENSION_LIMIT_PENCE * personCount

  if (ownerFilter === 'me') {
    isaUsedPence = meRow?.isaUsedPence ?? 0
    lisaUsedPence = meRow?.lisaUsedPence ?? 0
    pensionUsedPence = meRow?.pensionUsedPence ?? 0
    pensionLimitPence = meRow?.pensionLimitPence ?? UK_DEFAULT_PENSION_LIMIT_PENCE
  } else if (ownerFilter === 'partner') {
    isaUsedPence = partnerRow?.isaUsedPence ?? 0
    lisaUsedPence = partnerRow?.lisaUsedPence ?? 0
    pensionUsedPence = partnerRow?.pensionUsedPence ?? 0
    pensionLimitPence = partnerRow?.pensionLimitPence ?? UK_DEFAULT_PENSION_LIMIT_PENCE
  } else {
    isaUsedPence = (meRow?.isaUsedPence ?? 0) + (personCount === 2 ? (partnerRow?.isaUsedPence ?? 0) : 0)
    lisaUsedPence =
      (meRow?.lisaUsedPence ?? 0) + (personCount === 2 ? (partnerRow?.lisaUsedPence ?? 0) : 0)
    pensionUsedPence =
      (meRow?.pensionUsedPence ?? 0) +
      (personCount === 2 ? (partnerRow?.pensionUsedPence ?? 0) : 0)
    pensionLimitPence =
      (meRow?.pensionLimitPence ?? UK_DEFAULT_PENSION_LIMIT_PENCE) +
      (personCount === 2 ? (partnerRow?.pensionLimitPence ?? UK_DEFAULT_PENSION_LIMIT_PENCE) : 0)
  }

  const isaLimitPence = UK_ISA_LIMIT_PENCE * personCount
  const isaTotalUsedPence = isaUsedPence + lisaUsedPence
  const isaRemainingPence = Math.max(0, isaLimitPence - isaTotalUsedPence)
  const isaOverLimitPence = Math.max(0, isaTotalUsedPence - isaLimitPence)
  const isaPercent = isaLimitPence > 0 ? Math.min(100, (isaTotalUsedPence / isaLimitPence) * 100) : 0

  const lisaLimitPence = UK_LISA_LIMIT_PENCE * personCount
  const lisaRemainingPence = Math.max(0, lisaLimitPence - lisaUsedPence)
  const lisaOverLimitPence = Math.max(0, lisaUsedPence - lisaLimitPence)
  const lisaPercent = lisaLimitPence > 0 ? Math.min(100, (lisaUsedPence / lisaLimitPence) * 100) : 0
  const lisaBonusPence = Math.min(
    UK_LISA_MAX_BONUS_PENCE * personCount,
    Math.round(lisaUsedPence * 0.25)
  )

  const pensionRemainingPence = Math.max(0, pensionLimitPence - pensionUsedPence)
  const pensionOverLimitPence = Math.max(0, pensionUsedPence - pensionLimitPence)
  const pensionPercent =
    pensionLimitPence > 0 ? Math.min(100, (pensionUsedPence / pensionLimitPence) * 100) : 0

  // Premium Bonds £50k cap per person derived from latest balances
  // (NS&I Premium Bonds are held individually, so only double to £100k when both 'me' & 'partner' hold them or a joint PB account exists)
  let premiumBondsBalancePence = 0
  let hasPremiumBondsAccount = false
  const pbOwners = new Set<Account['owner']>()
  if (activeSummary) {
    for (const row of activeSummary.accountRows) {
      if (row.account.type === 'asset' && row.account.category === 'Premium Bonds') {
        hasPremiumBondsAccount = true
        pbOwners.add(row.account.owner)
        if (row.effectiveCurrentPence > 0) {
          premiumBondsBalancePence += row.effectiveCurrentPence
        }
      }
    }
  }
  const pbPersonCount: 1 | 2 =
    ownerFilter === 'household' &&
    (pbOwners.has('joint') || (pbOwners.has('me') && pbOwners.has('partner')))
      ? 2
      : 1
  const premiumBondsCapPence = UK_PREMIUM_BONDS_CAP_PENCE * pbPersonCount
  const premiumBondsRemainingPence = Math.max(0, premiumBondsCapPence - premiumBondsBalancePence)
  const premiumBondsOverLimitPence = Math.max(0, premiumBondsBalancePence - premiumBondsCapPence)
  const premiumBondsPercent =
    premiumBondsCapPence > 0
      ? Math.min(100, (premiumBondsBalancePence / premiumBondsCapPence) * 100)
      : 0

  return {
    info,
    personCount,
    isaUsedPence,
    lisaUsedPence,
    isaTotalUsedPence,
    isaLimitPence,
    isaRemainingPence,
    isaOverLimitPence,
    isaPercent,
    lisaLimitPence,
    lisaRemainingPence,
    lisaOverLimitPence,
    lisaPercent,
    lisaBonusPence,
    pensionUsedPence,
    pensionLimitPence,
    pensionRemainingPence,
    pensionOverLimitPence,
    pensionPercent,
    premiumBondsBalancePence,
    premiumBondsCapPence,
    premiumBondsRemainingPence,
    premiumBondsOverLimitPence,
    premiumBondsPercent,
    hasPremiumBondsAccount
  }
}

const FSCS_CASH_CATEGORIES = new Set(['Current Account', 'Savings', 'Cash ISA'])

export interface FscsInstitutionExposure {
  institution: string
  totalPence: number
  limitPence: number
  isJointLimit: boolean
  overLimitPence: number
  headroomPence: number
  utilizationPercent: number
  status: 'safe' | 'approaching' | 'exceeded'
  accountNames: string[]
  brands: string[]
  isSharedLicenceGroup: boolean
}

export interface FscsExposureSummary {
  institutions: FscsInstitutionExposure[]
  exceededCount: number
  approachingCount: number
  totalAtRiskPence: number
}

/**
 * Groups UK cash deposit accounts (Current Account, Savings, Cash ISA) by PRA/FSCS banking licence
 * (normalizing provider aliases and merging brands that share a banking licence) and evaluates
 * exposure against the £120,000 FSCS deposit protection limit (£240,000 for joint/two-person,
 * effective 1 Dec 2025).
 * Note: NS&I deposits (including Premium Bonds, Direct Saver & Direct ISA) are 100% HM Treasury
 * backed and excluded from FSCS deposit caps.
 */
export function computeFscsExposure(
  activeSummary: MonthlySummary | null,
  ownerFilter: OwnerFilter = 'household'
): FscsExposureSummary {
  if (!activeSummary) {
    return { institutions: [], exceededCount: 0, approachingCount: 0, totalAtRiskPence: 0 }
  }

  const groups = new Map<
    string,
    {
      groupName: string
      brands: string[]
      brandKeys: Set<string>
      totalPence: number
      owners: Set<Account['owner']>
      accountNames: string[]
    }
  >()

  for (const row of activeSummary.accountRows) {
    if (row.account.type !== 'asset') continue
    if (!FSCS_CASH_CATEGORIES.has(row.account.category)) continue
    if (row.effectiveCurrentPence <= 0) continue

    const inst = row.account.institution.trim()
    if (!inst) continue

    const resolved = resolveFscsBankingGroup(inst)
    // NS&I is 100% HM Treasury backed, not subject to the FSCS deposit cap
    if (resolved.groupKey === 'nsandi') continue

    const brandKey = resolved.brandName.toLowerCase()
    const existing = groups.get(resolved.groupKey)
    if (existing) {
      existing.totalPence += row.effectiveCurrentPence
      existing.owners.add(row.account.owner)
      existing.accountNames.push(row.account.name)
      if (!existing.brandKeys.has(brandKey)) {
        existing.brandKeys.add(brandKey)
        existing.brands.push(resolved.brandName)
      }
    } else {
      groups.set(resolved.groupKey, {
        groupName: resolved.groupName,
        brands: [resolved.brandName],
        brandKeys: new Set([brandKey]),
        totalPence: row.effectiveCurrentPence,
        owners: new Set([row.account.owner]),
        accountNames: [row.account.name]
      })
    }
  }

  const institutions: FscsInstitutionExposure[] = []
  let exceededCount = 0
  let approachingCount = 0
  let totalAtRiskPence = 0

  for (const g of groups.values()) {
    const isJointLimit =
      ownerFilter === 'household' &&
      (g.owners.has('joint') || (g.owners.has('me') && g.owners.has('partner')))
    const limitPence = isJointLimit ? UK_FSCS_JOINT_LIMIT_PENCE : UK_FSCS_SINGLE_LIMIT_PENCE
    const overLimitPence = Math.max(0, g.totalPence - limitPence)
    const headroomPence = Math.max(0, limitPence - g.totalPence)
    const utilizationPercent = (g.totalPence / limitPence) * 100
    const status: FscsInstitutionExposure['status'] =
      overLimitPence > 0 ? 'exceeded' : utilizationPercent >= 85 ? 'approaching' : 'safe'

    if (status === 'exceeded') {
      exceededCount++
      totalAtRiskPence += overLimitPence
    } else if (status === 'approaching') {
      approachingCount++
    }

    const isSharedLicenceGroup = g.brands.length > 1
    const institution = isSharedLicenceGroup ? g.groupName : g.brands[0]

    institutions.push({
      institution,
      totalPence: g.totalPence,
      limitPence,
      isJointLimit,
      overLimitPence,
      headroomPence,
      utilizationPercent,
      status,
      accountNames: g.accountNames,
      brands: g.brands,
      isSharedLicenceGroup
    })
  }

  institutions.sort((a, b) => b.utilizationPercent - a.utilizationPercent)

  return {
    institutions,
    exceededCount,
    approachingCount,
    totalAtRiskPence
  }
}

export const EMERGENCY_CASH_CATEGORIES = new Set([
  'Current Account',
  'Savings',
  'Cash ISA',
  'Premium Bonds'
])

export interface EmergencyFundRunwaySummary {
  liquidCashPence: number
  monthlyEssentialExpensesPence: number
  runwayMonths: number | null
  status: 'unconfigured' | 'low' | 'building' | 'healthy' | 'strong'
  target3MonthPence: number
  target6MonthPence: number
  shortfallTo6MonthsPence: number
  surplusAbove6MonthsPence: number
  cashAccountCount: number
}

/**
 * Computes Emergency Fund Runway in months based on liquid UK cash accounts
 * (Current Account, Savings, Cash ISA, Premium Bonds) divided by monthly essential expenses.
 */
export function computeEmergencyFundRunway(
  activeSummary: MonthlySummary | null,
  monthlyEssentialExpensesPence: number
): EmergencyFundRunwaySummary {
  let liquidCashPence = 0
  let cashAccountCount = 0

  if (activeSummary) {
    for (const row of activeSummary.accountRows) {
      if (row.account.type !== 'asset') continue
      if (!EMERGENCY_CASH_CATEGORIES.has(row.account.category)) continue
      cashAccountCount++
      if (row.effectiveCurrentPence > 0) {
        liquidCashPence += row.effectiveCurrentPence
      }
    }
  }

  const expenses = Math.max(0, Math.round(monthlyEssentialExpensesPence || 0))
  const target3MonthPence = expenses * 3
  const target6MonthPence = expenses * 6

  if (expenses <= 0) {
    return {
      liquidCashPence,
      monthlyEssentialExpensesPence: 0,
      runwayMonths: null,
      status: 'unconfigured',
      target3MonthPence: 0,
      target6MonthPence: 0,
      shortfallTo6MonthsPence: 0,
      surplusAbove6MonthsPence: 0,
      cashAccountCount
    }
  }

  const runwayMonths = liquidCashPence / expenses
  const status: EmergencyFundRunwaySummary['status'] =
    runwayMonths < 3
      ? 'low'
      : runwayMonths < 6
        ? 'building'
        : runwayMonths < 12
          ? 'healthy'
          : 'strong'

  return {
    liquidCashPence,
    monthlyEssentialExpensesPence: expenses,
    runwayMonths,
    status,
    target3MonthPence,
    target6MonthPence,
    shortfallTo6MonthsPence: Math.max(0, target6MonthPence - liquidCashPence),
    surplusAbove6MonthsPence: Math.max(0, liquidCashPence - target6MonthPence),
    cashAccountCount
  }
}

// ============================================================================
// Check-In Ritual: Typo & Anomaly Guardrails
// ============================================================================

export type CheckInAnomalyKind = 'large_swing' | 'missing_previous' | 'invalid_input'

export interface CheckInAnomaly {
  accountId: string
  accountName: string
  kind: CheckInAnomalyKind
  severity: 'warning' | 'high'
  isLikelyTypo: boolean
  previousPence: number | null
  enteredPence: number | null
  deltaPence: number | null
  percentChange: number | null
  message: string
}

/**
 * Inspects live Check-In balance inputs against the previous recorded month to softly flag:
 * - Large swings (>= 25% & >= £100) or likely extra/missing-zero typos (5x+ or <=0.2x)
 * - Blank inputs for accounts that previously had a positive balance
 * - Unparseable / unfinished inputs
 */
export function detectCheckInAnomalies(
  accounts: Account[],
  inputs: Record<string, string>,
  previousBalanceMap: Map<string, number>,
  options: { thresholdPercent?: number; minDeltaPence?: number } = {}
): CheckInAnomaly[] {
  const { thresholdPercent = 25, minDeltaPence = 10_000 } = options
  const anomalies: CheckInAnomaly[] = []

  for (const acc of accounts) {
    const raw = (inputs[acc.id] ?? '').trim()
    const prevPence = previousBalanceMap.get(acc.id) ?? null

    if (raw === '') {
      if (prevPence !== null && prevPence > 0) {
        anomalies.push({
          accountId: acc.id,
          accountName: acc.name,
          kind: 'missing_previous',
          severity: 'warning',
          isLikelyTypo: false,
          previousPence: prevPence,
          enteredPence: null,
          deltaPence: null,
          percentChange: null,
          message: 'Left blank — had a balance last month'
        })
      }
      continue
    }

    const parsed = parseGBPToPence(raw)
    if (parsed === null) {
      anomalies.push({
        accountId: acc.id,
        accountName: acc.name,
        kind: 'invalid_input',
        severity: 'high',
        isLikelyTypo: false,
        previousPence: prevPence,
        enteredPence: null,
        deltaPence: null,
        percentChange: null,
        message: 'Invalid £ amount or unfinished expression'
      })
      continue
    }

    if (prevPence !== null && prevPence > 0) {
      const deltaPence = parsed - prevPence
      const pct = calculatePercentChange(parsed, prevPence)

      if (
        pct !== null &&
        Math.abs(deltaPence) >= minDeltaPence &&
        Math.abs(pct) >= thresholdPercent
      ) {
        const ratio = parsed / prevPence
        const isLikelyTypo = prevPence >= 50_000 && (ratio >= 5 || (parsed > 0 && ratio <= 0.2))
        const sign = pct > 0 ? '+' : ''
        anomalies.push({
          accountId: acc.id,
          accountName: acc.name,
          kind: 'large_swing',
          severity: isLikelyTypo ? 'high' : 'warning',
          isLikelyTypo,
          previousPence: prevPence,
          enteredPence: parsed,
          deltaPence,
          percentChange: pct,
          message: isLikelyTypo
            ? `Possible typo (${sign}${pct.toFixed(0)}% vs last month — check for extra/missing zero)`
            : `Large change (${sign}${pct.toFixed(0)}% vs last month)`
        })
      }
    }
  }

  return anomalies
}
