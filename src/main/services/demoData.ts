import { randomUUID } from 'crypto'
import {
  Account,
  AccountBalance,
  AccountOwner,
  AppSettings,
  CATEGORY_COLORS,
  Milestone,
  MonthlySnapshot,
  Property,
  TaxYearAllowance
} from '../../shared/types'
import { getCurrentFirstOfMonth, shiftMonth } from '../../shared/currency'
import { computeDealEndDate } from '../../shared/calculations'

/**
 * Generates a realistic 12-month UK household dataset (Assets, Liabilities, Properties, Notes & Milestones in £)
 * ending one month prior to the current 1st-of-month so the user can also try
 * logging the current month's snapshot!
 */
export function buildDemoDataset(now: Date = new Date()): {
  accounts: Account[]
  properties: Property[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  milestones: Milestone[]
  taxYearAllowances: TaxYearAllowance[]
  settings: Partial<AppSettings>
} {
  const createdAt = new Date().toISOString()
  const currentMonth = getCurrentFirstOfMonth(now)

  const rawAccounts: Array<{
    key: string
    name: string
    type: 'asset' | 'liability'
    category: string
    institution: string
    owner: AccountOwner
    ownershipShare: number
    interestRatePercent?: number | null
    basePounds: number
    monthlyStepPounds: number
    volatilityPounds: number
  }> = [
    {
      key: 'current',
      name: 'Everyday Current Account',
      type: 'asset',
      category: 'Current Account',
      institution: 'Monzo',
      owner: 'me',
      ownershipShare: 100,
      basePounds: 3200,
      monthlyStepPounds: 85,
      volatilityPounds: 350
    },
    {
      key: 'savings',
      name: 'Easy Access Emergency Fund',
      type: 'asset',
      category: 'Cash ISA',
      institution: 'Trading 212',
      owner: 'me',
      ownershipShare: 100,
      basePounds: 14500,
      monthlyStepPounds: 250,
      volatilityPounds: 100
    },
    {
      key: 'isa',
      name: 'Global All-Cap S&S ISA',
      type: 'asset',
      category: 'Stocks & Shares ISA',
      institution: 'Vanguard',
      owner: 'me',
      ownershipShare: 100,
      basePounds: 42000,
      monthlyStepPounds: 750,
      volatilityPounds: 1100
    },
    {
      key: 'pension',
      name: 'Workplace Pension',
      type: 'asset',
      category: 'Workplace Pension',
      institution: 'Aviva',
      owner: 'me',
      ownershipShare: 100,
      basePounds: 68000,
      monthlyStepPounds: 920,
      volatilityPounds: 1350
    },
    {
      key: 'property',
      name: 'Primary Residence (Est.)',
      type: 'asset',
      category: 'Property',
      institution: 'Zoopla Estimate',
      owner: 'joint',
      ownershipShare: 50,
      basePounds: 315000,
      monthlyStepPounds: 450,
      volatilityPounds: 0
    },
    {
      key: 'mortgage',
      name: 'Residential Mortgage',
      type: 'liability',
      category: 'Mortgage',
      institution: 'Nationwide',
      owner: 'joint',
      ownershipShare: 50,
      interestRatePercent: 4.29,
      basePounds: 218000,
      monthlyStepPounds: -640,
      volatilityPounds: 0
    },
    {
      key: 'cc',
      name: 'Rewards Credit Card',
      type: 'liability',
      category: 'Credit Card',
      institution: 'Amex',
      owner: 'me',
      ownershipShare: 100,
      interestRatePercent: 22.9,
      basePounds: 1450,
      monthlyStepPounds: -35,
      volatilityPounds: 280
    },
    {
      key: 'car',
      name: 'Car Loan',
      type: 'liability',
      category: 'Car Finance',
      institution: 'Black Horse',
      owner: 'me',
      ownershipShare: 100,
      interestRatePercent: 6.9,
      basePounds: 6800,
      monthlyStepPounds: -265,
      volatilityPounds: 0
    }
  ]

  const accounts: Account[] = rawAccounts.map((item, idx) => ({
    id: randomUUID(),
    name: item.name,
    type: item.type,
    category: item.category,
    institution: item.institution,
    color: CATEGORY_COLORS[item.category] ?? '#10b981',
    owner: item.owner,
    ownershipShare: item.ownershipShare,
    interestRatePercent: item.type === 'liability' ? (item.interestRatePercent ?? null) : null,
    excludeFromDashboard: false,
    displayOrder: idx,
    isArchived: false,
    createdAt,
    updatedAt: createdAt
  }))

  const waveMultipliers = [-0.4, 0.7, 0.9, -0.8, 0.6, 1.1, 0.4, -0.5, 0.85, 1.0, 0.55, 0.95]

  const snapshots: MonthlySnapshot[] = []
  const balances: AccountBalance[] = []

  const runningPounds = rawAccounts.map((a) => a.basePounds)

  for (let offset = -12; offset <= -1; offset++) {
    const idx = offset + 12
    const month = shiftMonth(currentMonth, offset)
    const wave = waveMultipliers[idx % waveMultipliers.length]

    const note =
      idx === 3
        ? 'Slight equity pullback this month'
        : idx === 5
          ? 'New UK tax year ISA top-up'
          : idx === 11
            ? 'Steady progress heading into month-end'
            : ''

    snapshots.push({
      month,
      notes: note,
      updatedAt: createdAt
    })

    rawAccounts.forEach((spec, accIdx) => {
      if (idx > 0) {
        const delta = spec.monthlyStepPounds + Math.round(spec.volatilityPounds * wave)
        runningPounds[accIdx] = Math.max(0, runningPounds[accIdx] + delta)
      }
      const pence = Math.round(runningPounds[accIdx] * 100)
      const rowNote =
        idx === 5 && spec.key === 'isa'
          ? 'Added £4,000 lump sum into S&S ISA'
          : idx === 11 && spec.key === 'mortgage'
            ? 'Fixed rate review due next summer'
            : ''

      balances.push({
        month,
        accountId: accounts[accIdx].id,
        amountPence: pence,
        note: rowNote,
        updatedAt: createdAt
      })
    })
  }

  const isaAccount = accounts[2]
  const carLoanAccount = accounts[7]

  const milestones: Milestone[] = [
    {
      id: randomUUID(),
      title: '£225,000 Household Net Worth',
      targetPence: 225000_00,
      targetType: 'net_worth',
      targetRef: '',
      color: '#10b981',
      createdAt
    },
    {
      id: randomUUID(),
      title: '£75,000 Liquid / Accessible Pot',
      targetPence: 75000_00,
      targetType: 'liquid_net_worth',
      targetRef: '',
      color: '#0ea5e9',
      createdAt
    },
    {
      id: randomUUID(),
      title: '£60,000 Vanguard S&S ISA',
      targetPence: 60000_00,
      targetType: 'account',
      targetRef: isaAccount.id,
      color: '#8b5cf6',
      createdAt
    },
    {
      id: randomUUID(),
      title: 'Clear Car Finance',
      targetPence: 0,
      targetType: 'debt_payoff',
      targetRef: carLoanAccount.id,
      color: '#f43f5e',
      createdAt
    }
  ]

  const taxYearStartYear =
    now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() >= 6)
      ? now.getFullYear()
      : now.getFullYear() - 1
  const currentTaxYear = `${taxYearStartYear}/${String((taxYearStartYear + 1) % 100).padStart(2, '0')}`

  const taxYearAllowances: TaxYearAllowance[] = [
    {
      taxYear: currentTaxYear,
      owner: 'me',
      isaUsedPence: 9500_00,
      lisaUsedPence: 3000_00,
      pensionUsedPence: 14400_00,
      pensionLimitPence: 60000_00,
      updatedAt: createdAt
    }
  ]

  const propertyAccount = accounts[4]
  const mortgageAccount = accounts[5]
  const dealStartDate = shiftMonth(currentMonth, -56)
  const dealEndDate = computeDealEndDate(dealStartDate, 60)

  const properties: Property[] = [
    {
      id: randomUUID(),
      name: 'Primary Residence',
      address: '24 Oakwood Avenue, Bristol',
      valuationSource: 'Zoopla Estimate',
      color: CATEGORY_COLORS.Property,
      owner: 'joint',
      ownershipShare: 50,
      assetAccountId: propertyAccount.id,
      mortgageAccountId: mortgageAccount.id,
      hasMortgage: true,
      mortgageLender: 'Nationwide',
      mortgageDealType: 'fixed',
      interestRatePercent: 4.29,
      dealLengthMonths: 60,
      dealStartDate,
      dealEndDate,
      monthlyPaymentPence: 1185_00,
      remainingTermMonths: 288,
      displayOrder: 0,
      isArchived: false,
      createdAt,
      updatedAt: createdAt
    }
  ]

  return {
    accounts,
    properties,
    snapshots,
    balances,
    milestones,
    taxYearAllowances,
    settings: {
      monthlyEssentialExpensesPence: 2800_00
    }
  }
}
