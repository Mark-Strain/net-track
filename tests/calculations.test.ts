import { describe, expect, it } from 'vitest'
import {
  applyScopeFilters,
  buildAccountHistory,
  buildMonthlySummaries,
  buildPropertyHistory,
  buildTaxWrapperBreakdown,
  computeDealEndDate,
  computeDealLengthMonths,
  computeEmergencyFundRunway,
  computeFscsExposure,
  computeMilestoneStatuses,
  computeMortgageDealStatus,
  computePeriodComparisons,
  computePropertyEquitySummary,
  computePropertyPortfolioSummary,
  computeTaxYearAllowanceSummary,
  computeWealthProjection,
  detectCheckInAnomalies,
  formatInterestRate,
  getUkTaxYearInfo,
  getUkTaxYearStartMonth,
  monthDiff
} from '../src/shared/calculations'
import {
  Account,
  AccountBalance,
  AccountOwner,
  Milestone,
  MonthlySnapshot,
  Property,
  TaxYearAllowance
} from '../src/shared/types'

const makeAccount = (
  id: string,
  name: string,
  type: 'asset' | 'liability',
  category: string,
  displayOrder = 0,
  owner: AccountOwner = 'me',
  ownershipShare = 100
): Account => ({
  id,
  name,
  type,
  category,
  institution: 'Test Bank',
  color: '#10b981',
  owner,
  ownershipShare,
  interestRatePercent: null,
  excludeFromDashboard: false,
  displayOrder,
  isArchived: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
})

describe('Net Worth, UK Lenses, LTV, Milestones & Forecasting Engine', () => {
  const isa = makeAccount('isa', 'Stocks & Shares ISA', 'asset', 'Stocks & Shares ISA', 0)
  const cash = makeAccount('cash', 'Monzo Current', 'asset', 'Current Account', 1)
  const pension = makeAccount('pen', 'Workplace Pension', 'asset', 'Workplace Pension', 2)
  const property = makeAccount('prop', 'Home Property', 'asset', 'Property', 3, 'joint', 50)
  const mortgage = makeAccount('mort', 'Home Mortgage', 'liability', 'Mortgage', 0, 'joint', 50)

  const snapshots: MonthlySnapshot[] = [
    { month: '2026-10-01', notes: 'Oct start', updatedAt: '2026-10-01T09:00:00Z' },
    { month: '2026-11-01', notes: 'Nov update', updatedAt: '2026-11-01T09:00:00Z' },
    { month: '2026-12-01', notes: 'Dec bonus', updatedAt: '2026-12-01T09:00:00Z' }
  ]

  const balances: AccountBalance[] = [
    { month: '2026-10-01', accountId: 'isa', amountPence: 200000_00, note: '', updatedAt: '' },
    { month: '2026-10-01', accountId: 'cash', amountPence: 10000_00, note: '', updatedAt: '' },
    { month: '2026-10-01', accountId: 'mort', amountPence: 150000_00, note: '', updatedAt: '' },

    { month: '2026-11-01', accountId: 'isa', amountPence: 205000_00, note: '', updatedAt: '' },
    { month: '2026-11-01', accountId: 'cash', amountPence: 9500_00, note: '', updatedAt: '' },
    { month: '2026-11-01', accountId: 'mort', amountPence: 149200_00, note: '', updatedAt: '' },

    { month: '2026-12-01', accountId: 'isa', amountPence: 212000_00, note: '', updatedAt: '' },
    { month: '2026-12-01', accountId: 'cash', amountPence: 12000_00, note: '', updatedAt: '' },
    { month: '2026-12-01', accountId: 'mort', amountPence: 148400_00, note: '', updatedAt: '' }
  ]

  it('computes total Net Worth and MoM gains/losses accurately', () => {
    const summaries = buildMonthlySummaries([isa, cash, mortgage], snapshots, balances)
    expect(summaries).toHaveLength(3)

    expect(summaries[0].netWorthPence).toBe(60000_00)
    expect(summaries[0].netWorthDeltaPence).toBeNull()

    expect(summaries[1].totalAssetsPence).toBe(214500_00)
    expect(summaries[1].totalLiabilitiesPence).toBe(149200_00)
    expect(summaries[1].netWorthPence).toBe(65300_00)
    expect(summaries[1].netWorthDeltaPence).toBe(5300_00)
    expect(summaries[1].netWorthDeltaPercent).toBeCloseTo((5300 / 60000) * 100, 3)

    expect(summaries[2].netWorthPence).toBe(75600_00)
    expect(summaries[2].netWorthDeltaPence).toBe(10300_00)
  })

  it('computes per-account MoM balance changes and distinguishes asset vs liability NW impact', () => {
    const summaries = buildMonthlySummaries([isa, cash, mortgage], snapshots, balances)
    const novRows = summaries[1].accountRows

    const isaRow = novRows.find((r) => r.account.id === 'isa')!
    expect(isaRow.balanceDeltaPence).toBe(5000_00)
    expect(isaRow.netWorthImpactPence).toBe(5000_00)
    expect(isaRow.percentChange).toBeCloseTo(2.5, 3)

    const cashRow = novRows.find((r) => r.account.id === 'cash')!
    expect(cashRow.balanceDeltaPence).toBe(-500_00)
    expect(cashRow.netWorthImpactPence).toBe(-500_00)
    expect(cashRow.percentChange).toBeCloseTo(-5.0, 3)

    const mortRow = novRows.find((r) => r.account.id === 'mort')!
    expect(mortRow.balanceDeltaPence).toBe(-800_00)
    expect(mortRow.netWorthImpactPence).toBe(800_00)
  })

  it('builds single-account chronological history and UK Tax Year period comparisons', () => {
    const mortHistory = buildAccountHistory(mortgage, balances)
    expect(mortHistory).toHaveLength(3)
    expect(mortHistory[0].balanceDeltaPence).toBeNull()
    expect(mortHistory[1].balanceDeltaPence).toBe(-800_00)
    expect(mortHistory[1].netWorthImpactPence).toBe(800_00)

    expect(getUkTaxYearStartMonth('2026-12-01')).toBe('2026-04-01')
    expect(getUkTaxYearStartMonth('2026-03-01')).toBe('2025-04-01')
    expect(getUkTaxYearStartMonth('2026-04-01')).toBe('2025-04-01')

    const summaries = buildMonthlySummaries([isa, cash, mortgage], snapshots, balances)
    const periods = computePeriodComparisons(summaries)
    expect(periods.all.deltaPence).toBe(15600_00)
    expect(periods.ytd.deltaPence).toBe(15600_00)
    expect(periods.ty.deltaPence).toBe(15600_00)
  })

  it('filters by Liquid / Ex-Property lenses, Household splits, Tax Wrappers, and LTV bands', () => {
    const fullAccounts = [isa, cash, pension, property, mortgage]
    const fullBalances: AccountBalance[] = [
      { month: '2026-12-01', accountId: 'isa', amountPence: 50000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'cash', amountPence: 10000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'pen', amountPence: 80000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'prop', amountPence: 300000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'mort', amountPence: 200000_00, note: '', updatedAt: '' }
    ]

    // Liquid lens excludes pension, property, mortgage => £60,000
    const liquid = applyScopeFilters(fullAccounts, fullBalances, { wealthLens: 'liquid' })
    const liquidSum = buildMonthlySummaries(liquid.accounts, [], liquid.balances)[0]
    expect(liquidSum.netWorthPence).toBe(60000_00)

    // Ex-Property lens keeps pension => £140,000
    const exProp = applyScopeFilters(fullAccounts, fullBalances, { wealthLens: 'ex_property' })
    const exPropSum = buildMonthlySummaries(exProp.accounts, [], exProp.balances)[0]
    expect(exPropSum.netWorthPence).toBe(140000_00)

    // 'me' owner split scales 50% joint Property (£150k) & Mortgage (£100k) => +£50k equity + £140k personal = £190k
    const myScope = applyScopeFilters(fullAccounts, fullBalances, {
      wealthLens: 'total',
      ownerFilter: 'me'
    })
    const mySum = buildMonthlySummaries(myScope.accounts, [], myScope.balances)[0]
    expect(mySum.netWorthPence).toBe(190000_00)

    // Tax wrappers & Home Equity LTV on full household summary
    const totalSum = buildMonthlySummaries(fullAccounts, [], fullBalances)[0]
    const wrappers = buildTaxWrapperBreakdown(totalSum)
    expect(wrappers.find((w) => w.id === 'tax_free')?.amountPence).toBe(50000_00)
    expect(wrappers.find((w) => w.id === 'pension')?.amountPence).toBe(80000_00)

    const ltv = computePropertyEquitySummary(totalSum)!
    expect(ltv.equityPence).toBe(100000_00)
    expect(ltv.ltvPercent).toBeCloseTo(66.6667, 2)
    expect(ltv.currentBandLabel).toContain('75%')
    expect(ltv.nextBandTargetPercent).toBe(60)
    // 60% of £300k is £180k -> £20,000 reduction needed
    expect(ltv.penceToNextBand).toBe(20000_00)
  })

  it('computes milestone ETA predictions and wealth / Coast FIRE projections', () => {
    const msList: Milestone[] = [
      {
        id: 'm1',
        title: '£70k NW',
        targetPence: 70000_00,
        targetType: 'net_worth',
        targetRef: '',
        color: '#10b981',
        createdAt: ''
      },
      {
        id: 'm2',
        title: '£100k NW',
        targetPence: 100000_00,
        targetType: 'net_worth',
        targetRef: '',
        color: '#10b981',
        createdAt: ''
      }
    ]

    const statuses = computeMilestoneStatuses(msList, [isa, cash, mortgage], snapshots, balances)
    expect(statuses[0].isAchieved).toBe(true)
    expect(statuses[0].achievedMonth).toBe('2026-12-01')

    expect(statuses[1].isAchieved).toBe(false)
    // Gained £15,600 over 2 steps = £7,800/mo; remaining £24,400 => ceil(24400 / 7800) = 4 months => 2027-04-01
    expect(statuses[1].monthsRemaining).toBe(4)
    expect(statuses[1].estimatedMonth).toBe('2027-04-01')

    const forecast = computeWealthProjection({
      startingPence: 100000_00,
      startMonth: '2026-12-01',
      monthlyContributionPence: 1000_00,
      annualRealReturnPercent: 5,
      horizonYears: 10,
      swrPercent: 4,
      targetAnnualIncomePence: 20000_00 // £500k FIRE pot
    })
    expect(forecast.fireTargetPence).toBe(500000_00)
    expect(forecast.points).toHaveLength(11)
    expect(forecast.finalPence).toBeGreaterThan(220000_00)
  })

  it('computes UK tax-year allowances, 5 April countdown, LISA bonus & Premium Bonds cap', () => {
    // 5 April 2027 is the last day of 2026/27 (0 days remaining)
    const endOfTaxYear = getUkTaxYearInfo(new Date(2027, 3, 5))
    expect(endOfTaxYear.taxYear).toBe('2026/27')
    expect(endOfTaxYear.daysRemaining).toBe(0)

    // 6 April 2027 starts 2027/28 (365 days until 5 Apr 2028, which is a leap year)
    const startOfNewTaxYear = getUkTaxYearInfo(new Date(2027, 3, 6))
    expect(startOfNewTaxYear.taxYear).toBe('2027/28')
    expect(startOfNewTaxYear.daysRemaining).toBe(365)

    const pbAcc: Account = {
      ...makeAccount('pb', 'Premium Bonds', 'asset', 'Premium Bonds'),
      institution: 'NS&I'
    }
    const snapshots: MonthlySnapshot[] = [{ month: '2026-12-01', notes: '', updatedAt: '' }]
    const balances: AccountBalance[] = [
      { month: '2026-12-01', accountId: 'pb', amountPence: 35000_00, note: '', updatedAt: '' }
    ]
    const summary = buildMonthlySummaries([pbAcc], snapshots, balances)[0]

    const allowances: TaxYearAllowance[] = [
      {
        taxYear: '2026/27',
        owner: 'me',
        isaUsedPence: 11000_00,
        lisaUsedPence: 4000_00,
        pensionUsedPence: 18000_00,
        pensionLimitPence: 60000_00,
        updatedAt: ''
      }
    ]

    const result = computeTaxYearAllowanceSummary(allowances, summary, {
      ownerFilter: 'household',
      isMultiPersonHousehold: false,
      now: new Date(2026, 11, 5) // 5 Dec 2026
    })

    expect(result.info.taxYear).toBe('2026/27')
    expect(result.isaTotalUsedPence).toBe(15000_00) // £11k ISA + £4k LISA
    expect(result.isaRemainingPence).toBe(5000_00)
    expect(result.lisaBonusPence).toBe(1000_00) // 25% of £4k
    expect(result.pensionRemainingPence).toBe(42000_00)
    expect(result.hasPremiumBondsAccount).toBe(true)
    expect(result.premiumBondsBalancePence).toBe(35000_00)
    expect(result.premiumBondsCapPence).toBe(50000_00)
    expect(result.premiumBondsRemainingPence).toBe(15000_00)

    // Even in a multi-person household, a single-owner ('me') Premium Bonds account keeps a £50k cap
    const multiHouseholdSinglePb = computeTaxYearAllowanceSummary(allowances, summary, {
      ownerFilter: 'household',
      isMultiPersonHousehold: true,
      now: new Date(2026, 11, 5)
    })
    expect(multiHouseholdSinglePb.premiumBondsCapPence).toBe(50000_00)
  })

  it('groups UK cash deposits by institution for FSCS £120k / £240k joint protection and excludes NS&I', () => {
    const monzoCurrent: Account = {
      ...makeAccount('m1', 'Monzo Current', 'asset', 'Current Account', 0, 'me'),
      institution: 'Monzo'
    }
    const monzoSavings: Account = {
      ...makeAccount('m2', 'Monzo Savings', 'asset', 'Savings', 1, 'me'),
      institution: 'monzo' // case-insensitive grouping
    }
    const jointNationwide: Account = {
      ...makeAccount('n1', 'Joint House Deposit', 'asset', 'Savings', 2, 'joint', 50),
      institution: 'Nationwide'
    }
    const nsandiPb: Account = {
      ...makeAccount('pb', 'NS&I Premium Bonds', 'asset', 'Premium Bonds', 3, 'me'),
      institution: 'NS&I'
    }
    const nsandiSaver: Account = {
      ...makeAccount('ns', 'NS&I Direct Saver', 'asset', 'Savings', 4, 'me'),
      institution: 'NS&I'
    }

    const snapshots: MonthlySnapshot[] = [{ month: '2026-12-01', notes: '', updatedAt: '' }]
    const balances: AccountBalance[] = [
      { month: '2026-12-01', accountId: 'm1', amountPence: 60000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'm2', amountPence: 70000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'n1', amountPence: 210000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'pb', amountPence: 50000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'ns', amountPence: 150000_00, note: '', updatedAt: '' }
    ]

    const summary = buildMonthlySummaries(
      [monzoCurrent, monzoSavings, jointNationwide, nsandiPb, nsandiSaver],
      snapshots,
      balances
    )[0]

    const fscs = computeFscsExposure(summary, 'household')
    expect(fscs.institutions).toHaveLength(2) // NS&I Premium Bonds & Direct Saver excluded
    expect(fscs.exceededCount).toBe(1) // Monzo £130k > £120k
    expect(fscs.approachingCount).toBe(1) // Nationwide £210k / £240k (87.5%)
    expect(fscs.totalAtRiskPence).toBe(10000_00)

    const monzoGroup = fscs.institutions.find((i) => i.institution === 'Monzo')!
    expect(monzoGroup.status).toBe('exceeded')
    expect(monzoGroup.limitPence).toBe(120000_00)
    expect(monzoGroup.overLimitPence).toBe(10000_00)
    expect(monzoGroup.accountNames).toHaveLength(2)
    expect(monzoGroup.brands).toEqual(['Monzo'])
    expect(monzoGroup.isSharedLicenceGroup).toBe(false)

    const nwGroup = fscs.institutions.find((i) => i.institution === 'Nationwide')!
    expect(nwGroup.isJointLimit).toBe(true)
    expect(nwGroup.limitPence).toBe(240000_00)
    expect(nwGroup.status).toBe('approaching')
    expect(nwGroup.brands).toEqual(['Nationwide'])
    expect(nwGroup.isSharedLicenceGroup).toBe(false)
  })

  it('merges shared UK banking licences, normalizes provider aliases, and keeps separate licences distinct', () => {
    const hsbcAcc: Account = {
      ...makeAccount('hsbc-1', 'HSBC Current', 'asset', 'Current Account', 0, 'me'),
      institution: 'HSBC'
    }
    const fdAcc: Account = {
      ...makeAccount('fd-1', 'First Direct Saver', 'asset', 'Savings', 1, 'me'),
      institution: 'First Direct'
    }
    const lloydsAlias1: Account = {
      ...makeAccount('ll-1', 'Lloyds Classic', 'asset', 'Current Account', 2, 'me'),
      institution: 'Lloyds'
    }
    const lloydsAlias2: Account = {
      ...makeAccount('ll-2', 'Lloyds Cash ISA', 'asset', 'Cash ISA', 3, 'me'),
      institution: 'Lloyds Bank'
    }
    const halifaxAcc: Account = {
      ...makeAccount('hx-1', 'Halifax Saver', 'asset', 'Savings', 4, 'me'),
      institution: 'Halifax'
    }
    const natwestAcc: Account = {
      ...makeAccount('nw-1', 'NatWest Current', 'asset', 'Current Account', 5, 'me'),
      institution: 'NatWest'
    }
    const rbsAcc: Account = {
      ...makeAccount('rbs-1', 'RBS Savings', 'asset', 'Savings', 6, 'me'),
      institution: 'RBS'
    }

    const snaps: MonthlySnapshot[] = [{ month: '2026-12-01', notes: '', updatedAt: '' }]
    const bals: AccountBalance[] = [
      // HSBC £70k + First Direct £60k = £130k under shared HSBC UK Bank plc licence -> £10k over £120k
      { month: '2026-12-01', accountId: 'hsbc-1', amountPence: 70000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'fd-1', amountPence: 60000_00, note: '', updatedAt: '' },
      // Lloyds £40k + Lloyds Bank £40k = £80k combined via alias normalization; Halifax £80k separate licence
      { month: '2026-12-01', accountId: 'll-1', amountPence: 40000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'll-2', amountPence: 40000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'hx-1', amountPence: 80000_00, note: '', updatedAt: '' },
      // NatWest £80k + RBS £80k separate UK banking licences -> both safe
      { month: '2026-12-01', accountId: 'nw-1', amountPence: 80000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'rbs-1', amountPence: 80000_00, note: '', updatedAt: '' }
    ]

    const summary = buildMonthlySummaries(
      [hsbcAcc, fdAcc, lloydsAlias1, lloydsAlias2, halifaxAcc, natwestAcc, rbsAcc],
      snaps,
      bals
    )[0]

    const fscs = computeFscsExposure(summary, 'household')
    expect(fscs.institutions).toHaveLength(5)
    expect(fscs.exceededCount).toBe(1)
    expect(fscs.totalAtRiskPence).toBe(10000_00)

    // Shared licence group shows licence name + both brands
    const hsbcGroup = fscs.institutions.find((i) => i.institution === 'HSBC UK Bank plc')!
    expect(hsbcGroup).toBeDefined()
    expect(hsbcGroup.totalPence).toBe(130000_00)
    expect(hsbcGroup.overLimitPence).toBe(10000_00)
    expect(hsbcGroup.status).toBe('exceeded')
    expect(hsbcGroup.isSharedLicenceGroup).toBe(true)
    expect(hsbcGroup.brands).toEqual(['HSBC', 'First Direct'])

    // Alias-normalized Lloyds + Lloyds Bank merged into one single-brand group
    const lloydsGroup = fscs.institutions.find((i) => i.institution === 'Lloyds Bank')!
    expect(lloydsGroup).toBeDefined()
    expect(lloydsGroup.totalPence).toBe(80000_00)
    expect(lloydsGroup.status).toBe('safe')
    expect(lloydsGroup.isSharedLicenceGroup).toBe(false)
    expect(lloydsGroup.brands).toEqual(['Lloyds Bank'])

    // Halifax stays separate from Lloyds and shows single-brand display name 'Halifax'
    const halifaxGroup = fscs.institutions.find((i) => i.institution === 'Halifax')!
    expect(halifaxGroup).toBeDefined()
    expect(halifaxGroup.totalPence).toBe(80000_00)
    expect(halifaxGroup.status).toBe('safe')
    expect(halifaxGroup.isSharedLicenceGroup).toBe(false)
    expect(halifaxGroup.brands).toEqual(['Halifax'])

    // NatWest and RBS stay separate
    const natwestGroup = fscs.institutions.find((i) => i.institution === 'NatWest')!
    const rbsGroup = fscs.institutions.find((i) => i.institution === 'Royal Bank of Scotland')!
    expect(natwestGroup.status).toBe('safe')
    expect(rbsGroup.status).toBe('safe')
    expect(natwestGroup.totalPence).toBe(80000_00)
    expect(rbsGroup.totalPence).toBe(80000_00)
  })

  it('calculates Emergency Fund Runway in months from liquid UK cash accounts', () => {
    const cash = makeAccount('c1', 'Current', 'asset', 'Current Account', 0)
    const isa = makeAccount('c2', 'Cash ISA', 'asset', 'Cash ISA', 1)
    const stocks = makeAccount('s1', 'S&S ISA', 'asset', 'Stocks & Shares ISA', 2)
    const snapshots: MonthlySnapshot[] = [{ month: '2026-12-01', notes: '', updatedAt: '' }]
    const balances: AccountBalance[] = [
      { month: '2026-12-01', accountId: 'c1', amountPence: 3000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'c2', amountPence: 12000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 's1', amountPence: 40000_00, note: '', updatedAt: '' }
    ]
    const summary = buildMonthlySummaries([cash, isa, stocks], snapshots, balances)[0]

    const unconfigured = computeEmergencyFundRunway(summary, 0)
    expect(unconfigured.status).toBe('unconfigured')
    expect(unconfigured.liquidCashPence).toBe(15000_00)

    const healthy = computeEmergencyFundRunway(summary, 2500_00)
    expect(healthy.runwayMonths).toBeCloseTo(6.0, 2)
    expect(healthy.status).toBe('healthy')
    expect(healthy.shortfallTo6MonthsPence).toBe(0)

    const building = computeEmergencyFundRunway(summary, 3000_00)
    expect(building.runwayMonths).toBeCloseTo(5.0, 2)
    expect(building.status).toBe('building')
    expect(building.shortfallTo6MonthsPence).toBe(3000_00)
  })

  it('detects Check-In typo & anomaly guardrails (10x typo, >25% swing, blank previous, invalid input)', () => {
    const a1 = makeAccount('a1', 'Vanguard ISA', 'asset', 'Stocks & Shares ISA', 0)
    const a2 = makeAccount('a2', 'Monzo Savings', 'asset', 'Savings', 1)
    const a3 = makeAccount('a3', 'Current Account', 'asset', 'Current Account', 2)
    const a4 = makeAccount('a4', 'Pension', 'asset', 'Workplace Pension', 3)

    const prevMap = new Map<string, number>([
      ['a1', 40000_00],
      ['a2', 10000_00],
      ['a3', 2000_00],
      ['a4', 50000_00]
    ])

    const anomalies = detectCheckInAnomalies(
      [a1, a2, a3, a4],
      {
        a1: '400000', // 10x extra zero typo
        a2: '', // left blank when it had £10k
        a3: '2100', // +5% normal change — should NOT flag
        a4: '50000 +' // unfinished expression
      },
      prevMap
    )

    expect(anomalies).toHaveLength(3)

    const typo = anomalies.find((a) => a.accountId === 'a1')!
    expect(typo.kind).toBe('large_swing')
    expect(typo.isLikelyTypo).toBe(true)
    expect(typo.severity).toBe('high')

    const blank = anomalies.find((a) => a.accountId === 'a2')!
    expect(blank.kind).toBe('missing_previous')

    const invalid = anomalies.find((a) => a.accountId === 'a4')!
    expect(invalid.kind).toBe('invalid_input')
    expect(invalid.severity).toBe('high')
  })

  it('computes mortgage deal dates, deal status windows, and multi-property portfolio equity/LTV/rates', () => {
    // Date helpers including month-end clamping
    expect(computeDealEndDate('2024-05-01', 60)).toBe('2029-05-01')
    expect(computeDealEndDate('2026-01-31', 1)).toBe('2026-02-28')
    expect(computeDealLengthMonths('2022-05-01', '2027-05-01')).toBe(60)

    const homeAsset = makeAccount('home-val', 'Primary Residence', 'asset', 'Property', 0, 'joint', 50)
    const homeMort = makeAccount('home-mort', 'Primary Residence Mortgage', 'liability', 'Mortgage', 1, 'joint', 50)
    const btlAsset = makeAccount('btl-val', 'Manchester BTL', 'asset', 'Property', 2, 'me', 100)
    const btlMort = makeAccount('btl-mort', 'Manchester BTL Mortgage', 'liability', 'Mortgage', 3, 'me', 100)

    const props: Property[] = [
      {
        id: 'prop-1',
        name: 'Primary Residence',
        address: 'Bristol',
        valuationSource: 'Zoopla',
        color: '#f59e0b',
        owner: 'joint',
        ownershipShare: 50,
        assetAccountId: 'home-val',
        mortgageAccountId: 'home-mort',
        hasMortgage: true,
        mortgageLender: 'Nationwide',
        mortgageDealType: 'fixed',
        interestRatePercent: 4.0,
        dealLengthMonths: 60,
        dealStartDate: '2022-04-01',
        dealEndDate: '2027-04-01',
        monthlyPaymentPence: 1200_00,
        remainingTermMonths: 288,
        displayOrder: 0,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      },
      {
        id: 'prop-2',
        name: 'Manchester BTL',
        address: 'Manchester',
        valuationSource: 'Rightmove',
        color: '#0ea5e9',
        owner: 'me',
        ownershipShare: 100,
        assetAccountId: 'btl-val',
        mortgageAccountId: 'btl-mort',
        hasMortgage: true,
        mortgageLender: 'Barclays',
        mortgageDealType: 'tracker',
        interestRatePercent: 5.5,
        dealLengthMonths: 24,
        dealStartDate: '2024-11-01',
        dealEndDate: '2026-11-01',
        monthlyPaymentPence: 800_00,
        remainingTermMonths: 240,
        displayOrder: 1,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ]

    const now = new Date('2026-12-05T12:00:00Z')
    const homeStatus = computeMortgageDealStatus(props[0], now)
    expect(homeStatus.status).toBe('remortgage_window')
    expect(homeStatus.daysRemaining).toBeGreaterThan(60)
    expect(homeStatus.daysRemaining).toBeLessThanOrEqual(183)
    expect(homeStatus.elapsedPercent).toBeGreaterThan(80)

    const btlStatus = computeMortgageDealStatus(props[1], now)
    expect(btlStatus.status).toBe('expired')
    expect(btlStatus.daysRemaining).toBeLessThan(0)

    const balances: AccountBalance[] = [
      { month: '2026-11-01', accountId: 'home-val', amountPence: 400000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'home-mort', amountPence: 200000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'btl-val', amountPence: 200000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'btl-mort', amountPence: 100000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'home-val', amountPence: 405000_00, note: 'Zoopla up', updatedAt: '' },
      { month: '2026-12-01', accountId: 'home-mort', amountPence: 199000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'btl-val', amountPence: 200000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'btl-mort', amountPence: 100000_00, note: '', updatedAt: '' }
    ]

    const homeHist = buildPropertyHistory(props[0], balances)
    expect(homeHist).toHaveLength(2)
    expect(homeHist[1].equityPence).toBe(206000_00)
    expect(homeHist[1].equityDeltaPence).toBe(6000_00)
    expect(homeHist[1].propertyNote).toBe('Zoopla up')

    const summaries = buildMonthlySummaries([homeAsset, homeMort, btlAsset, btlMort], [], balances)
    const portfolio = computePropertyPortfolioSummary(props, summaries[1], { now })!
    expect(portfolio.items).toHaveLength(2)
    expect(portfolio.totalPropertyValuePence).toBe(605000_00)
    expect(portfolio.totalMortgageBalancePence).toBe(299000_00)
    expect(portfolio.totalEquityPence).toBe(306000_00)
    expect(portfolio.totalMonthlyPaymentPence).toBe(2000_00)
    // Balance-weighted avg rate: (199k * 4.0 + 100k * 5.5) / 299k ≈ 4.50%
    expect(portfolio.weightedInterestRatePercent).toBeCloseTo(4.5017, 3)
    // Alerts sorted by urgency: expired BTL first, then remortgage_window Home
    expect(portfolio.remortgageAlerts.map((a) => a.property.id)).toEqual(['prop-2', 'prop-1'])
  })

  it('excludes hidden accounts from Dashboard/app-wide calculations while preserving Accounts MoM history', () => {
    const visibleCash = makeAccount('vis-cash', 'Main Current', 'asset', 'Current Account', 0)
    const hiddenSavings: Account = {
      ...makeAccount('hid-sav', 'Kids Trust Savings', 'asset', 'Savings', 1),
      excludeFromDashboard: true
    }
    const hiddenLoan: Account = {
      ...makeAccount('hid-loan', 'Family Loan', 'liability', 'Personal Loan', 0),
      interestRatePercent: 4.5,
      excludeFromDashboard: true
    }

    const snaps: MonthlySnapshot[] = [
      { month: '2026-11-01', notes: '', updatedAt: '' },
      { month: '2026-12-01', notes: '', updatedAt: '' }
    ]
    const bals: AccountBalance[] = [
      { month: '2026-11-01', accountId: 'vis-cash', amountPence: 10000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'hid-sav', amountPence: 50000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'hid-loan', amountPence: 8000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'vis-cash', amountPence: 12000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'hid-sav', amountPence: 52500_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'hid-loan', amountPence: 7500_00, note: '', updatedAt: '' }
    ]

    // Default applyScopeFilters omits excluded accounts from Dashboard, Matrix, UK Health & Goals
    const scoped = applyScopeFilters([visibleCash, hiddenSavings, hiddenLoan], bals)
    expect(scoped.accounts.map((a) => a.id)).toEqual(['vis-cash'])
    expect(scoped.balances.every((b) => b.accountId === 'vis-cash')).toBe(true)

    const summaries = buildMonthlySummaries(scoped.accounts, snaps, scoped.balances)
    expect(summaries[1].totalAssetsPence).toBe(12000_00)
    expect(summaries[1].totalLiabilitiesPence).toBe(0)
    expect(summaries[1].netWorthPence).toBe(12000_00)
    expect(summaries[1].netWorthDeltaPence).toBe(2000_00)

    // Milestones also ignore excluded accounts even if raw arrays are passed
    const ms: Milestone[] = [
      {
        id: 'm-nw',
        title: '£20k NW',
        targetPence: 20000_00,
        targetType: 'net_worth',
        targetRef: '',
        color: '#10b981',
        createdAt: ''
      }
    ]
    const msStatus = computeMilestoneStatuses(ms, [visibleCash, hiddenSavings, hiddenLoan], snaps, bals)
    expect(msStatus[0].currentPence).toBe(12000_00)
    expect(msStatus[0].isAchieved).toBe(false)

    // Individual account MoM history in AccountsPage still works for excluded accounts
    const hiddenHistory = buildAccountHistory(hiddenSavings, bals)
    expect(hiddenHistory).toHaveLength(2)
    expect(hiddenHistory[1].amountPence).toBe(52500_00)
    expect(hiddenHistory[1].balanceDeltaPence).toBe(2500_00)

    // Interest rate formatting helper
    expect(formatInterestRate(6.9)).toBe('6.9%')
    expect(formatInterestRate(4.29)).toBe('4.29%')
    expect(formatInterestRate(0)).toBe('0%')
    expect(formatInterestRate(null)).toBe('')
  })

  it('computes monthDiff accurately and scales milestone ETAs by elapsed calendar months when months are skipped', () => {
    expect(monthDiff('2026-01-01', '2026-04-01')).toBe(3)
    expect(monthDiff('2025-11-01', '2026-02-01')).toBe(3)
    expect(monthDiff('2026-04-01', '2026-01-01')).toBe(-3)

    const acc = makeAccount('cash', 'Savings', 'asset', 'Savings', 0)
    const snaps: MonthlySnapshot[] = [
      { month: '2026-01-01', notes: '', updatedAt: '' },
      { month: '2026-04-01', notes: '', updatedAt: '' } // 3-month gap
    ]
    const bals: AccountBalance[] = [
      { month: '2026-01-01', accountId: 'cash', amountPence: 10000_00, note: '', updatedAt: '' },
      { month: '2026-04-01', accountId: 'cash', amountPence: 13000_00, note: '', updatedAt: '' }
    ]
    const ms: Milestone[] = [
      {
        id: 'm1',
        title: '£16k Goal',
        targetPence: 16000_00,
        targetType: 'net_worth',
        targetRef: '',
        color: '#10b981',
        createdAt: ''
      }
    ]

    const [status] = computeMilestoneStatuses(ms, [acc], snaps, bals)
    // £3,000 over 3 calendar months = £1,000/mo; remaining £3,000 => 3 months => 2026-07-01
    expect(status.avgMonthlyGainPence).toBe(1000_00)
    expect(status.monthsRemaining).toBe(3)
    expect(status.estimatedMonth).toBe('2026-07-01')
  })

  it('does not spike portfolio totalEquityDeltaPence when a brand-new property has no previous month', () => {
    const p1Asset = makeAccount('p1-a', 'Home', 'asset', 'Property', 0)
    const p2Asset = makeAccount('p2-a', 'New Flat', 'asset', 'Property', 1)
    const props: Property[] = [
      {
        id: 'prop-1',
        name: 'Home',
        address: '',
        valuationSource: '',
        color: '#f59e0b',
        owner: 'me',
        ownershipShare: 100,
        assetAccountId: 'p1-a',
        mortgageAccountId: null,
        hasMortgage: false,
        mortgageLender: '',
        mortgageDealType: '',
        interestRatePercent: null,
        dealLengthMonths: null,
        dealStartDate: '',
        dealEndDate: '',
        monthlyPaymentPence: null,
        remainingTermMonths: null,
        displayOrder: 0,
        isArchived: false,
        createdAt: '',
        updatedAt: ''
      },
      {
        id: 'prop-2',
        name: 'New Flat',
        address: '',
        valuationSource: '',
        color: '#10b981',
        owner: 'me',
        ownershipShare: 100,
        assetAccountId: 'p2-a',
        mortgageAccountId: null,
        hasMortgage: false,
        mortgageLender: '',
        mortgageDealType: '',
        interestRatePercent: null,
        dealLengthMonths: null,
        dealStartDate: '',
        dealEndDate: '',
        monthlyPaymentPence: null,
        remainingTermMonths: null,
        displayOrder: 1,
        isArchived: false,
        createdAt: '',
        updatedAt: ''
      }
    ]
    const snaps: MonthlySnapshot[] = [
      { month: '2026-11-01', notes: '', updatedAt: '' },
      { month: '2026-12-01', notes: '', updatedAt: '' }
    ]
    const bals: AccountBalance[] = [
      { month: '2026-11-01', accountId: 'p1-a', amountPence: 300000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'p1-a', amountPence: 302000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'p2-a', amountPence: 200000_00, note: '', updatedAt: '' }
    ]
    const summaries = buildMonthlySummaries([p1Asset, p2Asset], snaps, bals)
    const portfolio = computePropertyPortfolioSummary(props, summaries[1])!
    // Only prop-1 had a previous month (+£2,000); prop-2's £200k shouldn't count as a 1-month gain
    expect(portfolio.totalEquityDeltaPence).toBe(2000_00)
  })

  it('does not fall back to Debt-Free (All Liabilities) when a debt_payoff milestone targets an excluded or missing account', () => {
    const activeMortgage = makeAccount('vis-mort', 'Home Mortgage', 'liability', 'Mortgage', 0)
    const excludedLoan: Account = {
      ...makeAccount('exc-loan', 'Family Loan', 'liability', 'Personal Loan', 1),
      excludeFromDashboard: true
    }
    const excludedSavings: Account = {
      ...makeAccount('exc-sav', 'Kids Savings', 'asset', 'Savings', 0),
      excludeFromDashboard: true
    }

    const snaps: MonthlySnapshot[] = [
      { month: '2026-11-01', notes: '', updatedAt: '' },
      { month: '2026-12-01', notes: '', updatedAt: '' }
    ]
    const bals: AccountBalance[] = [
      { month: '2026-11-01', accountId: 'vis-mort', amountPence: 200000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'vis-mort', amountPence: 199000_00, note: '', updatedAt: '' },
      { month: '2026-11-01', accountId: 'exc-loan', amountPence: 5000_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'exc-loan', amountPence: 4500_00, note: '', updatedAt: '' },
      { month: '2026-12-01', accountId: 'exc-sav', amountPence: 10000_00, note: '', updatedAt: '' }
    ]

    const milestones: Milestone[] = [
      {
        id: 'm-exc-debt',
        title: 'Pay off family loan',
        targetPence: 0,
        targetType: 'debt_payoff',
        targetRef: 'exc-loan',
        color: '#ef4444',
        createdAt: ''
      },
      {
        id: 'm-missing-debt',
        title: 'Pay off closed card',
        targetPence: 0,
        targetType: 'debt_payoff',
        targetRef: 'deleted-acc-id',
        color: '#ef4444',
        createdAt: ''
      },
      {
        id: 'm-all-debt',
        title: 'Totally Debt-Free',
        targetPence: 0,
        targetType: 'debt_payoff',
        targetRef: '',
        color: '#10b981',
        createdAt: ''
      },
      {
        id: 'm-exc-acc',
        title: 'Kids Fund',
        targetPence: 25000_00,
        targetType: 'account',
        targetRef: 'exc-sav',
        color: '#3b82f6',
        createdAt: ''
      }
    ]

    const statuses = computeMilestoneStatuses(
      milestones,
      [activeMortgage, excludedLoan, excludedSavings],
      snaps,
      bals
    )

    const excDebt = statuses.find((s) => s.milestone.id === 'm-exc-debt')!
    expect(excDebt.targetLabel).toBe('Family Loan (Excluded)')
    expect(excDebt.targetLabel).not.toBe('Debt-Free (All Liabilities)')
    expect(excDebt.currentPence).toBe(0)
    expect(excDebt.isAchieved).toBe(false)

    const missingDebt = statuses.find((s) => s.milestone.id === 'm-missing-debt')!
    expect(missingDebt.targetLabel).toBe('Removed Account')
    expect(missingDebt.targetLabel).not.toBe('Debt-Free (All Liabilities)')
    expect(missingDebt.currentPence).toBe(0)
    expect(missingDebt.isAchieved).toBe(false)

    const allDebt = statuses.find((s) => s.milestone.id === 'm-all-debt')!
    expect(allDebt.targetLabel).toBe('Debt-Free (All Liabilities)')
    expect(allDebt.currentPence).toBe(199000_00)

    const excAcc = statuses.find((s) => s.milestone.id === 'm-exc-acc')!
    expect(excAcc.targetLabel).toBe('Kids Savings (Excluded)')
    expect(excAcc.currentPence).toBe(0)
    expect(excAcc.isAchieved).toBe(false)
  })
})
