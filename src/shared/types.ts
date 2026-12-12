export type AccountType = 'asset' | 'liability'

export type AccountOwner = 'me' | 'partner' | 'joint'

export type OwnerFilter = 'household' | 'me' | 'partner'

export type WealthLens = 'total' | 'liquid' | 'ex_property'

export type BiometricProvider = 'windows-hello' | 'touch-id' | null

export const ASSET_CATEGORIES = [
  'Current Account',
  'Savings',
  'Cash ISA',
  'Stocks & Shares ISA',
  'Lifetime ISA',
  'General Investment (GIA)',
  'Workplace Pension',
  'SIPP / Personal Pension',
  'Property',
  'Premium Bonds',
  'Crypto & Alternatives',
  'Other Asset'
] as const

export const LIABILITY_CATEGORIES = [
  'Mortgage',
  'Credit Card',
  'Personal Loan',
  'Car Finance',
  'Student Loan',
  'Overdraft',
  'Other Liability'
] as const

export const CATEGORY_COLORS: Record<string, string> = {
  'Current Account': '#38bdf8',
  Savings: '#0ea5e9',
  'Cash ISA': '#2dd4bf',
  'Stocks & Shares ISA': '#10b981',
  'Lifetime ISA': '#34d399',
  'General Investment (GIA)': '#84cc16',
  'Workplace Pension': '#8b5cf6',
  'SIPP / Personal Pension': '#a855f7',
  Property: '#f59e0b',
  'Premium Bonds': '#eab308',
  'Crypto & Alternatives': '#f97316',
  'Other Asset': '#64748b',
  Mortgage: '#ef4444',
  'Credit Card': '#f43f5e',
  'Personal Loan': '#fb7185',
  'Car Finance': '#e11d48',
  'Student Loan': '#ec4899',
  Overdraft: '#dc2626',
  'Other Liability': '#94a3b8'
}

export interface Account {
  id: string
  name: string
  type: AccountType
  category: string
  institution: string
  color: string
  owner: AccountOwner
  ownershipShare: number // 1..100 (% belonging to 'me' when owner === 'joint', default 50; 100 otherwise)
  interestRatePercent: number | null // Optional interest rate % (APR) for liabilities (e.g. 6.9)
  excludeFromDashboard: boolean // When true, tracked in Accounts MoM only; excluded from Dashboard & app-wide calculations
  displayOrder: number
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAccountInput {
  name: string
  type: AccountType
  category: string
  institution?: string
  color?: string
  owner?: AccountOwner
  ownershipShare?: number
  interestRatePercent?: number | null
  excludeFromDashboard?: boolean
}

export interface UpdateAccountInput {
  id: string
  name?: string
  type?: AccountType
  category?: string
  institution?: string
  color?: string
  owner?: AccountOwner
  ownershipShare?: number
  interestRatePercent?: number | null
  excludeFromDashboard?: boolean
  displayOrder?: number
  isArchived?: boolean
}

export interface MonthlySnapshot {
  month: string // Normalized 'YYYY-MM-01'
  notes: string
  updatedAt: string
}

export interface AccountBalance {
  month: string // Normalized 'YYYY-MM-01'
  accountId: string
  amountPence: number // Stored in integer pence (£1.00 = 100)
  note: string
  updatedAt: string
}

export interface SaveMonthlySnapshotInput {
  month: string
  notes?: string
  entries: Array<{
    accountId: string
    amountPence: number
    note?: string
  }>
  clearedAccountIds?: string[]
}

export interface UpsertSingleBalanceInput {
  month: string
  accountId: string
  amountPence: number | null // null removes that cell's entry
  note?: string
}

export type MilestoneTargetType = 'net_worth' | 'liquid_net_worth' | 'account' | 'debt_payoff'

export interface Milestone {
  id: string
  title: string
  targetPence: number
  targetType: MilestoneTargetType
  targetRef: string // accountId when targetType is 'account' or 'debt_payoff'
  color: string
  createdAt: string
}

export interface CreateMilestoneInput {
  title: string
  targetPence: number
  targetType: MilestoneTargetType
  targetRef?: string
  color?: string
}

export interface UpdateMilestoneInput {
  id: string
  title?: string
  targetPence?: number
  targetType?: MilestoneTargetType
  targetRef?: string
  color?: string
}

export interface TaxYearAllowance {
  taxYear: string // e.g. '2026/27' (6 Apr 2026 – 5 Apr 2027)
  owner: 'me' | 'partner'
  isaUsedPence: number // Non-LISA ISA contributions (Cash ISA + S&S ISA)
  lisaUsedPence: number // Lifetime ISA contributions (counts toward £4k LISA & £20k ISA limits)
  pensionUsedPence: number // Annual pension contributions
  pensionLimitPence: number // Default £60,000 (6_000_000 pence), customizable for carry-forward/taper
  updatedAt: string
}

export interface UpsertTaxYearAllowanceInput {
  taxYear: string
  owner?: 'me' | 'partner'
  isaUsedPence: number
  lisaUsedPence: number
  pensionUsedPence: number
  pensionLimitPence?: number
}

export interface AppSettings {
  theme: 'dark' | 'light'
  showPence: boolean
  privacyMode: boolean
  monthlyEssentialExpensesPence: number // Used for Emergency Fund Runway (0 = not set)
  autoBackupEnabled: boolean
  autoBackupDir: string
  autoBackupKeepCount: number
  lastAutoBackupAt: string
  hasPinLock: boolean
  windowsHelloEnabled: boolean
  autoLockMinutes: number
}

export type MortgageDealType = 'fixed' | 'tracker' | 'variable' | 'discount' | 'offset' | ''

export const MORTGAGE_DEAL_TYPES: Array<{ value: MortgageDealType; label: string }> = [
  { value: 'fixed', label: 'Fixed Rate' },
  { value: 'tracker', label: 'Tracker' },
  { value: 'variable', label: 'Variable / SVR' },
  { value: 'discount', label: 'Discount Variable' },
  { value: 'offset', label: 'Offset' }
]

export interface Property {
  id: string
  name: string
  address: string
  valuationSource: string
  color: string
  owner: AccountOwner
  ownershipShare: number // 1..100 (% belonging to 'me' when owner === 'joint', default 50; 100 otherwise)
  assetAccountId: string
  mortgageAccountId: string | null
  hasMortgage: boolean
  mortgageLender: string
  mortgageDealType: MortgageDealType
  interestRatePercent: number | null // e.g. 4.39
  dealLengthMonths: number | null // e.g. 24 (2yr), 36 (3yr), 60 (5yr), 120 (10yr)
  dealStartDate: string // 'YYYY-MM-DD' or ''
  dealEndDate: string // 'YYYY-MM-DD' or ''
  monthlyPaymentPence: number | null
  remainingTermMonths: number | null // Full remaining mortgage term in months (e.g. 300 = 25 yrs)
  displayOrder: number
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

export interface CreatePropertyInput {
  name: string
  address?: string
  valuationSource?: string
  color?: string
  owner?: AccountOwner
  ownershipShare?: number
  hasMortgage?: boolean
  mortgageLender?: string
  mortgageDealType?: MortgageDealType
  interestRatePercent?: number | null
  dealLengthMonths?: number | null
  dealStartDate?: string
  dealEndDate?: string
  monthlyPaymentPence?: number | null
  remainingTermMonths?: number | null
}

export interface UpdatePropertyInput {
  id: string
  name?: string
  address?: string
  valuationSource?: string
  color?: string
  owner?: AccountOwner
  ownershipShare?: number
  hasMortgage?: boolean
  mortgageLender?: string
  mortgageDealType?: MortgageDealType
  interestRatePercent?: number | null
  dealLengthMonths?: number | null
  dealStartDate?: string
  dealEndDate?: string
  monthlyPaymentPence?: number | null
  remainingTermMonths?: number | null
  displayOrder?: number
  isArchived?: boolean
}

export interface AppStatePayload {
  accounts: Account[]
  properties: Property[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  milestones: Milestone[]
  taxYearAllowances: TaxYearAllowance[]
  settings: AppSettings
  dbPath: string
  defaultBackupDir: string
  windowsHelloAvailable: boolean
  biometricProvider: BiometricProvider
}

export interface AccountMoMRow {
  account: Account
  currentPence: number | null
  effectiveCurrentPence: number
  previousPence: number | null
  balanceDeltaPence: number | null
  netWorthImpactPence: number | null
  percentChange: number | null
  shareOfTypePercent: number
  note: string
}

export interface MonthlySummary {
  month: string
  previousMonth: string | null
  notes: string
  totalAssetsPence: number
  totalLiabilitiesPence: number
  netWorthPence: number
  prevTotalAssetsPence: number | null
  prevTotalLiabilitiesPence: number | null
  prevNetWorthPence: number | null
  netWorthDeltaPence: number | null
  netWorthDeltaPercent: number | null
  assetsDeltaPence: number | null
  assetsDeltaPercent: number | null
  liabilitiesDeltaPence: number | null
  liabilitiesDeltaPercent: number | null
  recordedAccountCount: number
  accountRows: AccountMoMRow[]
}

export interface AccountHistoryPoint {
  month: string
  amountPence: number
  previousPence: number | null
  balanceDeltaPence: number | null
  netWorthImpactPence: number | null
  percentChange: number | null
  note: string
}

export interface PeriodComparison {
  label: string
  startMonth: string | null
  endMonth: string | null
  deltaPence: number | null
  deltaPercent: number | null
}

export interface ExportResult {
  success: boolean
  canceled?: boolean
  filePath?: string
  error?: string
}

export interface ImportResult {
  success: boolean
  canceled?: boolean
  importedAccounts?: number
  importedMonths?: number
  importedBalances?: number
  error?: string
  state?: AppStatePayload
}

export interface LockStatusPayload {
  isLocked: boolean
  hasPinLock: boolean
  windowsHelloAvailable: boolean
  windowsHelloEnabled: boolean
  biometricProvider: BiometricProvider
  theme: 'dark' | 'light'
}

export interface PinResult {
  success: boolean
  error?: string
  state?: AppStatePayload
}

export interface NetTrackApi {
  platform: string
  getAppVersion: () => Promise<string>
  getLockStatus: () => Promise<LockStatusPayload>
  lockApp: () => Promise<void>
  getState: () => Promise<AppStatePayload>
  createAccount: (input: CreateAccountInput) => Promise<AppStatePayload>
  updateAccount: (input: UpdateAccountInput) => Promise<AppStatePayload>
  deleteAccount: (id: string) => Promise<AppStatePayload>
  reorderAccounts: (orderedIds: string[]) => Promise<AppStatePayload>
  createProperty: (input: CreatePropertyInput) => Promise<AppStatePayload>
  updateProperty: (input: UpdatePropertyInput) => Promise<AppStatePayload>
  deleteProperty: (id: string) => Promise<AppStatePayload>
  reorderProperties: (orderedIds: string[]) => Promise<AppStatePayload>
  saveMonthlySnapshot: (input: SaveMonthlySnapshotInput) => Promise<AppStatePayload>
  upsertSingleBalance: (input: UpsertSingleBalanceInput) => Promise<AppStatePayload>
  deleteMonthlySnapshot: (month: string) => Promise<AppStatePayload>
  createMilestone: (input: CreateMilestoneInput) => Promise<AppStatePayload>
  updateMilestone: (input: UpdateMilestoneInput) => Promise<AppStatePayload>
  deleteMilestone: (id: string) => Promise<AppStatePayload>
  upsertTaxYearAllowance: (input: UpsertTaxYearAllowanceInput) => Promise<AppStatePayload>
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppStatePayload>
  chooseBackupFolder: () => Promise<{
    canceled: boolean
    folderPath?: string
    state?: AppStatePayload
  }>
  openBackupFolder: () => Promise<void>
  runAutoBackupNow: () => Promise<ExportResult & { state?: AppStatePayload }>
  setPinLock: (pin: string, currentPin?: string) => Promise<PinResult>
  clearPinLock: (currentPin: string) => Promise<PinResult>
  verifyPinLock: (pin: string) => Promise<{ valid: boolean; error?: string }>
  verifyWindowsHello: () => Promise<{ verified: boolean; error?: string }>
  exportJsonBackup: () => Promise<ExportResult>
  importJsonBackup: () => Promise<ImportResult>
  exportCsv: (mode: 'wide' | 'long') => Promise<ExportResult>
  importCsv: () => Promise<ImportResult>
  exportCsvTemplate: () => Promise<ExportResult>
  loadDemoData: () => Promise<AppStatePayload>
  clearAllData: () => Promise<AppStatePayload>
  openDataFolder: () => Promise<void>
}
