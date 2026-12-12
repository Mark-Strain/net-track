import { randomUUID } from 'crypto'
import { dirname, join } from 'path'
import { DatabaseSync } from 'node:sqlite'
import {
  Account,
  AccountBalance,
  AccountOwner,
  AppSettings,
  AppStatePayload,
  CATEGORY_COLORS,
  CreateAccountInput,
  CreateMilestoneInput,
  CreatePropertyInput,
  ExportResult,
  Milestone,
  MilestoneTargetType,
  MonthlySnapshot,
  MortgageDealType,
  PinResult,
  Property,
  SaveMonthlySnapshotInput,
  TaxYearAllowance,
  UpdateAccountInput,
  UpdateMilestoneInput,
  UpdatePropertyInput,
  UpsertSingleBalanceInput,
  UpsertTaxYearAllowanceInput
} from '../../shared/types'
import { normalizeMonthKey } from '../../shared/currency'
import { computeDealEndDate, computeDealLengthMonths } from '../../shared/calculations'
import { migrateLegacyPropertyAccounts, withTransaction } from './connection'
import {
  getBiometricProvider,
  hashPinCodeAsync,
  verifyPinCodeAsync
} from '../services/security'
import {
  performRollingAutoBackup,
  performRollingAutoBackupAsync
} from '../services/autoBackup'

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  showPence: true,
  privacyMode: false,
  monthlyEssentialExpensesPence: 0,
  autoBackupEnabled: true,
  autoBackupDir: '',
  autoBackupKeepCount: 12,
  lastAutoBackupAt: '',
  hasPinLock: false,
  windowsHelloEnabled: false,
  autoLockMinutes: 0
}

function normalizeOwner(raw: unknown): AccountOwner {
  if (raw === 'partner' || raw === 'joint') return raw
  return 'me'
}

function normalizeOwnershipShare(owner: AccountOwner, rawShare: unknown): number {
  if (owner !== 'joint') return 100
  const n = Number(rawShare)
  if (!Number.isFinite(n)) return 50
  return Math.min(99, Math.max(1, Math.round(n)))
}

function normalizeMilestoneTargetType(raw: unknown): MilestoneTargetType {
  if (raw === 'liquid_net_worth' || raw === 'account' || raw === 'debt_payoff') return raw
  return 'net_worth'
}

function normalizeMortgageDealType(raw: unknown): MortgageDealType {
  if (
    raw === 'fixed' ||
    raw === 'tracker' ||
    raw === 'variable' ||
    raw === 'discount' ||
    raw === 'offset'
  ) {
    return raw
  }
  return ''
}

function normalizeIsoDate(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return ''
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (m < 1 || m > 12 || d < 1 || d > 31) return ''
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return ''
  }
  return trimmed
}

function normalizeNullablePositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n)
}

function normalizeNullableRate(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 100) return null
  return Math.round(n * 1000) / 1000
}

export class NetTrackRepository {
  private readonly defaultBackupDir: string
  private backupTimer: ReturnType<typeof setTimeout> | null = null
  private pendingBackupState: AppStatePayload | null = null
  private inFlightBackupPromise: Promise<void> | null = null

  constructor(
    private readonly db: DatabaseSync,
    private readonly dbPath: string
  ) {
    this.defaultBackupDir =
      dbPath === ':memory:' ? '' : join(dirname(dbPath), 'backups')
  }

  getDatabasePath(): string {
    return this.dbPath
  }

  getEffectiveBackupDir(): string {
    const settings = this.getSettings()
    return settings.autoBackupDir.trim() || this.defaultBackupDir
  }

  getState(): AppStatePayload {
    const biometricProvider = getBiometricProvider()
    return {
      accounts: this.listAccounts(),
      properties: this.listProperties(),
      snapshots: this.listSnapshots(),
      balances: this.listBalances(),
      milestones: this.listMilestones(),
      taxYearAllowances: this.listTaxYearAllowances(),
      settings: this.getSettings(),
      dbPath: this.dbPath,
      defaultBackupDir: this.defaultBackupDir,
      windowsHelloAvailable: biometricProvider !== null,
      biometricProvider
    }
  }

  private mapPropertyRow(r: Record<string, unknown>): Property {
    const owner = normalizeOwner(r.owner)
    return {
      id: String(r.id),
      name: String(r.name),
      address: String(r.address ?? ''),
      valuationSource: String(r.valuation_source ?? ''),
      color: String(r.color ?? '#f59e0b'),
      owner,
      ownershipShare: normalizeOwnershipShare(owner, r.ownership_share),
      assetAccountId: String(r.asset_account_id),
      mortgageAccountId: r.mortgage_account_id ? String(r.mortgage_account_id) : null,
      hasMortgage: Number(r.has_mortgage ?? 0) === 1,
      mortgageLender: String(r.mortgage_lender ?? ''),
      mortgageDealType: normalizeMortgageDealType(r.mortgage_deal_type),
      interestRatePercent: normalizeNullableRate(r.interest_rate_percent),
      dealLengthMonths: normalizeNullablePositiveInt(r.deal_length_months),
      dealStartDate: normalizeIsoDate(r.deal_start_date),
      dealEndDate: normalizeIsoDate(r.deal_end_date),
      monthlyPaymentPence: normalizeNullablePositiveInt(r.monthly_payment_pence),
      remainingTermMonths: normalizeNullablePositiveInt(r.remaining_term_months),
      displayOrder: Number(r.display_order ?? 0),
      isArchived: Number(r.is_archived ?? 0) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at)
    }
  }

  getPropertyById(id: string): Property | null {
    const row = this.db
      .prepare(
        `SELECT id, name, address, valuation_source, color, owner, ownership_share,
                asset_account_id, mortgage_account_id, has_mortgage,
                mortgage_lender, mortgage_deal_type, interest_rate_percent,
                deal_length_months, deal_start_date, deal_end_date,
                monthly_payment_pence, remaining_term_months,
                display_order, is_archived, created_at, updated_at
         FROM properties
         WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined
    return row ? this.mapPropertyRow(row) : null
  }

  listProperties(): Property[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, address, valuation_source, color, owner, ownership_share,
                asset_account_id, mortgage_account_id, has_mortgage,
                mortgage_lender, mortgage_deal_type, interest_rate_percent,
                deal_length_months, deal_start_date, deal_end_date,
                monthly_payment_pence, remaining_term_months,
                display_order, is_archived, created_at, updated_at
         FROM properties
         ORDER BY display_order ASC, name ASC`
      )
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => this.mapPropertyRow(r))
  }

  private mapAccountRow(r: Record<string, unknown>): Account {
    const owner = normalizeOwner(r.owner)
    const type = r.type === 'liability' ? 'liability' : 'asset'
    return {
      id: String(r.id),
      name: String(r.name),
      type,
      category: String(r.category),
      institution: String(r.institution ?? ''),
      color: String(r.color ?? '#10b981'),
      owner,
      ownershipShare: normalizeOwnershipShare(owner, r.ownership_share),
      interestRatePercent: type === 'liability' ? normalizeNullableRate(r.interest_rate_percent) : null,
      excludeFromDashboard: Number(r.exclude_from_dashboard ?? 0) === 1,
      displayOrder: Number(r.display_order ?? 0),
      isArchived: Number(r.is_archived ?? 0) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at)
    }
  }

  getAccountById(id: string): Account | null {
    const row = this.db
      .prepare(
        `SELECT id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, exclude_from_dashboard, display_order, is_archived, created_at, updated_at
         FROM accounts
         WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined
    return row ? this.mapAccountRow(row) : null
  }

  listAccounts(): Account[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, exclude_from_dashboard, display_order, is_archived, created_at, updated_at
         FROM accounts
         ORDER BY CASE WHEN type = 'asset' THEN 0 ELSE 1 END, display_order ASC, name ASC`
      )
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => this.mapAccountRow(r))
  }

  listSnapshots(): MonthlySnapshot[] {
    const rows = this.db
      .prepare(`SELECT month, notes, updated_at FROM monthly_snapshots ORDER BY month ASC`)
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => ({
      month: String(r.month),
      notes: String(r.notes ?? ''),
      updatedAt: String(r.updated_at)
    }))
  }

  listBalances(): AccountBalance[] {
    const rows = this.db
      .prepare(
        `SELECT month, account_id, amount_pence, note, updated_at
         FROM account_balances
         ORDER BY month ASC`
      )
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => ({
      month: String(r.month),
      accountId: String(r.account_id),
      amountPence: Number(r.amount_pence),
      note: String(r.note ?? ''),
      updatedAt: String(r.updated_at)
    }))
  }

  private mapMilestoneRow(r: Record<string, unknown>): Milestone {
    return {
      id: String(r.id),
      title: String(r.title),
      targetPence: Number(r.target_pence),
      targetType: normalizeMilestoneTargetType(r.target_type),
      targetRef: String(r.target_ref ?? ''),
      color: String(r.color ?? '#10b981'),
      createdAt: String(r.created_at)
    }
  }

  getMilestoneById(id: string): Milestone | null {
    const row = this.db
      .prepare(
        `SELECT id, title, target_pence, target_type, target_ref, color, created_at
         FROM milestones
         WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined
    return row ? this.mapMilestoneRow(row) : null
  }

  listMilestones(): Milestone[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, target_pence, target_type, target_ref, color, created_at
         FROM milestones
         ORDER BY created_at ASC, target_pence ASC`
      )
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => this.mapMilestoneRow(r))
  }

  listTaxYearAllowances(): TaxYearAllowance[] {
    const rows = this.db
      .prepare(
        `SELECT tax_year, owner, isa_used_pence, lisa_used_pence, pension_used_pence, pension_limit_pence, updated_at
         FROM tax_year_allowances
         ORDER BY tax_year DESC, owner ASC`
      )
      .all() as Array<Record<string, unknown>>

    return rows.map((r) => ({
      taxYear: String(r.tax_year),
      owner: r.owner === 'partner' ? 'partner' : 'me',
      isaUsedPence: Math.max(0, Number(r.isa_used_pence ?? 0)),
      lisaUsedPence: Math.max(0, Number(r.lisa_used_pence ?? 0)),
      pensionUsedPence: Math.max(0, Number(r.pension_used_pence ?? 0)),
      pensionLimitPence: Math.max(0, Number(r.pension_limit_pence ?? 6_000_000)),
      updatedAt: String(r.updated_at)
    }))
  }

  upsertTaxYearAllowance(input: UpsertTaxYearAllowanceInput): AppStatePayload {
    const taxYear = input.taxYear.trim()
    if (!taxYear) {
      throw new Error('Tax year is required.')
    }
    const owner = input.owner === 'partner' ? 'partner' : 'me'
    const isaUsedPence = Math.max(0, Math.round(input.isaUsedPence || 0))
    const lisaUsedPence = Math.max(0, Math.round(input.lisaUsedPence || 0))
    const pensionUsedPence = Math.max(0, Math.round(input.pensionUsedPence || 0))
    const pensionLimitPence = Math.max(
      0,
      Math.round(input.pensionLimitPence !== undefined ? input.pensionLimitPence : 6_000_000)
    )
    const now = new Date().toISOString()

    this.db
      .prepare(
        `INSERT INTO tax_year_allowances (
           tax_year, owner, isa_used_pence, lisa_used_pence, pension_used_pence, pension_limit_pence, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tax_year, owner) DO UPDATE SET
           isa_used_pence = excluded.isa_used_pence,
           lisa_used_pence = excluded.lisa_used_pence,
           pension_used_pence = excluded.pension_used_pence,
           pension_limit_pence = excluded.pension_limit_pence,
           updated_at = excluded.updated_at`
      )
      .run(
        taxYear,
        owner,
        isaUsedPence,
        lisaUsedPence,
        pensionUsedPence,
        pensionLimitPence,
        now
      )

    return this.getState()
  }

  private getRawSettingsMap(): Map<string, string> {
    const rows = this.db
      .prepare(`SELECT key, value FROM settings`)
      .all() as Array<Record<string, unknown>>

    const map = new Map<string, string>()
    for (const r of rows) {
      map.set(String(r.key), String(r.value))
    }
    return map
  }

  getSettings(): AppSettings {
    const map = this.getRawSettingsMap()
    const hasPin = Boolean(map.get('pin_salt') && map.get('pin_hash'))

    const keepRaw = Number(map.get('autoBackupKeepCount'))
    const autoLockRaw = Number(map.get('autoLockMinutes'))
    const essentialRaw = Number(map.get('monthlyEssentialExpensesPence'))

    return {
      theme: map.get('theme') === 'light' ? 'light' : DEFAULT_SETTINGS.theme,
      showPence: map.has('showPence')
        ? map.get('showPence') === 'true'
        : DEFAULT_SETTINGS.showPence,
      privacyMode: map.has('privacyMode')
        ? map.get('privacyMode') === 'true'
        : DEFAULT_SETTINGS.privacyMode,
      monthlyEssentialExpensesPence:
        Number.isFinite(essentialRaw) && essentialRaw >= 0
          ? Math.round(essentialRaw)
          : DEFAULT_SETTINGS.monthlyEssentialExpensesPence,
      autoBackupEnabled: map.has('autoBackupEnabled')
        ? map.get('autoBackupEnabled') === 'true'
        : DEFAULT_SETTINGS.autoBackupEnabled,
      autoBackupDir: map.get('autoBackupDir') ?? DEFAULT_SETTINGS.autoBackupDir,
      autoBackupKeepCount: Number.isFinite(keepRaw) && keepRaw >= 1
        ? Math.round(keepRaw)
        : DEFAULT_SETTINGS.autoBackupKeepCount,
      lastAutoBackupAt: map.get('lastAutoBackupAt') ?? DEFAULT_SETTINGS.lastAutoBackupAt,
      hasPinLock: hasPin,
      windowsHelloEnabled: hasPin && map.get('windowsHelloEnabled') === 'true',
      autoLockMinutes:
        Number.isFinite(autoLockRaw) && autoLockRaw >= 0
          ? Math.round(autoLockRaw)
          : DEFAULT_SETTINGS.autoLockMinutes
    }
  }

  updateSettings(partial: Partial<AppSettings>): AppStatePayload {
    const current = this.getSettings()
    const merged: AppSettings = { ...current, ...partial }

    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      stmt.run('theme', merged.theme)
      stmt.run('showPence', String(merged.showPence))
      stmt.run('privacyMode', String(merged.privacyMode))
      stmt.run(
        'monthlyEssentialExpensesPence',
        String(Math.max(0, Math.round(merged.monthlyEssentialExpensesPence || 0)))
      )
      stmt.run('autoBackupEnabled', String(merged.autoBackupEnabled))
      stmt.run('autoBackupDir', merged.autoBackupDir.trim())
      stmt.run(
        'autoBackupKeepCount',
        String(Math.max(1, Math.min(200, Math.round(merged.autoBackupKeepCount || 12))))
      )
      stmt.run('windowsHelloEnabled', String(Boolean(merged.windowsHelloEnabled)))
      stmt.run('autoLockMinutes', String(Math.max(0, Math.round(merged.autoLockMinutes || 0))))
      if (partial.lastAutoBackupAt !== undefined) {
        stmt.run('lastAutoBackupAt', partial.lastAutoBackupAt)
      }
    })

    return this.getState()
  }

  async setPinLock(pin: string, currentPin?: string): Promise<PinResult> {
    const trimmed = pin.trim()
    if (trimmed.length < 4 || trimmed.length > 16) {
      return { success: false, error: 'PIN must be between 4 and 16 characters.' }
    }

    const raw = this.getRawSettingsMap()
    const existingSalt = raw.get('pin_salt') ?? ''
    const existingHash = raw.get('pin_hash') ?? ''

    if (existingSalt && existingHash) {
      if (!currentPin || !(await verifyPinCodeAsync(currentPin, existingSalt, existingHash))) {
        return { success: false, error: 'Current PIN is incorrect.' }
      }
    }

    const { saltHex, hashHex } = await hashPinCodeAsync(trimmed)
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      stmt.run('pin_salt', saltHex)
      stmt.run('pin_hash', hashHex)
    })

    return { success: true, state: this.getState() }
  }

  async verifyPinLock(pin: string): Promise<boolean> {
    const raw = this.getRawSettingsMap()
    const salt = raw.get('pin_salt') ?? ''
    const hash = raw.get('pin_hash') ?? ''
    if (!salt || !hash) return true
    return verifyPinCodeAsync(pin, salt, hash)
  }

  async clearPinLock(currentPin: string): Promise<PinResult> {
    const raw = this.getRawSettingsMap()
    const salt = raw.get('pin_salt') ?? ''
    const hash = raw.get('pin_hash') ?? ''
    if (salt && hash) {
      if (!(await verifyPinCodeAsync(currentPin, salt, hash))) {
        return { success: false, error: 'Incorrect PIN.' }
      }
    }

    withTransaction(this.db, () => {
      this.db.prepare(`DELETE FROM settings WHERE key IN ('pin_salt', 'pin_hash')`).run()
      this.db
        .prepare(
          `INSERT INTO settings (key, value) VALUES ('windowsHelloEnabled', 'false')
           ON CONFLICT(key) DO UPDATE SET value = 'false'`
        )
        .run()
    })

    return { success: true, state: this.getState() }
  }

  private recordAutoBackupTimestamp(timestamp: string): void {
    try {
      this.db
        .prepare(
          `INSERT INTO settings (key, value) VALUES ('lastAutoBackupAt', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`
        )
        .run(timestamp)
    } catch {
      // Ignore if db already closed during shutdown
    }
  }

  cancelPendingAutoBackup(): void {
    if (this.backupTimer) {
      clearTimeout(this.backupTimer)
      this.backupTimer = null
    }
    this.pendingBackupState = null
  }

  createPreRestoreSafetyBackup(): ExportResult & { timestamp?: string } {
    const targetDir = this.getEffectiveBackupDir()
    if (!targetDir) {
      return { success: false, error: 'No backup directory configured.' }
    }
    const currentState = this.getState()
    if (currentState.accounts.length === 0 && currentState.balances.length === 0) {
      return { success: false, error: 'No existing data to back up.' }
    }
    const res = performRollingAutoBackup(
      currentState,
      targetDir,
      currentState.settings.autoBackupKeepCount
    )
    if (res.success && res.timestamp) {
      this.recordAutoBackupTimestamp(res.timestamp)
    }
    return res
  }

  scheduleAutoBackup(state: AppStatePayload): void {
    if (this.dbPath === ':memory:') return
    if (!state.settings.autoBackupEnabled) return
    const targetDir = state.settings.autoBackupDir.trim() || this.defaultBackupDir
    if (!targetDir) return

    this.pendingBackupState = state
    if (this.backupTimer) {
      clearTimeout(this.backupTimer)
    }
    this.backupTimer = setTimeout(() => {
      this.backupTimer = null
      void this.flushPendingAutoBackup()
    }, 3000)
  }

  async flushPendingAutoBackup(): Promise<void> {
    if (this.backupTimer) {
      clearTimeout(this.backupTimer)
      this.backupTimer = null
    }
    const state = this.pendingBackupState
    if (!state) {
      if (this.inFlightBackupPromise) {
        await this.inFlightBackupPromise
      }
      return
    }
    this.pendingBackupState = null

    if (this.inFlightBackupPromise) {
      await this.inFlightBackupPromise
    }

    const targetDir = state.settings.autoBackupDir.trim() || this.defaultBackupDir
    if (!targetDir) return

    const run = (async () => {
      const res = await performRollingAutoBackupAsync(
        state,
        targetDir,
        state.settings.autoBackupKeepCount
      )
      if (res.success && res.timestamp) {
        this.recordAutoBackupTimestamp(res.timestamp)
      }
    })()
    this.inFlightBackupPromise = run
    try {
      await run
    } finally {
      if (this.inFlightBackupPromise === run) {
        this.inFlightBackupPromise = null
      }
    }
  }

  flushPendingAutoBackupSync(): void {
    if (this.backupTimer) {
      clearTimeout(this.backupTimer)
      this.backupTimer = null
    }
    const state = this.pendingBackupState
    if (!state) return
    this.pendingBackupState = null
    const targetDir = state.settings.autoBackupDir.trim() || this.defaultBackupDir
    if (!targetDir) return
    const res = performRollingAutoBackup(
      state,
      targetDir,
      state.settings.autoBackupKeepCount
    )
    if (res.success && res.timestamp) {
      this.recordAutoBackupTimestamp(res.timestamp)
    }
  }

  async runAutoBackupIfEnabled(force = false): Promise<ExportResult & { state?: AppStatePayload }> {
    const state = this.getState()
    if (!force && !state.settings.autoBackupEnabled) {
      return { success: false, error: 'Automatic backup is disabled.' }
    }
    const targetDir = state.settings.autoBackupDir.trim() || this.defaultBackupDir
    if (!targetDir) {
      return { success: false, error: 'No backup directory configured.' }
    }

    this.cancelPendingAutoBackup()

    const res = await performRollingAutoBackupAsync(
      state,
      targetDir,
      state.settings.autoBackupKeepCount
    )
    if (res.success && res.timestamp) {
      this.recordAutoBackupTimestamp(res.timestamp)
      state.settings = { ...state.settings, lastAutoBackupAt: res.timestamp }
    }
    return {
      ...res,
      state
    }
  }

  createAccount(input: CreateAccountInput): AppStatePayload {
    const now = new Date().toISOString()
    const id = randomUUID()
    const name = input.name.trim()
    if (!name) {
      throw new Error('Account name is required.')
    }

    const maxOrderRow = this.db
      .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM accounts WHERE type = ?`)
      .get(input.type) as Record<string, unknown> | undefined
    const nextOrder = Number(maxOrderRow?.max_order ?? -1) + 1

    const defaultColor =
      input.color ||
      CATEGORY_COLORS[input.category] ||
      (input.type === 'asset' ? '#10b981' : '#ef4444')

    const owner = normalizeOwner(input.owner)
    const ownershipShare = normalizeOwnershipShare(owner, input.ownershipShare)
    const interestRatePercent =
      input.type === 'liability' ? normalizeNullableRate(input.interestRatePercent) : null
    const excludeFromDashboard = input.excludeFromDashboard ? 1 : 0

    this.db
      .prepare(
        `INSERT INTO accounts (id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, exclude_from_dashboard, display_order, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        id,
        name,
        input.type,
        input.category.trim() || (input.type === 'asset' ? 'Other Asset' : 'Other Liability'),
        (input.institution ?? '').trim(),
        defaultColor,
        owner,
        ownershipShare,
        interestRatePercent,
        excludeFromDashboard,
        nextOrder,
        now,
        now
      )

    return this.getState()
  }

  updateAccount(input: UpdateAccountInput): AppStatePayload {
    const existing = this.getAccountById(input.id)
    if (!existing) {
      throw new Error(`Account not found: ${input.id}`)
    }

    const now = new Date().toISOString()
    const updatedName = input.name !== undefined ? input.name.trim() : existing.name
    if (!updatedName) {
      throw new Error('Account name cannot be empty.')
    }

    const nextType = input.type ?? existing.type
    const nextOwner = input.owner !== undefined ? normalizeOwner(input.owner) : existing.owner
    const nextShare = normalizeOwnershipShare(
      nextOwner,
      input.ownershipShare !== undefined ? input.ownershipShare : existing.ownershipShare
    )
    const nextInterestRate =
      nextType === 'liability'
        ? input.interestRatePercent !== undefined
          ? normalizeNullableRate(input.interestRatePercent)
          : existing.interestRatePercent
        : null
    const nextExcludeFromDashboard =
      input.excludeFromDashboard !== undefined
        ? Boolean(input.excludeFromDashboard)
        : existing.excludeFromDashboard

    this.db
      .prepare(
        `UPDATE accounts
         SET name = ?,
             type = ?,
             category = ?,
             institution = ?,
             color = ?,
             owner = ?,
             ownership_share = ?,
             interest_rate_percent = ?,
             exclude_from_dashboard = ?,
             display_order = ?,
             is_archived = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        updatedName,
        nextType,
        input.category !== undefined ? input.category.trim() : existing.category,
        input.institution !== undefined ? input.institution.trim() : existing.institution,
        input.color ?? existing.color,
        nextOwner,
        nextShare,
        nextInterestRate,
        nextExcludeFromDashboard ? 1 : 0,
        input.displayOrder ?? existing.displayOrder,
        (input.isArchived ?? existing.isArchived) ? 1 : 0,
        now,
        existing.id
      )

    return this.getState()
  }

  deleteAccount(id: string): AppStatePayload {
    withTransaction(this.db, () => {
      this.db.prepare(`DELETE FROM accounts WHERE id = ?`).run(id)
      this.db.prepare(`DELETE FROM milestones WHERE target_ref = ?`).run(id)
      // Remove any monthly_snapshots that no longer have balances and no notes
      this.db
        .prepare(
          `DELETE FROM monthly_snapshots
           WHERE notes = ''
             AND month NOT IN (SELECT DISTINCT month FROM account_balances)`
        )
        .run()
    })
    return this.getState()
  }

  reorderAccounts(orderedIds: string[]): AppStatePayload {
    const now = new Date().toISOString()
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        `UPDATE accounts SET display_order = ?, updated_at = ? WHERE id = ?`
      )
      orderedIds.forEach((id, idx) => {
        stmt.run(idx, now, id)
      })
    })
    return this.getState()
  }

  createProperty(input: CreatePropertyInput): AppStatePayload {
    const now = new Date().toISOString()
    const name = input.name.trim()
    if (!name) {
      throw new Error('Property name is required.')
    }

    const owner = normalizeOwner(input.owner)
    const ownershipShare = normalizeOwnershipShare(owner, input.ownershipShare)
    const color = input.color || CATEGORY_COLORS.Property || '#f59e0b'
    const valuationSource = (input.valuationSource ?? '').trim()
    const address = (input.address ?? '').trim()
    const hasMortgage = input.hasMortgage !== false
    const mortgageLender = hasMortgage ? (input.mortgageLender ?? '').trim() : ''
    const mortgageDealType = hasMortgage ? normalizeMortgageDealType(input.mortgageDealType) : ''
    const interestRatePercent = hasMortgage ? normalizeNullableRate(input.interestRatePercent) : null
    let dealLengthMonths = hasMortgage ? normalizeNullablePositiveInt(input.dealLengthMonths) : null
    const dealStartDate = hasMortgage ? normalizeIsoDate(input.dealStartDate) : ''
    let dealEndDate = hasMortgage ? normalizeIsoDate(input.dealEndDate) : ''
    if (hasMortgage) {
      if (dealStartDate && dealLengthMonths && !dealEndDate) {
        dealEndDate = computeDealEndDate(dealStartDate, dealLengthMonths)
      } else if (dealStartDate && dealEndDate && !dealLengthMonths) {
        dealLengthMonths = computeDealLengthMonths(dealStartDate, dealEndDate)
      }
    }
    const monthlyPaymentPence = hasMortgage
      ? normalizeNullablePositiveInt(input.monthlyPaymentPence)
      : null
    const remainingTermMonths = hasMortgage
      ? normalizeNullablePositiveInt(input.remainingTermMonths)
      : null

    withTransaction(this.db, () => {
      const maxAssetRow = this.db
        .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM accounts WHERE type = 'asset'`)
        .get() as Record<string, unknown> | undefined
      const assetOrder = Number(maxAssetRow?.max_order ?? -1) + 1

      const assetAccountId = randomUUID()
      this.db
        .prepare(
          `INSERT INTO accounts (id, name, type, category, institution, color, owner, ownership_share, display_order, is_archived, created_at, updated_at)
           VALUES (?, ?, 'asset', 'Property', ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          assetAccountId,
          name,
          valuationSource,
          color,
          owner,
          ownershipShare,
          assetOrder,
          now,
          now
        )

      let mortgageAccountId: string | null = null
      if (hasMortgage) {
        const maxLiabRow = this.db
          .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM accounts WHERE type = 'liability'`)
          .get() as Record<string, unknown> | undefined
        const liabOrder = Number(maxLiabRow?.max_order ?? -1) + 1
        mortgageAccountId = randomUUID()
        this.db
          .prepare(
            `INSERT INTO accounts (id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, display_order, is_archived, created_at, updated_at)
             VALUES (?, ?, 'liability', 'Mortgage', ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          )
          .run(
            mortgageAccountId,
            `${name} Mortgage`,
            mortgageLender,
            CATEGORY_COLORS.Mortgage || '#ef4444',
            owner,
            ownershipShare,
            interestRatePercent,
            liabOrder,
            now,
            now
          )
      }

      const maxPropRow = this.db
        .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM properties`)
        .get() as Record<string, unknown> | undefined
      const propOrder = Number(maxPropRow?.max_order ?? -1) + 1

      this.db
        .prepare(
          `INSERT INTO properties (
             id, name, address, valuation_source, color, owner, ownership_share,
             asset_account_id, mortgage_account_id, has_mortgage,
             mortgage_lender, mortgage_deal_type, interest_rate_percent,
             deal_length_months, deal_start_date, deal_end_date,
             monthly_payment_pence, remaining_term_months,
             display_order, is_archived, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          randomUUID(),
          name,
          address,
          valuationSource,
          color,
          owner,
          ownershipShare,
          assetAccountId,
          mortgageAccountId,
          hasMortgage ? 1 : 0,
          mortgageLender,
          mortgageDealType,
          interestRatePercent,
          dealLengthMonths,
          dealStartDate,
          dealEndDate,
          monthlyPaymentPence,
          remainingTermMonths,
          propOrder,
          now,
          now
        )
    })

    return this.getState()
  }

  updateProperty(input: UpdatePropertyInput): AppStatePayload {
    const existing = this.getPropertyById(input.id)
    if (!existing) {
      throw new Error(`Property not found: ${input.id}`)
    }

    const now = new Date().toISOString()
    const nextName = input.name !== undefined ? input.name.trim() : existing.name
    if (!nextName) {
      throw new Error('Property name cannot be empty.')
    }

    const nextAddress = input.address !== undefined ? input.address.trim() : existing.address
    const nextValuationSource =
      input.valuationSource !== undefined ? input.valuationSource.trim() : existing.valuationSource
    const nextColor = input.color ?? existing.color
    const nextOwner = input.owner !== undefined ? normalizeOwner(input.owner) : existing.owner
    const nextShare = normalizeOwnershipShare(
      nextOwner,
      input.ownershipShare !== undefined ? input.ownershipShare : existing.ownershipShare
    )
    const nextIsArchived = input.isArchived ?? existing.isArchived
    const nextDisplayOrder = input.displayOrder ?? existing.displayOrder
    const nextHasMortgage =
      input.hasMortgage !== undefined ? Boolean(input.hasMortgage) : existing.hasMortgage

    const nextMortgageLender = nextHasMortgage
      ? input.mortgageLender !== undefined
        ? input.mortgageLender.trim()
        : existing.mortgageLender
      : ''
    const nextDealType = nextHasMortgage
      ? input.mortgageDealType !== undefined
        ? normalizeMortgageDealType(input.mortgageDealType)
        : existing.mortgageDealType
      : ''
    const nextRate = nextHasMortgage
      ? input.interestRatePercent !== undefined
        ? normalizeNullableRate(input.interestRatePercent)
        : existing.interestRatePercent
      : null
    let nextDealLength = nextHasMortgage
      ? input.dealLengthMonths !== undefined
        ? normalizeNullablePositiveInt(input.dealLengthMonths)
        : existing.dealLengthMonths
      : null
    const nextDealStart = nextHasMortgage
      ? input.dealStartDate !== undefined
        ? normalizeIsoDate(input.dealStartDate)
        : existing.dealStartDate
      : ''
    let nextDealEnd = nextHasMortgage
      ? input.dealEndDate !== undefined
        ? normalizeIsoDate(input.dealEndDate)
        : existing.dealEndDate
      : ''

    if (nextHasMortgage) {
      if (nextDealStart && nextDealLength && !nextDealEnd) {
        nextDealEnd = computeDealEndDate(nextDealStart, nextDealLength)
      } else if (nextDealStart && nextDealEnd && !nextDealLength) {
        nextDealLength = computeDealLengthMonths(nextDealStart, nextDealEnd)
      }
    }

    const nextMonthlyPayment = nextHasMortgage
      ? input.monthlyPaymentPence !== undefined
        ? normalizeNullablePositiveInt(input.monthlyPaymentPence)
        : existing.monthlyPaymentPence
      : null
    const nextRemainingTerm = nextHasMortgage
      ? input.remainingTermMonths !== undefined
        ? normalizeNullablePositiveInt(input.remainingTermMonths)
        : existing.remainingTermMonths
      : null

    withTransaction(this.db, () => {
      // Keep linked Property asset account synchronized
      this.db
        .prepare(
          `UPDATE accounts
           SET name = ?, institution = ?, color = ?, owner = ?, ownership_share = ?, is_archived = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextName,
          nextValuationSource,
          nextColor,
          nextOwner,
          nextShare,
          nextIsArchived ? 1 : 0,
          now,
          existing.assetAccountId
        )

      let nextMortgageAccountId = existing.mortgageAccountId

      if (nextHasMortgage) {
        if (!nextMortgageAccountId) {
          const maxLiabRow = this.db
            .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM accounts WHERE type = 'liability'`)
            .get() as Record<string, unknown> | undefined
          const liabOrder = Number(maxLiabRow?.max_order ?? -1) + 1
          nextMortgageAccountId = randomUUID()
          this.db
            .prepare(
              `INSERT INTO accounts (id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, display_order, is_archived, created_at, updated_at)
               VALUES (?, ?, 'liability', 'Mortgage', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              nextMortgageAccountId,
              `${nextName} Mortgage`,
              nextMortgageLender,
              CATEGORY_COLORS.Mortgage || '#ef4444',
              nextOwner,
              nextShare,
              nextRate,
              liabOrder,
              nextIsArchived ? 1 : 0,
              now,
              now
            )
        } else {
          this.db
            .prepare(
              `UPDATE accounts
               SET name = ?, institution = ?, owner = ?, ownership_share = ?, interest_rate_percent = ?, is_archived = ?, updated_at = ?
               WHERE id = ?`
            )
            .run(
              `${nextName} Mortgage`,
              nextMortgageLender,
              nextOwner,
              nextShare,
              nextRate,
              nextIsArchived ? 1 : 0,
              now,
              nextMortgageAccountId
            )
        }
      } else if (nextMortgageAccountId) {
        // Property switched to mortgage-free: delete unused mortgage account if no balances, else archive to preserve historical net worth
        const balCountRow = this.db
          .prepare(`SELECT COUNT(*) AS cnt FROM account_balances WHERE account_id = ?`)
          .get(nextMortgageAccountId) as Record<string, unknown> | undefined
        if (Number(balCountRow?.cnt ?? 0) === 0) {
          this.db.prepare(`DELETE FROM accounts WHERE id = ?`).run(nextMortgageAccountId)
          this.db.prepare(`DELETE FROM milestones WHERE target_ref = ?`).run(nextMortgageAccountId)
          nextMortgageAccountId = null
        } else {
          this.db
            .prepare(
              `UPDATE accounts
               SET owner = ?, ownership_share = ?, is_archived = 1, updated_at = ?
               WHERE id = ?`
            )
            .run(nextOwner, nextShare, now, nextMortgageAccountId)
        }
      }

      this.db
        .prepare(
          `UPDATE properties
           SET name = ?,
               address = ?,
               valuation_source = ?,
               color = ?,
               owner = ?,
               ownership_share = ?,
               mortgage_account_id = ?,
               has_mortgage = ?,
               mortgage_lender = ?,
               mortgage_deal_type = ?,
               interest_rate_percent = ?,
               deal_length_months = ?,
               deal_start_date = ?,
               deal_end_date = ?,
               monthly_payment_pence = ?,
               remaining_term_months = ?,
               display_order = ?,
               is_archived = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextName,
          nextAddress,
          nextValuationSource,
          nextColor,
          nextOwner,
          nextShare,
          nextMortgageAccountId,
          nextHasMortgage ? 1 : 0,
          nextMortgageLender,
          nextDealType,
          nextRate,
          nextDealLength,
          nextDealStart,
          nextDealEnd,
          nextMonthlyPayment,
          nextRemainingTerm,
          nextDisplayOrder,
          nextIsArchived ? 1 : 0,
          now,
          existing.id
        )
    })

    return this.getState()
  }

  deleteProperty(id: string): AppStatePayload {
    const existing = this.getPropertyById(id)
    if (!existing) {
      return this.getState()
    }

    withTransaction(this.db, () => {
      this.db.prepare(`DELETE FROM properties WHERE id = ?`).run(existing.id)
      this.db.prepare(`DELETE FROM accounts WHERE id = ?`).run(existing.assetAccountId)
      this.db.prepare(`DELETE FROM milestones WHERE target_ref = ?`).run(existing.assetAccountId)
      if (existing.mortgageAccountId) {
        this.db.prepare(`DELETE FROM accounts WHERE id = ?`).run(existing.mortgageAccountId)
        this.db.prepare(`DELETE FROM milestones WHERE target_ref = ?`).run(existing.mortgageAccountId)
      }
      this.db
        .prepare(
          `DELETE FROM monthly_snapshots
           WHERE notes = ''
             AND month NOT IN (SELECT DISTINCT month FROM account_balances)`
        )
        .run()
    })

    return this.getState()
  }

  reorderProperties(orderedIds: string[]): AppStatePayload {
    const now = new Date().toISOString()
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        `UPDATE properties SET display_order = ?, updated_at = ? WHERE id = ?`
      )
      orderedIds.forEach((id, idx) => {
        stmt.run(idx, now, id)
      })
    })
    return this.getState()
  }

  saveMonthlySnapshot(input: SaveMonthlySnapshotInput): AppStatePayload {
    const month = normalizeMonthKey(input.month)
    const now = new Date().toISOString()
    const notes = (input.notes ?? '').trim()

    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO monthly_snapshots (month, notes, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(month) DO UPDATE SET
             notes = excluded.notes,
             updated_at = excluded.updated_at`
        )
        .run(month, notes, now)

      if (input.clearedAccountIds?.length) {
        const deleteStmt = this.db.prepare(
          `DELETE FROM account_balances WHERE month = ? AND account_id = ?`
        )
        for (const accountId of input.clearedAccountIds) {
          deleteStmt.run(month, accountId)
        }
      }

      const upsertStmt = this.db.prepare(
        `INSERT INTO account_balances (month, account_id, amount_pence, note, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(month, account_id) DO UPDATE SET
           amount_pence = excluded.amount_pence,
           note = excluded.note,
           updated_at = excluded.updated_at`
      )

      for (const entry of input.entries) {
        if (!Number.isFinite(entry.amountPence)) continue
        upsertStmt.run(
          month,
          entry.accountId,
          Math.round(entry.amountPence),
          (entry.note ?? '').trim(),
          now
        )
      }
    })

    const state = this.getState()
    this.scheduleAutoBackup(state)
    return state
  }

  upsertSingleBalance(input: UpsertSingleBalanceInput): AppStatePayload {
    const month = normalizeMonthKey(input.month)
    const now = new Date().toISOString()

    withTransaction(this.db, () => {
      if (input.amountPence === null || !Number.isFinite(input.amountPence)) {
        this.db
          .prepare(`DELETE FROM account_balances WHERE month = ? AND account_id = ?`)
          .run(month, input.accountId)

        this.db
          .prepare(
            `DELETE FROM monthly_snapshots
             WHERE month = ?
               AND notes = ''
               AND month NOT IN (SELECT DISTINCT month FROM account_balances)`
          )
          .run(month)
      } else {
        this.db
          .prepare(
            `INSERT INTO monthly_snapshots (month, notes, updated_at)
             VALUES (?, '', ?)
             ON CONFLICT(month) DO UPDATE SET
               updated_at = excluded.updated_at`
          )
          .run(month, now)

        const existingNoteRow = this.db
          .prepare(`SELECT note FROM account_balances WHERE month = ? AND account_id = ?`)
          .get(month, input.accountId) as Record<string, unknown> | undefined

        const nextNote =
          input.note !== undefined ? input.note.trim() : String(existingNoteRow?.note ?? '')

        this.db
          .prepare(
            `INSERT INTO account_balances (month, account_id, amount_pence, note, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(month, account_id) DO UPDATE SET
               amount_pence = excluded.amount_pence,
               note = excluded.note,
               updated_at = excluded.updated_at`
          )
          .run(month, input.accountId, Math.round(input.amountPence), nextNote, now)
      }
    })

    const state = this.getState()
    this.scheduleAutoBackup(state)
    return state
  }

  deleteMonthlySnapshot(monthInput: string): AppStatePayload {
    const month = normalizeMonthKey(monthInput)
    this.db.prepare(`DELETE FROM monthly_snapshots WHERE month = ?`).run(month)
    const state = this.getState()
    this.scheduleAutoBackup(state)
    return state
  }

  createMilestone(input: CreateMilestoneInput): AppStatePayload {
    const title = input.title.trim()
    if (!title) {
      throw new Error('Milestone title is required.')
    }
    const id = randomUUID()
    const now = new Date().toISOString()
    const targetType = normalizeMilestoneTargetType(input.targetType)
    const targetPence = Math.max(0, Math.round(input.targetPence || 0))

    this.db
      .prepare(
        `INSERT INTO milestones (id, title, target_pence, target_type, target_ref, color, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        title,
        targetPence,
        targetType,
        (input.targetRef ?? '').trim(),
        input.color || '#10b981',
        now
      )

    return this.getState()
  }

  updateMilestone(input: UpdateMilestoneInput): AppStatePayload {
    const existing = this.getMilestoneById(input.id)
    if (!existing) {
      throw new Error(`Milestone not found: ${input.id}`)
    }
    const title = input.title !== undefined ? input.title.trim() : existing.title
    if (!title) {
      throw new Error('Milestone title cannot be empty.')
    }

    this.db
      .prepare(
        `UPDATE milestones
         SET title = ?,
             target_pence = ?,
             target_type = ?,
             target_ref = ?,
             color = ?
         WHERE id = ?`
      )
      .run(
        title,
        input.targetPence !== undefined
          ? Math.max(0, Math.round(input.targetPence))
          : existing.targetPence,
        input.targetType !== undefined
          ? normalizeMilestoneTargetType(input.targetType)
          : existing.targetType,
        input.targetRef !== undefined ? input.targetRef.trim() : existing.targetRef,
        input.color ?? existing.color,
        existing.id
      )

    return this.getState()
  }

  deleteMilestone(id: string): AppStatePayload {
    this.db.prepare(`DELETE FROM milestones WHERE id = ?`).run(id)
    return this.getState()
  }

  clearAllData(): AppStatePayload {
    this.cancelPendingAutoBackup()
    withTransaction(this.db, () => {
      this.db.exec(`DELETE FROM properties;`)
      this.db.exec(`DELETE FROM account_balances;`)
      this.db.exec(`DELETE FROM monthly_snapshots;`)
      this.db.exec(`DELETE FROM milestones;`)
      this.db.exec(`DELETE FROM tax_year_allowances;`)
      this.db.exec(`DELETE FROM accounts;`)
    })
    return this.getState()
  }

  replaceWithBackup(payload: {
    accounts: Account[]
    properties?: Property[]
    snapshots: MonthlySnapshot[]
    balances: AccountBalance[]
    milestones?: Milestone[]
    taxYearAllowances?: TaxYearAllowance[]
    settings?: Partial<AppSettings>
  }): AppStatePayload {
    this.cancelPendingAutoBackup()
    withTransaction(this.db, () => {
      this.db.exec(`DELETE FROM properties;`)
      this.db.exec(`DELETE FROM account_balances;`)
      this.db.exec(`DELETE FROM monthly_snapshots;`)
      this.db.exec(`DELETE FROM milestones;`)
      this.db.exec(`DELETE FROM tax_year_allowances;`)
      this.db.exec(`DELETE FROM accounts;`)

      const accountIds = new Set<string>()
      const insertAcc = this.db.prepare(
        `INSERT INTO accounts (id, name, type, category, institution, color, owner, ownership_share, interest_rate_percent, exclude_from_dashboard, display_order, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      for (const acc of payload.accounts) {
        const owner = normalizeOwner(acc.owner)
        const share = normalizeOwnershipShare(owner, acc.ownershipShare)
        const type = acc.type === 'liability' ? 'liability' : 'asset'
        const interestRate =
          type === 'liability' ? normalizeNullableRate(acc.interestRatePercent) : null
        accountIds.add(acc.id)
        insertAcc.run(
          acc.id,
          acc.name,
          type,
          acc.category,
          acc.institution ?? '',
          acc.color ?? '#10b981',
          owner,
          share,
          interestRate,
          acc.excludeFromDashboard ? 1 : 0,
          acc.displayOrder ?? 0,
          acc.isArchived ? 1 : 0,
          acc.createdAt || new Date().toISOString(),
          acc.updatedAt || new Date().toISOString()
        )
      }

      if (Array.isArray(payload.properties) && payload.properties.length > 0) {
        const insertProp = this.db.prepare(
          `INSERT INTO properties (
             id, name, address, valuation_source, color, owner, ownership_share,
             asset_account_id, mortgage_account_id, has_mortgage,
             mortgage_lender, mortgage_deal_type, interest_rate_percent,
             deal_length_months, deal_start_date, deal_end_date,
             monthly_payment_pence, remaining_term_months,
             display_order, is_archived, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        for (const prop of payload.properties) {
          if (!prop.assetAccountId || !accountIds.has(prop.assetAccountId)) continue
          const owner = normalizeOwner(prop.owner)
          const share = normalizeOwnershipShare(owner, prop.ownershipShare)
          const mortgageAccountId =
            prop.mortgageAccountId && accountIds.has(prop.mortgageAccountId)
              ? prop.mortgageAccountId
              : null
          insertProp.run(
            prop.id || randomUUID(),
            prop.name || 'Property',
            prop.address ?? '',
            prop.valuationSource ?? '',
            prop.color || CATEGORY_COLORS.Property || '#f59e0b',
            owner,
            share,
            prop.assetAccountId,
            mortgageAccountId,
            prop.hasMortgage && mortgageAccountId ? 1 : 0,
            prop.mortgageLender ?? '',
            normalizeMortgageDealType(prop.mortgageDealType),
            normalizeNullableRate(prop.interestRatePercent),
            normalizeNullablePositiveInt(prop.dealLengthMonths),
            normalizeIsoDate(prop.dealStartDate),
            normalizeIsoDate(prop.dealEndDate),
            normalizeNullablePositiveInt(prop.monthlyPaymentPence),
            normalizeNullablePositiveInt(prop.remainingTermMonths),
            prop.displayOrder ?? 0,
            prop.isArchived ? 1 : 0,
            prop.createdAt || new Date().toISOString(),
            prop.updatedAt || new Date().toISOString()
          )
        }
      }
      migrateLegacyPropertyAccounts(this.db)

      const insertSnap = this.db.prepare(
        `INSERT INTO monthly_snapshots (month, notes, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(month) DO UPDATE SET
           notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE monthly_snapshots.notes END,
           updated_at = excluded.updated_at`
      )
      const seenMonths = new Set<string>()
      for (const snap of payload.snapshots) {
        const m = normalizeMonthKey(snap.month)
        seenMonths.add(m)
        insertSnap.run(m, snap.notes ?? '', snap.updatedAt || new Date().toISOString())
      }

      const insertBal = this.db.prepare(
        `INSERT OR REPLACE INTO account_balances (month, account_id, amount_pence, note, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      for (const bal of payload.balances) {
        if (!accountIds.has(bal.accountId)) continue
        const m = normalizeMonthKey(bal.month)
        if (!seenMonths.has(m)) {
          seenMonths.add(m)
          insertSnap.run(m, '', new Date().toISOString())
        }
        insertBal.run(
          m,
          bal.accountId,
          Math.round(bal.amountPence),
          bal.note ?? '',
          bal.updatedAt || new Date().toISOString()
        )
      }

      if (Array.isArray(payload.milestones)) {
        const insertMs = this.db.prepare(
          `INSERT INTO milestones (id, title, target_pence, target_type, target_ref, color, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        for (const ms of payload.milestones) {
          insertMs.run(
            ms.id || randomUUID(),
            ms.title || 'Milestone',
            Math.max(0, Math.round(ms.targetPence || 0)),
            normalizeMilestoneTargetType(ms.targetType),
            ms.targetRef ?? '',
            ms.color || '#10b981',
            ms.createdAt || new Date().toISOString()
          )
        }
      }

      if (Array.isArray(payload.taxYearAllowances)) {
        const insertTya = this.db.prepare(
          `INSERT OR REPLACE INTO tax_year_allowances (
             tax_year, owner, isa_used_pence, lisa_used_pence, pension_used_pence, pension_limit_pence, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        for (const tya of payload.taxYearAllowances) {
          if (!tya.taxYear) continue
          insertTya.run(
            String(tya.taxYear).trim(),
            tya.owner === 'partner' ? 'partner' : 'me',
            Math.max(0, Math.round(tya.isaUsedPence || 0)),
            Math.max(0, Math.round(tya.lisaUsedPence || 0)),
            Math.max(0, Math.round(tya.pensionUsedPence || 0)),
            Math.max(
              0,
              Math.round(tya.pensionLimitPence !== undefined ? tya.pensionLimitPence : 6_000_000)
            ),
            tya.updatedAt || new Date().toISOString()
          )
        }
      }
    })

    if (payload.settings) {
      // Never overwrite local backup folder or PIN state from an imported JSON file
      const { theme, showPence, privacyMode, monthlyEssentialExpensesPence } = payload.settings
      const safeSettings: Partial<AppSettings> = {}
      if (theme !== undefined) safeSettings.theme = theme
      if (showPence !== undefined) safeSettings.showPence = showPence
      if (privacyMode !== undefined) safeSettings.privacyMode = privacyMode
      if (monthlyEssentialExpensesPence !== undefined) {
        safeSettings.monthlyEssentialExpensesPence = monthlyEssentialExpensesPence
      }
      this.updateSettings(safeSettings)
    }

    return this.getState()
  }
}
